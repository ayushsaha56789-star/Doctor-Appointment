import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const W = 120;
const H = 36;
const PAD = 5;

/**
 * Tiny trend line for stat cards: history in a de-emphasised hue, the current
 * period (last point) in the accent with a ringed end-dot. Decorative; the card
 * states the trend in text for screen readers.
 */
@Component({
  selector: 'me-sparkline',
  template: `
    <div class="plot">
    <svg [attr.viewBox]="'0 0 ' + w + ' ' + h" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path class="area" [attr.d]="geometry().area" />
      <path class="line" [attr.d]="geometry().history" />
      <path class="line current" [attr.d]="geometry().current" />
    </svg>
    @if (geometry().end; as end) {
      <span class="dot" [style.left.%]="(end.x / w) * 100" [style.top.%]="(end.y / h) * 100"></span>
    }
    </div>
  `,
  host: { 'aria-hidden': 'true' },
  styles: `
    :host {
      display: block;
      width: 100%;
    }
    .plot {
      position: relative;
      height: 2.25rem;
    }
    svg {
      display: block;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .line {
      fill: none;
      stroke: var(--series-muted);
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
      vector-effect: non-scaling-stroke;
      --len: 1200;
      stroke-dasharray: 1200;
      stroke-dashoffset: 1200;
      animation: me-draw 1.1s var(--ease-out) 0.15s forwards;
    }
    .line.current {
      stroke: var(--series-1);
      animation-delay: 0.9s;
      animation-duration: 0.5s;
    }
    .area {
      fill: var(--series-1);
      opacity: 0.1;
      animation: me-fade-in 0.8s var(--ease-out) 0.6s both;
    }
    /* HTML dot so it stays round when the SVG stretches. */
    .dot {
      position: absolute;
      width: 8px;
      height: 8px;
      margin: -4px 0 0 -4px;
      border-radius: 50%;
      background: var(--series-1);
      box-shadow: 0 0 0 2px var(--surface);
      animation: me-pop var(--dur-4) var(--ease-spring) 1.25s both;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sparkline {
  readonly data = input.required<readonly number[]>();
  protected readonly w = W;
  protected readonly h = H;

  protected readonly geometry = computed(() => {
    const values = this.data();
    if (values.length < 2) return { area: '', history: '', current: '', end: null };
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const pts = values.map((v, i) => ({
      x: (i / (values.length - 1)) * W,
      y: PAD + (1 - (v - min) / span) * (H - PAD * 2),
    }));
    const path = (list: typeof pts) => list.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
    const end = pts[pts.length - 1];
    return {
      area: `${path(pts)}L${W},${H}L0,${H}Z`,
      history: path(pts.slice(0, -1)),
      current: path(pts.slice(-2)),
      end,
    };
  });
}
