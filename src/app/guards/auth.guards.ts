import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import type { Role } from '@models';
import { AuthService } from '@services/auth.service';

/** Signed-in users only; others go to /login and come back afterwards. */
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  if (auth.isLoggedIn()) return true;
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};

/** Only the given role; signed-out users go to /login, other roles see "access denied". */
export function roleGuard(role: Role): CanActivateFn {
  return (_route, state) => {
    const auth = inject(AuthService);
    const router = inject(Router);
    if (!auth.isLoggedIn()) return router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
    if (auth.role() === role) return true;
    return router.createUrlTree(['/access-denied'], { queryParams: { from: state.url } });
  };
}

/** Login and register pages: signed-in users go straight to their dashboard. */
export const guestGuard: CanMatchFn = () => {
  const auth = inject(AuthService);
  if (!auth.isLoggedIn()) return true;
  return inject(Router).parseUrl(auth.homeFor(auth.role()));
};
