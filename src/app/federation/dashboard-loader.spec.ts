import { TestBed } from '@angular/core/testing';
import { Routes } from '@angular/router';
import { routes } from '../app.routes';
import { ErrorComponent } from '../pages/error/error.component';
import { environment } from '../../environments/environments';
import { loadDashboardRoutes, shouldUseLegacyDashboard } from './dashboard-loader';
import { NATIVE_FEDERATION } from './native-runtime.token';

describe('Native Federation dashboard route', () => {
  const loadDashboard = () => {
    const loader = routes.find(route => route.path === 'dashboard')?.loadChildren as () => Promise<Routes>;
    return TestBed.runInInjectionContext(loader);
  };

  it('loads routes from the injected federation instance', async () => {
    const expected: Routes = [{ path: 'example', component: ErrorComponent }];
    const loadRemoteModule = jest.fn().mockResolvedValue({ ROUTES: expected });
    TestBed.configureTestingModule({ providers: [{ provide: NATIVE_FEDERATION, useValue: { loadRemoteModule } }] });
    await expect(loadDashboard()).resolves.toBe(expected);
    expect(loadRemoteModule).toHaveBeenCalledWith('vyracare-app-dashboard-mfe', './Routes');
  });

  it('prefers Webpack only when the Native pointer and fallback entry are empty', () => {
    expect(shouldUseLegacyDashboard(environment)).toBe(false);
    expect(shouldUseLegacyDashboard({ dashboardReleasePointerUrl: '', dashboardNativeRemoteEntry: '' })).toBe(true);
    expect(shouldUseLegacyDashboard({ dashboardReleasePointerUrl: 'https://cdn.example.invalid/pointers/dev/current.json', dashboardNativeRemoteEntry: '' })).toBe(false);
    expect(shouldUseLegacyDashboard({ dashboardReleasePointerUrl: '', dashboardNativeRemoteEntry: 'https://cdn.example.invalid/remoteEntry.json' })).toBe(false);
  });

  it('loads the Webpack dashboard when Native Federation is not configured', async () => {
    const expected: Routes = [{ path: 'webpack-example', component: ErrorComponent }];
    const loadLegacy = jest.fn().mockResolvedValue({ routes: expected });
    const loadNative = jest.fn();
    await expect(loadDashboardRoutes({ useLegacy: true, loadLegacy, loadNative })).resolves.toBe(expected);
    expect(loadLegacy).toHaveBeenCalledTimes(1);
    expect(loadNative).not.toHaveBeenCalled();
  });

  it('returns the error route when the remote rejects', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [{ provide: NATIVE_FEDERATION, useValue: { loadRemoteModule: jest.fn().mockRejectedValue(new Error('offline')) } }] });
    await expect(loadDashboard()).resolves.toEqual([{ path: '**', component: ErrorComponent }]);
    log.mockRestore();
  });

  it('returns the error route if federation was not provided', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({});
    await expect(loadDashboard()).resolves.toEqual([{ path: '**', component: ErrorComponent }]);
    log.mockRestore();
  });
});
