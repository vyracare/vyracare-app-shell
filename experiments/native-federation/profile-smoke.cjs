const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try {
  const context=await browser.newContext({viewport:{width:375,height:812},isMobile:true});
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(['127.0.0.1','localhost'].includes(url.hostname) && ['4300','4301','4303'].includes(url.port)) return route.continue();
   return route.abort();
  });
  const payload=Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600,tenant_id:'synthetic',membership_id:'synthetic',tenant_role:'Owner',name:'Teste local'})).toString('base64url');
  await context.addInitScript(t=>localStorage.setItem('jwtToken',t),`e30.${payload}.test`);
  let saved=null,profileLoaded=false;
  await context.route(/https?:\/\/(localhost|127\.0\.0\.1):5\d{3}\//,route=>{
   const req=route.request();
   if(req.method()==='POST' && new URL(req.url()).pathname==='/api/auth/employees'){saved=req.postDataJSON();return route.fulfill({status:204,body:''});}
   return route.fulfill({status:200,contentType:'application/json',body:req.url().endsWith('/api/auth/me')?JSON.stringify({photo:''}):'[]'});
  });
  const page=await context.newPage(); const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',req=>{if(req.url()==='http://localhost:4303/remoteEntry.json')profileLoaded=true;});
  await page.goto('http://127.0.0.1:4300/cadastro/funcionarios/novo');
  await page.getByRole('heading',{name:'Dados do funcionário'}).waitFor({timeout:30000});
  await page.locator('vc-input[formcontrolname="fullName"] input').fill('Pessoa Sintetica');
  await page.locator('vc-input[formcontrolname="email"] input').fill('pessoa@example.test');
  await page.locator('vc-select[formcontrolname="role"] [role=combobox]').click();
  await page.getByRole('option',{name:'Administrativo'}).click();
  await page.locator('vc-select[formcontrolname="accessLevel"] [role=combobox]').click();
  await page.getByRole('option',{name:'Operacional'}).click();
  await page.getByRole('button',{name:'Cadastrar funcionário'}).click();
  await page.waitForURL('**/cadastro/funcionarios',{timeout:10000});
  assert.equal(profileLoaded,true); assert.equal(saved?.fullName,'Pessoa Sintetica');assert.equal(saved?.email,'pessoa@example.test');
  assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  console.log('PASS: perfil nativo, cadastro sintetico interceptado, navegacao e viewport mobile');
 } finally {await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1});
