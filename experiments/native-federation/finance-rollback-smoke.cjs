'use strict';
// Local-only rollback experiment; the source directories and JWT are synthetic inputs.
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const roots = [process.env.NF_SHELL_BROWSER, process.env.NF_DASHBOARD_BROWSER,
  process.env.NF_FINANCE_OLD_BROWSER, process.env.NF_FINANCE_NEW_BROWSER];
if (roots.some(root => !root || !fs.existsSync(root))) throw Error('Four existing browser directories are required');
const [shell, dashboard, old, next] = roots.map(root => path.resolve(root));
for (const root of [dashboard, old, next]) if (!fs.existsSync(path.join(root, 'remoteEntry.json'))) throw Error('Missing native remote entry');
const prefix = (a, b) => `/releases/dev/${a.repeat(40)}/${b.repeat(64)}/native/`;
const dashboardPrefix = prefix('a', 'b'), oldPrefix = prefix('c', 'd'), nextPrefix = prefix('e', 'f');
const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
function serve(root, pathname, res, fallback = false) {
  const file = path.resolve(root, `.${pathname}`);
  if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
  let selected = file;
  if ((!fs.existsSync(selected) || fs.statSync(selected).isDirectory()) && fallback && !path.extname(pathname)) selected = path.join(root, 'index.html');
  if (!fs.existsSync(selected) || !fs.statSync(selected).isFile()) return res.writeHead(404).end();
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Content-Type', types[path.extname(selected)] || 'application/octet-stream');
  fs.createReadStream(selected).pipe(res);
}
function listen(port, handler) { return new Promise((resolve, reject) => { const server = http.createServer(handler); server.on('error', reject); server.listen(port, '127.0.0.1', () => resolve(server)); }); }
(async () => {
  const servers = []; let browser, selected = oldPrefix;
  try {
    servers.push(await listen(4300, (req, res) => serve(shell, new URL(req.url, 'http://localhost').pathname, res, true)));
    servers.push(await listen(4301, (req, res) => {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/pointers/dev/current.json') { res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify({ nativeEntry: `http://localhost:4301${dashboardPrefix}remoteEntry.json` })); }
      if (url.pathname.startsWith(dashboardPrefix)) return serve(dashboard, `/${url.pathname.slice(dashboardPrefix.length)}`, res);
      return res.writeHead(404).end();
    }));
    servers.push(await listen(4305, (req, res) => {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/pointers/dev/current.json') { res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); return res.end(JSON.stringify({ nativeEntry: `http://localhost:4305${selected}remoteEntry.json` })); }
      for (const [prefixValue, root] of [[oldPrefix, old], [nextPrefix, next]]) if (url.pathname.startsWith(prefixValue)) return serve(root, `/${url.pathname.slice(prefixValue.length)}`, res);
      return res.writeHead(404).end();
    }));
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
    const claims = { exp: Math.floor(Date.now() / 1000) + 3600, tenant_id: 'synthetic', membership_id: 'synthetic', tenant_role: 'Owner' };
    const token = `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.test`;
    await context.addInitScript(value => localStorage.setItem('jwtToken', value), token);
    await context.route('**/*', route => {
      const req = route.request(), url = new URL(req.url());
      if (['localhost', '127.0.0.1'].includes(url.hostname) && ['4300', '4301', '4305'].includes(url.port)) return route.continue();
      if (req.method() === 'GET' && (url.hostname.endsWith('.execute-api.us-east-1.amazonaws.com') || (['localhost', '127.0.0.1'].includes(url.hostname) && /^5\d{3}$/.test(url.port)))) return route.fulfill({ status: 200, contentType: 'application/json', body: url.pathname.endsWith('/summary') ? '{}' : '[]' });
      return route.abort();
    });
    async function open(expected, stage) {
      const page = await context.newPage(), requests = [], errors = [];
      page.on('request', request => requests.push(request.url()));
      page.on('pageerror', error => errors.push(error.message));
      await page.goto('http://127.0.0.1:4300/financeiro');
      await page.getByRole('heading', { name: 'Visao financeira' }).waitFor({ timeout: 30000 });
      assert.ok(requests.includes(`http://localhost:4305${expected}remoteEntry.json`), `${stage} did not load expected release`);
      assert.deepEqual(errors, []);
      console.log(`PASS finance ${stage}`);
      return { page, requests, errors };
    }
    const first = await open(oldPrefix, 'old');
    selected = nextPrefix; const second = await open(nextPrefix, 'new');
    await first.page.evaluate(() => { history.pushState({}, '', '/dashboard'); dispatchEvent(new PopStateEvent('popstate')); });
    await first.page.getByText(/Visao geral da clinica/i).first().waitFor({ timeout: 30000 });
    await first.page.evaluate(() => { history.pushState({}, '', '/financeiro'); dispatchEvent(new PopStateEvent('popstate')); });
    await first.page.getByRole('heading', { name: 'Visao financeira' }).waitFor({ timeout: 30000 });
    assert.ok(!first.requests.includes(`http://localhost:4305${nextPrefix}remoteEntry.json`), 'previous page unexpectedly loaded new release');
    assert.deepEqual(first.errors, []);
    selected = oldPrefix; const rollback = await open(oldPrefix, 'rollback');
    assert.equal((await fetch(`http://localhost:4305${nextPrefix}remoteEntry.json`)).status, 200, 'new release should remain accessible after rollback');
    await Promise.all([first.page.close(), second.page.close(), rollback.page.close()]);
    await context.close();
    console.log('PASS existing finance session and both releases retained');
  } finally { if (browser) await browser.close(); await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve)))); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
