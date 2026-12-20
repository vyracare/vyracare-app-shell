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
const SOURCE_REFS = Object.freeze({
  dashboard: 'develop',
  user: 'develop',
  profile: 'develop',
  proceedings: 'develop',
  finance: 'main',
});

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

  async function readSourceHeads() {
    const heads = new Map();
    for (const entry of lock.packages) {
      const refName = SOURCE_REFS[entry.name];
      if (!refName) throw new Error(`No source ref is configured for ${entry.name}.`);
      const url = `https://api.github.com/repos/${OWNER}/${entry.repository}/git/ref/heads/${refName}`;
      const response = await fetchImpl(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
        },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) {
        throw new Error(`GitHub returned HTTP ${response.status} while reading ${entry.repository}/${refName}.`);
      }

      const ref = await response.json();
      const sourceHead = ref && ref.object && ref.object.sha;
      if (typeof sourceHead !== 'string' || !SHA_PATTERN.test(sourceHead)) {
        throw new Error(`GitHub returned an invalid commit SHA for ${entry.repository}/${refName}.`);
      }
      heads.set(entry.repository, { ref: refName, sourceHead: sourceHead.toLowerCase() });
    }
    return heads;
  }

  const firstScan = await readSourceHeads();
  const secondScan = await readSourceHeads();
  for (const entry of lock.packages) {
    const first = firstScan.get(entry.repository);
    const second = secondScan.get(entry.repository);
    if (first.ref !== second.ref || first.sourceHead !== second.sourceHead) {
      throw new Error(`${entry.repository}/${second.ref} moved during the audit; rerun to capture a stable source snapshot.`);
    }
  }

  const packages = [];
  for (const entry of lock.packages) {
    const lockedCommit = entry.commit.toLowerCase();
    const { ref, sourceHead } = secondScan.get(entry.repository);
    const current = sourceHead === lockedCommit;
    packages.push({
      name: entry.name,
      repository: entry.repository,
      ref,
      lockedCommit,
      sourceHead,
      matchesLockedCommit: current,
      status: current ? 'current' : 'historical-pin',
    });
  }

  return {
    schemaVersion: 1,
    capturedAt: (options.now || (() => new Date()))().toISOString(),
    captureMethod: 'Two consecutive GitHub ref scans; moving source branches abort the audit.',
    purpose: 'Read-only comparison of immutable package-lock commits with the configured source branch for each remote.',
    packages,
  };
}

function formatSummary(manifest) {
  const rows = manifest.packages.map((entry) =>
    `| ${entry.name} | \`${entry.ref}\` | \`${entry.lockedCommit.slice(0, 12)}\` | \`${entry.sourceHead.slice(0, 12)}\` | ${entry.status} |`,
  );
  const stale = manifest.packages.filter((entry) => !entry.matchesLockedCommit).length;
  return [
    '### Native Federation: current source heads',
    '',
    `Captured ${manifest.capturedAt}. Historical lock entries differing from current heads: ${stale}/${manifest.packages.length}.`,
    '',
    '| Remote | Source ref | Locked commit | Current source | Status |',
    '| --- | --- | --- | --- | --- |',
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
