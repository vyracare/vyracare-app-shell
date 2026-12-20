'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const CONTENT_TYPES = new Set([
  '.js', '.mjs', '.css', '.json', '.html', '.woff', '.woff2', '.webp', '.ico', '.svg', '.png'
]);
const SOURCE_SHA = /^[a-f0-9]{40}$/;
const HASH = /^[a-f0-9]{64}$/;

function digest(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function safeRelativePath(value) {
  return typeof value === 'string' && /^[A-Za-z0-9._/-]+$/.test(value) &&
    value.split('/').every(part => part && part !== '.' && part !== '..');
}

function inventory(directory, prefix = '') {
  return fs.readdirSync(path.join(directory, prefix), { withFileTypes: true }).flatMap(entry => {
    const relative = prefix + entry.name;
    if (!safeRelativePath(relative)) throw new Error(`Unsupported build path: ${relative}`);
    if (entry.isDirectory()) return inventory(directory, `${relative}/`);
    if (!entry.isFile()) throw new Error(`Build output must contain regular files only: ${relative}`);
    if (!CONTENT_TYPES.has(path.extname(relative).toLowerCase())) {
      throw new Error(`Unsupported release asset type: ${relative}`);
    }
    return [relative];
  });
}

function localAssetReferences(html, importMapImports = {}) {
  const references = [];
  for (const tag of html.matchAll(/<(script|link)\s[^>]*>/gi)) {
    const attribute = tag[1].toLowerCase() === 'script' ? 'src' : 'href';
    const value = tag[0].match(new RegExp(`\\b${attribute}\\s*=\\s*(["'])(.*?)\\1`, 'i'))?.[2];
    if (!value || /^(?:https?:|data:|mailto:|\/\/|#)/i.test(value)) continue;
    const mapped = importMapImports[value];
    if (typeof mapped === 'string') {
      const clean = mapped.replace(/^\.\//, '').replace(/^\//, '');
      if (!safeRelativePath(clean)) throw new Error(`Unsupported import-map asset: ${mapped}`);
      references.push({ value, clean });
      continue;
    }
    const clean = value.replace(/^\.\//, '').replace(/^\//, '');
    if (!safeRelativePath(clean)) throw new Error(`Unsupported local index reference: ${value}`);
    references.push({ value, clean });
  }
  return references;
}

function packageNativeShellRelease(inputDirectory, artifactDirectory, sourceSha, environment = 'dev') {
  if (!['dev', 'hml', 'production'].includes(environment)) {
    throw new Error('This workflow only packages dev, hml, or production environments');
  }
  if (!SOURCE_SHA.test(sourceSha)) throw new Error('Source SHA must be a full lowercase Git SHA');
  const input = path.resolve(inputDirectory);
  const output = path.resolve(artifactDirectory);
  if (!fs.statSync(input).isDirectory()) throw new Error('Native build output must be a directory');
  if (fs.existsSync(output) && fs.readdirSync(output).length) {
    throw new Error('Artifact output directory must be empty');
  }

  const relativeFiles = inventory(input).sort();
  if (!relativeFiles.includes('index.html') || !relativeFiles.includes('remoteEntry.json')) {
    throw new Error('Native output must include index.html and remoteEntry.json');
  }
  if (!relativeFiles.some(file => /^main-[A-Za-z0-9]+\.js$/.test(file))) {
    throw new Error('Native output is missing its main JavaScript entry');
  }
  const fileSet = new Set(relativeFiles);
  const manifest = JSON.parse(fs.readFileSync(path.join(input, 'remoteEntry.json'), 'utf8'));
  if (manifest?.name !== 'vyracare-app-shell' || !Array.isArray(manifest.shared) || !manifest.shared.length) {
    throw new Error('Native output has an invalid shell host manifest');
  }
  for (const shared of manifest.shared) {
    if (!shared.entries || !Object.keys(shared.entries).length ||
        Object.values(shared.entries).some(file => !safeRelativePath(file) || !fileSet.has(file))) {
      throw new Error('Native manifest refers to a shared asset missing from the build output');
    }
  }

  const originals = new Map(relativeFiles.map(file => [file, fs.readFileSync(path.join(input, file))]));
  const importMap = relativeFiles.includes('importmap.json')
    ? JSON.parse(originals.get('importmap.json').toString('utf8'))
    : { imports: {} };
  if (!importMap.imports || typeof importMap.imports !== 'object' || Array.isArray(importMap.imports)) {
    throw new Error('Native output is missing a valid import map');
  }
  const packageHash = createHash('sha256');
  for (const file of relativeFiles) {
    packageHash.update(file).update('\0').update(digest(originals.get(file))).update('\0');
  }
  const packageSha256 = packageHash.digest('hex');
  if (!HASH.test(packageSha256)) throw new Error('Could not compute release package hash');
  const prefix = `shell-releases/${environment}/${sourceSha}/${packageSha256}/`;
  const indexHtml = originals.get('index.html').toString('utf8');
  const references = localAssetReferences(indexHtml, importMap.imports);
  if (references.some(({ clean }) => !fileSet.has(clean))) {
    throw new Error('Native index refers to an asset missing from the build output');
  }
  const uniqueReferences = new Map(references.map(({ value, clean }) => [value, clean]));
  const versionedIndex = indexHtml.replace(/<(script|link)\s[^>]*>/gi, tag => {
    const attribute = tag.match(/^<script\s/i) ? 'src' : 'href';
    const match = tag.match(new RegExp(`\\b${attribute}\\s*=\\s*(["'])(.*?)\\1`, 'i'));
    const clean = match ? uniqueReferences.get(match[2]) : undefined;
    return clean ? tag.replace(match[0], `${attribute}=${match[1]}/${prefix}${clean}${match[1]}`) : tag;
  });
  const versionedReferences = localAssetReferences(versionedIndex, importMap.imports);
  if (!versionedReferences.every(({ clean }) => clean.startsWith(prefix) && fileSet.has(clean.slice(prefix.length)))) {
    throw new Error('Versioned index references escaped the immutable release prefix');
  }

  fs.mkdirSync(output, { recursive: true });
  const files = [];
  for (const relative of relativeFiles) {
    if (relative === 'index.html') continue;
    const key = prefix + relative;
    const destination = path.join(output, ...key.split('/'));
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, originals.get(relative));
    files.push({ key, relative, sha256: digest(originals.get(relative)) });
  }
  const releaseIndex = prefix + 'index.html';
  const indexBytes = Buffer.from(versionedIndex);
  const indexPath = path.join(output, ...releaseIndex.split('/'));
  fs.mkdirSync(path.dirname(indexPath), { recursive: true });
  fs.writeFileSync(indexPath, indexBytes);
  const plan = {
    environment,
    sourceSha,
    packageSha256,
    currentIndex: 'index.html',
    releaseIndex,
    indexSha256: digest(indexBytes),
    files
  };
  fs.writeFileSync(path.join(output, 'release-plan.json'), `${JSON.stringify(plan, null, 2)}\n`);
  return plan;
}

if (require.main === module) {
  const [input, output, sourceSha, environment = 'dev'] = process.argv.slice(2);
  if (!input || !output || !sourceSha) {
    throw new Error('Usage: node scripts/package-native-shell-release.cjs <native-browser-dir> <artifact-dir> <source-sha> [dev|hml]');
  }
  const plan = packageNativeShellRelease(input, output, sourceSha, environment);
  console.log(JSON.stringify({ releaseIndex: plan.releaseIndex, files: plan.files.length, packageSha256: plan.packageSha256 }));
}

module.exports = { packageNativeShellRelease };
