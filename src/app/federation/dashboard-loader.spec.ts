import { TestBed } from '@angular/core/testing';
import { Routes } from '@angular/router';
import { routes } from '../app.routes';
import { ErrorComponent } from '../pages/error/error.component';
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
