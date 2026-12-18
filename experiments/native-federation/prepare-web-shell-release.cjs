'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const isRelativeAsset = (name) => /^[A-Za-z0-9._/-]+$/.test(name) &&
  name.split('/').every(part => part && part !== '.' && part !== '..');

function readAssets(root, prefix = '') {
  const assets = new Map();
  for (const entry of fs.readdirSync(path.join(root, prefix), { withFileTypes: true })) {
    const relative = prefix + entry.name;
    if (!isRelativeAsset(relative)) throw new Error('Unsupported asset path: ' + relative);
    if (entry.isDirectory()) {
      for (const [name, bytes] of readAssets(root, relative + '/')) assets.set(name, bytes);
    } else {
      if (!entry.isFile()) throw new Error('Expected a regular asset: ' + relative);
      assets.set(relative, fs.readFileSync(path.join(root, relative)));
    }
  }
  return assets;
}

function hostedIndex(html, assets, prefix) {
  let scriptFound = false;
  const htmlWithVersionedAssets = html.replace(/<(link|script)\b[^>]*>/gi, (element, tag) => {
    const attribute = tag.toLowerCase() === 'script' ? 'src' : 'href';
    const value = new RegExp('\\b' + attribute + '=("[^"]*"|\'[^\']*\')', 'i');
    return element.replace(value, (assignment, quoted) => {
      const reference = quoted.slice(1, -1);
      if (reference.startsWith('https://')) return assignment;
      const relative = reference.replace(/^\.\//, '');
      if (!isRelativeAsset(relative) || !assets.has(relative)) {
        throw new Error('Missing or unsupported dependency in index.html: ' + reference);
      }
      if (tag.toLowerCase() === 'script' && /^main-[a-z0-9]+\.js$/i.test(relative)) scriptFound = true;
      return attribute + '=' + quoted[0] + '/' + prefix + '/' + relative + quoted[0];
    });
  });
  if (!scriptFound) throw new Error('Missing the Native shell main script in index.html');
  return htmlWithVersionedAssets;
}

function prepareRelease(browserDir, outputDir, sourceSha, environment = 'dev') {
  if (!['dev', 'hml', 'production'].includes(environment)) throw new Error('Expected Dev, HML or production shell release');
  if (!/^[a-f0-9]{40}$/.test(sourceSha || '')) throw new Error('A full source commit is required');
  const assets = readAssets(browserDir);
  const index = assets.get('index.html')?.toString('utf8');
  const manifestSource = assets.get('remoteEntry.json')?.toString('utf8');
  if (!index || !manifestSource) throw new Error('Missing shell index or Native Federation manifest');
  const manifest = JSON.parse(manifestSource);
  if (manifest.name !== 'vyracare-app-shell' || !Array.isArray(manifest.shared) || manifest.shared.length === 0) {
    throw new Error('Expected the VyraCare Native shell manifest');
  }
  for (const shared of manifest.shared) {
    const entries = Object.values(shared.entries ?? {});
    if (entries.length === 0 || entries.some(entry => !assets.has(entry))) {
      throw new Error('Missing shared Native Federation asset for ' + shared.packageName);
    }
  }

  assets.delete('index.html');
  const files = [...assets.keys()].sort().map(relative => ({
    relative,
    sha256: digest(assets.get(relative))
  }));
  const packageSha256 = digest(JSON.stringify({ indexSha256: digest(index), files }));
  const prefix = 'shell-releases/' + environment + '/' + sourceSha + '/' + packageSha256;
  const indexHtml = hostedIndex(index, assets, prefix);
  const releaseIndex = prefix + '/index.html';
  const plan = {
    environment,
    sourceSha,
    packageSha256,
    releaseIndex,
    currentIndex: 'index.html',
    indexSha256: digest(indexHtml),
    files: files.map(file => ({ ...file, key: prefix + '/' + file.relative }))
  };

  fs.mkdirSync(outputDir);
  for (const file of plan.files) {
    const destination = path.join(outputDir, file.key);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.writeFileSync(destination, assets.get(file.relative));
  }
  fs.writeFileSync(path.join(outputDir, releaseIndex), indexHtml);
  fs.writeFileSync(path.join(outputDir, 'release-plan.json'), JSON.stringify(plan, null, 2) + '\n');
  return plan;
}

if (require.main === module) {
  try {
    const [browserDir, outputDir, sourceSha, environment] = process.argv.slice(2);
    const plan = prepareRelease(browserDir, outputDir, sourceSha, environment);
    console.log('Prepared ' + plan.files.length + ' immutable shell assets plus the release index');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
module.exports = { prepareRelease };
