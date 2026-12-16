import { DestroyRef, Directive, ElementRef, effect, inject, input, untracked } from '@angular/core';
import { SettingsService } from '@core/settings.service';

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Animates a number counting up to its value when it first scrolls into view,
 * and from the old value to the new one when it changes afterwards.
 *
 * <span aria-hidden="true" [meCountUp]="1284" [countFormat]="fmt"></span>
 * <span class="sr-only">{{ fmt(1284) }}</span>
 *
 * The visible text changes many times a second, so pair it with a hidden final
 * value for screen readers (me-stat-card does this).
 */
@Directive({ selector: '[meCountUp]' })
export class CountUp {
  readonly value = input.required<number>({ alias: 'meCountUp' });
  readonly format = input<(n: number) => string>((n) => Math.round(n).toLocaleString(), { alias: 'countFormat' });
  readonly duration = input(900, { alias: 'countDuration' });

  private readonly el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly settings = inject(SettingsService);
  private shown = 0;
  private frame = 0;
  private seen = false;
  private io: IntersectionObserver | null = null;

  constructor() {
    effect(() => {
      const target = this.value();
      const format = this.format();
      untracked(() => {
        if (!this.seen) {
          this.el.textContent = format(0);
          this.waitForView(target);
        } else {
          this.animate(this.shown, target);
        }
      });
    });
    inject(DestroyRef).onDestroy(() => {
      cancelAnimationFrame(this.frame);
      this.io?.disconnect();
    });
  }

  private waitForView(target: number): void {
    if (this.io) return;
    if (typeof IntersectionObserver === 'undefined') {
      this.seen = true;
      return this.animate(0, target);
    }
    this.io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        this.io?.disconnect();
        this.io = null;
        this.seen = true;
        this.animate(0, this.value());
      },
      { threshold: 0.4 },
    );
    this.io.observe(this.el);
  }

  private animate(from: number, to: number): void {
    cancelAnimationFrame(this.frame);
    const format = this.format();
    if (this.settings.reducedMotion() || from === to) {
      this.shown = to;
      this.el.textContent = format(to);
      return;
    }
    const start = performance.now();
    const duration = this.duration();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      this.shown = from + (to - from) * easeOutCubic(t);
      this.el.textContent = format(t === 1 ? to : this.shown);
      if (t < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
}
