import { TestBed } from '@angular/core/testing';
import { Routes } from '@angular/router';
import { routes } from '../app.routes';
import { ErrorComponent } from '../pages/error/error.component';
import { NATIVE_FEDERATION } from './native-runtime.token';
import { resolveNativeRelease } from './release-resolver';

jest.mock('./release-resolver', () => ({ resolveNativeRelease: jest.fn() }));

describe('Native Federation profile route', () => {
  beforeEach(() => { jest.mocked(resolveNativeRelease).mockResolvedValue('http://localhost:4303/remoteEntry.json'); });
  const loadProfile = () => {
    const loader = routes.find(route => route.path === 'cadastro/funcionarios')?.loadChildren as () => Promise<Routes>;
    return TestBed.runInInjectionContext(loader);
  };

  it('loads the profile routes from the injected runtime', async () => {
    const expected: Routes = [{ path: 'example', component: ErrorComponent }];
    const loadRemoteModule = jest.fn().mockResolvedValue({ ROUTES: expected });
    const initRemoteEntry = jest.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({ providers: [{ provide: NATIVE_FEDERATION, useValue: { loadRemoteModule, initRemoteEntry } }] });
    await expect(loadProfile()).resolves.toBe(expected);
    expect(initRemoteEntry).toHaveBeenCalledWith('http://localhost:4303/remoteEntry.json', 'vyracare-app-profile-mfe');
    expect(loadRemoteModule).toHaveBeenCalledWith('vyracare-app-profile-mfe', './Routes');
  });

  it('rejects an invalid pointer before registering a remote', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const initRemoteEntry = jest.fn();
    jest.mocked(resolveNativeRelease).mockRejectedValue(new Error('invalid pointer'));
    TestBed.configureTestingModule({ providers: [{ provide: NATIVE_FEDERATION, useValue: { initRemoteEntry, loadRemoteModule: jest.fn() } }] });
    await expect(loadProfile()).resolves.toEqual([{ path: '**', component: ErrorComponent }]);
    expect(initRemoteEntry).not.toHaveBeenCalled();
    log.mockRestore();
  });
  it('uses the controlled error route if the profile is unavailable', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [{ provide: NATIVE_FEDERATION, useValue: { initRemoteEntry: jest.fn().mockRejectedValue(new Error('offline')), loadRemoteModule: jest.fn() } }] });
    await expect(loadProfile()).resolves.toEqual([{ path: '**', component: ErrorComponent }]);
    log.mockRestore();
  });
});
