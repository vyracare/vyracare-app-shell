import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth/auth.service';

/** Directs authenticated users without a company to the onboarding flow. */
export const TenantContextGuard: CanActivateFn = () =>
  inject(AuthService).hasTenantContext() ? true : inject(Router).createUrlTree(['/onboarding/empresa']);
