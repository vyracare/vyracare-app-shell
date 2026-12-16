const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { createStaticHandler } = require('./serve.cjs');

const remotes = [
  ['dashboard', 4201],
  ['user', 4202],
  ['profile', 4203],
  ['proceedings', 4204],
  ['finance', 4205],
];

function startWebpackServers() {
  for (const [name, port] of remotes) {
    const variable = `WEBPACK_${name.toUpperCase()}_BROWSER`;
    const root = path.resolve(process.env[variable] || '');
    if (!process.env[variable] || !fs.existsSync(path.join(root, 'remoteEntry.js'))) {
      throw new Error(`${variable} must point at a dual package root containing remoteEntry.js.`);
    }
    http.createServer(createStaticHandler(root)).listen(port, '127.0.0.1', () => console.log(`webpack ${name} ${port}`));
  }
}

if (require.main === module) startWebpackServers();

module.exports = { startWebpackServers };
