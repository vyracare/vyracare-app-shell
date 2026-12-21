'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { packageNativeShellRelease } = require('./package-native-shell-release.cjs');

function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'native-shell-package-'));
  const input = path.join(root, 'browser');
  const artifact = path.join(root, 'artifact');
  fs.mkdirSync(input);
  fs.writeFileSync(path.join(input, 'main-AB12cd.js'), 'console.log("shell");');
  fs.writeFileSync(path.join(input, 'styles-xy78.css'), 'body { color: #123; }');
  fs.writeFileSync(path.join(input, 'shared-Qw90.js'), 'export const shared = true;');
  fs.writeFileSync(path.join(input, 'index.html'), '<html><head><link rel="modulepreload" href="@angular/core"><link rel="stylesheet" href="styles-xy78.css"></head><body><script src="main-AB12cd.js" type="module"></script></body></html>');
  fs.writeFileSync(path.join(input, 'importmap.json'), JSON.stringify({ imports: { '@angular/core': 'shared-Qw90.js' } }));
  fs.writeFileSync(path.join(input, 'remoteEntry.json'), JSON.stringify({
    name: 'vyracare-app-shell',
    shared: [{ entries: { '@angular/core': 'shared-Qw90.js' } }]
  }));
  return { root, input, artifact };
}

test('packages an immutable dev artifact matching the release dispatcher contract', t => {
  const { root, input, artifact } = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sourceSha = 'a'.repeat(40);
  const plan = packageNativeShellRelease(input, artifact, sourceSha);
  const prefix = `shell-releases/dev/${sourceSha}/${plan.packageSha256}/`;
  assert.equal(plan.currentIndex, 'index.html');
  assert.equal(plan.releaseIndex, `${prefix}index.html`);
  assert.equal(plan.files.some(file => file.key === `${prefix}remoteEntry.json`), true);
  assert.equal(plan.files.some(file => file.key === `${prefix}main-AB12cd.js`), true);
  const html = fs.readFileSync(path.join(artifact, ...plan.releaseIndex.split('/')), 'utf8');
  assert.match(html, new RegExp(`/${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}main-AB12cd\\.js`));
  assert.match(html, new RegExp(`href="/${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}shared-Qw90\\.js"`));
  assert.equal(fs.existsSync(path.join(artifact, 'release-plan.json')), true);
});

test('packages an immutable HML artifact under the HML release namespace', t => {
  const { root, input, artifact } = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sourceSha = 'd'.repeat(40);
  const plan = packageNativeShellRelease(input, artifact, sourceSha, 'hml');
  const prefix = `shell-releases/hml/${sourceSha}/${plan.packageSha256}/`;
  assert.equal(plan.environment, 'hml');
  assert.equal(plan.currentIndex, 'index.html');
  assert.equal(plan.releaseIndex, `${prefix}index.html`);
  assert.equal(plan.files.some(file => file.key === `${prefix}remoteEntry.json`), true);
  assert.equal(plan.files.some(file => file.key === `${prefix}main-AB12cd.js`), true);
});

test('packages an immutable production artifact under the production release namespace', t => {
  const { root, input, artifact } = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const sourceSha = 'e'.repeat(40);
  const plan = packageNativeShellRelease(input, artifact, sourceSha, 'production');
  const prefix = `shell-releases/production/${sourceSha}/${plan.packageSha256}/`;
  assert.equal(plan.environment, 'production');
  assert.equal(plan.currentIndex, 'index.html');
  assert.equal(plan.releaseIndex, `${prefix}index.html`);
  assert.equal(plan.files.some(file => file.key === `${prefix}remoteEntry.json`), true);
  assert.equal(plan.files.some(file => file.key === `${prefix}main-AB12cd.js`), true);
});

test('rejects a source SHA that is not immutable and complete', t => {
  const { root, input, artifact } = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  assert.throws(() => packageNativeShellRelease(input, artifact, 'abc'), /full lowercase Git SHA/);
});

test('rejects a manifest that references an asset missing from the build', t => {
  const { root, input, artifact } = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(input, 'remoteEntry.json'), JSON.stringify({
    name: 'vyracare-app-shell',
    shared: [{ entries: { '@angular/core': 'missing.js' } }]
  }));
  assert.throws(() => packageNativeShellRelease(input, artifact, 'b'.repeat(40)), /missing from the build output/);
});

test('rejects build outputs that the CDN release contract cannot serve', t => {
  const { root, input, artifact } = fixture();
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.writeFileSync(path.join(input, 'source.map'), '{}');
  assert.throws(() => packageNativeShellRelease(input, artifact, 'c'.repeat(40)), /Unsupported release asset type/);
});
