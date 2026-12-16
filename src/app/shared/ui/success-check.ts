import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Animated confirmation mark: a ring draws itself, the disc fills, the tick
 * strokes in and pulses once. Used on "Appointment booked", "Payment complete".
 */
@Component({
  selector: 'me-success-check',
  template: `
    <span class="pulse"></span>
    <svg viewBox="0 0 52 52" aria-hidden="true" focusable="false">
      <circle class="ring" cx="26" cy="26" r="24" />
      <circle class="disc" cx="26" cy="26" r="24" />
      <path class="tick" d="M15 27.5l7.2 7.2L37.5 19" />
    </svg>
  `,
  host: {
    '[style.--size.px]': 'size()',
    '[attr.data-tone]': 'tone()',
    role: 'img',
    '[attr.aria-label]': 'label() || null',
    '[attr.aria-hidden]': 'label() ? null : "true"',
  },
  styles: `
    :host {
      --c: var(--success);
      position: relative;
      display: inline-grid;
      place-items: center;
      width: var(--size);
      height: var(--size);
    }
    :host([data-tone='primary']) {
      --c: var(--primary);
    }
    svg {
      position: relative;
      width: 100%;
      height: 100%;
      overflow: visible;
    }
    .ring {
      fill: none;
      stroke: var(--c);
      stroke-width: 2.5;
      --len: 151;
      stroke-dasharray: 151;
      stroke-dashoffset: 151;
      transform: rotate(-90deg);
      transform-origin: center;
      animation: me-draw 0.6s var(--ease-out) forwards;
    }
    .disc {
      fill: var(--c);
      transform-origin: center;
      transform: scale(0);
      animation: me-check-disc 0.45s var(--ease-spring) 0.45s forwards;
    }
    .tick {
      fill: none;
      stroke: var(--on-primary, #fff);
      stroke-width: 4.2;
      stroke-linecap: round;
      stroke-linejoin: round;
      --len: 34;
      stroke-dasharray: 34;
      stroke-dashoffset: 34;
      animation: me-draw 0.35s var(--ease-out) 0.8s forwards;
    }
    .pulse {
      position: absolute;
      inset: 0;
      border-radius: 50%;
      background: var(--c);
      opacity: 0;
      animation: me-check-pulse 1.1s var(--ease-out) 0.95s;
    }
    @keyframes me-check-disc {
      to {
        transform: scale(1);
      }
    }
    @keyframes me-check-pulse {
      0% {
        opacity: 0.35;
        transform: scale(1);
      }
      100% {
        opacity: 0;
        transform: scale(1.7);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SuccessCheck {
  readonly size = input(72);
  readonly tone = input<'success' | 'primary'>('success');
  /** Accessible name; leave empty when nearby text already says it. */
  readonly label = input('');
}
