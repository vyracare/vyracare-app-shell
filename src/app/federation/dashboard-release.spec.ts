import { DashboardReleaseConfig, resolveDashboardRelease } from './dashboard-release';

const origin = 'https://dashboard.example.invalid';
const entry = `${origin}/releases/dev/${'a'.repeat(40)}/${'b'.repeat(64)}/native/remoteEntry.json`;
const base: DashboardReleaseConfig = { pointerUrl: `${origin}/pointers/dev/current.json`, allowedOrigin: origin, environment: 'dev', allowInsecureLocalhost: false, fallbackEntry: '' };
const originalFetch = globalThis.fetch;
function respond(value: unknown, contentType = 'application/json', ok = true): void {
  globalThis.fetch = jest.fn().mockResolvedValue({ ok, headers: { get: () => contentType }, text: async () => typeof value === 'string' ? value : JSON.stringify(value) } as unknown as Response);
}
afterEach(() => { globalThis.fetch = originalFetch; });

describe('resolveDashboardRelease', () => {
  it('uses an explicitly configured static entry when the pointer is disabled', async () => {
    expect(await resolveDashboardRelease({ ...base, pointerUrl: '', fallbackEntry: 'static' })).toBe('static');
    expect(await resolveDashboardRelease({ ...base, pointerUrl: '' })).toBeNull();
  });
  it('accepts a versioned entry from the configured origin and environment', async () => {
    respond({ nativeEntry: entry });
    expect(await resolveDashboardRelease(base)).toBe(entry);
    expect(globalThis.fetch).toHaveBeenCalledWith(`${origin}/pointers/dev/current.json`, expect.objectContaining({ cache: 'no-store', credentials: 'omit', redirect: 'error' }));
  });
  it.each([
    entry.replace(origin, 'https://other.example.invalid'),
    entry.replace('/dev/', '/production/'),
    `${entry}?cache=1`,
    entry.replace('/native/', '/other/'),
    'javascript:alert(1)'
  ])('rejects untrusted entries: %s', async nativeEntry => {
    respond({ nativeEntry });
    await expect(resolveDashboardRelease(base)).rejects.toThrow();
  });
  it('rejects invalid pointer configuration and insecure remote origins', async () => {
    await expect(resolveDashboardRelease({ ...base, pointerUrl: 'https://other.example.invalid/pointers/dev/current.json' })).rejects.toThrow();
    await expect(resolveDashboardRelease({ ...base, pointerUrl: `${origin}/pointers/hml/current.json` })).rejects.toThrow();
    await expect(resolveDashboardRelease({ ...base, pointerUrl: 'http://example.invalid/pointers/dev/current.json', allowedOrigin: 'http://example.invalid' })).rejects.toThrow();
  });
  it('rejects unavailable, HTML, invalid and oversized pointer responses', async () => {
    respond({}, 'text/html'); await expect(resolveDashboardRelease(base)).rejects.toThrow();
    respond({}, 'application/jsonp'); await expect(resolveDashboardRelease(base)).rejects.toThrow();
    respond({}, 'application/json', false); await expect(resolveDashboardRelease(base)).rejects.toThrow();
    respond('{'); await expect(resolveDashboardRelease(base)).rejects.toThrow();
    respond(' '.repeat(4097)); await expect(resolveDashboardRelease(base)).rejects.toThrow();
    respond({}); await expect(resolveDashboardRelease(base)).rejects.toThrow();
  });
  it('times out a stalled request even if fetch ignores abort', async () => {
    globalThis.fetch = jest.fn().mockReturnValue(new Promise(() => {}));
    await expect(resolveDashboardRelease({ ...base, timeoutMs: 5 })).rejects.toThrow('Tempo limite');
  });
  it.each(['dev', 'hml', 'production'] as const)('uses only the configured %s pointer and release', async environment => {
    const scopedEntry = entry.replace('/dev/', '/' + environment + '/');
    respond({ nativeEntry: scopedEntry });
    expect(await resolveDashboardRelease({ ...base, environment, pointerUrl: origin + '/pointers/' + environment + '/current.json' })).toBe(scopedEntry);
    const wrongEnvironment = environment === 'dev' ? 'hml' : 'dev';
    respond({ nativeEntry: entry.replace('/dev/', '/' + wrongEnvironment + '/') });
    await expect(resolveDashboardRelease({ ...base, environment, pointerUrl: origin + '/pointers/' + environment + '/current.json' })).rejects.toThrow();
  });
  it('only permits local HTTP when explicitly enabled', async () => {
    const local = 'http://localhost:4301';
    respond({ nativeEntry: entry.replace(origin, local) });
    await expect(resolveDashboardRelease({ ...base, pointerUrl: `${local}/pointers/dev/current.json`, allowedOrigin: local })).rejects.toThrow();
    expect(await resolveDashboardRelease({ ...base, pointerUrl: `${local}/pointers/dev/current.json`, allowedOrigin: local, allowInsecureLocalhost: true })).toBe(entry.replace(origin, local));
  });
});
