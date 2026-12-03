const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
(async () => {
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try {
  const page=await browser.newPage({viewport:{width:375,height:812}});
  let hostBlocked=false;
  await page.route('**/remoteEntry.json',route=>{
    if(new URL(route.request().url()).port==='4300') { hostBlocked=true; return route.fulfill({status:503,body:'unavailable'}); }
    return route.continue();
  });
  await page.route('**/login',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,headers:{...response.headers(),'content-security-policy':"default-src 'self'; script-src 'self' blob: 'unsafe-inline' 'unsafe-eval'; style-src 'self'; font-src 'self' https://fonts.gstatic.com; connect-src 'self' http://localhost:4301"}});
  });
  await page.goto('http://127.0.0.1:4300/login');
  const alert=page.getByRole('alert');
  await alert.getByRole('heading',{name:'Não foi possível iniciar o VyraCare'}).waitFor({timeout:30000});
  assert.equal(hostBlocked,true,'O manifesto do host deve ter sido bloqueado');
  await alert.getByRole('button',{name:'Tentar novamente'}).waitFor();
  assert.equal(await alert.getByRole('button',{name:'Tentar novamente'}).evaluate(button=>getComputedStyle(button).backgroundColor),'rgb(102, 64, 229)');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.unrouteAll();
  await alert.getByRole('button',{name:'Tentar novamente'}).click();
  await page.getByText(/Bem-vindo/i).first().waitFor({timeout:30000});
  const restrictive=await browser.newPage({viewport:{width:375,height:812}});
  await restrictive.route('**/login',async route=>{
    const response=await route.fetch();
    await route.fulfill({response,headers:{...response.headers(),'content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self'; connect-src 'self' http://localhost:4301"}});
  });
  await restrictive.goto('http://127.0.0.1:4300/login');
  await restrictive.getByRole('status').getByRole('heading',{name:'Carregando o VyraCare'}).waitFor({timeout:15000});
  await restrictive.getByRole('status').getByRole('link',{name:'Tentar novamente'}).waitFor();
  await restrictive.close();
  console.log('PASS: falha do host, recuperação e mensagem HTML com scripts blob bloqueados');
 } finally { await browser.close(); }
})().catch(error=>{console.error(error.message);process.exitCode=1});
