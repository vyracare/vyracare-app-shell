const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

const MAX_DIAGNOSTIC_EVENTS = 25;
const short = value => String(value).slice(0, 12000);

function isPilotOrApiUrl(value) {
  const url = new URL(value);
  return (['localhost', '127.0.0.1'].includes(url.hostname) && /^430[0-5]$/.test(url.port))
    || url.hostname.endsWith('.execute-api.us-east-1.amazonaws.com');
}

function observePage(page) {
  const diagnostics = { consoleErrors: [], pageErrors: [], failedRequests: [], httpErrors: [], remoteEntries: [] };
  const keep = (collection, value) => {
    if (collection.length < MAX_DIAGNOSTIC_EVENTS) collection.push(value);
  };
  page.on('console', message => {
    if (message.type() === 'error') keep(diagnostics.consoleErrors, short(message.text()));
  });
  page.on('pageerror', error => keep(diagnostics.pageErrors, short(error.message)));
  page.on('requestfailed', request => {
    if (isPilotOrApiUrl(request.url())) {
      keep(diagnostics.failedRequests, { url: short(request.url()), failure: short(request.failure()?.errorText || 'unknown') });
    }
  });
  page.on('response', response => {
    const url = response.url();
    if (isPilotOrApiUrl(url) && response.status() >= 400) {
      keep(diagnostics.httpErrors, { url: short(url), status: response.status() });
    }
    if (/\/native\/remoteEntry\.json(?:\?|$)/.test(new URL(url).pathname)) {
      keep(diagnostics.remoteEntries, { url: short(url), status: response.status() });
    }
  });
  return diagnostics;
}

async function waitForVisible(page, locator, diagnostics, stage, timeout = 30000) {
  try {
    await locator.waitFor({ timeout });
  } catch (error) {
    const pageState = await page.evaluate(() => ({
      url: location.href,
      title: document.title,
      bodyText: document.body.innerText.slice(0, 4000),
    })).catch(evaluationError => ({ evaluationError: short(evaluationError.message) }));
    console.error(JSON.stringify({
      event: 'SMOKE_WAIT_FAILED',
      stage,
      error: error.message,
      page: pageState,
      diagnostics,
    }, null, 2));
    throw error;
  }
}

async function waitForUrl(page, expected, diagnostics, stage, timeout = 30000) {
  try {
    await page.waitForURL(expected, { timeout });
  } catch (error) {
    const pageState = await page.evaluate(() => ({ url: location.href, title: document.title, bodyText: document.body.innerText.slice(0, 4000) }))
      .catch(evaluationError => ({ evaluationError: short(evaluationError.message) }));
    console.error(JSON.stringify({ event: 'SMOKE_URL_WAIT_FAILED', stage, error: error.message, page: pageState, diagnostics }, null, 2));
    throw error;
  }
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  try {
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
    const claims = { exp: Math.floor(Date.now() / 1000) + 3600, tenant_id: 'synthetic', membership_id: 'synthetic', tenant_role: 'Owner' };
    const token = `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.test`;
    await context.addInitScript(value => localStorage.setItem('jwtToken', value), token);
    const isolateNetwork = route => {
      const request = route.request(), url = new URL(request.url());
      if (['localhost', '127.0.0.1'].includes(url.hostname) && ['4300', '4301', '4302', '4303', '4304', '4305'].includes(url.port)) return route.continue();
      if (request.method() === 'GET' && (url.hostname.endsWith('.execute-api.us-east-1.amazonaws.com') || (['localhost', '127.0.0.1'].includes(url.hostname) && /^5\d{3}$/.test(url.port)))) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: url.pathname.endsWith('/summary') ? '{}' : '[]' });
      }
      return route.abort();
    };
    await context.route('**/*', isolateNetwork);
    const page = await context.newPage(), diagnostics = observePage(page), errors = diagnostics.pageErrors;
    await page.goto('http://127.0.0.1:4300/dashboard');
    await waitForVisible(page, page.getByText(/Visao geral da clinica/i).first(), diagnostics, 'initial dashboard');
    assert.deepEqual(diagnostics.remoteEntries.map(({ url }) => new URL(url).port), ['4301'], 'Only dashboard should load initially');
    for (const [url, heading, port] of [
      ['/pacientes', 'Pacientes cadastrados', '4302'],
      ['/cadastro/funcionarios', 'Funcionários cadastrados', '4303'],
      ['/cadastro/procedimentos', 'Procedimentos cadastrados', '4304'],
      ['/financeiro', 'Visao financeira', '4305']
    ]) {
      await page.evaluate(value => { history.pushState({}, '', value); dispatchEvent(new PopStateEvent('popstate')); }, url);
      await waitForVisible(page, page.getByRole('heading', { name: heading }), diagnostics, `route ${url}`);
      assert.ok(diagnostics.remoteEntries.some(({ url: entryUrl }) => new URL(entryUrl).port === port), `Remote ${port} was not loaded`);
      assert.deepEqual(diagnostics.httpErrors.filter(({ url: responseUrl }) => new URL(responseUrl).port === port), [], `Remote ${port} returned an HTTP error`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(errors, []);
      console.log(`PASS ${url}`);
    }
    await page.evaluate(() => { history.pushState({}, '', '/dashboard'); dispatchEvent(new PopStateEvent('popstate')); });
    await waitForVisible(page, page.getByText(/Visao geral da clinica/i).first(), diagnostics, 'return to dashboard');
    assert.deepEqual([...new Set(diagnostics.remoteEntries.map(({ url }) => new URL(url).port))].sort(), ['4301', '4302', '4303', '4304', '4305']);
    assert.deepEqual(errors, []);
    console.log('PASS five native remotes in one synthetic session');
    // Each direct navigation starts a new document: this exercises bootstrap on
    // refresh and pasted links instead of relying on the previous route's state.
    for (const [url, heading, port] of [
      ['/dashboard', /Visao geral da clinica/i, '4301'],
      ['/pacientes', 'Pacientes cadastrados', '4302'],
      ['/cadastro/funcionarios', 'Funcionários cadastrados', '4303'],
      ['/cadastro/procedimentos', 'Procedimentos cadastrados', '4304'],
      ['/financeiro', 'Visao financeira', '4305']
    ]) {
      const direct = await context.newPage(), directDiagnostics = observePage(direct), directErrors = directDiagnostics.pageErrors;
      await direct.goto(`http://127.0.0.1:4300${url}`);
      await waitForVisible(direct, direct.getByText(heading, { exact: typeof heading === 'string' }).first(), directDiagnostics, `direct route ${url}`);
      assert.ok(directDiagnostics.remoteEntries.some(({ url: entryUrl }) => new URL(entryUrl).port === port), `Direct route ${url} did not load its remote`);
      assert.equal(await direct.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(directErrors, []);
      await direct.reload();
      await waitForVisible(direct, direct.getByText(heading, { exact: typeof heading === 'string' }).first(), directDiagnostics, `reload ${url}`);
      assert.deepEqual(directErrors, []);
      await direct.close();
      console.log(`PASS direct load and reload ${url}`);
    }
    await context.close();
    // The shell must deny a direct finance link before loading its remote for
    // an unauthenticated visitor and for a member without finance permissions.
    for (const role of ['anonymous', 'Member']) {
      const deniedContext = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true });
      await deniedContext.route('**/*', isolateNetwork);
      if (role !== 'anonymous') {
        const deniedClaims = { ...claims, tenant_role: role };
        const deniedToken = `e30.${Buffer.from(JSON.stringify(deniedClaims)).toString('base64url')}.test`;
        await deniedContext.addInitScript(value => localStorage.setItem('jwtToken', value), deniedToken);
      }
      const deniedPage = await deniedContext.newPage(), deniedDiagnostics = observePage(deniedPage), deniedErrors = deniedDiagnostics.pageErrors, deniedRequests = [];
      deniedPage.on('request', request => deniedRequests.push(request.url()));
      await deniedPage.goto('http://127.0.0.1:4300/financeiro');
      await waitForUrl(deniedPage, role === 'anonymous' ? '**/login' : '**/dashboard', deniedDiagnostics, `finance access denial for ${role}`);
      if (role === 'Member') await waitForVisible(deniedPage, deniedPage.getByText(/Visao geral da clinica/i).first(), deniedDiagnostics, 'member dashboard after finance denial');
      assert.equal(deniedRequests.some(url => new URL(url).port === '4305'), false, `${role} loaded finance remote`);
      assert.deepEqual(deniedErrors, []);
      await deniedContext.close();
      console.log(`PASS finance direct access denied for ${role}`);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
