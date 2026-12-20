const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { prepareSingleRemoteRelease } = require('./prepare-single-remote-release.cjs');

const REMOTES = {
  dashboard: 'vyracare-app-dashboard-mfe',
  user: 'vyracare-app-user-mfe',
  profile: 'vyracare-app-profile-mfe',
  proceedings: 'vyracare-app-proceedings-mfe',
  finance: 'vyracare-app-finance-mfe',
};
const SOURCE_REFS = { dashboard: 'develop', user: 'develop', profile: 'develop', proceedings: 'develop', finance: 'main' };
const COMMIT = 'a'.repeat(40);

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function crc32(contents) {
  let value = 0xffffffff;
  for (const byte of contents) {
    value ^= byte;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  }
  return (value ^ 0xffffffff) >>> 0;
}

function zipStoredFiles(files) {
  const pairs = Array.isArray(files) ? files : Object.entries(files);
  const localRecords = [];
  const centralRecords = [];
  let localOffset = 0;
  for (const [name, contentsValue] of pairs) {
    const nameBytes = Buffer.from(name, 'utf8');
    const contents = Buffer.isBuffer(contentsValue) ? contentsValue : Buffer.from(contentsValue);
    const checksum = crc32(contents);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(contents.length, 18);
    local.writeUInt32LE(contents.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    localRecords.push(local, nameBytes, contents);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(contents.length, 20);
    central.writeUInt32LE(contents.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(localOffset, 42);
    centralRecords.push(central, nameBytes);
    localOffset += local.length + nameBytes.length + contents.length;
  }
  const centralDirectory = Buffer.concat(centralRecords);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(pairs.length, 8);
  end.writeUInt16LE(pairs.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localRecords, centralDirectory, end]);
}

function makeAggregateEntries(payloads = {
  'remoteEntry.js': 'webpack remote entry',
  'native/remoteEntry.json': JSON.stringify({ name: 'dashboard' }),
  'native/chunk.js': 'native code',
}, remoteName = 'dashboard') {
  const packageFiles = Object.fromEntries(Object.entries(payloads).map(([name, value]) => [name, Buffer.from(value)]));
  const provenance = {
    name: remoteName,
    repository: REMOTES[remoteName],
    ref: SOURCE_REFS[remoteName],
    commit: COMMIT,
    environment: 'dev',
    sha256: Object.fromEntries(Object.entries(packageFiles).map(([name, contents]) => [name, sha256(contents)])),
  };
  const provenanceBytes = Buffer.from(`${JSON.stringify(provenance, null, 2)}\n`);
  const artifactDigest = sha256(provenanceBytes);
  const prefix = `releases/dev/${COMMIT}/${artifactDigest}`;
  const allPackageFiles = [...Object.keys(packageFiles), 'artifact-provenance.json'];
  const plan = {
    commit: COMMIT,
    environment: 'dev',
    artifactDigest,
    prefix,
    legacyEntry: `https://native-dev.example.invalid/${prefix}/remoteEntry.js`,
    nativeEntry: `https://native-dev.example.invalid/${prefix}/native/remoteEntry.json`,
    files: allPackageFiles.map(name => ({ key: `${prefix}/${name}`, contentType: 'application/octet-stream', cacheControl: 'no-cache' })),
  };
  const sourceHeads = {
    schemaVersion: 1,
    packages: Object.entries(REMOTES).map(([name, repository], index) => ({
      name,
      repository,
      ref: SOURCE_REFS[name],
      sourceHead: name === remoteName ? COMMIT : String(index + 1).repeat(40),
    })),
  };
  const files = {
    'source-heads.json': JSON.stringify(sourceHeads),
    [`publication-plans/${remoteName}.json`]: JSON.stringify(plan),
    ...Object.fromEntries(Object.entries(packageFiles).map(([name, value]) => [`${remoteName}/${name}`, value])),
    [`${remoteName}/artifact-provenance.json`]: provenanceBytes,
  };
  return { files, packageFiles, provenance, provenanceBytes, plan, sourceHeads };
}

async function makeFixture(t, payloads, remoteName = 'dashboard') {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'single-native-release-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const archivePath = path.join(root, 'artifact.zip');
  const aggregate = makeAggregateEntries(payloads, remoteName);
  const archiveBytes = zipStoredFiles(aggregate.files);
  await fs.writeFile(archivePath, archiveBytes);
  return { root, archivePath, archiveBytes, aggregate };
}

function prepare(fixture, options = {}) {
  const remoteName = options.remoteName || 'dashboard';
  const expectedCommit = options.expectedCommit || COMMIT;
  return prepareSingleRemoteRelease({
    remoteName,
    expectedCommit,
    archivePath: fixture.archivePath,
    expectedArchiveSha256: sha256(fixture.archiveBytes),
    outputDirectory: path.join(fixture.root, `selected-${remoteName}`),
    artifactId: '17014480585',
    ...options,
  });
}

test('extracts one remote from the digest-verified ZIP and checks provenance and the Dev plan', async (t) => {
  const fixture = await makeFixture(t);
  const receipt = await prepare(fixture);
  const outputDirectory = path.join(fixture.root, 'selected-dashboard');

  assert.equal(receipt.artifactId, '17014480585');
  assert.equal(receipt.remote, 'dashboard');
  assert.equal(receipt.commit, COMMIT);
  assert.equal(receipt.archiveSha256, sha256(fixture.archiveBytes));
  assert.equal(receipt.planPrefix, fixture.aggregate.plan.prefix);
  assert.equal(receipt.fileCount, 4);
  assert.equal(receipt.hashVerifiedFileCount, 3);
  assert.equal(await fs.readFile(path.join(outputDirectory, 'bundle', 'native', 'remoteEntry.json'), 'utf8'), '{"name":"dashboard"}');
  assert.equal(await fs.readFile(path.join(outputDirectory, 'publication-plan.json'), 'utf8').then(JSON.parse).then(plan => plan.nativeEntry), fixture.aggregate.plan.nativeEntry);
  assert.deepEqual((await fs.readdir(path.join(outputDirectory, 'bundle'))).sort(), ['artifact-provenance.json', 'native', 'remoteEntry.js']);
});

test('rejects a ZIP digest or captured develop commit mismatch before creating output', async (t) => {
  const fixture = await makeFixture(t);
  const outputDirectory = path.join(fixture.root, 'selected-dashboard');
  await assert.rejects(prepare(fixture, { expectedArchiveSha256: '0'.repeat(64) }), /ZIP SHA-256/);
  await assert.rejects(prepare(fixture, { expectedCommit: 'c'.repeat(40) }), /captured dashboard source head/);
  await assert.rejects(fs.access(outputDirectory), { code: 'ENOENT' });
});

test('selects Finance from its configured main source ref', async (t) => {
  const fixture = await makeFixture(t, undefined, 'finance');
  const receipt = await prepare(fixture, { remoteName: 'finance' });
  assert.equal(receipt.remote, 'finance');
  assert.equal(receipt.sourceRef, 'main');
  assert.equal(receipt.commit, COMMIT);
});

test('rejects a valid ZIP paired with a separately and coherently altered extracted tree', async (t) => {
  const fixture = await makeFixture(t);
  const altered = makeAggregateEntries({
    'remoteEntry.js': 'different but coherent Webpack entry',
    'native/remoteEntry.json': JSON.stringify({ name: 'dashboard', altered: true }),
    'native/chunk.js': 'different but coherent Native chunk',
  });
  const alteredRoot = path.join(fixture.root, 'coherent-but-untrusted-tree');
  await fs.mkdir(path.join(alteredRoot, 'dashboard'), { recursive: true });
  for (const [name, contents] of Object.entries(altered.files)) {
    const destination = path.join(alteredRoot, ...name.split('/'));
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.writeFile(destination, contents);
  }

  await assert.rejects(prepare(fixture, { artifactRoot: alteredRoot }), /Unsupported adapter input: artifactRoot/);
  await assert.rejects(fs.access(path.join(fixture.root, 'selected-dashboard')), { code: 'ENOENT' });
});

test('rejects invalid ZIP entries, modified contents, and incomplete publication plans', async (t) => {
  const fixture = await makeFixture(t);
  const badPath = path.join(fixture.root, 'traversal.zip');
  const traversal = zipStoredFiles({ '../outside.txt': 'no', 'source-heads.json': '{}', 'publication-plans/dashboard.json': '{}' });
  await fs.writeFile(badPath, traversal);
  await assert.rejects(prepare(fixture, { archivePath: badPath, expectedArchiveSha256: sha256(traversal) }), /path traversal/);

  const modifiedFiles = { ...fixture.aggregate.files, 'dashboard/native/chunk.js': Buffer.from('tampered') };
  const modifiedZip = zipStoredFiles(modifiedFiles);
  const modifiedPath = path.join(fixture.root, 'modified.zip');
  await fs.writeFile(modifiedPath, modifiedZip);
  await assert.rejects(prepare(fixture, { archivePath: modifiedPath, expectedArchiveSha256: sha256(modifiedZip) }), /File digest mismatch/);

  const incomplete = { ...fixture.aggregate.files };
  const plan = JSON.parse(incomplete['publication-plans/dashboard.json'].toString('utf8'));
  plan.files.pop();
  incomplete['publication-plans/dashboard.json'] = JSON.stringify(plan);
  const incompleteZip = zipStoredFiles(incomplete);
  const incompletePath = path.join(fixture.root, 'incomplete-plan.zip');
  await fs.writeFile(incompletePath, incompleteZip);
  await assert.rejects(prepare(fixture, { archivePath: incompletePath, expectedArchiveSha256: sha256(incompleteZip) }), /plan file list differs/);
});

test('rejects truncated ZIPs, duplicate entries, and invalid local offsets', async (t) => {
  const fixture = await makeFixture(t);
  const truncated = fixture.archiveBytes.subarray(0, fixture.archiveBytes.length - 8);
  const truncatedPath = path.join(fixture.root, 'truncated.zip');
  await fs.writeFile(truncatedPath, truncated);
  await assert.rejects(prepare(fixture, { archivePath: truncatedPath, expectedArchiveSha256: sha256(truncated) }), /end-of-central-directory|bounds/);

  const duplicate = zipStoredFiles([
    ...Object.entries(fixture.aggregate.files),
    ['dashboard/native/chunk.js', 'duplicate entry'],
  ]);
  const duplicatePath = path.join(fixture.root, 'duplicate.zip');
  await fs.writeFile(duplicatePath, duplicate);
  await assert.rejects(prepare(fixture, { archivePath: duplicatePath, expectedArchiveSha256: sha256(duplicate) }), /duplicate path/);

  const invalidOffset = Buffer.from(fixture.archiveBytes);
  const centralSignature = Buffer.from([0x50, 0x4b, 0x01, 0x02]);
  const centralOffset = invalidOffset.indexOf(centralSignature);
  assert.notEqual(centralOffset, -1);
  invalidOffset.writeUInt32LE(0xfffffffe, centralOffset + 42);
  const invalidOffsetPath = path.join(fixture.root, 'invalid-offset.zip');
  await fs.writeFile(invalidOffsetPath, invalidOffset);
  await assert.rejects(prepare(fixture, { archivePath: invalidOffsetPath, expectedArchiveSha256: sha256(invalidOffset) }), /ZIP64 or multi-disk entry metadata|ZIP bounds/);
});

test('accepts hash-complete provenance from the existing aggregate artifact format', async (t) => {
  const fixture = await makeFixture(t);
  const files = { ...fixture.aggregate.files };
  const oldProvenance = {
    commit: COMMIT,
    environment: 'dev',
    sha256: fixture.aggregate.provenance.sha256,
  };
  const bytes = Buffer.from(`${JSON.stringify(oldProvenance, null, 2)}\n`);
  const digest = sha256(bytes);
  files['dashboard/artifact-provenance.json'] = bytes;
  const plan = JSON.parse(files['publication-plans/dashboard.json'].toString('utf8'));
  const prefix = `releases/dev/${COMMIT}/${digest}`;
  plan.artifactDigest = digest;
  plan.prefix = prefix;
  plan.legacyEntry = `https://native-dev.example.invalid/${prefix}/remoteEntry.js`;
  plan.nativeEntry = `https://native-dev.example.invalid/${prefix}/native/remoteEntry.json`;
  plan.files = plan.files.map(file => ({ ...file, key: file.key.replace(/releases\/dev\/[^/]+\/[^/]+\//, `${prefix}/`) }));
  files['publication-plans/dashboard.json'] = JSON.stringify(plan);
  const legacyZip = zipStoredFiles(files);
  const legacyPath = path.join(fixture.root, 'legacy-provenance.zip');
  await fs.writeFile(legacyPath, legacyZip);
  const receipt = await prepare(fixture, { archivePath: legacyPath, expectedArchiveSha256: sha256(legacyZip) });
  assert.equal(receipt.planArtifactDigest, digest);
});

test('compresses real deflate entries while verifying their original hashes', async (t) => {
  const fixture = await makeFixture(t);
  const entries = fixture.aggregate.files;
  const archivePath = path.join(fixture.root, 'deflate.zip');
  const deflatedZip = zipDeflatedFiles(entries);
  await fs.writeFile(archivePath, deflatedZip);
  const receipt = await prepare(fixture, { archivePath, expectedArchiveSha256: sha256(deflatedZip) });
  assert.equal(receipt.remote, 'dashboard');
});

function zipDeflatedFiles(files) {
  const pairs = Array.isArray(files) ? files : Object.entries(files);
  const localRecords = [];
  const centralRecords = [];
  let localOffset = 0;
  for (const [name, contentsValue] of pairs) {
    const nameBytes = Buffer.from(name, 'utf8');
    const contents = Buffer.isBuffer(contentsValue) ? contentsValue : Buffer.from(contentsValue);
    const compressed = zlib.deflateRawSync(contents);
    const checksum = crc32(contents);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(contents.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    localRecords.push(local, nameBytes, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(contents.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    central.writeUInt32LE(localOffset, 42);
    centralRecords.push(central, nameBytes);
    localOffset += local.length + nameBytes.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(centralRecords);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(pairs.length, 8);
  end.writeUInt16LE(pairs.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localOffset, 16);
  return Buffer.concat([...localRecords, centralDirectory, end]);
}
