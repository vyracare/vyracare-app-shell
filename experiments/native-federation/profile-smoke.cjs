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
  const mockApi=route=>{
   const req=route.request(),url=new URL(req.url());
   const approved=['localhost','127.0.0.1','axswteu0u1.execute-api.us-east-1.amazonaws.com','jkvfvgsw4l.execute-api.us-east-1.amazonaws.com','bj6riwfeni.execute-api.us-east-1.amazonaws.com'];
   if(!approved.includes(url.hostname)) return route.abort();
   if(req.method()==='POST' && url.pathname==='/api/auth/employees'){
    if(process.env.PROFILE_EXPECTED_API_HOST && url.hostname!==process.env.PROFILE_EXPECTED_API_HOST) return route.abort();
    saved=req.postDataJSON();return route.fulfill({status:204,body:''});
   }
   return route.fulfill({status:200,contentType:'application/json',body:req.url().endsWith('/api/auth/me')?JSON.stringify({photo:''}):'[]'});
  };
  await context.route(/https?:\/\/(localhost|127\.0\.0\.1):5\d{3}\//,mockApi);
  await context.route('**/*.execute-api.us-east-1.amazonaws.com/**',mockApi);
  const page=await context.newPage(); const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',req=>{if(/^http:\/\/localhost:4303\/releases\/dev\/[a-f0-9]{40}\/[a-f0-9]{64}\/native\/remoteEntry\.json$/.test(req.url()))profileLoaded=true;});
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
