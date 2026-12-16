const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { prepareSingleRemoteRelease } = require('./prepare-single-remote-release.cjs');

const REMOTES = {
  dashboard: 'vyracare-app-dashboard-mfe',
  user: 'vyracare-app-user-mfe',
  profile: 'vyracare-app-profile-mfe',
  proceedings: 'vyracare-app-proceedings-mfe',
  finance: 'vyracare-app-finance-mfe',
};
const COMMIT = 'a'.repeat(40);

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

async function makeFixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'single-native-release-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const artifactRoot = path.join(root, 'aggregate');
  const packageRoot = path.join(artifactRoot, 'dashboard');
  const archivePath = path.join(root, 'artifact.zip');
  await fs.mkdir(path.join(packageRoot, 'native'), { recursive: true });
  await fs.mkdir(path.join(artifactRoot, 'publication-plans'), { recursive: true });
  await fs.writeFile(archivePath, 'the original downloaded aggregate archive');

  const payloads = {
    'remoteEntry.js': 'webpack remote entry',
    'native/remoteEntry.json': JSON.stringify({ name: 'dashboard' }),
    'native/chunk.js': 'native code',
  };
  for (const [relative, contents] of Object.entries(payloads)) {
    const destination = path.join(packageRoot, ...relative.split('/'));
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.writeFile(destination, contents);
  }
  const provenance = {
    schemaVersion: 1,
    name: 'dashboard',
    repository: REMOTES.dashboard,
    commit: COMMIT,
    ref: 'develop',
    environment: 'dev',
    buildTarget: 'build:native:dev',
    sha256: Object.fromEntries(Object.entries(payloads).map(([relative, contents]) => [relative, sha256(contents)])),
  };
  const provenanceText = `${JSON.stringify(provenance, null, 2)}\n`;
  await fs.writeFile(path.join(packageRoot, 'artifact-provenance.json'), provenanceText);

  const packages = Object.entries(REMOTES).map(([name, repository], index) => ({
    name,
    repository,
    ref: 'develop',
    developHead: name === 'dashboard' ? COMMIT : `${String(index + 1).repeat(40)}`,
  }));
  await fs.writeFile(path.join(artifactRoot, 'source-heads.json'), JSON.stringify({ schemaVersion: 1, packages }, null, 2));

  const artifactDigest = sha256(provenanceText);
  const prefix = `releases/dev/${COMMIT}/${artifactDigest}`;
  const packageFiles = [...Object.keys(payloads), 'artifact-provenance.json'];
  const plan = {
    commit: COMMIT,
    environment: 'dev',
    artifactDigest,
    prefix,
    legacyEntry: `https://native-dev.example.invalid/${prefix}/remoteEntry.js`,
    nativeEntry: `https://native-dev.example.invalid/${prefix}/native/remoteEntry.json`,
    files: packageFiles.map(relative => ({ key: `${prefix}/${relative}`, contentType: 'application/octet-stream', cacheControl: 'no-cache' })),
  };
  await fs.writeFile(path.join(artifactRoot, 'publication-plans', 'dashboard.json'), JSON.stringify(plan, null, 2));
  return { root, artifactRoot, packageRoot, archivePath, plan };
}

test('selects one remote after checking ZIP digest, develop SHA, file provenance, and the Dev plan', async (t) => {
  const fixture = await makeFixture(t);
  const outputDirectory = path.join(fixture.root, 'selected-dashboard');
  const archiveDigest = sha256(await fs.readFile(fixture.archivePath));
  const receipt = await prepareSingleRemoteRelease({
    artifactRoot: fixture.artifactRoot,
    remoteName: 'dashboard',
    expectedCommit: COMMIT,
    archivePath: fixture.archivePath,
    expectedArchiveSha256: archiveDigest,
    outputDirectory,
    artifactId: '17014480585',
  });

  assert.equal(receipt.artifactId, '17014480585');
  assert.equal(receipt.remote, 'dashboard');
  assert.equal(receipt.commit, COMMIT);
  assert.equal(receipt.archiveSha256, archiveDigest);
  assert.equal(receipt.planPrefix, fixture.plan.prefix);
  assert.equal(receipt.fileCount, 4);
  assert.equal(receipt.hashVerifiedFileCount, 3);
  assert.equal(await fs.readFile(path.join(outputDirectory, 'bundle', 'native', 'remoteEntry.json'), 'utf8'), '{"name":"dashboard"}');
  assert.equal(await fs.readFile(path.join(outputDirectory, 'publication-plan.json'), 'utf8').then(JSON.parse).then(plan => plan.nativeEntry), fixture.plan.nativeEntry);
  assert.deepEqual((await fs.readdir(path.join(outputDirectory, 'bundle'))).sort(), ['artifact-provenance.json', 'native', 'remoteEntry.js']);
  assert.equal(await fs.stat(path.join(outputDirectory, 'bundle', 'finance')).then(() => true, () => false), false);
});

test('rejects a ZIP digest or captured develop commit mismatch before creating output', async (t) => {
  const fixture = await makeFixture(t);
  const expectedArchiveSha256 = sha256(await fs.readFile(fixture.archivePath));
  const outputDirectory = path.join(fixture.root, 'rejected');

  await assert.rejects(prepareSingleRemoteRelease({
    artifactRoot: fixture.artifactRoot,
    remoteName: 'dashboard',
    expectedCommit: COMMIT,
    archivePath: fixture.archivePath,
    expectedArchiveSha256: '0'.repeat(64),
    outputDirectory,
  }), /ZIP SHA-256/);
  await assert.rejects(prepareSingleRemoteRelease({
    artifactRoot: fixture.artifactRoot,
    remoteName: 'dashboard',
    expectedCommit: 'c'.repeat(40),
    archivePath: fixture.archivePath,
    expectedArchiveSha256,
    outputDirectory,
  }), /captured dashboard source head/);
  await assert.rejects(fs.access(outputDirectory), { code: 'ENOENT' });
});

test('rejects modified files and publication plans that omit bundle content', async (t) => {
  const fixture = await makeFixture(t);
  const expectedArchiveSha256 = sha256(await fs.readFile(fixture.archivePath));
  const outputDirectory = path.join(fixture.root, 'tampered');
  await fs.writeFile(path.join(fixture.packageRoot, 'native', 'chunk.js'), 'tampered');
  await assert.rejects(prepareSingleRemoteRelease({
    artifactRoot: fixture.artifactRoot,
    remoteName: 'dashboard',
    expectedCommit: COMMIT,
    archivePath: fixture.archivePath,
    expectedArchiveSha256,
    outputDirectory,
  }), /digest mismatch/);

  await fs.writeFile(path.join(fixture.packageRoot, 'native', 'chunk.js'), 'native code');
  const planPath = path.join(fixture.artifactRoot, 'publication-plans', 'dashboard.json');
  const plan = JSON.parse(await fs.readFile(planPath, 'utf8'));
  plan.files.pop();
  await fs.writeFile(planPath, JSON.stringify(plan));
  await assert.rejects(prepareSingleRemoteRelease({
    artifactRoot: fixture.artifactRoot,
    remoteName: 'dashboard',
    expectedCommit: COMMIT,
    archivePath: fixture.archivePath,
    expectedArchiveSha256,
    outputDirectory,
  }), /plan file list differs/);
});

test('accepts hash-complete provenance from the current aggregated bundle format', async (t) => {
  const fixture = await makeFixture(t);
  const provenancePath = path.join(fixture.packageRoot, 'artifact-provenance.json');
  const provenance = JSON.parse(await fs.readFile(provenancePath, 'utf8'));
  delete provenance.schemaVersion;
  delete provenance.name;
  delete provenance.repository;
  delete provenance.ref;
  delete provenance.buildTarget;
  const text = `${JSON.stringify(provenance, null, 2)}\n`;
  await fs.writeFile(provenancePath, text);

  const planPath = path.join(fixture.artifactRoot, 'publication-plans', 'dashboard.json');
  const plan = JSON.parse(await fs.readFile(planPath, 'utf8'));
  const artifactDigest = sha256(text);
  plan.artifactDigest = artifactDigest;
  plan.prefix = `releases/dev/${COMMIT}/${artifactDigest}`;
  plan.legacyEntry = `https://native-dev.example.invalid/${plan.prefix}/remoteEntry.js`;
  plan.nativeEntry = `https://native-dev.example.invalid/${plan.prefix}/native/remoteEntry.json`;
  plan.files = plan.files.map(file => ({ ...file, key: file.key.replace(/releases\/dev\/[^/]+\/[^/]+\//, `${plan.prefix}/`) }));
  await fs.writeFile(planPath, JSON.stringify(plan, null, 2));

  const outputDirectory = path.join(fixture.root, 'legacy-selected');
  const receipt = await prepareSingleRemoteRelease({
    artifactRoot: fixture.artifactRoot,
    remoteName: 'dashboard',
    expectedCommit: COMMIT,
    archivePath: fixture.archivePath,
    expectedArchiveSha256: sha256(await fs.readFile(fixture.archivePath)),
    outputDirectory,
  });
  assert.equal(receipt.planArtifactDigest, artifactDigest);
});
