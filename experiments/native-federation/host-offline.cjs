const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
(async () => {
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try {
  const page=await browser.newPage({viewport:{width:375,height:812}});
  await page.route('**/remoteEntry.json',route=>new URL(route.request().url()).port==='4300'?route.fulfill({status:503,body:'unavailable'}):route.continue());
  await page.goto('http://127.0.0.1:4300/login');
  const alert=page.getByRole('alert');
  await alert.getByRole('heading',{name:'Não foi possível iniciar o VyraCare'}).waitFor({timeout:30000});
  await alert.getByRole('button',{name:'Tentar novamente'}).waitFor();
  assert.equal(await alert.getByRole('button',{name:'Tentar novamente'}).evaluate(button=>getComputedStyle(button).backgroundColor),'rgb(102, 64, 229)');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.unrouteAll();
  await alert.getByRole('button',{name:'Tentar novamente'}).click();
  await page.getByText(/Bem-vindo/i).first().waitFor({timeout:30000});
  console.log('PASS: falha do host, aviso acessível e recuperação do login');
 } finally { await browser.close(); }
})().catch(error=>{console.error(error.message);process.exitCode=1});
