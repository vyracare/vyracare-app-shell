const test = require('node:test');
const assert = require('node:assert/strict');
const { resolveWebpackSmokeTargets } = require('./webpack-smoke-targets.cjs');

const environmentSource = `export const environment = {
  dashboardRemoteEntry: 'https://dashboard-dev.example/remoteEntry.js',
  userRemoteEntry: 'https://user-dev.example/remoteEntry.js',
  profileRemoteEntry: 'https://profile-dev.example/remoteEntry.js',
  proceedingsRemoteEntry: 'https://proceedings-dev.example/remoteEntry.js',
  financeRemoteEntry: 'https://finance-dev.example/remoteEntry.js'
};`;

test('maps all five configured Dev Webpack origins to isolated local ports', () => {
  assert.deepEqual(resolveWebpackSmokeTargets(environmentSource), [
    { name: 'dashboard', host: 'dashboard-dev.example', port: 4201, entryPath: '/remoteEntry.js' },
    { name: 'user', host: 'user-dev.example', port: 4202, entryPath: '/remoteEntry.js' },
    { name: 'profile', host: 'profile-dev.example', port: 4203, entryPath: '/remoteEntry.js' },
    { name: 'proceedings', host: 'proceedings-dev.example', port: 4204, entryPath: '/remoteEntry.js' },
    { name: 'finance', host: 'finance-dev.example', port: 4205, entryPath: '/remoteEntry.js' },
  ]);
});

test('fails closed when a remote host is missing or duplicated', () => {
  assert.throws(() => resolveWebpackSmokeTargets(environmentSource.replace(/\s*financeRemoteEntry:.*/, '')), /financeRemoteEntry/);
  const duplicateHosts = environmentSource.replace('user-dev.example', 'dashboard-dev.example');
  assert.throws(() => resolveWebpackSmokeTargets(duplicateHosts), /must be unique/);
});
