const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const { createStaticHandler, mapRequestPath, releasePrefix } = require('./serve.cjs');

test('maps versioned native URLs to the native directory inside the bundle root', () => {
  assert.equal(
    mapRequestPath(`${releasePrefix}remoteEntry.json`, { isRemote: true }),
    '/native/remoteEntry.json',
  );
  assert.equal(
    mapRequestPath(`${releasePrefix}remoteEntry.js`, { isRemote: true }),
    '/native/remoteEntry.js',
  );
  assert.equal(mapRequestPath('/dashboard', { isRemote: false }), '/dashboard');
});

for (const [layout, directory] of [['package root', 'native'], ['native directory', '']]) {
  test(`serves the versioned native entry and relative module from a ${layout}`, async (t) => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'native-remote-serve-'));
    t.after(() => fs.rm(root, { recursive: true, force: true }));
    const entryDirectory = path.join(root, directory);
    if (directory) await fs.mkdir(entryDirectory);
    await fs.writeFile(path.join(entryDirectory, 'remoteEntry.json'), '{"entry":"remoteEntry.js"}', 'utf8');
    await fs.writeFile(path.join(entryDirectory, 'remoteEntry.js'), 'export const remote = true;', 'utf8');

    const server = http.createServer(createStaticHandler(root, { isRemote: true }));
    t.after(() => new Promise(resolve => server.close(resolve)));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = `http://127.0.0.1:${server.address().port}`;

    const entry = await fetch(`${base}${releasePrefix}remoteEntry.json`);
    assert.equal(entry.status, 200);
    assert.equal(await entry.text(), '{"entry":"remoteEntry.js"}');

    const module = await fetch(`${base}${releasePrefix}remoteEntry.js`);
    assert.equal(module.status, 200);
    assert.equal(await module.text(), 'export const remote = true;');
  });
}

test('still serves the current pointer without caching it', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'native-remote-pointer-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const server = http.createServer(createStaticHandler(root, { isRemote: true }));
  t.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

  const response = await fetch(`http://127.0.0.1:${server.address().port}/pointers/dev/current.json`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    nativeEntry: `http://localhost:${server.address().port}${releasePrefix}remoteEntry.json`,
  });
});

test('serves Webpack remoteEntry.js from the flat root of a dual package', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'webpack-remote-serve-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, 'remoteEntry.js'), 'var dashboard = true;', 'utf8');
  await fs.writeFile(path.join(root, 'main.abc123.js'), 'window.remoteChunkLoaded = true;', 'utf8');

  const server = http.createServer(createStaticHandler(root));
  t.after(() => new Promise(resolve => server.close(resolve)));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  const entry = await fetch(`${base}/remoteEntry.js`);
  assert.equal(entry.status, 200);
  assert.match(entry.headers.get('content-type'), /javascript/);
  assert.equal(entry.headers.get('access-control-allow-origin'), '*');
  assert.equal(await entry.text(), 'var dashboard = true;');

  const chunk = await fetch(`${base}/main.abc123.js`);
  assert.equal(chunk.status, 200);
  assert.equal(await chunk.text(), 'window.remoteChunkLoaded = true;');
});
