import { Injectable, Signal, signal } from '@angular/core';

/** A signal that tracks a CSS media query. */
export function mediaSignal(query: string): Signal<boolean> {
  const mql = typeof matchMedia === 'function' ? matchMedia(query) : null;
  const state = signal(mql?.matches ?? false);
  mql?.addEventListener('change', (e) => state.set(e.matches));
  return state.asReadonly();
}

/** Breakpoints matching src/styles/_mixins.scss. */
@Injectable({ providedIn: 'root' })
export class Breakpoints {
  /** < 768px */
  readonly mobile = mediaSignal('(max-width: 767.98px)');
  /** ≥ 1024px */
  readonly desktop = mediaSignal('(min-width: 1024px)');
  readonly canHover = mediaSignal('(hover: hover)');
}
