import { DestroyRef, Directive, ElementRef, PLATFORM_ID, inject, input } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';

type RevealKind = '' | 'up' | 'left' | 'right' | 'zoom';

/** One observer for the whole app; elements unobserve themselves once shown. */
let observer: IntersectionObserver | null = null;
const callbacks = new WeakMap<Element, () => void>();

function sharedObserver(): IntersectionObserver {
  observer ??= new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        callbacks.get(entry.target)?.();
        observer?.unobserve(entry.target);
        callbacks.delete(entry.target);
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
  );
  return observer;
}

/**
 * Fades an element in as it scrolls into view (styles: .reveal in _animations.scss).
 * <section meReveal>…</section> · <div meReveal="left" [revealIndex]="i">…</div>
 * With reduced motion the transition collapses to 1 ms, so content appears instantly.
 */
@Directive({
  selector: '[meReveal]',
  host: {
    class: 'reveal',
    '[class.reveal-left]': "kind() === 'left'",
    '[class.reveal-right]': "kind() === 'right'",
    '[class.reveal-zoom]': "kind() === 'zoom'",
    '[style.--i]': 'revealIndex()',
  },
})
export class Reveal {
  readonly kind = input<RevealKind>('', { alias: 'meReveal' });
  /** Position in a group, for a staggered delay (90 ms each). */
  readonly revealIndex = input(0);

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    if (!isPlatformBrowser(inject(PLATFORM_ID)) || typeof IntersectionObserver === 'undefined') {
      el.classList.add('is-visible');
      return;
    }
    const io = sharedObserver();
    callbacks.set(el, () => el.classList.add('is-visible'));
    io.observe(el);
    inject(DestroyRef).onDestroy(() => {
      io.unobserve(el);
      callbacks.delete(el);
    });
  }
}
