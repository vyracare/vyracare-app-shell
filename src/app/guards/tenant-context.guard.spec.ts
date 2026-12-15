import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { RouterTestingModule } from '@angular/router/testing';
import { AuthService } from '../services/auth/auth.service';
import { TenantContextGuard } from './tenant-context.guard';

describe('TenantContextGuard', () => {
  const auth = { hasTenantContext: jest.fn() };
  beforeEach(() => TestBed.configureTestingModule({
    imports: [RouterTestingModule.withRoutes([])],
    providers: [{ provide: AuthService, useValue: auth }]
  }));
  it('allows a session with company context', () => {
    auth.hasTenantContext.mockReturnValue(true);
    expect(TestBed.runInInjectionContext(() => TenantContextGuard({} as never, {} as never))).toBe(true);
  });
  it('redirects a session without company context to onboarding', () => {
    auth.hasTenantContext.mockReturnValue(false);
    expect(TestBed.runInInjectionContext(() => TenantContextGuard({} as never, {} as never)))
      .toEqual(TestBed.inject(Router).createUrlTree(['/onboarding/empresa']));
  });
});
