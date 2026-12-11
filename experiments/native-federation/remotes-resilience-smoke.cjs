'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const targets = [
  { name: 'dashboard', port: '4301', path: '/dashboard' },
  { name: 'pacientes', port: '4302', path: '/pacientes' },
  { name: 'funcionarios', port: '4303', path: '/cadastro/funcionarios' },
  { name: 'procedimentos', port: '4304', path: '/cadastro/procedimentos' },
  { name: 'financeiro', port: '4305', path: '/financeiro' }
];

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    for (const target of targets) for (const mode of ['offline', 'invalid']) {
      const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
      try {
        const claims = { exp: Math.floor(Date.now() / 1000) + 3600, tenant_id: 'synthetic', membership_id: 'synthetic', tenant_role: 'Owner' };
        const token = `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.test`;
        await context.addInitScript(value => localStorage.setItem('jwtToken', value), token);
        let pointerRequests = 0, untrustedRequests = 0;
        await context.route('**/*', route => {
          const request = route.request(), url = new URL(request.url());
          if (url.hostname === 'untrusted.example.invalid') untrustedRequests++;
          if (['localhost', '127.0.0.1'].includes(url.hostname) && url.port === target.port && url.pathname === '/pointers/dev/current.json') {
            pointerRequests++;
            if (mode === 'offline') return route.abort();
            return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ nativeEntry: 'https://untrusted.example.invalid/remoteEntry.json' }) });
          }
          if (['localhost', '127.0.0.1'].includes(url.hostname) && ['4300', '4301', '4302', '4303', '4304', '4305'].includes(url.port)) return route.continue();
          if (request.method() === 'GET' && (url.hostname.endsWith('.execute-api.us-east-1.amazonaws.com') || (['localhost', '127.0.0.1'].includes(url.hostname) && /^5\d{3}$/.test(url.port)))) {
            return route.fulfill({ status: 200, contentType: 'application/json', body: url.pathname.endsWith('/summary') ? '{}' : '[]' });
          }
          return route.abort();
        });
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        if (target.name === 'dashboard') {
          await page.goto('http://127.0.0.1:4300/login');
          await page.getByText(/Bem-vindo/i).first().waitFor({ timeout: 30000 });
        } else {
          await page.goto('http://127.0.0.1:4300/dashboard');
          await page.getByText(/Visao geral da clinica/i).first().waitFor({ timeout: 30000 });
          assert.equal(pointerRequests, 0, `${target.name}: remote loaded before navigation`);
        }
        await page.goto(`http://127.0.0.1:4300${target.path}`);
        await page.getByText(/Ops! Algo deu errado/i).first().waitFor({ timeout: 30000 });
        assert.ok(pointerRequests > 0, `${target.name}: pointer was not requested`);
        assert.equal(untrustedRequests, 0, `${target.name}: untrusted origin was requested`);
        if (target.name !== 'dashboard') {
          await page.goto('http://127.0.0.1:4300/dashboard');
          await page.getByText(/Visao geral da clinica/i).first().waitFor({ timeout: 30000 });
        }
        await page.goto('http://127.0.0.1:4300/login');
        await page.getByText(/Bem-vindo/i).first().waitFor({ timeout: 30000 });
        assert.deepEqual(errors, []);
        console.log(`PASS ${target.name} ${mode}: falha isolada e login acessível`);
      } finally { await context.close(); }
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
