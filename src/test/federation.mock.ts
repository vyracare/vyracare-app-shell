export const loadRemoteModule = jest.fn().mockRejectedValue(new Error('Remote unavailable in unit tests'));
export const loadLegacyRemote = jest.fn().mockRejectedValue(new Error('Remote unavailable in unit tests'));
