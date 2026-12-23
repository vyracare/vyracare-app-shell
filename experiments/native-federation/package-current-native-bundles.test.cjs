const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { packageNativeBundles, parseDesignSystemMetadata, validateBuildDependencies, validateSourceManifest, verifyPackage } = require('./package-current-native-bundles.cjs');

const remotes = [
  ['dashboard', 'vyracare-app-dashboard-mfe', '1'],
  ['user', 'vyracare-app-user-mfe', '2'],
  ['profile', 'vyracare-app-profile-mfe', '3'],
  ['proceedings', 'vyracare-app-proceedings-mfe', '4'],
  ['finance', 'vyracare-app-finance-mfe', '5'],
];
const sourceManifest = {
  schemaVersion: 1,
  capturedAt: '2026-12-15T12:00:00.000Z',
  packages: remotes.map(([name, repository, digit]) => ({
    name,
    repository,
    ref: name === 'dashboard' ? 'develop' : 'main',
    lockedCommit: `${digit.repeat(40)}`,
    sourceHead: `${digit.repeat(40)}`,
    matchesLockedCommit: false,
    status: 'historical-pin',
  })),
};

async function withFixture(action) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'native-bundle-package-'));
  try {
    const sources = path.join(root, 'sources');
    const output = path.join(root, 'packages');
    await fs.mkdir(sources);
    for (const [name, repository] of remotes) {
      const directory = path.join(sources, repository, 'dist', `native-${name}`, 'browser');
      await fs.mkdir(path.join(directory, 'native'), { recursive: true });
      await fs.writeFile(path.join(directory, 'native', 'remoteEntry.json'), JSON.stringify({ name }), 'utf8');
      await fs.writeFile(path.join(directory, 'native', 'remoteEntry.js'), `export const name = '${name}';`, 'utf8');
    }
    const manifestPath = path.join(root, 'source-heads.json');
    await fs.writeFile(manifestPath, JSON.stringify(sourceManifest), 'utf8');
    await action({ root, sources, output, manifestPath });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
}

test('packages exactly the five native outputs with commit provenance and verified file hashes', async () => {
  const buildDependencies = {
    '@vyracare/design-system': { version: '1.2.3-dev.456.7', integrity: 'sha512-aGVsbG8=' },
  };
  await withFixture(async ({ sources, output, manifestPath }) => {
    const result = await packageNativeBundles(sources, output, JSON.parse(await fs.readFile(manifestPath, 'utf8')), {
      now: () => new Date('2026-12-15T12:00:00.000Z'),
      buildDependencies,
    });
    assert.equal(result.length, 5);
    assert.deepEqual(result.map(({ name }) => name), remotes.map(([name]) => name));
    const provenance = JSON.parse(await fs.readFile(path.join(output, 'dashboard', 'artifact-provenance.json'), 'utf8'));
    assert.equal(provenance.commit, '1'.repeat(40));
    assert.deepEqual(provenance.buildDependencies, buildDependencies);
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(output, 'source-heads.json'), 'utf8')), sourceManifest);
  });
});

test('validates exact Design System dev version and npm integrity metadata', () => {
  assert.deepEqual(validateBuildDependencies({
    '@vyracare/design-system': { version: '1.2.3-dev.456.7', integrity: 'sha512-aGVsbG8=' },
  }), { '@vyracare/design-system': { version: '1.2.3-dev.456.7', integrity: 'sha512-aGVsbG8=' } });
  assert.throws(() => validateBuildDependencies({
    '@vyracare/design-system': { version: 'dev', integrity: 'sha512-aGVsbG8=' },
  }), /exact Design System dev version/);
  assert.throws(() => validateBuildDependencies({
    '@vyracare/design-system': { version: '1.2.3-dev.456.7', integrity: 'mutable' },
  }), /exact Design System dev version/);
  assert.throws(() => validateBuildDependencies({
    '@vyracare/design-system': { version: '1.2.3-dev.456.7', integrity: 'sha512-aGVsbG8=' },
    extra: { version: '1.0.0', integrity: 'sha512-aGVsbG8=' },
  }), /Unexpected Native build dependency/);
});

test('parses npm view Design System metadata in flat, nested and single-record JSON forms', () => {
  const flat = { version: '1.2.3-dev.456.7', 'dist.integrity': 'sha512-aGVsbG8=' };
  const nested = { version: '1.2.3-dev.456.7', dist: { integrity: 'sha512-aGVsbG8=' } };
  const expected = { version: '1.2.3-dev.456.7', integrity: 'sha512-aGVsbG8=' };
  assert.deepEqual(parseDesignSystemMetadata(JSON.stringify(flat)), expected);
  assert.deepEqual(parseDesignSystemMetadata(nested), expected);
  assert.deepEqual(parseDesignSystemMetadata(JSON.stringify([flat])), expected);
  assert.throws(() => parseDesignSystemMetadata(JSON.stringify({ version: '1.2.3-dev.456.7' })), /exact Design System dev version/);
});

test('places a flat remoteEntry.json build output under the native package root', async () => {
  await withFixture(async ({ sources, output }) => {
    const dashboard = path.join(sources, 'vyracare-app-dashboard-mfe', 'dist', 'native-dashboard', 'browser');
    const native = path.join(dashboard, 'native');
    await fs.rename(path.join(native, 'remoteEntry.json'), path.join(dashboard, 'remoteEntry.json'));
    await fs.rename(path.join(native, 'remoteEntry.js'), path.join(dashboard, 'remoteEntry.js'));
    await fs.rmdir(native);

    const summary = await packageNativeBundles(sources, output, sourceManifest);
    assert.equal(await fs.readFile(path.join(output, 'dashboard', 'native', 'remoteEntry.json'), 'utf8'), JSON.stringify({ name: 'dashboard' }));
    assert.equal(await fs.readFile(path.join(output, 'dashboard', 'native', 'remoteEntry.js'), 'utf8'), "export const name = 'dashboard';");
    assert.equal(summary[0].outputPath, 'vyracare-app-dashboard-mfe/dist/native-dashboard');
    assert.equal(summary[0].bundleDirectory, 'browser');
    assert.equal(summary[0].remoteEntrySourcePath, 'browser/remoteEntry.json');
    assert.equal(summary[0].remoteEntryPackagedPath, 'native/remoteEntry.json');
  });
});

test('rejects missing, duplicate, or malformed source-head entries', () => {
  assert.throws(() => validateSourceManifest({ schemaVersion: 1, packages: [] }), /exactly the five/);
  const malformed = structuredClone(sourceManifest);
  malformed.packages[0].sourceHead = 'short';
  assert.throws(() => validateSourceManifest(malformed), /Invalid source-head entry for dashboard/);
});

test('verification catches a bundle file modified after provenance was written', async () => {
  await withFixture(async ({ sources, output }) => {
    await packageNativeBundles(sources, output, sourceManifest);
    await fs.appendFile(path.join(output, 'finance', 'native', 'remoteEntry.js'), '\n// changed');
    await assert.rejects(
      verifyPackage(path.join(output, 'finance'), { name: 'finance', repository: 'vyracare-app-finance-mfe', commit: '5'.repeat(40) }),
      /Digest mismatch for finance\/native\/remoteEntry.js/,
    );
  });
});
