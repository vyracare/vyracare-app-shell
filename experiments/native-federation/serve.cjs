const http=require('http'),fs=require('fs'),path=require('path');
const shell=path.resolve(__dirname,'../../dist/vyracare-app-shell/browser');
const dashboard=path.resolve(process.env.NF_DASHBOARD_BROWSER||'../dashboard/dist/vyracare-app-dashboard-mfe/browser');
const user=path.resolve(process.env.NF_USER_BROWSER||'../user/dist/vyracare-app-user-mfe/browser');
const profile=path.resolve(process.env.NF_PROFILE_BROWSER||'../profile/dist/vyracare-app-profile-mfe/browser');
const proceedings=path.resolve(process.env.NF_PROCEEDINGS_BROWSER||'../proceedings/dist/vyracare-app-proceedings-mfe/browser');
const finance=path.resolve(process.env.NF_FINANCE_BROWSER||'../finance/dist/vyracare-app-finance-mfe/browser');
const prefix=`/releases/dev/${'a'.repeat(40)}/${'b'.repeat(64)}/native/`;
for(const [port,root] of [[4300,shell],[4301,dashboard],[4302,user],[4303,profile],[4304,proceedings],[4305,finance]])http.createServer((req,res)=>{
 const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
 res.setHeader('Access-Control-Allow-Origin','*');
 if([4301,4302,4303,4304,4305].includes(port) && pathname==='/pointers/dev/current.json') {res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');return res.end(JSON.stringify({nativeEntry:`http://localhost:${port}${prefix}remoteEntry.json`}))}
 const route=[4301,4302,4303,4304,4305].includes(port) && pathname.startsWith(prefix)?'/'+pathname.slice(prefix.length):pathname;
 let f=path.resolve(root,'.'+route);if(!f.startsWith(root+path.sep)&&f!==root){res.writeHead(403).end();return}
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){if(path.extname(route)){res.writeHead(404).end();return}f=path.join(root,'index.html')}
 const e=path.extname(f);res.setHeader('Content-Type',({'.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.woff2':'font/woff2'})[e]||'application/octet-stream');
 fs.createReadStream(f).on('error',()=>res.writeHead(404).end()).pipe(res)
}).listen(port,'127.0.0.1',()=>console.log(`pilot ${port}`));
