import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { routes } from './app.routes';
import { AuthService } from './services/auth/auth.service';

@Component({ standalone: true, template: '' })
class EmptyPage {}

describe('finance remote loading', () => {
  const auth = { isAuthenticated: jest.fn(), hasFinanceReadAccess: jest.fn() };
  const loadChildren = jest.fn();
  let router: Router;

  beforeEach(() => {
    jest.resetAllMocks();
    const finance = routes.find(route => route.path === 'financeiro');
    expect(finance).toBeDefined();
    loadChildren.mockResolvedValue([{ path: '', component: EmptyPage }]);
    TestBed.configureTestingModule({
      imports: [RouterTestingModule.withRoutes([
        { ...finance!, loadChildren },
        { path: 'login', component: EmptyPage },
        { path: 'dashboard', component: EmptyPage }
      ])],
      providers: [{ provide: AuthService, useValue: auth }]
    });
    router = TestBed.inject(Router);
  });

  it.each([
    ['anonymous', false, false, '/login'],
    ['member without finance permission', true, false, '/dashboard']
  ])('does not load the remote for %s', async (_role, authenticated, allowed, destination) => {
    auth.isAuthenticated.mockReturnValue(authenticated);
    auth.hasFinanceReadAccess.mockReturnValue(allowed);
    await router.navigateByUrl('/financeiro');
    expect(router.url).toBe(destination);
    expect(loadChildren).not.toHaveBeenCalled();
  });

  it('loads the remote for a permitted user', async () => {
    auth.isAuthenticated.mockReturnValue(true);
    auth.hasFinanceReadAccess.mockReturnValue(true);
    await router.navigateByUrl('/financeiro');
    expect(router.url).toBe('/financeiro');
    expect(loadChildren).toHaveBeenCalledTimes(1);
  });
});
