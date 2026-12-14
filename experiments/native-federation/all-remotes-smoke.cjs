const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');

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
    const page = await context.newPage(), errors = [], ports = new Set();
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      const url = new URL(request.url());
      if (/\/native\/remoteEntry\.json$/.test(url.pathname)) ports.add(url.port);
    });
    await page.goto('http://127.0.0.1:4300/dashboard');
    await page.getByText(/Visao geral da clinica/i).first().waitFor({ timeout: 30000 });
    assert.deepEqual([...ports], ['4301'], 'Only dashboard should load initially');
    for (const [url, heading, port] of [
      ['/pacientes', 'Pacientes cadastrados', '4302'],
      ['/cadastro/funcionarios', 'Funcionários cadastrados', '4303'],
      ['/cadastro/procedimentos', 'Procedimentos cadastrados', '4304'],
      ['/financeiro', 'Visao financeira', '4305']
    ]) {
      await page.evaluate(value => { history.pushState({}, '', value); dispatchEvent(new PopStateEvent('popstate')); }, url);
      await page.getByRole('heading', { name: heading }).waitFor({ timeout: 30000 });
      assert.ok(ports.has(port), `Remote ${port} was not loaded`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(errors, []);
      console.log(`PASS ${url}`);
    }
    await page.evaluate(() => { history.pushState({}, '', '/dashboard'); dispatchEvent(new PopStateEvent('popstate')); });
    await page.getByText(/Visao geral da clinica/i).first().waitFor({ timeout: 30000 });
    assert.deepEqual([...ports].sort(), ['4301', '4302', '4303', '4304', '4305']);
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
      const direct = await context.newPage(), directErrors = [], entries = [];
      direct.on('pageerror', error => directErrors.push(error.message));
      direct.on('request', request => { const u = new URL(request.url()); if (/\/native\/remoteEntry\.json$/.test(u.pathname)) entries.push(u.port); });
      await direct.goto(`http://127.0.0.1:4300${url}`);
      await direct.getByText(heading, { exact: typeof heading === 'string' }).first().waitFor({ timeout: 30000 });
      assert.ok(entries.includes(port), `Direct route ${url} did not load its remote`);
      assert.equal(await direct.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.deepEqual(directErrors, []);
      await direct.reload();
      await direct.getByText(heading, { exact: typeof heading === 'string' }).first().waitFor({ timeout: 30000 });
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
      const deniedPage = await deniedContext.newPage(), deniedRequests = [], deniedErrors = [];
      deniedPage.on('pageerror', error => deniedErrors.push(error.message));
      deniedPage.on('request', request => deniedRequests.push(request.url()));
      await deniedPage.goto('http://127.0.0.1:4300/financeiro');
      await deniedPage.waitForURL(role === 'anonymous' ? '**/login' : '**/dashboard', { timeout: 30000 });
      if (role === 'Member') await deniedPage.getByText(/Visao geral da clinica/i).first().waitFor({ timeout: 30000 });
      assert.equal(deniedRequests.some(url => new URL(url).port === '4305'), false, `${role} loaded finance remote`);
      assert.deepEqual(deniedErrors, []);
      await deniedContext.close();
      console.log(`PASS finance direct access denied for ${role}`);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
