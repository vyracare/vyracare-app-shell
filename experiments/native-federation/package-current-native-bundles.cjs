#!/usr/bin/env node
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const REMOTES = Object.freeze({
  dashboard: { repository: 'vyracare-app-dashboard-mfe', output: 'dist/native-dashboard' },
  user: { repository: 'vyracare-app-user-mfe', output: 'dist/native-user' },
  profile: { repository: 'vyracare-app-profile-mfe', output: 'dist/native-profile' },
  proceedings: { repository: 'vyracare-app-proceedings-mfe', output: 'dist/native-proceedings' },
  finance: { repository: 'vyracare-app-finance-mfe', output: 'dist/native-finance' },
});
const SHA_PATTERN = /^[0-9a-f]{40}$/i;
const DIGEST_PATTERN = /^[0-9a-f]{64}$/i;
const NPM_INTEGRITY_PATTERN = /^sha(?:256|384|512)-[A-Za-z0-9+/]+={0,2}$/;

async function walkFiles(root) {
  const files = [];
  async function visit(dir) {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Symbolic links are not allowed in native bundle: ${fullPath}`);
      if (entry.isDirectory()) await visit(fullPath);
      else if (entry.isFile()) files.push(fullPath);
      else throw new Error(`Unsupported filesystem entry in native bundle: ${fullPath}`);
    }
  }
  await visit(root);
  return files;
}

function validateSourceManifest(manifest) {
  if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.packages)) {
    throw new Error('Invalid source-head manifest.');
  }
  const entries = new Map(manifest.packages.map((entry) => [entry.name, entry]));
  const names = Object.keys(REMOTES);
  if (entries.size !== names.length || names.some((name) => !entries.has(name))) {
    throw new Error('Source-head manifest must contain exactly the five Native Federation remotes.');
  }
  for (const [name, remote] of Object.entries(REMOTES)) {
    const entry = entries.get(name);
      const expectedRef = name === 'dashboard' ? 'develop' : 'main';
    if (entry.repository !== remote.repository || entry.ref !== expectedRef || !SHA_PATTERN.test(entry.sourceHead)) {
      throw new Error(`Invalid source-head entry for ${name}.`);
    }
  }
  return entries;
}

async function findBundleRoot(outputPath) {
  const root = path.resolve(outputPath);
  const files = await walkFiles(root);
  const entries = files.filter((file) => path.basename(file) === 'remoteEntry.json');
  const nativeEntries = entries.filter((file) => path.basename(path.dirname(file)) === 'native');
  if (nativeEntries.length === 1) {
    const bundleRoot = path.dirname(path.dirname(nativeEntries[0]));
    return {
      root: bundleRoot,
      sourceEntryPath: path.relative(root, nativeEntries[0]).split(path.sep).join('/'),
      nestUnderNative: false,
    };
  }
  if (nativeEntries.length > 1) throw new Error(`Expected one native/remoteEntry.json below ${root}; found ${nativeEntries.length}.`);
  if (entries.length === 1) {
    const bundleRoot = path.dirname(entries[0]);
    return {
      root: bundleRoot,
      sourceEntryPath: path.relative(root, entries[0]).split(path.sep).join('/'),
      nestUnderNative: true,
    };
  }
  throw new Error(`Expected one remoteEntry.json below ${root}; found ${entries.length}.`);
}

async function digestFiles(root) {
  const files = (await walkFiles(root)).sort((left, right) => left.localeCompare(right));
  const hashes = {};
  for (const file of files) {
    const relative = path.relative(root, file).split(path.sep).join('/');
    hashes[relative] = crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex');
  }
  return hashes;
}

function validateBuildDependencies(buildDependencies) {
  if (buildDependencies == null) return undefined;
  if (!buildDependencies || typeof buildDependencies !== 'object' || Array.isArray(buildDependencies)) {
    throw new Error('Invalid Native build-dependency metadata.');
  }
  const designSystem = buildDependencies['@vyracare/design-system'];
  if (!designSystem || typeof designSystem !== 'object' || Array.isArray(designSystem)
    || typeof designSystem.version !== 'string' || !/^\d+\.\d+\.\d+-dev\.\d+\.\d+$/.test(designSystem.version)
    || typeof designSystem.integrity !== 'string' || !NPM_INTEGRITY_PATTERN.test(designSystem.integrity)) {
    throw new Error('Native build provenance requires an exact Design System dev version and npm integrity digest.');
  }
  if (Object.keys(buildDependencies).length !== 1) throw new Error('Unexpected Native build dependency metadata.');
  return { '@vyracare/design-system': { version: designSystem.version, integrity: designSystem.integrity } };
}

function parseDesignSystemMetadata(metadata) {
  const parsed = typeof metadata === 'string' ? JSON.parse(metadata) : metadata;
  const record = Array.isArray(parsed) && parsed.length === 1 ? parsed[0] : parsed;
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error('Invalid npm metadata for the Design System package.');
  }
  const integrity = record.dist?.integrity ?? record['dist.integrity'];
  const validated = validateBuildDependencies({
    '@vyracare/design-system': { version: record.version, integrity },
  });
  return validated['@vyracare/design-system'];
}

async function verifyPackage(packageRoot, expected) {
  const manifest = JSON.parse(await fs.readFile(path.join(packageRoot, 'artifact-provenance.json'), 'utf8'));
  if (manifest.schemaVersion !== 1 || manifest.repository !== expected.repository || manifest.commit !== expected.commit || manifest.environment !== 'dev' || manifest.buildTarget !== 'build:native:dev') {
    throw new Error(`Native provenance mismatch for ${expected.name}.`);
  }
  if (manifest.buildDependencies != null) validateBuildDependencies(manifest.buildDependencies);
  const files = await walkFiles(packageRoot);
  const actual = files
    .map((file) => path.relative(packageRoot, file).split(path.sep).join('/'))
    .filter((file) => file !== 'artifact-provenance.json')
    .sort();
  const declared = Object.keys(manifest.sha256 || {}).sort();
  if (JSON.stringify(actual) !== JSON.stringify(declared)) throw new Error(`Native file list differs from provenance for ${expected.name}.`);
  if (!actual.includes('native/remoteEntry.json')) throw new Error(`Native entry is missing for ${expected.name}.`);
  for (const file of actual) {
    const declaredDigest = manifest.sha256[file];
    if (!DIGEST_PATTERN.test(declaredDigest)) throw new Error(`Invalid digest for ${expected.name}/${file}.`);
    const actualDigest = crypto.createHash('sha256').update(await fs.readFile(path.join(packageRoot, ...file.split('/')))).digest('hex');
    if (actualDigest !== declaredDigest) throw new Error(`Digest mismatch for ${expected.name}/${file}.`);
  }
  return actual.length;
}

async function packageNativeBundles(sourceRoot, outputRoot, sourceManifest, options = {}) {
  const sourceEntries = validateSourceManifest(sourceManifest);
  const buildDependencies = validateBuildDependencies(options.buildDependencies);
  const resolvedSourceRoot = path.resolve(sourceRoot);
  const resolvedOutputRoot = path.resolve(outputRoot);
  if (resolvedSourceRoot === resolvedOutputRoot || resolvedOutputRoot.startsWith(`${resolvedSourceRoot}${path.sep}`)) {
    throw new Error('Output directory must be separate from the source checkout directory.');
  }
  await fs.rm(resolvedOutputRoot, { recursive: true, force: true });
  await fs.mkdir(resolvedOutputRoot, { recursive: true });
  await fs.writeFile(path.join(resolvedOutputRoot, 'source-heads.json'), `${JSON.stringify(sourceManifest, null, 2)}\n`, 'utf8');

  const summary = [];
  for (const [name, remote] of Object.entries(REMOTES)) {
    const source = sourceEntries.get(name);
    const output = path.join(resolvedSourceRoot, remote.repository, remote.output);
    const bundle = await findBundleRoot(output);
    const files = await walkFiles(bundle.root);
    const packageRoot = path.join(resolvedOutputRoot, name);
    await fs.mkdir(packageRoot, { recursive: true });
    for (const file of files) {
      const relative = path.relative(bundle.root, file);
      const destinationRelative = bundle.nestUnderNative ? path.join('native', relative) : relative;
      const destination = path.join(packageRoot, destinationRelative);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.copyFile(file, destination);
    }
    const manifest = {
      schemaVersion: 1,
      name,
      repository: remote.repository,
      commit: source.sourceHead.toLowerCase(),
      ref: source.ref,
      environment: 'dev',
      buildTarget: 'build:native:dev',
      ...(buildDependencies ? { buildDependencies } : {}),
      generatedAt: (options.now || (() => new Date()))().toISOString(),
      sha256: await digestFiles(packageRoot),
    };
    await fs.writeFile(path.join(packageRoot, 'artifact-provenance.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    const count = await verifyPackage(packageRoot, { name, repository: remote.repository, commit: manifest.commit });
    summary.push({
      name,
      repository: remote.repository,
      commit: manifest.commit,
      outputPath: path.relative(resolvedSourceRoot, output).split(path.sep).join('/'),
      bundleDirectory: path.relative(output, bundle.root).split(path.sep).join('/') || '.',
      remoteEntrySourcePath: bundle.sourceEntryPath,
      remoteEntryPackagedPath: bundle.nestUnderNative ? 'native/remoteEntry.json' : bundle.sourceEntryPath,
      fileCount: count,
    });
  }

  return summary;
}

async function main() {
  if (process.argv.length !== 5 && process.argv.length !== 6) {
    throw new Error('Usage: package-current-native-bundles.cjs <checked-out-remotes-root> <output-directory> <source-heads.json> [build-dependencies.json]');
  }
  const sourceManifest = JSON.parse(await fs.readFile(process.argv[4], 'utf8'));
  const buildDependencies = process.argv[5] ? JSON.parse(await fs.readFile(process.argv[5], 'utf8')) : undefined;
  const summary = await packageNativeBundles(process.argv[2], process.argv[3], sourceManifest, { buildDependencies });
  process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { packageNativeBundles, parseDesignSystemMetadata, validateBuildDependencies, validateSourceManifest, verifyPackage };
