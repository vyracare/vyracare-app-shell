#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const REMOTES = Object.freeze({
  dashboard: 'vyracare-app-dashboard-mfe',
  user: 'vyracare-app-user-mfe',
  profile: 'vyracare-app-profile-mfe',
  proceedings: 'vyracare-app-proceedings-mfe',
  finance: 'vyracare-app-finance-mfe',
});
const SHA_PATTERN = /^[0-9a-f]{40}$/i;
const DIGEST_PATTERN = /^[0-9a-f]{64}$/i;

function isWithin(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

async function listFiles(root) {
  const files = [];
  async function visit(directory) {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(directory, entry.name);
      if (entry.isSymbolicLink()) throw new Error(`Symbolic links are not allowed in a release package: ${full}`);
      if (entry.isDirectory()) await visit(full);
      else if (entry.isFile()) files.push(full);
      else throw new Error(`Unsupported filesystem entry in release package: ${full}`);
    }
  }
  await visit(root);
  return files;
}

function safeRelativePath(value) {
  if (typeof value !== 'string' || !value || value.includes('\\') || path.posix.isAbsolute(value)) return false;
  const segments = value.split('/');
  return segments.every(segment => segment && segment !== '.' && segment !== '..');
}

async function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const contents = await fs.readFile(filePath);
  hash.update(contents);
  return hash.digest('hex');
}

async function readRegularJson(filePath, description) {
  const stat = await fs.lstat(filePath);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`${description} must be a regular file.`);
  return JSON.parse(await fs.readFile(filePath, 'utf8'));
}

async function validateBundle(packageRoot, name, repository, commit) {
  const provenancePath = path.join(packageRoot, 'artifact-provenance.json');
  const provenance = JSON.parse(await fs.readFile(provenancePath, 'utf8'));
  if (provenance.schemaVersion != null && provenance.schemaVersion !== 1) throw new Error(`Unsupported provenance schema for ${name}.`);
  if (Object.hasOwn(provenance, 'name') && provenance.name !== name) throw new Error(`Provenance remote name mismatch for ${name}.`);
  if (Object.hasOwn(provenance, 'repository') && provenance.repository !== repository) throw new Error(`Provenance repository mismatch for ${name}.`);
  if (Object.hasOwn(provenance, 'ref') && provenance.ref !== 'develop') throw new Error(`Provenance ref mismatch for ${name}.`);
  if (Object.hasOwn(provenance, 'buildTarget') && provenance.buildTarget !== 'build:native:dev') throw new Error(`Provenance build target mismatch for ${name}.`);
  if (String(provenance.commit || '').toLowerCase() !== commit) throw new Error(`Bundle commit mismatch for ${name}.`);
  if (provenance.environment !== 'dev' || !provenance.sha256 || typeof provenance.sha256 !== 'object' || Array.isArray(provenance.sha256)) {
    throw new Error(`Bundle provenance is incomplete for ${name}.`);
  }

  const files = (await listFiles(packageRoot))
    .map(file => path.relative(packageRoot, file).split(path.sep).join('/'))
    .filter(file => file !== 'artifact-provenance.json')
    .sort();
  const declaredFiles = Object.keys(provenance.sha256).sort();
  if (JSON.stringify(files) !== JSON.stringify(declaredFiles)) throw new Error(`Bundle file list differs from provenance for ${name}.`);
  if (!files.includes('native/remoteEntry.json')) throw new Error(`Native remoteEntry.json is missing for ${name}.`);
  for (const relative of files) {
    const digest = provenance.sha256[relative];
    if (!DIGEST_PATTERN.test(digest)) throw new Error(`Invalid file digest for ${name}/${relative}.`);
    const actual = await sha256File(path.join(packageRoot, ...relative.split('/')));
    if (actual !== digest.toLowerCase()) throw new Error(`File digest mismatch for ${name}/${relative}.`);
  }
  return { files, provenanceDigest: await sha256File(provenancePath) };
}

function validatePublicationPlan(plan, name, commit, packageFiles, provenanceDigest) {
  if (!plan || plan.environment !== 'dev' || String(plan.commit || '').toLowerCase() !== commit
    || !DIGEST_PATTERN.test(plan.artifactDigest || '') || plan.artifactDigest.toLowerCase() !== provenanceDigest) {
    throw new Error(`Dev publication plan metadata does not match ${name}.`);
  }
  const expectedPrefix = `releases/dev/${commit}/${plan.artifactDigest.toLowerCase()}`;
  if (plan.prefix !== expectedPrefix) throw new Error(`Dev publication plan prefix does not match ${name}.`);
  let nativeEntry;
  let legacyEntry;
  try {
    nativeEntry = new URL(plan.nativeEntry);
    legacyEntry = new URL(plan.legacyEntry);
  } catch {
    throw new Error(`Dev publication plan entries are invalid for ${name}.`);
  }
  if (nativeEntry.protocol !== 'https:' || legacyEntry.protocol !== 'https:' || nativeEntry.origin !== legacyEntry.origin
    || nativeEntry.pathname !== `/${expectedPrefix}/native/remoteEntry.json`
    || legacyEntry.pathname !== `/${expectedPrefix}/remoteEntry.js`) {
    throw new Error(`Dev publication plan entry paths do not match ${name}.`);
  }
  if (!Array.isArray(plan.files)) throw new Error(`Dev publication plan has no file list for ${name}.`);
  const planned = [];
  for (const entry of plan.files) {
    if (!entry || typeof entry.key !== 'string' || !entry.key.startsWith(`${expectedPrefix}/`)) {
      throw new Error(`Dev publication plan contains an unexpected key for ${name}.`);
    }
    const relative = entry.key.slice(expectedPrefix.length + 1);
    if (!safeRelativePath(relative)) throw new Error(`Dev publication plan contains an unsafe key for ${name}.`);
    planned.push(relative);
  }
  planned.sort();
  if (new Set(planned).size !== planned.length || JSON.stringify(planned) !== JSON.stringify([...packageFiles].sort())) {
    throw new Error(`Dev publication plan file list differs from bundle for ${name}.`);
  }
  return plan;
}

async function prepareSingleRemoteRelease({ artifactRoot, remoteName, expectedCommit, archivePath, expectedArchiveSha256, outputDirectory, artifactId }) {
  if (!Object.hasOwn(REMOTES, remoteName)) throw new Error(`Unsupported remote: ${remoteName}.`);
  if (!SHA_PATTERN.test(expectedCommit || '')) throw new Error('Expected develop commit must be a full 40-character SHA.');
  if (!DIGEST_PATTERN.test(expectedArchiveSha256 || '')) throw new Error('Expected artifact archive digest must be a full SHA-256.');
  const commit = expectedCommit.toLowerCase();
  const resolvedArchive = path.resolve(archivePath);
  const archiveDigest = await sha256File(resolvedArchive);
  if (archiveDigest !== expectedArchiveSha256.toLowerCase()) throw new Error('Downloaded artifact ZIP SHA-256 does not match the expected digest.');

  const resolvedRoot = path.resolve(artifactRoot);
  const resolvedOutput = path.resolve(outputDirectory);
  const rootStat = await fs.lstat(resolvedRoot);
  if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new Error('Aggregate artifact root must be a real directory.');
  if (isWithin(resolvedRoot, resolvedOutput) || isWithin(resolvedOutput, resolvedArchive)) {
    throw new Error('Output directory must be outside the extracted artifact and ZIP.');
  }
  try {
    await fs.lstat(resolvedOutput);
    throw new Error('Output directory already exists; refusing to overwrite it.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const sourceHeads = await readRegularJson(path.join(resolvedRoot, 'source-heads.json'), 'Source-head manifest');
  if (sourceHeads.schemaVersion !== 1 || !Array.isArray(sourceHeads.packages)) throw new Error('Invalid source-head manifest in aggregate artifact.');
  const headMap = new Map(sourceHeads.packages.map(entry => [entry.name, entry]));
  if (sourceHeads.packages.length !== Object.keys(REMOTES).length || headMap.size !== Object.keys(REMOTES).length
    || Object.keys(REMOTES).some(name => !headMap.has(name))) {
    throw new Error('Aggregate source-head manifest must describe exactly five remotes.');
  }
  for (const [name, expectedRepository] of Object.entries(REMOTES)) {
    const entry = headMap.get(name);
    if (entry.repository !== expectedRepository || entry.ref !== 'develop' || !SHA_PATTERN.test(entry.developHead || '')) {
      throw new Error(`Invalid captured develop source head for ${name}.`);
    }
  }
  const source = headMap.get(remoteName);
  const repository = REMOTES[remoteName];
  if (source.repository !== repository || source.ref !== 'develop' || String(source.developHead || '').toLowerCase() !== commit) {
    throw new Error(`Expected develop SHA does not match the captured ${remoteName} source head.`);
  }

  const packageRoot = path.join(resolvedRoot, remoteName);
  const packageStat = await fs.lstat(packageRoot);
  if (!packageStat.isDirectory() || packageStat.isSymbolicLink()) throw new Error(`Bundle root for ${remoteName} must be a real directory.`);
  const { files: packageFiles, provenanceDigest } = await validateBundle(packageRoot, remoteName, repository, commit);
  const planPath = path.join(resolvedRoot, 'publication-plans', `${remoteName}.json`);
  const plan = validatePublicationPlan(await readRegularJson(planPath, 'Dev publication plan'), remoteName, commit, [...packageFiles, 'artifact-provenance.json'], provenanceDigest);

  const outputParent = path.dirname(resolvedOutput);
  await fs.mkdir(outputParent, { recursive: true });
  const stagingRoot = await fs.mkdtemp(path.join(outputParent, `.native-release-${remoteName}-`));
  try {
    const bundleOutput = path.join(stagingRoot, 'bundle');
    await fs.cp(packageRoot, bundleOutput, { recursive: true, errorOnExist: true, force: false });
    await fs.copyFile(path.join(resolvedRoot, 'source-heads.json'), path.join(stagingRoot, 'source-heads.json'));
    await fs.writeFile(path.join(stagingRoot, 'publication-plan.json'), `${JSON.stringify(plan, null, 2)}\n`, 'utf8');
    const receipt = {
      schemaVersion: 1,
      artifactId: artifactId || null,
      remote: remoteName,
      repository,
      commit,
      environment: 'dev',
      sourceRef: 'develop',
      archiveSha256: archiveDigest,
      planPrefix: plan.prefix,
      planArtifactDigest: plan.artifactDigest,
      fileCount: plan.files.length,
      hashVerifiedFileCount: packageFiles.length,
    };
    await fs.writeFile(path.join(stagingRoot, 'selection.json'), `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
    await fs.rename(stagingRoot, resolvedOutput);
    return receipt;
  } catch (error) {
    await fs.rm(stagingRoot, { recursive: true, force: true });
    throw error;
  }
}

async function main() {
  if (process.argv.length !== 9) {
    throw new Error('Usage: prepare-single-remote-release.cjs <aggregate-root> <remote> <expected-develop-sha> <artifact.zip> <expected-zip-sha256> <output-directory> <artifact-id>');
  }
  const [, , artifactRoot, remoteName, expectedCommit, archivePath, expectedArchiveSha256, outputDirectory, artifactId] = process.argv;
  const receipt = await prepareSingleRemoteRelease({ artifactRoot, remoteName, expectedCommit, archivePath, expectedArchiveSha256, outputDirectory, artifactId });
  process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
}

if (require.main === module) {
  main().catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { prepareSingleRemoteRelease, validatePublicationPlan };
