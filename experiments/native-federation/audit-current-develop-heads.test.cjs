const test = require('node:test');
const assert = require('node:assert/strict');

const { createManifest, formatSummary, validateLock } = require('./audit-current-develop-heads.cjs');

const commit = (digit) => digit.repeat(40);
const lock = {
  schemaVersion: 1,
  packages: [
    ['dashboard', 'vyracare-app-dashboard-mfe', '1'],
    ['user', 'vyracare-app-user-mfe', '2'],
    ['profile', 'vyracare-app-profile-mfe', '3'],
    ['proceedings', 'vyracare-app-proceedings-mfe', '4'],
    ['finance', 'vyracare-app-finance-mfe', '5'],
  ].map(([name, repository, digit]) => ({ name, repository, commit: commit(digit) })),
};

test('records configured source refs and flags historical lock commits without failing', async () => {
  const requests = [];
  const manifest = await createManifest(lock, {
    token: 'test-read-token',
    now: () => new Date('2026-12-15T12:00:00.000Z'),
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      const repo = new URL(url).pathname.split('/')[3];
      return {
        ok: true,
        json: async () => ({ object: { sha: repo === 'vyracare-app-dashboard-mfe' ? commit('1').toUpperCase() : commit('a') } }),
      };
    },
  });

  assert.equal(requests.length, 10);
  assert.ok(requests.every(({ options }) => options.headers.Authorization === 'Bearer test-read-token'));
  assert.equal(manifest.capturedAt, '2026-12-15T12:00:00.000Z');
  assert.equal(manifest.packages[0].status, 'current');
  assert.equal(manifest.packages[0].ref, 'develop');
  assert.equal(manifest.packages[0].sourceHead, commit('1'));
  assert.deepEqual(
    manifest.packages.slice(1).map(({ ref }) => ref),
    ['main', 'main', 'main', 'main'],
  );
  for (const repository of [
    'vyracare-app-user-mfe',
    'vyracare-app-profile-mfe',
    'vyracare-app-proceedings-mfe',
    'vyracare-app-finance-mfe',
  ]) {
    assert.match(requests.find(({ url }) => url.includes(repository)).url, /heads\/main$/);
  }
  assert.equal(manifest.packages[4].ref, 'main');
  assert.match(requests.find(({ url }) => url.includes('vyracare-app-finance-mfe')).url, /heads\/main$/);
  assert.ok(manifest.packages.slice(1).every(({ status }) => status === 'historical-pin'));
  assert.match(formatSummary(manifest), /Historical lock entries differing from current heads: 4\/5/);
});

test('rejects malformed lock entries before requesting GitHub', async () => {
  const malformed = structuredClone(lock);
  malformed.packages[2].commit = 'not-a-commit';
  assert.throws(() => validateLock(malformed), /40 character source commit/);
});

test('fails closed when GitHub denies ref access', async () => {
  await assert.rejects(
    createManifest(lock, {
      token: 'test-read-token',
      fetchImpl: async () => ({ ok: false, status: 403 }),
    }),
    /HTTP 403 while reading vyracare-app-dashboard-mfe\/develop/,
  );
});

test('fails closed when a response does not contain a full commit SHA', async () => {
  await assert.rejects(
    createManifest(lock, {
      token: 'test-read-token',
      fetchImpl: async () => ({ ok: true, json: async () => ({ object: { sha: 'short' } }) }),
    }),
    /invalid commit SHA for vyracare-app-dashboard-mfe\/develop/,
  );
});

test('fails closed when a configured source branch moves between the two scans', async () => {
  let requests = 0;
  await assert.rejects(
    createManifest(lock, {
      token: 'test-read-token',
      fetchImpl: async (url) => {
        requests += 1;
        const repo = new URL(url).pathname.split('/')[3];
        const movedFinanceHead = requests > 5 && repo === 'vyracare-app-finance-mfe';
        return {
          ok: true,
          json: async () => ({ object: { sha: movedFinanceHead ? commit('f') : commit('a') } }),
        };
      },
    }),
    /vyracare-app-finance-mfe\/main moved during the audit/,
  );
  assert.equal(requests, 10);
});
