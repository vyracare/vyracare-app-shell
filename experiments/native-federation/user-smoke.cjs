const assert=require('node:assert/strict');
const {chromium}=require('playwright-core');

(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try {
  const context=await browser.newContext({viewport:{width:375,height:812},isMobile:true});
  const payload=Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600,tenant_id:'synthetic',membership_id:'synthetic',tenant_role:'Owner'})).toString('base64url');
  await context.addInitScript(token=>localStorage.setItem('jwtToken',token),`e30.${payload}.test`);
  const patient={id:'patient-1',fullName:'Pessoa Sintetica',cpf:'123',email:'test@example.test',phone:'1199',professionalNotes:[],createdAt:'2026-01-01T12:00:00Z',updatedAt:'2026-01-01T12:00:00Z'};
  await context.route('**/*',route=>{
   const req=route.request(),url=new URL(req.url());
   if(['localhost','127.0.0.1'].includes(url.hostname)&&['4300','4301','4302','4303','4304'].includes(url.port))return route.continue();
   if(req.method()==='GET'&&(url.hostname.endsWith('.execute-api.us-east-1.amazonaws.com')||(['localhost','127.0.0.1'].includes(url.hostname)&&/^5\d{3}$/.test(url.port)))){
    const body=url.pathname.endsWith('/patients/patient-1')?patient:url.pathname.endsWith('/patients')?[patient]:[];
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
   }
   return route.abort();
  });
  const page=await context.newPage(),errors=[];let requests=0;
  page.on('pageerror',error=>errors.push(error.message));page.on('request',request=>{if(new URL(request.url()).port==='4302')requests++;});
  await page.goto('http://127.0.0.1:4300/dashboard');await page.getByText(/Visao geral da clinica/i).first().waitFor({timeout:30000});assert.equal(requests,0);
  await page.evaluate(()=>{history.pushState({},'','/pacientes');dispatchEvent(new PopStateEvent('popstate'));});
  await page.getByRole('heading',{name:'Pacientes cadastrados'}).waitFor({timeout:30000});await page.getByText('Pessoa Sintetica').first().waitFor({timeout:30000});assert.ok(requests>0);
  await page.getByRole('link',{name:'Cadastrar paciente'}).click();await page.getByRole('heading',{name:'Ficha inicial do paciente'}).first().waitFor({timeout:30000});
  await page.evaluate(()=>{history.pushState({},'','/pacientes/editar/patient-1');dispatchEvent(new PopStateEvent('popstate'));});
  await page.getByRole('heading',{name:'Pessoa Sintetica'}).waitFor({timeout:30000});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.deepEqual(errors,[]);
  await context.route('http://localhost:4302/**',route=>route.abort());const failure=await context.newPage();
  await failure.goto('http://127.0.0.1:4300/pacientes');await failure.getByText(/Ops! Algo deu errado/i).first().waitFor({timeout:30000});
  await failure.goto('http://127.0.0.1:4300/login');await failure.getByText(/Bem-vindo/i).first().waitFor({timeout:30000});
  console.log('PASS pacientes: listagem, cadastro e edicao simulados; falha isolada');await context.close();
 } finally {await browser.close();}
})().catch(error=>{console.error(error.message);process.exitCode=1});
