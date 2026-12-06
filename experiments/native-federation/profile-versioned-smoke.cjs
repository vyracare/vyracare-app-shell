const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require('playwright-core');
const shell=path.resolve(__dirname,'../../dist/vyracare-app-shell/browser');
const dashboard=path.resolve(process.env.NF_DASHBOARD_BROWSER||'../dashboard/dist/vyracare-app-dashboard-mfe/browser');
function artifact(root){
 if(!root)throw Error('Informe OLD_PROFILE_PACKAGE e NEW_PROFILE_PACKAGE');
 root=path.resolve(root);
 const data=fs.readFileSync(path.join(root,'artifact-provenance.json'));
 const metadata=JSON.parse(data);
 if(metadata.environment!=='dev'||!/^[a-f0-9]{40}$/.test(metadata.commit))throw Error('Artefato deve ser de dev');
 const digest=crypto.createHash('sha256').update(data).digest('hex');
 return {root:path.join(root,'native'),prefix:`/releases/dev/${metadata.commit}/${digest}/native/`};
}
const old=artifact(process.env.OLD_PROFILE_PACKAGE),next=artifact(process.env.NEW_PROFILE_PACKAGE);
if(old.prefix===next.prefix)throw Error('As releases devem ser diferentes');
const types={'.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.woff2':'font/woff2'};
function serve(root,route,res){let file=path.resolve(root,'.'+route);if(!file.startsWith(root+path.sep)&&file!==root)return res.writeHead(403).end();if((!fs.existsSync(file)||fs.statSync(file).isDirectory())&&!path.extname(route))file=path.join(root,'index.html');if(!fs.existsSync(file)||!fs.statSync(file).isFile())return res.writeHead(404).end();res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(res)}
function listen(port,handler){return new Promise((resolve,reject)=>{const s=http.createServer(handler);s.on('error',reject);s.listen(port,'127.0.0.1',()=>resolve(s));});}
(async()=>{
 const servers=[];let browser,current=old,bad=false,pointerRequests=0;
 try{
  servers.push(await listen(4300,(req,res)=>serve(shell,decodeURIComponent(new URL(req.url,'http://localhost').pathname),res)));
  servers.push(await listen(4301,(req,res)=>{const u=new URL(req.url,'http://localhost');res.setHeader('Access-Control-Allow-Origin','*');if(u.pathname==='/pointers/dev/current.json'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({nativeEntry:`http://localhost:4301/releases/dev/${'a'.repeat(40)}/${'b'.repeat(64)}/native/remoteEntry.json`}))}const prefix=`/releases/dev/${'a'.repeat(40)}/${'b'.repeat(64)}/native/`;return serve(dashboard,u.pathname.startsWith(prefix)?'/'+u.pathname.slice(prefix.length):u.pathname,res)}));
  servers.push(await listen(4303,(req,res)=>{const u=new URL(req.url,'http://localhost');res.setHeader('Access-Control-Allow-Origin','*');if(u.pathname==='/pointers/dev/current.json'){pointerRequests++;res.setHeader('Cache-Control','public, max-age=3600');res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({nativeEntry:bad?'https://untrusted.invalid/remoteEntry.json':`http://localhost:4303${current.prefix}remoteEntry.json`}))}for(const item of [old,next])if(u.pathname.startsWith(item.prefix))return serve(item.root,'/'+u.pathname.slice(item.prefix.length),res);return res.writeHead(404).end()}));
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const context=await browser.newContext({viewport:{width:375,height:812},isMobile:true});
  const payload=Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+3600,tenant_id:'synthetic',membership_id:'synthetic',tenant_role:'Owner'})).toString('base64url');
  await context.addInitScript(token=>localStorage.setItem('jwtToken',token),`e30.${payload}.test`);
  await context.route('**/*',route=>{const u=new URL(route.request().url());if(['localhost','127.0.0.1'].includes(u.hostname)&&['4300','4301','4303'].includes(u.port))return route.continue();if((u.hostname.endsWith('.execute-api.us-east-1.amazonaws.com')||(['localhost','127.0.0.1'].includes(u.hostname)&&/^5\d{3}$/.test(u.port)))&&route.request().method()==='GET')return route.fulfill({status:200,contentType:'application/json',body:'[]'});return route.abort()});
  async function open(release,label){
   current=release;const page=await context.newPage(),requests=[],errors=[];page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
   await page.goto('http://127.0.0.1:4300/cadastro/funcionarios');await page.getByRole('heading',{name:'Funcionários cadastrados'}).waitFor({timeout:30000});
   assert.ok(requests.includes(`http://localhost:4303${release.prefix}remoteEntry.json`));assert.deepEqual(errors,[]);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);console.log(`PASS perfil versionado: ${label}`);return {page,requests,errors};
  }
  const first=await open(old,'old');
  const second=await open(next,'new');
  assert.equal(pointerRequests,2,'Cada nova pagina deve consultar o ponteiro, mesmo com cache permitido na resposta');console.log('PASS perfil: ponteiro atualizado apesar do cache do navegador');
  await first.page.evaluate(()=>{history.pushState({},'', '/dashboard');dispatchEvent(new PopStateEvent('popstate'));});
  await first.page.getByText(/Visao geral da clinica/i).first().waitFor({timeout:30000});
  await first.page.evaluate(()=>{history.pushState({},'', '/cadastro/funcionarios');dispatchEvent(new PopStateEvent('popstate'));});
  await first.page.getByRole('heading',{name:'Funcionários cadastrados'}).waitFor({timeout:30000});
  assert.ok(!first.requests.includes(`http://localhost:4303${next.prefix}remoteEntry.json`),'Sessao antiga nao deve carregar release nova');
  assert.deepEqual(first.errors,[]);console.log('PASS sessao existente permanece na release anterior');
  const rollback=await open(old,'rollback');
  assert.equal(pointerRequests,3,'Rollback deve consultar o ponteiro novamente');
  await Promise.all([first.page.close(),second.page.close(),rollback.page.close()]);
  bad=true;const failure=await context.newPage();await failure.goto('http://127.0.0.1:4300/cadastro/funcionarios');await failure.getByText(/Ops! Algo deu errado/i).first().waitFor({timeout:30000});console.log('PASS perfil: ponteiro com origem nao confiavel rejeitado');
  bad=false;await failure.getByRole('button',{name:'Tentar novamente'}).click();await failure.getByRole('heading',{name:'Funcionários cadastrados'}).waitFor({timeout:30000});console.log('PASS perfil: recuperacao apos recarregar');await failure.close();await context.close();
 } finally {if(browser)await browser.close();await Promise.all(servers.map(server=>new Promise(resolve=>server.close(resolve))))}
})().catch(error=>{console.error(error.message);process.exitCode=1});
