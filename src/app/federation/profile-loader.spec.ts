import { TestBed } from '@angular/core/testing';
import { Routes } from '@angular/router';
import { routes } from '../app.routes';
import { ErrorComponent } from '../pages/error/error.component';
import { NATIVE_FEDERATION } from './native-runtime.token';

describe('Native Federation profile route', () => {
  const loadProfile = () => {
    const loader = routes.find(route => route.path === 'cadastro/funcionarios')?.loadChildren as () => Promise<Routes>;
    return TestBed.runInInjectionContext(loader);
  };

  it('loads the profile routes from the injected runtime', async () => {
    const expected: Routes = [{ path: 'example', component: ErrorComponent }];
    const loadRemoteModule = jest.fn().mockResolvedValue({ ROUTES: expected });
    TestBed.configureTestingModule({ providers: [{ provide: NATIVE_FEDERATION, useValue: { loadRemoteModule } }] });
    await expect(loadProfile()).resolves.toBe(expected);
    expect(loadRemoteModule).toHaveBeenCalledWith('vyracare-app-profile-mfe', './Routes');
  });

  it('uses the controlled error route if the profile is unavailable', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    TestBed.configureTestingModule({ providers: [{ provide: NATIVE_FEDERATION, useValue: { loadRemoteModule: jest.fn().mockRejectedValue(new Error('offline')) } }] });
    await expect(loadProfile()).resolves.toEqual([{ path: '**', component: ErrorComponent }]);
    log.mockRestore();
  });
});
