import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { Toast, ToastKind, ToastService } from '@core/toast.service';
import { Icon } from './icon';

const ICONS: Record<ToastKind, string> = {
  success: 'circle-check',
  error: 'circle-x',
  warning: 'triangle-alert',
  info: 'info',
};

/**
 * Renders ToastService messages bottom-right (bottom-centre on phones). Errors
 * are announced assertively, everything else politely. Hovering or focusing a
 * toast pauses its countdown; the bar at the bottom shows the time left.
 */
@Component({
  selector: 'me-toast-host',
  imports: [Icon, TPipe],
  template: `
    <section class="stack" [attr.aria-label]="'toast.region' | t">
      <div class="live" aria-live="polite">{{ politeText() }}</div>
      <div class="live" aria-live="assertive">{{ alertText() }}</div>
      @for (t of service.toasts(); track t.id) {
        <div
          class="toast"
          [attr.data-kind]="t.kind"
          animate.enter="toast-in"
          animate.leave="toast-out"
          (pointerenter)="service.pause(t.id)"
          (pointerleave)="service.resume(t.id)"
          (focusin)="service.pause(t.id)"
          (focusout)="service.resume(t.id)"
        >
          <span class="ico"><me-icon [name]="icon(t)" [size]="20" /></span>
          <div class="text">
            <p class="title">{{ t.title }}</p>
            @if (t.message) {
              <p class="msg">{{ t.message }}</p>
            }
            @if (t.action) {
              <button type="button" class="action" (click)="run(t)">{{ t.action.label }}</button>
            }
          </div>
          <button type="button" class="icon-btn close" (click)="service.dismiss(t.id)" [attr.aria-label]="'common.dismiss' | t">
            <me-icon name="x" [size]="16" />
          </button>
          @if (t.duration > 0) {
            <span class="timer" [style.animation-duration.ms]="t.duration"></span>
          }
        </div>
      }
    </section>
  `,
  styles: `
    :host {
      position: fixed;
      right: 1.25rem;
      /* Above the bottom navigation on tablets and phones (set by the app shell), and above
         the MediAssist button while it shows (set by the launcher). Both default to 0. */
      bottom: calc(1.25rem + var(--me-bottom-nav-h, 0px) + var(--me-toast-lift, 0px));
      z-index: 1200;
      pointer-events: none;
    }
    .stack {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 0.6rem;
      width: min(24rem, calc(100vw - 2rem));
    }
    .live {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
    .toast {
      --t: var(--info);
      --t-soft: var(--info-soft);
      position: relative;
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      width: 100%;
      padding: 0.85rem 0.6rem 0.95rem 0.9rem;
      overflow: hidden;
      border-radius: var(--radius-lg);
      border: 1px solid var(--border);
      background: var(--surface-raised);
      box-shadow: var(--shadow-xl);
      color: var(--text);
      pointer-events: auto;
    }
    .toast[data-kind='success'] {
      --t: var(--success);
      --t-soft: var(--success-soft);
    }
    .toast[data-kind='error'] {
      --t: var(--danger);
      --t-soft: var(--danger-soft);
    }
    .toast[data-kind='warning'] {
      --t: var(--warning);
      --t-soft: var(--warning-soft);
    }
    .ico {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 2.1rem;
      height: 2.1rem;
      border-radius: 50%;
      background: var(--t-soft);
      color: var(--t);
      animation: me-pop var(--dur-4) var(--ease-spring) 80ms both;
    }
    .text {
      flex: 1;
      min-width: 0;
      padding-top: 0.15rem;
    }
    .title {
      margin: 0;
      font-weight: 650;
      font-size: 0.95rem;
    }
    .msg {
      margin: 0.15rem 0 0;
      color: var(--text-muted);
      font-size: 0.88rem;
    }
    .action {
      margin-top: 0.4rem;
      padding: 0;
      border: 0;
      background: none;
      color: var(--primary-strong);
      font: inherit;
      font-size: 0.88rem;
      font-weight: 700;
      cursor: pointer;
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .close {
      width: 2rem;
      height: 2rem;
      margin: -0.2rem 0 0;
    }
    .timer {
      position: absolute;
      left: 0;
      bottom: 0;
      height: 3px;
      width: 100%;
      background: var(--t);
      opacity: 0.55;
      transform-origin: left;
      animation: toast-timer linear forwards;
    }
    .toast:hover .timer,
    .toast:focus-within .timer {
      animation-play-state: paused;
    }
    .toast-in {
      animation: toast-in var(--dur-4) var(--ease-spring) both;
    }
    .toast-out {
      animation: toast-out var(--dur-3) var(--ease-in-out) both;
    }
    @keyframes toast-in {
      from {
        opacity: 0;
        transform: translateX(40px) scale(0.96);
      }
    }
    @keyframes toast-out {
      to {
        opacity: 0;
        transform: translateX(60px);
      }
    }
    @keyframes toast-timer {
      from {
        transform: scaleX(1);
      }
      to {
        transform: scaleX(0);
      }
    }
    @media (max-width: 639.98px) {
      :host {
        left: 0.75rem;
        right: 0.75rem;
        bottom: calc(0.75rem + var(--me-bottom-nav-h, 0px) + var(--me-toast-lift, 0px) + env(safe-area-inset-bottom));
      }
      .stack {
        width: 100%;
        align-items: stretch;
      }
      @keyframes toast-in {
        from {
          opacity: 0;
          transform: translateY(24px) scale(0.97);
        }
      }
      @keyframes toast-out {
        to {
          opacity: 0;
          transform: translateY(24px);
        }
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastHost {
  protected readonly service = inject(ToastService);
  protected readonly politeText = signal('');
  protected readonly alertText = signal('');
  private announced = 0;

  constructor() {
    // Announce each new toast once, through regions that exist before it appears.
    effect(() => {
      const fresh = this.service.toasts().filter((t) => t.id > this.announced);
      const latest = fresh.at(-1);
      if (!latest) return;
      untracked(() => {
        this.announced = latest.id;
        const text = [latest.title, latest.message].filter(Boolean).join('. ');
        (latest.kind === 'error' ? this.alertText : this.politeText).set(text);
      });
    });
  }

  protected icon(t: Toast): string {
    return ICONS[t.kind];
  }

  protected run(t: Toast): void {
    t.action?.run();
    this.service.dismiss(t.id);
  }
}
