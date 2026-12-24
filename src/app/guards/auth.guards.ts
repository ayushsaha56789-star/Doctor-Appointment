import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { safeReturnUrl } from '@features/auth/auth-validators';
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

/**
 * Login and register pages: signed-in users go straight on, to `returnUrl` when it is one of
 * their own pages, otherwise to their dashboard. A sign-in that came back from the server, such
 * as after the browser-only demo was used while it was down, then lands where it was.
 */
export const guestGuard: CanMatchFn = (_route, _segments, current) => {
  const auth = inject(AuthService);
  if (!auth.isLoggedIn()) return true;
  const role = auth.role();
  const home = auth.homeFor(role);
  const returnUrl = current?.queryParamMap.get('returnUrl');
  return inject(Router).parseUrl(role ? safeReturnUrl(returnUrl, role, home) : home);
};
