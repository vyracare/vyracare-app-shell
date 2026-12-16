const remotes = [
  ['dashboard', 'dashboardRemoteEntry', 4201],
  ['user', 'userRemoteEntry', 4202],
  ['profile', 'profileRemoteEntry', 4203],
  ['proceedings', 'proceedingsRemoteEntry', 4204],
  ['finance', 'financeRemoteEntry', 4205],
];

function resolveWebpackSmokeTargets(environmentSource) {
  const targets = remotes.map(([name, property, port]) => {
    const match = environmentSource.match(new RegExp(`\\b${property}\\s*:\\s*['"](https://[^'"]+/remoteEntry\\.js)['"]`));
    if (!match) throw new Error(`No HTTPS Webpack remoteEntry configured for ${property}.`);
    const entry = new URL(match[1]);
    return { name, host: entry.hostname, port, entryPath: entry.pathname };
  });
  const hosts = targets.map(target => target.host);
  if (new Set(hosts).size !== targets.length) throw new Error('Webpack remote hosts must be unique for isolated routing.');
  return targets;
}

module.exports = { resolveWebpackSmokeTargets };
