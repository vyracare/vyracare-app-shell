const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
  const context=await browser.newContext({viewport:{width:375,height:812}});
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(['127.0.0.1','localhost'].includes(url.hostname) && ['4300','4301','4303'].includes(url.port)) return route.continue();
   return route.abort();
  });
  const payload=Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600,tenant_id:'synthetic',membership_id:'synthetic',tenant_role:'Owner'})).toString('base64url');
  await context.addInitScript(token=>localStorage.setItem('jwtToken',token),`e30.${payload}.test`);
  await context.route('http://localhost:4303/**',route=>route.abort());
  if(process.env.PROFILE_BAD_POINTER==='1') {
    await context.route('http://localhost:4303/pointers/dev/current.json',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({nativeEntry:'https://untrusted.example.invalid/remoteEntry.json'})}));
  }
  await context.route(/https?:\/\/(localhost|127\.0\.0\.1):5\d{3}\//,route=>route.fulfill({status:200,contentType:'application/json',body:'[]'}));
  const page=await context.newPage();
  let profileRequests=0;
  page.on('request',request=>{if(new URL(request.url()).port==='4303')profileRequests++;});
  await page.goto('http://127.0.0.1:4300/dashboard');
  await page.getByText(/Visao geral da clinica/i).first().waitFor({timeout:30000});
  assert.equal(profileRequests,0,'Dashboard nao deve iniciar o perfil');
  await page.goto('http://127.0.0.1:4300/cadastro/funcionarios');
  await page.getByText(/Ops! Algo deu errado/i).first().waitFor({timeout:30000});
  assert.ok(profileRequests>0,'A rota deve tentar consultar o perfil');
  await page.goto('http://127.0.0.1:4300/login');
  await page.getByText(/Bem-vindo/i).first().waitFor({timeout:30000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  console.log('PASS: perfil offline isolado; dashboard e login disponiveis');
 } finally {await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1});
