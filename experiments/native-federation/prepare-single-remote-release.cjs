#!/usr/bin/env node
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');

const REMOTES = Object.freeze({
  dashboard: 'vyracare-app-dashboard-mfe',
  user: 'vyracare-app-user-mfe',
  profile: 'vyracare-app-profile-mfe',
  proceedings: 'vyracare-app-proceedings-mfe',
  finance: 'vyracare-app-finance-mfe',
});
const SOURCE_REFS = Object.freeze({
  dashboard: 'develop',
  user: 'develop',
  profile: 'develop',
  proceedings: 'develop',
  finance: 'main',
});
const SHA_PATTERN = /^[0-9a-f]{40}$/i;
const DIGEST_PATTERN = /^[0-9a-f]{64}$/i;
const MAX_ARCHIVE_ENTRIES = 20000;
const MAX_ARCHIVE_FILE_BYTES = 128 * 1024 * 1024;
const MAX_ARCHIVE_TOTAL_BYTES = 512 * 1024 * 1024;
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value >>> 0;
});

function isWithin(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

function crc32(contents) {
  let value = 0xffffffff;
  for (const byte of contents) value = CRC_TABLE[(value ^ byte) & 0xff] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}

function checkedRange(buffer, offset, length, description) {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || offset + length > buffer.length) {
    throw new Error(`Invalid ZIP bounds for ${description}.`);
  }
}

function zipPath(name) {
  if (typeof name !== 'string' || !name || name.includes('\\') || name.includes('\0') || name.startsWith('/') || /^[a-z]:/i.test(name)) {
    throw new Error('ZIP contains an unsafe path.');
  }
  const isDirectory = name.endsWith('/');
  const normalized = isDirectory ? name.slice(0, -1) : name;
  if (!normalized || normalized.split('/').some(segment => !segment || segment === '.' || segment === '..')) {
    throw new Error('ZIP contains a path traversal or empty path segment.');
  }
  return { path: normalized, isDirectory };
}

function readZipEntries(archive) {
  const minimumEndRecord = 22;
  const firstCandidate = Math.max(0, archive.length - minimumEndRecord - 0xffff);
  let endRecordOffset = -1;
  for (let offset = archive.length - minimumEndRecord; offset >= firstCandidate; offset -= 1) {
    if (archive.readUInt32LE(offset) === 0x06054b50) {
      const commentLength = archive.readUInt16LE(offset + 20);
      if (offset + minimumEndRecord + commentLength === archive.length) {
        endRecordOffset = offset;
        break;
      }
    }
  }
  if (endRecordOffset < 0) throw new Error('ZIP end-of-central-directory record was not found.');
  if (archive.readUInt16LE(endRecordOffset + 4) !== 0 || archive.readUInt16LE(endRecordOffset + 6) !== 0
    || archive.readUInt16LE(endRecordOffset + 8) !== archive.readUInt16LE(endRecordOffset + 10)) {
    throw new Error('Multi-disk ZIP archives are not supported.');
  }
  const entryCount = archive.readUInt16LE(endRecordOffset + 10);
  const centralSize = archive.readUInt32LE(endRecordOffset + 12);
  const centralOffset = archive.readUInt32LE(endRecordOffset + 16);
  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new Error('ZIP64 archives are not supported by this adapter.');
  }
  if (entryCount > MAX_ARCHIVE_ENTRIES) throw new Error('ZIP contains too many entries.');
  checkedRange(archive, centralOffset, centralSize, 'central directory');
  if (centralOffset + centralSize !== endRecordOffset) throw new Error('ZIP central directory offsets are inconsistent.');

  const entries = new Map();
  const seenPaths = new Set();
  const localRanges = [];
  let totalUncompressedBytes = 0;
  let offset = centralOffset;
  for (let index = 0; index < entryCount; index += 1) {
    checkedRange(archive, offset, 46, 'central directory entry');
    if (archive.readUInt32LE(offset) !== 0x02014b50) throw new Error('Invalid ZIP central directory entry.');
    const madeByPlatform = archive.readUInt16LE(offset + 4) >>> 8;
    const flags = archive.readUInt16LE(offset + 8);
    const method = archive.readUInt16LE(offset + 10);
    const expectedCrc = archive.readUInt32LE(offset + 16);
    const compressedSize = archive.readUInt32LE(offset + 20);
    const uncompressedSize = archive.readUInt32LE(offset + 24);
    const nameLength = archive.readUInt16LE(offset + 28);
    const extraLength = archive.readUInt16LE(offset + 30);
    const commentLength = archive.readUInt16LE(offset + 32);
    const diskStart = archive.readUInt16LE(offset + 34);
    const externalAttributes = archive.readUInt32LE(offset + 38);
    const localOffset = archive.readUInt32LE(offset + 42);
    const recordLength = 46 + nameLength + extraLength + commentLength;
    checkedRange(archive, offset, recordLength, 'central directory metadata');
    if (diskStart !== 0 || compressedSize === 0xffffffff || uncompressedSize === 0xffffffff || localOffset === 0xffffffff) {
      throw new Error('ZIP64 or multi-disk entry metadata is not supported.');
    }
    if ((flags & 0x41) !== 0) throw new Error('Encrypted ZIP entries are not supported.');
    const nameBytes = archive.subarray(offset + 46, offset + 46 + nameLength);
    const name = nameBytes.toString('utf8');
    if (!Buffer.from(name, 'utf8').equals(nameBytes)) throw new Error('ZIP entry name is not valid UTF-8.');
    const safe = zipPath(name);
    if (seenPaths.has(safe.path)) throw new Error(`ZIP contains a duplicate path: ${safe.path}.`);
    seenPaths.add(safe.path);

    const unixMode = externalAttributes >>> 16;
    const unixType = unixMode & 0xf000;
    if (madeByPlatform === 3 && unixType && ![0x4000, 0x8000].includes(unixType)) {
      throw new Error(`ZIP contains a non-regular filesystem entry: ${safe.path}.`);
    }
    const isDirectory = safe.isDirectory || (madeByPlatform === 3 && unixType === 0x4000) || (madeByPlatform !== 3 && (externalAttributes & 0x10) !== 0);
    if (isDirectory && (uncompressedSize !== 0 || compressedSize !== 0)) throw new Error(`ZIP directory entry contains data: ${safe.path}.`);
    if (!isDirectory && (uncompressedSize > MAX_ARCHIVE_FILE_BYTES || totalUncompressedBytes + uncompressedSize > MAX_ARCHIVE_TOTAL_BYTES)) {
      throw new Error('ZIP exceeds the supported expanded size limits.');
    }
    if (![0, 8].includes(method)) throw new Error(`ZIP compression method ${method} is not supported.`);
    checkedRange(archive, localOffset, 30, 'local file header');
    if (archive.readUInt32LE(localOffset) !== 0x04034b50) throw new Error(`Invalid ZIP local header for ${safe.path}.`);
    const localFlags = archive.readUInt16LE(localOffset + 6);
    const localMethod = archive.readUInt16LE(localOffset + 8);
    const localCrc = archive.readUInt32LE(localOffset + 14);
    const localCompressedSize = archive.readUInt32LE(localOffset + 18);
    const localUncompressedSize = archive.readUInt32LE(localOffset + 22);
    const localNameLength = archive.readUInt16LE(localOffset + 26);
    const localExtraLength = archive.readUInt16LE(localOffset + 28);
    if (localFlags !== flags || localMethod !== method || localNameLength !== nameLength) throw new Error(`ZIP header metadata differs for ${safe.path}.`);
    checkedRange(archive, localOffset + 30, localNameLength + localExtraLength + compressedSize, `file data for ${safe.path}`);
    const localName = archive.subarray(localOffset + 30, localOffset + 30 + localNameLength);
    if (!localName.equals(nameBytes)) throw new Error(`ZIP entry name differs between headers for ${safe.path}.`);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const compressed = archive.subarray(dataStart, dataStart + compressedSize);
    const dataEnd = dataStart + compressedSize;
    let localRecordEnd = dataEnd;
    if ((flags & 0x08) !== 0) {
      let descriptorStart = dataEnd;
      if (descriptorStart + 4 <= archive.length && archive.readUInt32LE(descriptorStart) === 0x08074b50) descriptorStart += 4;
      checkedRange(archive, descriptorStart, 12, `data descriptor for ${safe.path}`);
      if (archive.readUInt32LE(descriptorStart) !== expectedCrc
        || archive.readUInt32LE(descriptorStart + 4) !== compressedSize
        || archive.readUInt32LE(descriptorStart + 8) !== uncompressedSize) {
        throw new Error(`ZIP data descriptor differs for ${safe.path}.`);
      }
      localRecordEnd = descriptorStart + 12;
    } else if (localCrc !== expectedCrc || localCompressedSize !== compressedSize || localUncompressedSize !== uncompressedSize) {
      throw new Error(`ZIP local sizes differ from central directory for ${safe.path}.`);
    }
    if (localRecordEnd > centralOffset) throw new Error(`ZIP file data overlaps the central directory for ${safe.path}.`);
    let contents;
    try {
      contents = method === 0 ? Buffer.from(compressed) : zlib.inflateRawSync(compressed, { maxOutputLength: MAX_ARCHIVE_FILE_BYTES });
    } catch {
      throw new Error(`Unable to decompress ZIP entry ${safe.path}.`);
    }
    if (contents.length !== uncompressedSize || crc32(contents) !== expectedCrc) throw new Error(`ZIP integrity check failed for ${safe.path}.`);
    if (!isDirectory) {
      totalUncompressedBytes += contents.length;
      entries.set(safe.path, contents);
    }
    localRanges.push({ start: localOffset, end: localRecordEnd, name: safe.path });
    offset += recordLength;
  }
  if (offset !== centralOffset + centralSize) throw new Error('ZIP central directory size does not match its entries.');
  localRanges.sort((left, right) => left.start - right.start);
  for (let index = 1; index < localRanges.length; index += 1) {
    if (localRanges[index - 1].end > localRanges[index].start) {
      throw new Error(`ZIP local file records overlap: ${localRanges[index - 1].name} and ${localRanges[index].name}.`);
    }
  }
  return entries;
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

async function sha256File(filePath) {
  return crypto.createHash('sha256').update(await fs.readFile(filePath)).digest('hex');
}

async function readRegularJson(filePath, description) {
  const stat = await fs.lstat(filePath);
  if (!stat.isFile() || stat.isSymbolicLink()) throw new Error(`${description} must be a regular file.`);
  return JSON.parse(await fs.readFile(filePath, 'utf8'));
}

async function validateBundle(packageRoot, name, repository, commit) {
  const provenancePath = path.join(packageRoot, 'artifact-provenance.json');
  const provenance = await readRegularJson(provenancePath, `${name} provenance`);
  if (provenance.schemaVersion != null && provenance.schemaVersion !== 1) throw new Error(`Unsupported provenance schema for ${name}.`);
  if (Object.hasOwn(provenance, 'name') && provenance.name !== name) throw new Error(`Provenance remote name mismatch for ${name}.`);
  if (Object.hasOwn(provenance, 'repository') && provenance.repository !== repository) throw new Error(`Provenance repository mismatch for ${name}.`);
  if (Object.hasOwn(provenance, 'ref') && provenance.ref !== SOURCE_REFS[name]) throw new Error(`Provenance ref mismatch for ${name}.`);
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
    if (!relative || relative.includes('\\') || relative.split('/').some(segment => !segment || segment === '.' || segment === '..')) {
      throw new Error(`Dev publication plan contains an unsafe key for ${name}.`);
    }
    planned.push(relative);
  }
  planned.sort();
  if (new Set(planned).size !== planned.length || JSON.stringify(planned) !== JSON.stringify([...packageFiles].sort())) {
    throw new Error(`Dev publication plan file list differs from bundle for ${name}.`);
  }
  return plan;
}

async function prepareSingleRemoteRelease(options) {
  const acceptedOptions = new Set(['remoteName', 'expectedCommit', 'archivePath', 'expectedArchiveSha256', 'outputDirectory', 'artifactId']);
  for (const key of Object.keys(options || {})) {
    if (!acceptedOptions.has(key)) throw new Error(`Unsupported adapter input: ${key}.`);
  }
  const { remoteName, expectedCommit, archivePath, expectedArchiveSha256, outputDirectory, artifactId } = options || {};
  if (!Object.hasOwn(REMOTES, remoteName)) throw new Error(`Unsupported remote: ${remoteName}.`);
  if (!SHA_PATTERN.test(expectedCommit || '')) throw new Error('Expected source commit must be a full 40-character SHA.');
  if (!DIGEST_PATTERN.test(expectedArchiveSha256 || '')) throw new Error('Expected artifact archive digest must be a full SHA-256.');
  const commit = expectedCommit.toLowerCase();
  const resolvedArchive = path.resolve(archivePath);
  const archive = await fs.readFile(resolvedArchive);
  const archiveDigest = crypto.createHash('sha256').update(archive).digest('hex');
  if (archiveDigest !== expectedArchiveSha256.toLowerCase()) throw new Error('Downloaded artifact ZIP SHA-256 does not match the expected digest.');
  const archiveEntries = readZipEntries(archive);

  const resolvedOutput = path.resolve(outputDirectory);
  if (isWithin(resolvedOutput, resolvedArchive)) throw new Error('Output directory must not contain the artifact ZIP.');
  try {
    await fs.lstat(resolvedOutput);
    throw new Error('Output directory already exists; refusing to overwrite it.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const sourceHeadsContents = archiveEntries.get('source-heads.json');
  if (!sourceHeadsContents) throw new Error('ZIP does not contain source-heads.json.');
  const sourceHeads = JSON.parse(sourceHeadsContents.toString('utf8'));
  if (sourceHeads.schemaVersion !== 1 || !Array.isArray(sourceHeads.packages)) throw new Error('Invalid source-head manifest in aggregate ZIP.');
  const headMap = new Map(sourceHeads.packages.map(entry => [entry.name, entry]));
  if (sourceHeads.packages.length !== Object.keys(REMOTES).length || headMap.size !== Object.keys(REMOTES).length
    || Object.keys(REMOTES).some(name => !headMap.has(name))) {
    throw new Error('Aggregate source-head manifest must describe exactly five remotes.');
  }
  for (const [name, expectedRepository] of Object.entries(REMOTES)) {
    const entry = headMap.get(name);
    if (entry.repository !== expectedRepository || entry.ref !== SOURCE_REFS[name] || !SHA_PATTERN.test(entry.sourceHead || '')) {
      throw new Error(`Invalid captured source head for ${name}.`);
    }
  }
  const source = headMap.get(remoteName);
  const repository = REMOTES[remoteName];
  if (String(source.sourceHead).toLowerCase() !== commit) throw new Error(`Expected source SHA does not match the captured ${remoteName} source head.`);

  const packagePrefix = `${remoteName}/`;
  const packageEntries = [...archiveEntries.entries()].filter(([name]) => name.startsWith(packagePrefix));
  if (!packageEntries.some(([name]) => name === `${remoteName}/artifact-provenance.json`)) throw new Error(`ZIP has no bundle provenance for ${remoteName}.`);
  const planPathInZip = `publication-plans/${remoteName}.json`;
  const planContents = archiveEntries.get(planPathInZip);
  if (!planContents) throw new Error(`ZIP has no Dev publication plan for ${remoteName}.`);
  const plan = JSON.parse(planContents.toString('utf8'));

  const outputParent = path.dirname(resolvedOutput);
  await fs.mkdir(outputParent, { recursive: true });
  const stagingRoot = await fs.mkdtemp(path.join(outputParent, `.native-release-${remoteName}-`));
  try {
    const bundleOutput = path.join(stagingRoot, 'bundle');
    for (const [name, contents] of packageEntries) {
      const relative = name.slice(packagePrefix.length);
      if (!relative || relative.includes('\\') || relative.split('/').some(segment => !segment || segment === '.' || segment === '..')) {
        throw new Error(`ZIP contains an unsafe ${remoteName} package path.`);
      }
      const destination = path.join(bundleOutput, ...relative.split('/'));
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(destination, contents, { flag: 'wx' });
    }
    const packageStat = await fs.lstat(bundleOutput);
    if (!packageStat.isDirectory() || packageStat.isSymbolicLink()) throw new Error(`Bundle root for ${remoteName} must be a real directory.`);
    const { files: packageFiles, provenanceDigest } = await validateBundle(bundleOutput, remoteName, repository, commit);
    validatePublicationPlan(plan, remoteName, commit, [...packageFiles, 'artifact-provenance.json'], provenanceDigest);
    await fs.writeFile(path.join(stagingRoot, 'source-heads.json'), sourceHeadsContents);
    await fs.writeFile(path.join(stagingRoot, 'publication-plan.json'), `${JSON.stringify(plan, null, 2)}\n`, 'utf8');
    const receipt = {
      schemaVersion: 1,
      artifactId: artifactId || null,
      remote: remoteName,
      repository,
      commit,
      environment: 'dev',
      sourceRef: source.ref,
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
  if (process.argv.length !== 8) {
    throw new Error('Usage: prepare-single-remote-release.cjs <remote> <expected-source-sha> <artifact.zip> <expected-zip-sha256> <output-directory> <artifact-id>');
  }
  const [, , remoteName, expectedCommit, archivePath, expectedArchiveSha256, outputDirectory, artifactId] = process.argv;
  const receipt = await prepareSingleRemoteRelease({ remoteName, expectedCommit, archivePath, expectedArchiveSha256, outputDirectory, artifactId });
  process.stdout.write(`${JSON.stringify(receipt, null, 2)}\n`);
}

if (require.main === module) {
  main().catch(error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { prepareSingleRemoteRelease, readZipEntries, validatePublicationPlan };
