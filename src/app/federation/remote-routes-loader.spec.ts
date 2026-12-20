import type { NativeFederationResult } from '@angular-architects/native-federation';
import { Routes } from '@angular/router';
import { ErrorComponent } from '../pages/error/error.component';
import { FederatedRemoteRouteConfig, loadFederatedRoutes } from './remote-routes-loader';

const config: FederatedRemoteRouteConfig = {
  label: 'remote failed',
  remoteName: 'vyracare-app-dashboard-mfe',
  legacyRemoteEntry: 'https://dashboard.example.invalid/remoteEntry.js',
  pointerUrl: 'https://dashboard.example.invalid/pointers/dev/current.json',
  allowedOrigin: 'https://dashboard.example.invalid',
  environment: 'dev',
  allowInsecureLocalhost: false,
  fallbackEntry: ''
};

describe('loadFederatedRoutes', () => {
  it('keeps Webpack selected when the Native runtime is absent, even with a configured pointer', async () => {
    const routes: Routes = [{ path: 'home', component: ErrorComponent }];
    const legacyLoader = jest.fn().mockResolvedValue({ ROUTES: routes });
    const resolveRelease = jest.fn();

    await expect(loadFederatedRoutes(config, null, legacyLoader, resolveRelease)).resolves.toBe(routes);
    expect(legacyLoader).toHaveBeenCalledTimes(1);
    expect(resolveRelease).not.toHaveBeenCalled();
  });

  it('resolves and loads the configured Native remote when the runtime is present', async () => {
    const routes: Routes = [{ path: 'home', component: ErrorComponent }];
    const runtime = {
      initRemoteEntry: jest.fn().mockResolvedValue(undefined),
      loadRemoteModule: jest.fn().mockResolvedValue({ routes })
    } as unknown as NativeFederationResult;
    const legacyLoader = jest.fn();
    const resolveRelease = jest.fn().mockResolvedValue('https://dashboard.example.invalid/releases/dev/a/remoteEntry.json');

    await expect(loadFederatedRoutes(config, runtime, legacyLoader, resolveRelease)).resolves.toBe(routes);
    expect(resolveRelease).toHaveBeenCalledWith(config);
    expect(runtime.initRemoteEntry).toHaveBeenCalledWith('https://dashboard.example.invalid/releases/dev/a/remoteEntry.json', config.remoteName);
    expect(runtime.loadRemoteModule).toHaveBeenCalledWith(config.remoteName, './Routes');
    expect(legacyLoader).not.toHaveBeenCalled();
  });

  it('returns the error route for an unavailable Native release without falling back to Webpack', async () => {
    const runtime = {
      initRemoteEntry: jest.fn(),
      loadRemoteModule: jest.fn()
    } as unknown as NativeFederationResult;
    const legacyLoader = jest.fn();

    const routes = await loadFederatedRoutes(config, runtime, legacyLoader, jest.fn().mockResolvedValue(null));

    expect(routes).toEqual([{ path: '**', component: ErrorComponent }]);
    expect(runtime.initRemoteEntry).not.toHaveBeenCalled();
    expect(legacyLoader).not.toHaveBeenCalled();
  });

  it('returns the error route when Native initialization fails', async () => {
    const runtime = {
      initRemoteEntry: jest.fn().mockRejectedValue(new Error('offline')),
      loadRemoteModule: jest.fn()
    } as unknown as NativeFederationResult;
    const legacyLoader = jest.fn();
    const resolveRelease = jest.fn().mockResolvedValue('https://dashboard.example.invalid/releases/dev/a/remoteEntry.json');

    const routes = await loadFederatedRoutes(config, runtime, legacyLoader, resolveRelease);

    expect(routes).toEqual([{ path: '**', component: ErrorComponent }]);
    expect(runtime.loadRemoteModule).not.toHaveBeenCalled();
    expect(legacyLoader).not.toHaveBeenCalled();
  });
});
