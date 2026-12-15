import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';

import { AuthService } from '../services/auth/auth.service';

const requireFinanceReadAccess = () => {
  const auth = inject(AuthService);
  return auth.hasFinanceReadAccess() ? true : inject(Router).createUrlTree(['/dashboard']);
};

export const FinanceGuard: CanActivateFn = requireFinanceReadAccess;
export const FinanceMatchGuard: CanMatchFn = requireFinanceReadAccess;
