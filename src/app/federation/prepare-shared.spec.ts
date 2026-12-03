import { prepareShared } from './prepare-shared';

describe('prepareShared', () => {
  it('loads a singleton before marking it loaded and preserves its identity', async () => {
    const module = { token: {} };
    const get = jest.fn().mockResolvedValue(() => module);
    const original = { version: '1.0.0', get, shareConfig: { singleton: true, requiredVersion: '1.0.0' } };
    const prepared = await prepareShared({ example: [original] }, ['example']);
    const result = prepared.example[0] as typeof original & { loaded: boolean; lib: () => unknown };
    expect(get).toHaveBeenCalledTimes(1);
    expect(result.loaded).toBe(true);
    expect(result.lib()).toBe(module);
    expect(original).not.toHaveProperty('loaded');
  });

  it('rejects missing, ambiguous, or non-singleton global dependencies', async () => {
    const entry = { version: '1.0.0', get: async () => () => ({}), shareConfig: { singleton: true, requiredVersion: '1.0.0' } };
    await expect(prepareShared({}, ['example'])).rejects.toThrow('example');
    await expect(prepareShared({ example: [entry, entry] }, ['example'])).rejects.toThrow('example');
    await expect(prepareShared({ example: [{ ...entry, shareConfig: { ...entry.shareConfig, singleton: false } }] }, ['example'])).rejects.toThrow('example');
  });

  it('does not claim a dependency was loaded when its import fails', async () => {
    const entry = { version: '1.0.0', get: jest.fn().mockRejectedValue(new Error('offline')), shareConfig: { singleton: true, requiredVersion: '1.0.0' } };
    await expect(prepareShared({ example: [entry] }, ['example'])).rejects.toThrow('offline');
    expect(entry).not.toHaveProperty('loaded');
  });
});
