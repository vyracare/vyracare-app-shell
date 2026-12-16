const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { resolveWebpackSmokeTargets } = require('./webpack-smoke-targets.cjs');

const environmentSource = fs.readFileSync(path.join(__dirname, '../../src/environments/environments.dev.ts'), 'utf8');
const targets = resolveWebpackSmokeTargets(environmentSource);
const targetsByHost = new Map(targets.map(target => [target.host, target]));
const shellOrigin = process.env.WEBPACK_SHELL_ORIGIN || 'http://127.0.0.1:4300';
const MAX_EVENTS = 30;
const short = value => String(value).slice(0, 800);

function pushBounded(values, value) {
  if (values.length < MAX_EVENTS) values.push(value);
}

function observe(page) {
  const diagnostics = { remoteEntries: [], pageErrors: [], consoleErrors: [], failedRequests: [], httpErrors: [] };
  page.on('pageerror', error => pushBounded(diagnostics.pageErrors, short(error.message)));
  page.on('console', message => {
    if (message.type() === 'error') pushBounded(diagnostics.consoleErrors, short(message.text()));
  });
  page.on('requestfailed', request => {
    const url = new URL(request.url());
    if (targetsByHost.has(url.hostname)) {
      pushBounded(diagnostics.failedRequests, { url: short(request.url()), error: short(request.failure()?.errorText || 'unknown') });
    }
  });
  page.on('response', response => {
    const url = new URL(response.url());
    const target = targetsByHost.get(url.hostname);
    if (!target) return;
    if (response.status() >= 400) pushBounded(diagnostics.httpErrors, { url: short(response.url()), status: response.status() });
    if (url.pathname === target.entryPath) {
      pushBounded(diagnostics.remoteEntries, { name: target.name, url: short(response.url()), status: response.status() });
    }
  });
  return diagnostics;
}

function createIsolatedNetworkRoute() {
  return async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (['localhost', '127.0.0.1'].includes(url.hostname) && ['4300', '4301', '4302', '4303', '4304', '4305'].includes(url.port)) {
      return route.continue();
    }
    const target = targetsByHost.get(url.hostname);
    if (target && request.method() === 'GET') {
      try {
        const localUrl = `http://127.0.0.1:${target.port}${url.pathname}${url.search}`;
        return route.fulfill({ response: await route.fetch({ url: localUrl }) });
      } catch {
        return route.abort();
      }
    }
    if (request.method() === 'GET' && (url.hostname.endsWith('.execute-api.us-east-1.amazonaws.com')
      || (['localhost', '127.0.0.1'].includes(url.hostname) && /^5\d{3}$/.test(url.port)))) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: url.pathname.endsWith('/summary') ? '{}' : '[]' });
    }
    return route.abort();
  };
}

function syntheticToken(claims = {}) {
  const payload = Buffer.from(JSON.stringify({
    exp: Math.floor(Date.now() / 1000) + 3600,
    tenant_id: 'synthetic',
    membership_id: 'synthetic',
    ...claims,
  })).toString('base64url');
  return `e30.${payload}.test`;
}

async function waitForText(page, locator, diagnostics, stage) {
  try {
    await locator.waitFor({ timeout: 30000 });
  } catch (error) {
    const state = await page.evaluate(() => ({ url: location.href, title: document.title, body: document.body.innerText.slice(0, 3000) }))
      .catch(evaluationError => ({ evaluationError: short(evaluationError.message) }));
    console.error(JSON.stringify({ event: 'WEBPACK_SMOKE_FAILED', stage, error: error.message, state, diagnostics }, null, 2));
    throw error;
  }
}

function expectLoaded(diagnostics, name) {
  assert.ok(diagnostics.remoteEntries.some(entry => entry.name === name && entry.status === 200), `Webpack remote ${name} did not load with HTTP 200`);
  assert.deepEqual(diagnostics.httpErrors, [], `Webpack bundle returned HTTP errors: ${JSON.stringify(diagnostics.httpErrors)}`);
  assert.deepEqual(diagnostics.failedRequests, [], `Webpack bundle requests failed: ${JSON.stringify(diagnostics.failedRequests)}`);
  assert.deepEqual(diagnostics.pageErrors, [], `Webpack page errors: ${JSON.stringify(diagnostics.pageErrors)}`);
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
    await context.addInitScript(token => localStorage.setItem('jwtToken', token), syntheticToken({ tenant_role: 'Owner' }));
    await context.route('**/*', createIsolatedNetworkRoute());
    const page = await context.newPage();
    const diagnostics = observe(page);
    await page.goto(`${shellOrigin}/dashboard`);
    await waitForText(page, page.getByText(/Visao geral da clinica/i).first(), diagnostics, 'Webpack dashboard fallback');
    expectLoaded(diagnostics, 'dashboard');
    console.log('PASS Webpack dashboard fallback');

    for (const [remote, route, heading] of [
      ['user', '/pacientes', 'Pacientes cadastrados'],
      ['profile', '/cadastro/funcionarios', 'Funcionários cadastrados'],
      ['proceedings', '/cadastro/procedimentos', 'Procedimentos cadastrados'],
      ['finance', '/financeiro', 'Visao financeira'],
    ]) {
      await page.evaluate(url => { history.pushState({}, '', url); dispatchEvent(new PopStateEvent('popstate')); }, route);
      await waitForText(page, page.getByRole('heading', { name: heading }), diagnostics, `Webpack route ${route}`);
      expectLoaded(diagnostics, remote);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Horizontal overflow at ${route}`);
      console.log(`PASS Webpack ${route}`);
    }
    assert.deepEqual([...new Set(diagnostics.remoteEntries.map(entry => entry.name))].sort(), ['dashboard', 'finance', 'proceedings', 'profile', 'user']);
    await context.close();

    for (const [route, remote, heading] of [
      ['/dashboard', 'dashboard', /Visao geral da clinica/i],
      ['/pacientes', 'user', 'Pacientes cadastrados'],
      ['/cadastro/funcionarios', 'profile', 'Funcionários cadastrados'],
      ['/cadastro/procedimentos', 'proceedings', 'Procedimentos cadastrados'],
      ['/financeiro', 'finance', 'Visao financeira'],
    ]) {
      const directContext = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
      await directContext.addInitScript(token => localStorage.setItem('jwtToken', token), syntheticToken({ tenant_role: 'Owner' }));
      await directContext.route('**/*', createIsolatedNetworkRoute());
      const direct = await directContext.newPage();
      const directDiagnostics = observe(direct);
      await direct.goto(`${shellOrigin}${route}`);
      await waitForText(direct, direct.getByText(heading, { exact: typeof heading === 'string' }).first(), directDiagnostics, `direct Webpack route ${route}`);
      expectLoaded(directDiagnostics, remote);
      await direct.reload();
      await waitForText(direct, direct.getByText(heading, { exact: typeof heading === 'string' }).first(), directDiagnostics, `Webpack reload ${route}`);
      expectLoaded(directDiagnostics, remote);
      await directContext.close();
      console.log(`PASS direct Webpack load and reload ${route}`);
    }

    const readerContext = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
    await readerContext.addInitScript(token => localStorage.setItem('jwtToken', token), syntheticToken({ tenant_role: 'Member', job_role: 'Financeiro', access_level: 'Leitura' }));
    await readerContext.route('**/*', createIsolatedNetworkRoute());
    const reader = await readerContext.newPage();
    const readerDiagnostics = observe(reader);
    await reader.goto(`${shellOrigin}/financeiro`);
    await waitForText(reader, reader.getByRole('heading', { name: 'Visao financeira' }), readerDiagnostics, 'Webpack finance read-only');
    expectLoaded(readerDiagnostics, 'finance');
    assert.equal(await reader.getByRole('button', { name: 'Novo recebimento' }).count(), 0);
    await reader.goto(`${shellOrigin}/financeiro/recebimentos/novo`);
    await reader.waitForURL('**/financeiro', { timeout: 30000 });
    await readerContext.close();
    console.log('PASS Webpack finance read-only restrictions');

    for (const role of ['anonymous', 'Member']) {
      const deniedContext = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
      if (role !== 'anonymous') {
        await deniedContext.addInitScript(token => localStorage.setItem('jwtToken', token), syntheticToken({ tenant_role: role }));
      }
      await deniedContext.route('**/*', createIsolatedNetworkRoute());
      const denied = await deniedContext.newPage();
      const deniedDiagnostics = observe(denied);
      await denied.goto(`${shellOrigin}/financeiro`);
      await denied.waitForURL(role === 'anonymous' ? '**/login' : '**/dashboard', { timeout: 30000 });
      if (role === 'Member') {
        await waitForText(denied, denied.getByText(/Visao geral da clinica/i).first(), deniedDiagnostics, 'Webpack finance denied dashboard');
        expectLoaded(deniedDiagnostics, 'dashboard');
      }
      assert.equal(deniedDiagnostics.remoteEntries.some(entry => entry.name === 'finance'), false, `${role} loaded the Webpack finance remote`);
      assert.deepEqual(deniedDiagnostics.pageErrors, []);
      await deniedContext.close();
      console.log(`PASS Webpack finance access denied for ${role}`);
    }

    console.log('PASS five current Webpack remotes in an isolated synthetic browser session');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
