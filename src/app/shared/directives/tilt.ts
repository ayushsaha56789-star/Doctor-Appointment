import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';
import { SettingsService } from '@core/settings.service';

/**
 * Tilts an illustration a few degrees toward the mouse, for a light 3D feel.
 * <me-hero-visual meTilt tiltArea=".hero" />: the pointer is tracked over the
 * closest `.hero` ancestor (or the element itself), and the element turns.
 * Mouse only; does nothing with reduced motion or on touch screens.
 */
@Directive({
  selector: '[meTilt]',
  host: { class: 'tilt' },
})
export class Tilt {
  /** Strongest turn, in degrees. */
  readonly maxTilt = input(6, { alias: 'meTilt', transform: (v: unknown) => (typeof v === 'number' ? v : Number(v) || 6) });
  /** Selector of the ancestor that tracks the pointer. Defaults to the element. */
  readonly tiltArea = input('');

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const settings = inject(SettingsService);
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const win = el.ownerDocument.defaultView;
      if (!win?.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
      const area = (this.tiltArea() && el.closest<HTMLElement>(this.tiltArea())) || el;
      let frame = 0;
      let last: PointerEvent | null = null;

      const apply = () => {
        frame = 0;
        if (!last || settings.reducedMotion()) return reset();
        const r = area.getBoundingClientRect();
        const x = Math.max(-1, Math.min(1, ((last.clientX - r.left) / r.width) * 2 - 1));
        const y = Math.max(-1, Math.min(1, ((last.clientY - r.top) / r.height) * 2 - 1));
        const max = this.maxTilt();
        el.style.setProperty('--tilt-x', `${(-y * max).toFixed(2)}deg`);
        el.style.setProperty('--tilt-y', `${(x * max).toFixed(2)}deg`);
        el.classList.add('tilting');
      };
      const move = (e: PointerEvent) => {
        if (e.pointerType !== 'mouse') return;
        last = e;
        frame ||= win.requestAnimationFrame(apply);
      };
      const reset = () => {
        last = null;
        el.classList.remove('tilting');
        el.style.removeProperty('--tilt-x');
        el.style.removeProperty('--tilt-y');
      };

      area.addEventListener('pointermove', move, { passive: true });
      area.addEventListener('pointerleave', reset);
      destroyRef.onDestroy(() => {
        if (frame) win.cancelAnimationFrame(frame);
        area.removeEventListener('pointermove', move);
        area.removeEventListener('pointerleave', reset);
      });
    });
  }
}
