import { DOCUMENT, Injectable, inject } from '@angular/core';

/** Reference-counted body scroll lock for modals and drawers. */
@Injectable({ providedIn: 'root' })
export class ScrollLock {
  private readonly doc = inject(DOCUMENT);
  private count = 0;

  lock(): void {
    if (this.count++ > 0) return;
    const root = this.doc.documentElement;
    const gap = window.innerWidth - root.clientWidth;
    root.style.overflow = 'hidden';
    if (gap > 0) root.style.paddingRight = `${gap}px`;
  }

  unlock(): void {
    if (this.count === 0 || --this.count > 0) return;
    const root = this.doc.documentElement;
    root.style.overflow = '';
    root.style.paddingRight = '';
  }
}
