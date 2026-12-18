import { DOCUMENT, Injectable, inject } from '@angular/core';
import { SettingsService } from './settings.service';

/**
 * Feeds the mouse position to [data-glow] cards as --mx / --my, so their soft
 * highlight (see _refresh.scss) follows the pointer. One document listener,
 * at most one update per frame. Touch screens and reduced motion skip it.
 */
@Injectable({ providedIn: 'root' })
export class PointerGlowService {
  private readonly doc = inject(DOCUMENT);
  private readonly settings = inject(SettingsService);
  private started = false;
  private frame = 0;
  private last: PointerEvent | null = null;

  init(): void {
    const win = this.doc.defaultView;
    if (this.started || !win?.matchMedia?.('(hover: hover) and (pointer: fine)').matches) return;
    this.started = true;
    this.doc.addEventListener(
      'pointermove',
      (e) => {
        this.last = e;
        this.frame ||= win.requestAnimationFrame(() => this.apply());
      },
      { passive: true },
    );
  }

  private apply(): void {
    this.frame = 0;
    const e = this.last;
    if (!e || e.pointerType !== 'mouse' || this.settings.reducedMotion()) return;
    const card = (e.target as Element | null)?.closest<HTMLElement>('[data-glow]');
    if (!card) return;
    const r = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${Math.round(e.clientX - r.left)}px`);
    card.style.setProperty('--my', `${Math.round(e.clientY - r.top)}px`);
  }
}
