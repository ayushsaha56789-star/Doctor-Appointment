import { Route } from '@angular/router';

/**
 * Route stub for a page scheduled in a later phase. Replaced by the real
 * `loadComponent` when that phase is built.
 */
export function soon(phase: number): Pick<Route, 'loadComponent' | 'data'> {
  return {
    loadComponent: () => import('../ui/coming-soon').then((m) => m.ComingSoon),
    data: { phase },
  };
}
