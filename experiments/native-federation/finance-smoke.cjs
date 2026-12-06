const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try {
  async function session(claims){
   const context=await browser.newContext({viewport:{width:375,height:812},isMobile:true});
   const payload=Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600,tenant_id:'synthetic',membership_id:'synthetic',...claims})).toString('base64url');
   await context.addInitScript(token=>localStorage.setItem('jwtToken',token),`e30.${payload}.test`);
   await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(['localhost','127.0.0.1'].includes(url.hostname)&&['4300','4301','4302','4303','4304','4305'].includes(url.port))return route.continue();
    if(req.method()==='GET'&&(url.hostname.endsWith('.execute-api.us-east-1.amazonaws.com')||(['localhost','127.0.0.1'].includes(url.hostname)&&/^5\d{3}$/.test(url.port))))return route.fulfill({status:200,contentType:'application/json',body:url.pathname.endsWith('/summary')?'{}':'[]'});
    return route.abort();
   });
   return context;
  }
  const owner=await session({tenant_role:'Owner'}),page=await owner.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto('http://127.0.0.1:4300/financeiro');await page.getByRole('heading',{name:'Visao financeira'}).waitFor({timeout:30000});
  await page.getByRole('button',{name:'Novo recebimento'}).waitFor({timeout:30000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);await owner.close();
  const reader=await session({tenant_role:'Member',job_role:'Financeiro',access_level:'Leitura'}),readPage=await reader.newPage();
  await readPage.goto('http://127.0.0.1:4300/financeiro');await readPage.getByRole('heading',{name:'Visao financeira'}).waitFor({timeout:30000});
  assert.equal(await readPage.getByRole('button',{name:'Novo recebimento'}).count(),0);
  await readPage.goto('http://127.0.0.1:4300/financeiro/recebimentos/novo');await readPage.waitForURL('**/financeiro',{timeout:30000});await reader.close();
  const member=await session({tenant_role:'Member'}),memberPage=await member.newPage();
  await memberPage.goto('http://127.0.0.1:4300/financeiro');await memberPage.waitForURL('**/dashboard',{timeout:30000});
  await memberPage.getByText(/Visao geral da clinica/i).first().waitFor({timeout:30000});await member.close();
  console.log('PASS financeiro: owner, leitura e acesso negado com claims sinteticas');
 } finally {await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1});
