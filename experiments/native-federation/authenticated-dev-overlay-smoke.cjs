const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const shell = 'https://dnhcnj7sdnfel.cloudfront.net';
const auth = 'https://axswteu0u1.execute-api.us-east-1.amazonaws.com';
const appointments = 'https://b7bbqimau6.execute-api.us-east-1.amazonaws.com';
const finance = 'https://mspd7uj8ne.execute-api.us-east-1.amazonaws.com';
const client = 'https://028k6c7rpb.execute-api.us-east-1.amazonaws.com';
const procedures = 'https://eri1s9zq97.execute-api.us-east-1.amazonaws.com';
const cdn = 'https://d2pa8v44197z59.cloudfront.net';
const assets = requiredDirectory('NF_DUAL_ROOT');
const shellAssets = requiredDirectory('NF_SHELL_BROWSER');
const names = ['dashboard', 'user', 'profile', 'proceedings', 'finance'];
const origins = Object.fromEntries(names.map(name => [name, name === 'dashboard' ? cdn : 'https://' + name + '.native-dev.invalid']));
const originsToRemotes = new Map(Object.entries(origins).filter(([name]) => name !== 'dashboard').map(([name, origin]) => [origin, name]));
const apiOrigins = new Set([auth, appointments, finance, client, procedures]);
const replacements = new Map(names.flatMap((name, index) => [
  ['http://localhost:' + (4301 + index), origins[name]],
  ['http://localhost:' + (4201 + index), origins[name]]
]));
replacements.set('http://localhost:5000', auth);
replacements.set('http://localhost:5003', appointments);
replacements.set('http://localhost:5004', finance);
const plans = Object.fromEntries([...originsToRemotes.values()].map(name => {
  const plan = JSON.parse(fs.readFileSync(path.join(assets, 'publication-plans', name + '.json'), 'utf8'));
  assert.match(plan.prefix, /^releases\/dev\/[a-f0-9]{40}\/[a-f0-9]{64}$/);
  return [name, plan];
}));
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.webp': 'image/webp', '.ico': 'image/x-icon'
};
function requiredDirectory(name) {
  if (!process.env[name]) throw new Error('Set ' + name + ' to the extracted artifact directory');
  const directory = path.resolve(process.env[name]);
  if (!fs.statSync(directory).isDirectory()) throw new Error(name + ' is not a directory');
  return directory;
}

function safeFile(base, pathname) {
  const file = path.resolve(base, '.' + pathname);
  return file.startsWith(base + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile() ? file : null;
}
function bodyForShell(file) {
  if (!/\.(?:js|mjs|json|html)$/.test(file)) return fs.readFileSync(file);
  let content = fs.readFileSync(file, 'utf8');
  for (const [from, to] of replacements) content = content.split(from).join(to);
  return content;
}
async function main() {
  const credentials = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
  assert.match(credentials.email, /^smokefin-dev-android-v2-[a-f0-9]+@example\.invalid$/);
  const session = await fetch(auth + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials), signal: AbortSignal.timeout(15_000)
  });
  assert.equal(session.status, 200);
  const { token } = await session.json();
  assert.equal(typeof token, 'string');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, serviceWorkers: 'block' });
    await context.addInitScript(({ host, value }) => {
      if (location.origin === host) localStorage.setItem('jwtToken', value);
    }, { host: shell, value: token });
    await context.route('**/*', async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (apiOrigins.has(url.origin) || url.origin === cdn) {
        if (!['GET', 'OPTIONS'].includes(request.method())) return route.abort();
        return route.continue();
      }
      if (url.origin === shell) {
        const file = path.extname(url.pathname) ? safeFile(shellAssets, url.pathname) : path.join(shellAssets, 'index.html');
        return file ? route.fulfill({ contentType: mime[path.extname(file)] || 'application/octet-stream', body: bodyForShell(file) }) : route.fulfill({ status: 404 });
      }
      const name = originsToRemotes.get(url.origin);
      if (!name) return route.abort();
      const headers = { 'access-control-allow-origin': shell, 'cache-control': 'no-store' };
      const plan = plans[name];
      if (url.pathname === '/pointers/dev/current.json') {
        return route.fulfill({ headers, contentType: 'application/json', json: { nativeEntry: url.origin + '/' + plan.prefix + '/native/remoteEntry.json' } });
      }
      const prefix = '/' + plan.prefix + '/native';
      if (!url.pathname.startsWith(prefix + '/')) return route.fulfill({ headers, status: 404 });
      const base = path.resolve(assets, name, 'native');
      const file = safeFile(base, url.pathname.slice(prefix.length));
      return file ? route.fulfill({ headers, contentType: mime[path.extname(file)] || 'application/octet-stream', path: file }) : route.fulfill({ headers, status: 404 });
    });
    const page = await context.newPage();
    const tests = [
      ['dashboard', '/dashboard', /Vis[aã]o geral da cl[ií]nica/i, appointments],
      ['user', '/pacientes', /Pacientes cadastrados/i, client],
      ['profile', '/cadastro/funcionarios', /Funcion[aá]rios cadastrados/i, auth],
      ['proceedings', '/cadastro/procedimentos', /Procedimentos cadastrados/i, procedures],
      ['finance', '/financeiro', /Vis[aã]o financeira/i, finance]
    ];
    for (const [name, url, heading, api] of tests) {
      const remote = page.waitForResponse(response => new URL(response.url()).origin === origins[name] && new URL(response.url()).pathname.endsWith('/native/remoteEntry.json') && response.ok(), { timeout: 25_000 });
      const response = page.waitForResponse(response => {
        const { origin, pathname } = new URL(response.url());
        return origin === api && response.request().method() === 'GET' && response.ok() &&
          (name !== 'profile' || pathname.startsWith('/api/auth/employees/manage'));
      }, { timeout: 25_000 });
      await Promise.all([page.goto(shell + url, { waitUntil: 'domcontentloaded', timeout: 25_000 }), remote, response]);
      await page.getByText(heading).first().waitFor({ timeout: 15_000 });
      assert.equal(new URL(page.url()).pathname, url);
      console.log('PASS: ' + name + ' loaded a Native manifest and a real authenticated Dev API response.');
    }
  } finally { await browser.close(); }
}
main().catch(error => {
  const head = /waiting for event "response"|Timeout|certificate/i.test(error.message) ? error.name + ': timed out waiting for the expected browser response' : error.name;
  console.error('Native Dev integration overlay failed (' + head + ')');
  process.exitCode = 1;
});
