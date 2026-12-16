const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const shell = path.resolve(process.env.NF_SHELL_BROWSER || path.join(__dirname, '../../dist/vyracare-app-shell/browser'));
const dashboard = path.resolve(process.env.NF_DASHBOARD_BROWSER || '../dashboard/dist/vyracare-app-dashboard-mfe/browser');
const user = path.resolve(process.env.NF_USER_BROWSER || '../user/dist/vyracare-app-user-mfe/browser');
const profile = path.resolve(process.env.NF_PROFILE_BROWSER || '../profile/dist/vyracare-app-profile-mfe/browser');
const proceedings = path.resolve(process.env.NF_PROCEEDINGS_BROWSER || '../proceedings/dist/vyracare-app-proceedings-mfe/browser');
const finance = path.resolve(process.env.NF_FINANCE_BROWSER || '../finance/dist/vyracare-app-finance-mfe/browser');
const releasePrefix = `/releases/dev/${'a'.repeat(40)}/${'b'.repeat(64)}/native/`;

function mapRequestPath(pathname, { isRemote = false, prefix = releasePrefix, nativeDirectory = '/native' } = {}) {
  if (!isRemote || !pathname.startsWith(prefix)) return pathname;

  return `${nativeDirectory}/${pathname.slice(prefix.length)}`;
}

function createStaticHandler(root, { isRemote = false, prefix = releasePrefix } = {}) {
  const resolvedRoot = path.resolve(root);
  // The pinned archive workflow passes the native directory itself. The
  // current-build workflow passes its parent, which contains native/.
  const nativeDirectory = isRemote && fs.existsSync(path.join(resolvedRoot, 'remoteEntry.json'))
    ? ''
    : '/native';
  return (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (isRemote && pathname === '/pointers/dev/current.json') {
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      return res.end(JSON.stringify({ nativeEntry: `http://localhost:${req.socket.localPort}${prefix}remoteEntry.json` }));
    }

    const route = mapRequestPath(pathname, { isRemote, prefix, nativeDirectory });
    let file = path.resolve(resolvedRoot, `.${route}`);
    if (!file.startsWith(`${resolvedRoot}${path.sep}`) && file !== resolvedRoot) {
      res.writeHead(403).end();
      return;
    }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      if (path.extname(route)) {
        res.writeHead(404).end();
        return;
      }
      file = path.join(resolvedRoot, 'index.html');
    }

    const extension = path.extname(file);
    res.setHeader('Content-Type', ({
      '.js': 'text/javascript',
      '.mjs': 'text/javascript',
      '.json': 'application/json',
      '.css': 'text/css',
      '.html': 'text/html',
      '.svg': 'image/svg+xml',
      '.woff2': 'font/woff2',
    })[extension] || 'application/octet-stream');
    fs.createReadStream(file).on('error', () => res.writeHead(404).end()).pipe(res);
  };
}

function startPilotServers() {
  const servers = [
    [4300, shell, false],
    [4301, dashboard, true],
    [4302, user, true],
    [4303, profile, true],
    [4304, proceedings, true],
    [4305, finance, true],
  ];
  for (const [port, root, isRemote] of servers) {
    http.createServer(createStaticHandler(root, { isRemote })).listen(port, '127.0.0.1', () => console.log(`pilot ${port}`));
  }
}

if (require.main === module) startPilotServers();

module.exports = { createStaticHandler, mapRequestPath, releasePrefix };
