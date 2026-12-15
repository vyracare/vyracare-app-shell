import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { AuthService } from '../services/auth/auth.service';

const requireAuthentication = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  if (authService.isAuthenticated()) {
    return true;
  }

  return router.createUrlTree(['/login']);
};

export const AuthGuard: CanActivateFn = requireAuthentication;
export const AuthMatchGuard: CanMatchFn = requireAuthentication;
