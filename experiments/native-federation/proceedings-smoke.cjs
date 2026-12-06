const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try {
  const context=await browser.newContext({viewport:{width:375,height:812},isMobile:true});
  const payload=Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600,tenant_id:'synthetic',membership_id:'synthetic',tenant_role:'Owner'})).toString('base64url');
  await context.addInitScript(token=>localStorage.setItem('jwtToken',token),`e30.${payload}.test`);
  let saved=null;
  await context.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(['localhost','127.0.0.1'].includes(url.hostname)&&['4300','4301','4303','4304'].includes(url.port))return route.continue();
   const expectedHost=process.env.PROCEEDINGS_API_HOST||'eri1s9zq97.execute-api.us-east-1.amazonaws.com';
   if(req.method()==='POST'&&url.hostname===expectedHost&&url.pathname==='/api/proceedings') {saved=req.postDataJSON();return route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({...saved,id:'synthetic'})});}
   if(req.method()==='GET'&&(url.hostname.endsWith('.execute-api.us-east-1.amazonaws.com')||(['localhost','127.0.0.1'].includes(url.hostname)&&/^5\d{3}$/.test(url.port))))return route.fulfill({status:200,contentType:'application/json',body:'[]'});
   return route.abort();
  });
  const page=await context.newPage(),errors=[];let requests=0;
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{if(new URL(request.url()).port==='4304')requests++;});
  await page.goto('http://127.0.0.1:4300/dashboard');
  await page.getByText(/Visao geral da clinica/i).first().waitFor({timeout:30000});
  assert.equal(requests,0,'Dashboard nao deve carregar procedimentos');
  await page.evaluate(()=>{history.pushState({},'','/cadastro/funcionarios');dispatchEvent(new PopStateEvent('popstate'));});
  await page.getByRole('heading',{name:'Funcionários cadastrados'}).waitFor({timeout:30000});
  assert.equal(requests,0,'Perfil nao deve carregar procedimentos');
  await page.evaluate(()=>{history.pushState({},'','/cadastro/procedimentos');dispatchEvent(new PopStateEvent('popstate'));});
  await page.getByRole('heading',{name:'Procedimentos cadastrados'}).waitFor({timeout:30000});
  assert.ok(requests>0,'A rota deve carregar procedimentos');
  await page.getByRole('link',{name:'Cadastrar procedimento'}).click();
  await page.getByRole('heading',{name:'Cadastro de procedimento'}).waitFor({timeout:30000});
  await page.locator('vc-input[formcontrolname="name"] input').fill('Procedimento sintetico');
  await page.locator('vc-select[formcontrolname="category"] [role=combobox]').click();
  await page.getByRole('option',{name:'Facial'}).click();
  await page.locator('vc-input[formcontrolname="code"] input').fill('TEST-001');
  await page.locator('vc-input[formcontrolname="targetArea"] input').fill('Face');
  await page.locator('vc-textarea[formcontrolname="description"] textarea').fill('Descricao sintetica de teste');
  await page.getByRole('button',{name:'Salvar procedimento'}).click();
  await page.getByRole('heading',{name:'Procedimentos cadastrados'}).waitFor({timeout:30000});
  assert.equal(saved?.code,'TEST-001');assert.equal(saved?.category,'Facial');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  await context.route('http://localhost:4304/**',route=>route.abort());
  const failure=await context.newPage();
  await failure.goto('http://127.0.0.1:4300/cadastro/procedimentos');
  await failure.getByText(/Ops! Algo deu errado/i).first().waitFor({timeout:30000});
  await failure.goto('http://127.0.0.1:4300/login');
  await failure.getByText(/Bem-vindo/i).first().waitFor({timeout:30000});
  console.log('PASS procedimentos: perfil e procedimentos na mesma sessao, cadastro simulado e falha isolada');
  await context.close();
 } finally {await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1});
