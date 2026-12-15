#!/usr/bin/env node

const fs = require('node:fs/promises');
const path = require('node:path');

const DEFAULT_LOCK = path.join(__dirname, 'five-remotes-artifacts.lock.json');
const OWNER = 'vyracare';
const SHA_PATTERN = /^[0-9a-f]{40}$/i;
const EXPECTED_REMOTES = [
  ['dashboard', 'vyracare-app-dashboard-mfe'],
  ['user', 'vyracare-app-user-mfe'],
  ['profile', 'vyracare-app-profile-mfe'],
  ['proceedings', 'vyracare-app-proceedings-mfe'],
  ['finance', 'vyracare-app-finance-mfe'],
];

function validateLock(lock) {
  if (!lock || lock.schemaVersion !== 1 || !Array.isArray(lock.packages) || lock.packages.length !== 5) {
    throw new Error('Expected schemaVersion 1 and exactly five packages in the artifact lock.');
  }

  const names = new Set();
  const repositories = new Set();
  for (const entry of lock.packages) {
    if (!entry || typeof entry.name !== 'string' || typeof entry.repository !== 'string' || !SHA_PATTERN.test(entry.commit)) {
      throw new Error('Every package must have a name, repository, and 40 character source commit.');
    }
    if (names.has(entry.name) || repositories.has(entry.repository)) {
      throw new Error('Package names and repository names must be unique.');
    }
    if (!/^vyracare-app-[a-z0-9-]+$/.test(entry.repository)) {
      throw new Error(`Unexpected repository name: ${entry.repository}`);
    }
    names.add(entry.name);
    repositories.add(entry.repository);
  }

  const actual = new Set(lock.packages.map((entry) => `${entry.name}:${entry.repository}`));
  if (EXPECTED_REMOTES.some(([name, repository]) => !actual.has(`${name}:${repository}`))) {
    throw new Error('The lock must contain the canonical dashboard, user, profile, proceedings, and finance remotes.');
  }
}

async function createManifest(lock, options = {}) {
  validateLock(lock);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const token = options.token;
  if (!token) throw new Error('A read-only GitHub token is required to inspect private repository refs.');

  async function readDevelopHeads() {
    const heads = new Map();
    for (const entry of lock.packages) {
      const url = `https://api.github.com/repos/${OWNER}/${entry.repository}/git/ref/heads/develop`;
      const response = await fetchImpl(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        throw new Error(`GitHub returned HTTP ${response.status} while reading ${entry.repository}/develop.`);
      }

      const ref = await response.json();
      const developHead = ref && ref.object && ref.object.sha;
      if (typeof developHead !== 'string' || !SHA_PATTERN.test(developHead)) {
        throw new Error(`GitHub returned an invalid commit SHA for ${entry.repository}/develop.`);
      }
      heads.set(entry.repository, developHead.toLowerCase());
    }
    return heads;
  }

  const firstScan = await readDevelopHeads();
  const secondScan = await readDevelopHeads();
  for (const entry of lock.packages) {
    if (firstScan.get(entry.repository) !== secondScan.get(entry.repository)) {
      throw new Error(`${entry.repository}/develop moved during the audit; rerun to capture a stable source snapshot.`);
    }
  }

  const packages = [];
  for (const entry of lock.packages) {
    const lockedCommit = entry.commit.toLowerCase();
    const developHead = secondScan.get(entry.repository);
    const current = developHead === lockedCommit;
    packages.push({
      name: entry.name,
      repository: entry.repository,
      ref: 'develop',
      lockedCommit,
      developHead: developHead.toLowerCase(),
      matchesLockedCommit: current,
      status: current ? 'current' : 'historical-pin',
    });
  }

  return {
    schemaVersion: 1,
    capturedAt: (options.now || (() => new Date()))().toISOString(),
    captureMethod: 'Two consecutive GitHub ref scans; moving develop branches abort the audit.',
    purpose: 'Read-only comparison of immutable package-lock commits with current develop branch heads.',
    packages,
  };
}

function formatSummary(manifest) {
  const rows = manifest.packages.map((entry) =>
    `| ${entry.name} | \`${entry.lockedCommit.slice(0, 12)}\` | \`${entry.developHead.slice(0, 12)}\` | ${entry.status} |`,
  );
  const stale = manifest.packages.filter((entry) => !entry.matchesLockedCommit).length;
  return [
    '### Native Federation: current `develop` heads',
    '',
    `Captured ${manifest.capturedAt}. Historical lock entries differing from current heads: ${stale}/${manifest.packages.length}.`,
    '',
    '| Remote | Locked commit | Current develop | Status |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
    'This audit reads GitHub refs only. It does not build packages, validate runtime compatibility, publish, or deploy.',
    '',
  ].join('\n');
}

function parseArgs(argv) {
  const args = { lock: DEFAULT_LOCK };
  for (let index = 0; index < argv.length; index += 1) {
    const option = argv[index];
    if ((option === '--lock' || option === '--output' || option === '--summary') && argv[index + 1]) {
      args[option.slice(2)] = argv[index + 1];
      index += 1;
    } else {
      throw new Error(`Unknown or incomplete argument: ${option}`);
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const lock = JSON.parse(await fs.readFile(args.lock, 'utf8'));
  const manifest = await createManifest(lock, { token: process.env.GH_TOKEN || process.env.GITHUB_TOKEN });
  const json = `${JSON.stringify(manifest, null, 2)}\n`;
  if (args.output) await fs.writeFile(args.output, json, 'utf8');
  if (args.summary) await fs.appendFile(args.summary, formatSummary(manifest), 'utf8');
  process.stdout.write(json);
}

if (require.main === module) {
  main().catch((error) => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = { createManifest, formatSummary, validateLock };
