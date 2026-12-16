import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { TPipe } from '@core/i18n/i18n.pipes';
import { StorageService } from '@core/storage.service';
import { TourService } from '@features/onboarding';
import { Icon } from '@shared/ui/icon';
import { AssistantPanel } from './assistant-panel';
import { AssistantState } from './assistant-state';
import './assistant.i18n';

/** Pages where the floating button would get in the way (video consultations). */
const HIDDEN_ON = [/^\/consultation(\/|$)/, /^\/doctor\/consult(\/|$)/];
/** Set once the chat has been opened on this device: the button stops pulsing. */
const OPENED_KEY = 'assistant.opened';
/** Set once the "Hi, I'm MediAssist" bubble has been shown on this device. */
const NUDGED_KEY = 'assistant.nudged';
const NUDGE_DELAY_MS = 6000;
const NUDGE_VISIBLE_MS = 12000;
/** The bubble waits until the page has been scrolled by this share of the window height. */
const NUDGE_SCROLL_SHARE = 1 / 3;
/**
 * How far toasts move up so they don't cover the button: its height plus a gap, plus
 * any sticky bar the page puts under it. (Toasts clear the bottom navigation themselves.)
 */
const TOAST_LIFT = 'calc(4.25rem + var(--me-assistant-offset, 0px))';

/**
 * The MediAssist button, shown on every page. The chat itself (panel, service and
 * the rule-based engine) is a separate chunk, fetched when the browser is idle or
 * on first open, so it adds nothing to the first page load.
 */
@Component({
  selector: 'me-assistant-launcher',
  imports: [AssistantPanel, Icon, TPipe],
  template: `
    @if (visible()) {
      @if (nudge()) {
        <div class="nudge" animate.enter="nudge-in" animate.leave="nudge-out">
          <button type="button" class="nudge-card" (click)="openFromNudge()">
            <span class="nudge-avatar" aria-hidden="true"><me-icon name="bot" [size]="18" [stroke]="2" /></span>
            <span class="nudge-text">
              <strong>{{ 'assistant.nudge.title' | t }}</strong>
              <span>{{ 'assistant.nudge.body' | t }}</span>
            </span>
          </button>
          <button
            type="button"
            class="nudge-x"
            [attr.aria-label]="'assistant.nudge.dismiss' | t"
            (click)="dismissNudge()"
          >
            <me-icon name="x" [size]="14" [stroke]="2.4" />
          </button>
        </div>
      }

      <button
        #fab
        type="button"
        class="fab"
        data-tour="assistant"
        [class.is-open]="state.isOpen()"
        [class.is-new]="!opened()"
        [attr.aria-expanded]="state.isOpen()"
        [attr.aria-controls]="state.isOpen() ? 'me-assistant-panel' : null"
        [attr.aria-label]="(state.isOpen() ? 'assistant.closeChat' : 'assistant.open') | t"
        (click)="state.toggle()"
      >
        <span class="glyph glyph-bot" aria-hidden="true"><me-icon name="bot" [size]="27" [stroke]="1.9" /></span>
        <span class="glyph glyph-x" aria-hidden="true"><me-icon name="x" [size]="24" [stroke]="2.4" /></span>
        <span class="dot" aria-hidden="true"></span>
      </button>
    }

    @defer (when state.loaded(); prefetch on idle) {
      @if (visible() && state.isOpen()) {
        <me-assistant-panel animate.enter="assist-in" animate.leave="assist-out" />
      }
    }
  `,
  host: { class: 'me-assistant-launcher' },
  styles: `
    :host {
      --edge: 1rem;
      --fab: 3.5rem;
      /* Above the phone/tablet bottom navigation (set by the app shell) and any sticky bar
         a page adds on top of it (set by the page). Both default to 0. */
      --fab-bottom: calc(
        var(--edge) + var(--me-bottom-nav-h, 0px) + var(--me-assistant-offset, 0px) + env(safe-area-inset-bottom, 0px)
      );
      --fab-right: calc(var(--edge) + env(safe-area-inset-right, 0px));
    }

    .fab {
      position: fixed;
      z-index: var(--z-chat);
      right: var(--fab-right);
      bottom: var(--fab-bottom);
      display: grid;
      place-items: center;
      width: var(--fab);
      height: var(--fab);
      padding: 0;
      border: 0;
      border-radius: 50%;
      background: var(--primary-gradient);
      color: #fff;
      box-shadow: var(--shadow-primary), var(--shadow-lg);
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
      animation: fab-in var(--dur-5) var(--ease-spring) 300ms both;
      transition:
        transform var(--dur-3) var(--ease-spring),
        box-shadow var(--dur-2) var(--ease-out);
    }
    .fab:hover {
      transform: translateY(-2px) scale(1.05);
    }
    .fab:active {
      transform: scale(0.93);
    }
    .fab:focus-visible {
      outline: 3px solid var(--surface);
      outline-offset: 0;
      box-shadow:
        0 0 0 6px var(--primary),
        var(--shadow-lg);
    }
    /* A soft ring until the chat has been opened once. */
    .fab.is-new::before {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: 50%;
      --pulse-color: color-mix(in srgb, var(--primary) 50%, transparent);
      animation: me-pulse-ring 2.4s var(--ease-out) 1.2s infinite;
      pointer-events: none;
    }
    .glyph {
      grid-area: 1 / 1;
      display: grid;
      place-items: center;
      transition:
        opacity var(--dur-2) var(--ease-out),
        transform var(--dur-3) var(--ease-spring);
    }
    .glyph-x {
      opacity: 0;
      transform: rotate(-90deg) scale(0.5);
    }
    .is-open .glyph-bot {
      opacity: 0;
      transform: rotate(90deg) scale(0.5);
    }
    .is-open .glyph-x {
      opacity: 1;
      transform: none;
    }
    .dot {
      position: absolute;
      top: 0.2rem;
      right: 0.2rem;
      width: 0.8rem;
      height: 0.8rem;
      border: 2px solid var(--surface);
      border-radius: 50%;
      background: var(--green-500, #2ba56c);
      transition:
        transform var(--dur-2) var(--ease-out),
        opacity var(--dur-2) var(--ease-out);
    }
    .is-open .dot {
      opacity: 0;
      transform: scale(0);
    }
    @keyframes fab-in {
      from {
        opacity: 0;
        transform: translateY(16px) scale(0.6);
      }
    }

    /* The one-time introduction bubble. */
    .nudge {
      position: fixed;
      z-index: var(--z-chat);
      right: var(--fab-right);
      bottom: calc(var(--fab-bottom) + var(--fab) + 0.75rem);
      display: flex;
      align-items: flex-start;
      width: min(18rem, calc(100vw - 2 * var(--edge)));
      border: 1px solid var(--border);
      border-radius: var(--radius-lg) var(--radius-lg) 0.4rem var(--radius-lg);
      background: var(--surface-raised);
      box-shadow: var(--shadow-xl);
      transform-origin: calc(100% - 1.5rem) 100%;
    }
    .nudge::after {
      content: '';
      position: absolute;
      right: 1.35rem;
      bottom: -0.45rem;
      width: 0.8rem;
      height: 0.8rem;
      border-right: 1px solid var(--border);
      border-bottom: 1px solid var(--border);
      background: var(--surface-raised);
      transform: rotate(45deg);
    }
    .nudge-in {
      animation: nudge-in var(--dur-4) var(--ease-spring) both;
    }
    .nudge-out {
      animation: me-scale-out var(--dur-2) var(--ease-out) both;
    }
    @keyframes nudge-in {
      from {
        opacity: 0;
        transform: translateY(10px) scale(0.85);
      }
    }
    .nudge-card {
      flex: 1;
      display: flex;
      gap: 0.65rem;
      min-width: 0;
      padding: 0.8rem 0.25rem 0.85rem 0.85rem;
      border: 0;
      border-radius: inherit;
      background: none;
      color: var(--text);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .nudge-card:focus-visible,
    .nudge-x:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: -2px;
    }
    .nudge-avatar {
      flex: none;
      display: grid;
      place-items: center;
      width: 2.1rem;
      height: 2.1rem;
      border-radius: 50%;
      background: var(--primary-gradient);
      color: #fff;
      animation: me-wiggle 1.2s var(--ease-in-out) 0.5s 2 both;
    }
    .nudge-text {
      display: grid;
      gap: 0.15rem;
      min-width: 0;
      font-size: 0.84rem;
      line-height: 1.45;
      color: var(--text-2);
    }
    .nudge-text strong {
      font-size: 0.92rem;
      color: var(--text);
    }
    .nudge-x {
      flex: none;
      display: grid;
      place-items: center;
      width: 2rem;
      height: 2rem;
      margin: 0.35rem 0.35rem 0 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--text-muted);
      cursor: pointer;
    }
    .nudge-x:hover {
      background: var(--surface-2);
      color: var(--text);
    }

    :host-context([data-contrast='high']) .fab {
      outline: 2px solid var(--surface);
    }
    :host-context([data-contrast='high']) .nudge {
      border-width: 2px;
      border-color: var(--text);
    }

    @media print {
      :host {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantLauncher {
  protected readonly state = inject(AssistantState);
  private readonly tour = inject(TourService);
  private readonly storage = inject(StorageService);
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private readonly fab = viewChild<ElementRef<HTMLButtonElement>>('fab');

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly visible = computed(() => {
    const path = this.url().split(/[?#]/)[0];
    return !HIDDEN_ON.some((re) => re.test(path));
  });
  protected readonly opened = signal(this.storage.get<boolean>(OPENED_KEY, false));
  protected readonly nudge = signal(false);
  /** Stops waiting to show the bubble, for the rest of this visit. */
  private stopNudgeWait: (() => void) | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);

    effect(() => {
      if (!this.state.isOpen()) return;
      untracked(() => {
        this.nudge.set(false);
        this.stopNudgeWait?.();
        if (!this.opened()) {
          this.opened.set(true);
          this.storage.set(OPENED_KEY, true);
        }
      });
    });

    // Closing hands focus back to the button, unless something else (the tour) has taken it.
    let wasOpen = false;
    effect(() => {
      const open = this.state.isOpen();
      untracked(() => {
        if (wasOpen && !open) this.returnFocus();
        wasOpen = open;
      });
    });

    // A consultation started with the chat open: close it rather than bring it back afterwards.
    effect(() => {
      if (!this.visible() && this.state.isOpen()) untracked(() => this.state.close());
    });

    // A tour has started (from the chat, Help or the welcome screen): it points at the page,
    // and last at this button, so close the chat and the bubble. The tour introduces
    // MediAssist itself, so the bubble waits for a later visit. Opening the chat again
    // mid-tour is left to the person.
    effect(() => {
      if (!this.tour.active()) return;
      untracked(() => {
        this.nudge.set(false);
        this.stopNudgeWait?.();
        if (this.state.isOpen()) this.state.close();
      });
    });

    // Toasts share the bottom-right corner: lift them above the button while it is shown.
    effect(() => {
      this.doc.documentElement.style.setProperty('--me-toast-lift', this.visible() ? TOAST_LIFT : '0px');
    });
    destroyRef.onDestroy(() => this.doc.documentElement.style.removeProperty('--me-toast-lift'));

    this.waitToNudge(destroyRef);
  }

  protected openFromNudge(): void {
    this.nudge.set(false);
    this.state.open();
  }

  protected dismissNudge(): void {
    this.nudge.set(false);
    this.fab()?.nativeElement.focus({ preventScroll: true });
  }

  /**
   * Introduces the assistant once per device: a few seconds into a visit, once the person
   * scrolls, so the bubble never covers a page's first view (a hero's search or stats).
   * On a page too short to scroll it waits for a later page or visit; the button's pulse
   * still points it out.
   */
  private waitToNudge(destroyRef: DestroyRef): void {
    const win = this.doc.defaultView;
    if (!win || this.opened() || this.storage.get<boolean>(NUDGED_KEY, false)) return;

    let ready = false;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    const tryShow = (): void => {
      if (!ready || win.scrollY < win.innerHeight * NUDGE_SCROLL_SHARE) return;
      if (this.state.isOpen() || !this.visible() || this.tour.active()) return;
      stop();
      this.storage.set(NUDGED_KEY, true);
      this.nudge.set(true);
      hideTimer = setTimeout(() => this.nudge.set(false), NUDGE_VISIBLE_MS);
    };
    const readyTimer = setTimeout(() => {
      ready = true;
      tryShow();
    }, NUDGE_DELAY_MS);
    const stop = (): void => {
      clearTimeout(readyTimer);
      win.removeEventListener('scroll', tryShow);
      this.stopNudgeWait = null;
    };

    win.addEventListener('scroll', tryShow, { passive: true });
    this.stopNudgeWait = stop;
    destroyRef.onDestroy(() => {
      stop();
      clearTimeout(hideTimer);
    });
  }

  private returnFocus(): void {
    const active = this.doc.activeElement;
    const panel = this.host.querySelector('me-assistant-panel');
    if (!active || active === this.doc.body || panel?.contains(active)) {
      this.fab()?.nativeElement.focus({ preventScroll: true });
    }
  }
}
