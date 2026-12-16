import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { mediaSignal } from '@core/media';
import { SettingsService } from '@core/settings.service';
import { ToastService } from '@core/toast.service';
import type { PortraitSeed } from '@models';
import { AuthService } from '@services/auth.service';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { Icon } from '@shared/ui/icon';
import { Logo } from '@shared/ui/logo';
import { Modal } from '@shared/ui/modal';
import { findTarget, isPinned, isShown } from './tour-dom';
import type { TourStep } from './tour-steps';
import { type TourStatus, TourService } from './tour.service';
import './tour.i18n';

/** How long the cut-out and the card take to move to the next step. */
const GLIDE_MS = 520;
/** After a step change, keep following the target this long (it may be scrolling into view). */
const SETTLE_MS = 900;
/** Show the "getting ready" pill when the first step takes longer than this to find. */
const SLOW_MS = 700;
/** Let a new patient's first page settle before the welcome screen opens. */
const WELCOME_DELAY_MS = 900;
/** While another dialog is open, try the welcome screen again after this long. */
const WELCOME_RETRY_MS = 1500;
/** Space between the cut-out and the card. */
const GAP = 14;
/** Closest the card comes to the edge of the window. */
const MARGIN = 16;
/** Space between the highlighted element and the edge of the cut-out. */
const PAD = 8;
const PAD_PHONE = 6;
/** Height of the phone bottom sheet before it has been measured. */
const SHEET_GUESS = 260;
const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let nextId = 0;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  /** corner radius */
  r: number;
}
interface Point {
  x: number;
  y: number;
}
interface Size {
  w: number;
  h: number;
}
interface Tween<T> {
  from: T;
  start: number;
  dur: number;
}
interface ShownStep {
  key: string;
  step: TourStep;
  n: number;
  total: number;
  first: boolean;
  last: boolean;
}
type Side = 'bottom' | 'top' | 'right' | 'left' | 'center';
/**
 * - `target`: follow the step's element; the cut-out can be clicked through.
 * - `hold`: keep showing the previous element while the next one is found; not clickable.
 * - `collapse`: no cut-out, the whole page is dimmed.
 */
type Mode = 'target' | 'hold' | 'collapse';

/**
 * Draws the product tour (`TourService`) and the one-time welcome screen for new
 * patients. Mount it once, in the app root: `<me-tour-host />`.
 *
 * The spotlight is a transparent box whose huge box-shadow dims the page, so the
 * highlighted element shows through untouched; a click shield over the dim has a
 * matching hole (an even-odd clip-path), so the element stays usable while clicks
 * on the dim do nothing. Its geometry is written straight to the DOM in animation
 * frames, so the cut-out keeps up with scrolling without a change-detection pass.
 */
@Component({
  selector: 'me-tour-host',
  imports: [Modal, Icon, Logo, DoctorPortrait, TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <me-modal [(open)]="welcomeOpen" size="sm" [ariaLabel]="welcomeTitle()" (closed)="later()">
      <div class="welcome">
        <div class="art" aria-hidden="true">
          <span class="halo"></span>
          <me-doctor-portrait class="portrait" [seed]="seed" gender="female" [size]="104" shape="rounded" />
          <span class="wbadge"><me-logo markOnly [size]="24" /></span>
          <span class="fchip c1 anim-float"><me-icon name="calendar-check" [size]="16" /></span>
          <span class="fchip c2 anim-float"><me-icon name="heart-pulse" [size]="16" /></span>
          <span class="fchip c3 anim-float"><me-icon name="stethoscope" [size]="16" /></span>
        </div>
        <h2 class="w-title">{{ welcomeTitle() }}</h2>
        <p class="w-lead">{{ 'tour.welcome.lead' | t }}</p>
        <ul class="points">
          @for (p of points; track p.key; let i = $index) {
            <li class="anim-fade-up" [style.--i]="i + 1">
              <span class="p-icon"><me-icon [name]="p.icon" [size]="18" /></span>
              <span>{{ p.key | t }}</span>
            </li>
          }
        </ul>
        <p class="w-time"><me-icon name="timer" [size]="15" />{{ 'tour.welcome.time' | t }}</p>
      </div>
      <div modal-footer class="w-actions">
        <button type="button" class="btn btn-ghost" (click)="later()">{{ 'tour.welcome.later' | t }}</button>
        <button type="button" class="btn btn-primary" data-autofocus (click)="takeTour()">
          <me-icon name="sparkles" [size]="18" />{{ 'tour.welcome.start' | t }}
        </button>
      </div>
    </me-modal>

    @if (tour.active()) {
      <div class="tour" #layer data-me-tour-layer animate.enter="anim-fade-in" animate.leave="anim-fade-out">
        <div class="spot" #spot aria-hidden="true"></div>
        <div
          class="shield"
          #shield
          aria-hidden="true"
          (pointerdown)="$event.preventDefault()"
          (mousedown)="$event.preventDefault()"
          (click)="$event.preventDefault()"
        ></div>

        @if (tour.status() === 'overview') {
          <section
            #zone
            class="tcard overview"
            [class.sheet]="phone()"
            role="dialog"
            aria-modal="true"
            [attr.aria-labelledby]="ids.title"
            [attr.aria-describedby]="ids.text"
          >
            <div class="ov-head">
              <span class="tile"><me-icon name="sparkles" [size]="20" /></span>
              <div class="ov-titles">
                <h2 class="title" [id]="ids.title">{{ 'tour.overview.title' | t }}</h2>
                <p class="text" [id]="ids.text">{{ 'tour.overview.text' | t }}</p>
              </div>
            </div>
            <ul class="ov-list">
              @for (st of tour.steps(); track st.target; let i = $index) {
                <li class="anim-fade-up" [style.--i]="i + 1">
                  <span class="tile sm"><me-icon [name]="st.icon" [size]="16" /></span>
                  <span class="ov-copy">
                    <strong>{{ st.title | t }}</strong>
                    <span>{{ st.text | t }}</span>
                  </span>
                </li>
              }
            </ul>
            <div class="actions end">
              <button #primary type="button" class="btn btn-primary btn-sm" (click)="tour.next()">
                <me-icon name="check" [size]="16" />{{ 'tour.overview.done' | t }}
              </button>
            </div>
          </section>
        } @else if (shown(); as s) {
          <div #cardPos class="card-pos" [class.sheet]="phone()">
            <section
              #zone
              class="tcard"
              role="dialog"
              aria-modal="true"
              [attr.aria-labelledby]="ids.count + ' ' + ids.title"
              [attr.aria-describedby]="ids.text"
              [attr.aria-busy]="busy() || null"
            >
              <span class="arrow" aria-hidden="true"></span>
              @if (phone()) {
                <span class="grabber" aria-hidden="true"></span>
              }
              @for (c of shownList(); track c.key) {
                <div class="content anim-fade-up">
                  <div class="cmeta">
                    <span class="tile"><me-icon [name]="c.step.icon" [size]="20" /></span>
                    <span class="count" aria-hidden="true">{{ 'tour.progress' | t: { n: c.n, total: c.total } }}</span>
                    <span class="sr-only" [id]="ids.count">{{ 'tour.stepOf' | t: { n: c.n, total: c.total } }}</span>
                  </div>
                  <h2 class="title" [id]="ids.title">{{ c.step.title | t }}</h2>
                  <p class="text" [id]="ids.text">{{ c.step.text | t }}</p>
                </div>
              }
              <div class="dots" aria-hidden="true">
                @for (d of dots(); track $index) {
                  <span class="dot" [class.on]="d === 'on'" [class.done]="d === 'done'"></span>
                }
              </div>
              <div class="actions">
                <button type="button" class="btn btn-ghost btn-sm skip" (click)="tour.stop()">{{ 'tour.skip' | t }}</button>
                <span class="grow"></span>
                @if (!s.first) {
                  <button type="button" class="btn btn-secondary btn-sm" [attr.aria-disabled]="busy() || null" (click)="onPrev()">
                    <me-icon name="chevron-left" [size]="16" />{{ 'tour.prev' | t }}
                  </button>
                }
                <button
                  #primary
                  type="button"
                  class="btn btn-primary btn-sm"
                  [attr.aria-disabled]="busy() || null"
                  (click)="onNext()"
                >
                  @if (busy()) {
                    <me-icon class="anim-spin" name="loader" [size]="16" />
                  }
                  {{ (s.last ? 'tour.finish' : 'tour.next') | t }}
                  @if (!busy()) {
                    <me-icon [name]="s.last ? 'check' : 'chevron-right'" [size]="16" />
                  }
                </button>
              </div>
            </section>
          </div>
        } @else if (slow()) {
          <div #zone class="pill" role="status">
            <me-icon class="anim-spin" name="loader" [size]="18" />
            <span>{{ 'tour.locating' | t }}</span>
            <button #primary type="button" class="btn btn-ghost btn-sm" (click)="tour.stop()">{{ 'tour.skip' | t }}</button>
          </div>
        }
      </div>
    }
    <p class="sr-only" aria-live="polite">{{ live() }}</p>
  `,
  styles: `
    @use 'mixins' as *;

    :host {
      display: contents;
    }

    /* ── Welcome screen ─────────────────────────────────────── */
    .welcome {
      display: grid;
      justify-items: center;
      gap: 0.5rem;
      text-align: center;
    }
    .art {
      position: relative;
      display: grid;
      place-items: center;
      width: 11rem;
      height: 8.75rem;
      margin-bottom: 0.25rem;
    }
    .halo {
      position: absolute;
      inset: 0;
      border-radius: 50%;
      background: radial-gradient(closest-side, color-mix(in srgb, var(--primary) 24%, transparent), transparent);
    }
    .portrait {
      position: relative;
      box-shadow: var(--shadow-lg);
      animation: me-scale-in var(--dur-4) var(--ease-spring) both;
    }
    .wbadge {
      position: absolute;
      right: 2.1rem;
      bottom: 0.35rem;
      display: grid;
      place-items: center;
      width: 2.5rem;
      height: 2.5rem;
      border-radius: 50%;
      background: var(--surface-raised);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-md);
      animation: me-scale-in var(--dur-4) var(--ease-spring) 160ms both;
    }
    .fchip {
      position: absolute;
      display: grid;
      place-items: center;
      width: 2.1rem;
      height: 2.1rem;
      border-radius: 50%;
      background: var(--surface-raised);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-sm);
      color: var(--primary);
    }
    .c1 {
      left: 0.25rem;
      top: 1.6rem;
      animation-delay: -1.2s;
    }
    .c2 {
      right: 0.35rem;
      top: 0.5rem;
      color: var(--danger);
      animation-delay: -2.6s;
    }
    .c3 {
      left: 1.6rem;
      bottom: 0;
      color: var(--success);
      animation-delay: -3.9s;
    }
    .w-title {
      margin: 0.25rem 0 0;
      font-size: 1.375rem;
      line-height: 1.25;
      letter-spacing: -0.01em;
    }
    .w-lead {
      margin: 0;
      color: var(--text-2);
    }
    .points {
      display: grid;
      gap: 0.5rem;
      width: 100%;
      margin: 0.5rem 0 0;
      padding: 0;
      list-style: none;
      text-align: start;
    }
    .points li {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.6rem 0.75rem;
      border-radius: var(--radius);
      background: var(--surface-2);
    }
    .p-icon {
      flex: none;
      display: grid;
      place-items: center;
      width: 2rem;
      height: 2rem;
      border-radius: var(--radius-sm);
      background: var(--primary-soft);
      color: var(--primary);
    }
    .w-time {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      margin: 0.25rem 0 0;
      color: var(--text-muted);
      font-size: 0.8125rem;
    }
    .w-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0.6rem;
      width: 100%;
    }
    .w-actions .btn,
    .actions .btn {
      gap: 0.3rem;
    }
    @include down(sm) {
      .w-actions {
        flex-direction: column-reverse;
      }
      .w-actions .btn {
        width: 100%;
      }
    }

    /* ── Spotlight ──────────────────────────────────────────── */
    .tour {
      --tour-dim: var(--overlay);
      --tour-ring: color-mix(in srgb, var(--primary) 70%, transparent);
      position: fixed;
      inset: 0;
      z-index: var(--z-tour);
      pointer-events: none;
    }
    /* The page is already dark: dim it harder so the highlight stands out. */
    :host-context([data-theme='dark']) .tour {
      --tour-dim: rgba(0, 0, 0, 0.72);
      --tour-ring: color-mix(in srgb, var(--primary) 90%, transparent);
    }
    :host-context([data-contrast='high']) .tour {
      --tour-dim: rgba(0, 0, 0, 0.78);
    }
    .spot {
      position: absolute;
      left: 0;
      top: 0;
      width: 0;
      height: 0;
      border-radius: 12px;
      transform: translate3d(50vw, 50vh, 0);
      box-shadow: 0 0 0 200vmax var(--tour-dim);
      pointer-events: none;
      will-change: transform, width, height;
    }
    .spot.lit {
      box-shadow:
        0 0 0 2px var(--tour-ring),
        0 0 0 200vmax var(--tour-dim);
    }
    .spot::after {
      content: '';
      position: absolute;
      inset: 0;
      border-radius: inherit;
    }
    .spot.lit.pulse::after {
      --pulse-color: color-mix(in srgb, var(--primary) 50%, transparent);
      animation: me-pulse-ring 2.2s var(--ease-out) 520ms 3 both;
    }
    :host-context([data-contrast='high']) .spot.lit {
      box-shadow: 0 0 0 200vmax var(--tour-dim);
      outline: 3px solid var(--focus-color);
      outline-offset: 0;
    }
    :host-context([data-motion='reduced']) .spot::after {
      animation: none;
    }
    .shield {
      position: absolute;
      inset: 0;
      pointer-events: auto;
      -webkit-tap-highlight-color: transparent;
    }

    /* ── Step card ──────────────────────────────────────────── */
    .card-pos {
      position: absolute;
      left: 0;
      top: 0;
      width: min(22rem, calc(100vw - 2rem));
      pointer-events: auto;
      visibility: hidden;
      will-change: transform;
    }
    .card-pos.placed {
      visibility: visible;
    }
    .tcard {
      position: relative;
      display: grid;
      gap: 0.75rem;
      padding: 1rem 1.125rem 0.875rem;
      border-radius: var(--radius-lg);
      background: var(--surface-raised);
      color: var(--text);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-xl);
      transform-origin: 50% 0;
      animation: me-scale-in var(--dur-3) var(--ease-spring) both;
    }
    .card-pos[data-side='top'] .tcard {
      transform-origin: 50% 100%;
    }
    .card-pos[data-side='right'] .tcard {
      transform-origin: 0 50%;
    }
    .card-pos[data-side='left'] .tcard {
      transform-origin: 100% 50%;
    }
    .card-pos[data-side='center'] .tcard {
      transform-origin: 50% 50%;
    }
    :host-context([data-contrast='high']) .tcard {
      border: 2px solid var(--border-strong);
    }
    .content {
      display: grid;
      gap: 0.375rem;
    }
    .cmeta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 0.25rem;
    }
    .tile {
      flex: none;
      display: grid;
      place-items: center;
      width: 2.5rem;
      height: 2.5rem;
      border-radius: var(--radius);
      background: var(--primary-soft);
      color: var(--primary);
    }
    .tile.sm {
      width: 2rem;
      height: 2rem;
      border-radius: var(--radius-sm);
    }
    .count {
      padding: 0.25rem 0.55rem;
      border-radius: var(--radius-full);
      background: var(--surface-2);
      color: var(--text-muted);
      font-size: 0.75rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .title {
      margin: 0;
      font-size: 1.0625rem;
      line-height: 1.3;
    }
    .text {
      margin: 0;
      color: var(--text-2);
      font-size: 0.9375rem;
      line-height: 1.5;
    }
    .dots {
      display: flex;
      gap: 0.375rem;
    }
    .dot {
      width: 0.45rem;
      height: 0.45rem;
      border-radius: var(--radius-full);
      background: var(--border-strong);
      opacity: 0.55;
      transition:
        width var(--dur-3) var(--ease-out),
        background-color var(--dur-3) var(--ease-out),
        opacity var(--dur-3) var(--ease-out);
    }
    .dot.done {
      background: var(--primary);
      opacity: 0.45;
    }
    .dot.on {
      width: 1.25rem;
      background: var(--primary);
      opacity: 1;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .actions.end {
      justify-content: flex-end;
    }
    .grow {
      flex: 1;
    }
    .skip {
      margin-inline-start: -0.5rem;
    }
    .btn[aria-disabled='true'] {
      cursor: progress;
    }

    /* The arrow points at the highlight; a rotated square showing two of its borders. */
    .arrow {
      position: absolute;
      display: none;
      width: 14px;
      height: 14px;
      background: var(--surface-raised);
      border: 1px solid var(--border);
      transform: rotate(45deg);
    }
    :host-context([data-contrast='high']) .arrow {
      border: 2px solid var(--border-strong);
    }
    .card-pos:not(.sheet):not(.detached)[data-side='bottom'] .arrow {
      display: block;
      top: -8px;
      left: calc(var(--arrow, 50%) - 7px);
      border-right: 0;
      border-bottom: 0;
    }
    .card-pos:not(.sheet):not(.detached)[data-side='top'] .arrow {
      display: block;
      bottom: -8px;
      left: calc(var(--arrow, 50%) - 7px);
      border-left: 0;
      border-top: 0;
    }
    .card-pos:not(.sheet):not(.detached)[data-side='right'] .arrow {
      display: block;
      left: -8px;
      top: calc(var(--arrow, 50%) - 7px);
      border-right: 0;
      border-top: 0;
    }
    .card-pos:not(.sheet):not(.detached)[data-side='left'] .arrow {
      display: block;
      right: -8px;
      top: calc(var(--arrow, 50%) - 7px);
      border-left: 0;
      border-bottom: 0;
    }

    /* Phones: the card is a bottom sheet (moved to the top when the highlight is under it). */
    .grabber {
      justify-self: center;
      width: 2.5rem;
      height: 0.25rem;
      margin: -0.375rem 0 -0.25rem;
      border-radius: var(--radius-full);
      background: var(--border-strong);
      opacity: 0.5;
    }
    .card-pos.sheet {
      left: 0;
      right: 0;
      top: auto;
      bottom: 0;
      width: auto;
      transition: transform var(--dur-3) var(--ease-out);
    }
    .card-pos.sheet .tcard {
      padding: 1rem 1.25rem calc(1rem + env(safe-area-inset-bottom, 0px));
      border-radius: var(--radius-xl) var(--radius-xl) 0 0;
      border-bottom: 0;
      animation: me-sheet-up var(--dur-4) var(--ease-out) both;
    }
    .card-pos.sheet.dock-top .tcard {
      padding: calc(1rem + env(safe-area-inset-top, 0px)) 1.25rem 1rem;
      border-radius: 0 0 var(--radius-xl) var(--radius-xl);
      border-top: 0;
      border-bottom: 1px solid var(--border);
    }
    .card-pos.sheet.dock-top .grabber {
      display: none;
    }
    :host-context([data-motion='reduced']) .card-pos.sheet {
      transition: none;
    }

    /* ── Overview (none of the highlighted parts could be found) ── */
    .tcard.overview {
      position: absolute;
      left: 50%;
      top: 50%;
      width: min(26rem, calc(100vw - 2rem));
      max-height: calc(100vh - 2rem);
      overflow: auto;
      gap: 0.875rem;
      translate: -50% -50%;
      transform-origin: 50% 50%;
      pointer-events: auto;
    }
    .tcard.overview.sheet {
      left: 0;
      right: 0;
      top: auto;
      bottom: 0;
      width: auto;
      max-height: 85vh;
      translate: none;
      padding-bottom: calc(1rem + env(safe-area-inset-bottom, 0px));
      border-radius: var(--radius-xl) var(--radius-xl) 0 0;
      border-bottom: 0;
      animation: me-sheet-up var(--dur-4) var(--ease-out) both;
    }
    .ov-head {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
    }
    .ov-titles {
      display: grid;
      gap: 0.25rem;
    }
    .ov-list {
      display: grid;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .ov-list li {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      padding: 0.6rem 0.7rem;
      border-radius: var(--radius);
      background: var(--surface-2);
    }
    .ov-copy {
      display: grid;
      gap: 0.125rem;
      color: var(--text-2);
      font-size: 0.875rem;
      line-height: 1.45;
    }
    .ov-copy strong {
      color: var(--text);
      font-size: 0.9375rem;
    }

    /* ── "Getting the next step ready" ──────────────────────── */
    .pill {
      position: absolute;
      left: 50%;
      bottom: calc(1.5rem + env(safe-area-inset-bottom, 0px));
      display: inline-flex;
      align-items: center;
      gap: 0.625rem;
      max-width: calc(100vw - 2rem);
      padding: 0.45rem 0.45rem 0.45rem 1rem;
      border-radius: var(--radius-full);
      background: var(--surface-raised);
      color: var(--text);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-lg);
      font-size: 0.875rem;
      translate: -50% 0;
      pointer-events: auto;
      animation: me-fade-up var(--dur-3) var(--ease-out) both;
    }
    .pill .anim-spin {
      color: var(--primary);
    }
  `,
})
export class TourHost {
  protected readonly tour = inject(TourService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly settings = inject(SettingsService);
  private readonly injector = inject(Injector);

  /** Below 640px the card is a bottom sheet. */
  protected readonly phone = mediaSignal('(max-width: 639.98px)');
  protected readonly welcomeOpen = signal(false);
  /** The step on the card; kept while the next one is being found. */
  protected readonly shown = signal<ShownStep | null>(null);
  /** One-item list keyed by step, so the card's text fades in again on every step. */
  protected readonly shownList = computed(() => {
    const s = this.shown();
    return s ? [s] : [];
  });
  protected readonly dots = computed<readonly ('on' | 'done' | '')[]>(() => {
    const s = this.shown();
    if (!s) return [];
    return Array.from({ length: s.total }, (_, i) => (i === s.n - 1 ? 'on' : i < s.n - 1 ? 'done' : ''));
  });
  protected readonly slow = signal(false);
  protected readonly live = signal('');
  protected readonly busy = computed(() => this.tour.status() === 'locating');
  protected readonly welcomeTitle = computed(() => {
    const name = this.auth.user()?.name.trim().split(/\s+/)[0] ?? '';
    return name ? this.i18n.t('tour.welcome.title', { name }) : this.i18n.t('tour.welcome.titleAnon');
  });

  protected readonly ids = (() => {
    const id = ++nextId;
    return { title: `me-tour-title-${id}`, text: `me-tour-text-${id}`, count: `me-tour-count-${id}` };
  })();
  protected readonly seed: PortraitSeed = {
    skin: 3,
    hair: 'bun',
    hairColor: 'black',
    facialHair: 'none',
    glasses: true,
    bindi: true,
    bg: 'teal',
  };
  protected readonly points = [
    { key: 'tour.welcome.point.find', icon: 'search' },
    { key: 'tour.welcome.point.book', icon: 'calendar-plus' },
    { key: 'tour.welcome.point.records', icon: 'file-text' },
  ] as const;

  private readonly spot = viewChild<ElementRef<HTMLElement>>('spot');
  private readonly shield = viewChild<ElementRef<HTMLElement>>('shield');
  private readonly cardPos = viewChild<ElementRef<HTMLElement>>('cardPos');
  private readonly zone = viewChild<ElementRef<HTMLElement>>('zone');
  private readonly primary = viewChild<ElementRef<HTMLButtonElement>>('primary');

  // Geometry: plain fields, written to the DOM in animation frames.
  private mode: Mode = 'collapse';
  private el: HTMLElement | null = null;
  private elName = '';
  private elRadius = 12;
  private hole: Box | null = null;
  private holeAnim: Tween<Box> | null = null;
  private goalKind: 'box' | 'none' = 'none';
  private collapseAt: Point | null = null;
  private cardXY: Point | null = null;
  private cardAnim: Tween<Point> | null = null;
  private side: Side | null = null;
  /** Where the target will be once it has scrolled into view, for choosing the card's side early. */
  private sideBasis: Box | null = null;
  private dockTop = false;
  private glidePending = false;
  private pulsePending = false;
  private settleUntil = 0;
  private raf = 0;
  private watched: Element | null = null;
  private readonly ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => this.schedule()) : null;

  // Focus, timers and the welcome screen.
  private returnFocus: HTMLElement | null = null;
  /** Set when the tour ends because the highlighted element was used: leave focus where it went. */
  private keepFocus = false;
  private slowTimer: ReturnType<typeof setTimeout> | undefined;
  private liveTimer: ReturnType<typeof setTimeout> | undefined;
  private welcomeTimer: ReturnType<typeof setTimeout> | undefined;
  /** Users the welcome screen has been shown to in this visit. */
  private readonly welcomed = new Set<string>();
  /** True once the open welcome screen has been answered (guards against double handling). */
  private welcomeDone = true;

  constructor() {
    // While the tour runs: listeners, observers, and the focus to restore afterwards.
    effect((onCleanup) => {
      if (!this.tour.active()) return;
      untracked(() => onCleanup(this.attach()));
    });

    // Step changes: highlight, card, announcements.
    effect(() => {
      const status = this.tour.status();
      const target = this.tour.target();
      const navigating = this.tour.navigating();
      untracked(() => this.onPhase(status, target, navigating));
    });

    // Switching between the floating card and the bottom sheet.
    effect(() => {
      this.phone();
      untracked(() => {
        this.cardXY = null;
        this.cardAnim = null;
        this.side = null;
        this.schedule();
      });
    });

    // The card changes size with its text.
    effect(() => {
      const zone = this.zone()?.nativeElement;
      if (zone) untracked(() => this.ro?.observe(zone));
    });

    // The welcome screen: once, for a patient who has not seen the tour yet.
    effect((onCleanup) => {
      const user = this.auth.user();
      const path = this.tour.path();
      if (!user || user.role !== 'patient' || user.onboarded || !path.startsWith('/patient')) return;
      const id = String(user.id);
      if (this.welcomed.has(id)) return;
      const timer = setTimeout(() => this.openWelcome(id), WELCOME_DELAY_MS);
      onCleanup(() => clearTimeout(timer));
    });

    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.welcomeTimer);
      clearTimeout(this.slowTimer);
      clearTimeout(this.liveTimer);
      cancelAnimationFrame(this.raf);
      this.ro?.disconnect();
    });
  }

  // ── Welcome screen ──────────────────────────────────────────

  protected async takeTour(): Promise<void> {
    if (this.welcomeDone) return;
    this.welcomeDone = true;
    this.welcomeOpen.set(false);
    // The closing dialog keeps the page inert while it animates out.
    await dialogsClosed();
    this.tour.start();
  }

  /** "Maybe later", the close button, Esc or a click outside: counts as skipping the tour. */
  protected later(): void {
    if (this.welcomeDone) return;
    this.welcomeDone = true;
    this.welcomeOpen.set(false);
    this.tour.markDone();
    this.toast.info(this.i18n.t('tour.toast.later.title'), this.i18n.t('tour.toast.again'));
  }

  private openWelcome(id: string): void {
    clearTimeout(this.welcomeTimer);
    const user = this.auth.user();
    if (!user || String(user.id) !== id || user.role !== 'patient' || user.onboarded) return;
    if (this.welcomed.has(id) || this.welcomeOpen() || this.tour.active()) return;
    if (!this.tour.path().startsWith('/patient')) return;
    if (document.querySelector('dialog[open]')) {
      this.welcomeTimer = setTimeout(() => this.openWelcome(id), WELCOME_RETRY_MS);
      return;
    }
    this.welcomed.add(id);
    this.welcomeDone = false;
    this.welcomeOpen.set(true);
  }

  // ── Card buttons and keys ───────────────────────────────────

  protected onNext(): void {
    if (!this.busy()) this.tour.next();
  }

  protected onPrev(): void {
    if (!this.busy()) this.tour.prev();
  }

  private readonly onKeydown = (e: KeyboardEvent): void => {
    if (!this.tour.active() || e.defaultPrevented) return;
    // A dialog opened over the tour (say, from the highlighted element) handles its own keys.
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      this.tour.stop();
      return;
    }
    if (e.key === 'Tab') {
      this.trapTab(e);
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || isTyping(e.target)) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      this.onNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      this.onPrev();
    }
  };

  /** Keeps Tab inside the card; from anywhere else (e.g. the highlighted element) it goes back in. */
  private trapTab(e: KeyboardEvent): void {
    const zone = this.zone()?.nativeElement;
    const items = zone ? Array.from(zone.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => isShown(el)) : [];
    if (!zone || items.length === 0) {
      e.preventDefault();
      return;
    }
    const first = items[0]!;
    const last = items[items.length - 1]!;
    const active = document.activeElement;
    let to: HTMLElement | null = null;
    if (!(active instanceof Node) || !zone.contains(active)) to = e.shiftKey ? last : first;
    else if (e.shiftKey && active === first) to = last;
    else if (!e.shiftKey && active === last) to = first;
    if (to) {
      e.preventDefault();
      to.focus({ preventScroll: true });
    }
  }

  /** On the last step, using the highlighted element (opening MediAssist) finishes the tour. */
  private readonly onDocClick = (e: MouseEvent): void => {
    if (this.mode !== 'target' || this.tour.status() !== 'showing' || !this.tour.isLast()) return;
    const el = this.el;
    const hit = e.target instanceof Element ? e.target.closest('a[href], button, [role="button"]') : null;
    if (!el || !hit || !(el.contains(hit) || hit.contains(el))) return;
    this.keepFocus = true;
    this.tour.next();
  };

  // ── Tour lifecycle ──────────────────────────────────────────

  /** Starts following everything that can move the target; returns the teardown. */
  private attach(): () => void {
    const active = document.activeElement;
    this.returnFocus = active instanceof HTMLElement && active !== document.body ? active : null;
    this.keepFocus = false;
    const onScroll = (): void => this.schedule();
    const onResize = (): void => {
      this.side = null;
      this.schedule();
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('click', this.onDocClick, true);
    document.addEventListener('keydown', this.onKeydown);
    this.ro?.observe(document.body);
    // Catches what no event reports, such as a list re-rendering the target.
    const drift = setInterval(() => this.schedule(), 500);

    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      window.removeEventListener('resize', onResize);
      document.removeEventListener('click', this.onDocClick, true);
      document.removeEventListener('keydown', this.onKeydown);
      clearInterval(drift);
      this.ro?.disconnect();
      this.watched = null;
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.reset();
      this.restoreFocus();
    };
  }

  private reset(): void {
    clearTimeout(this.slowTimer);
    this.mode = 'collapse';
    this.el = null;
    this.elName = '';
    this.hole = null;
    this.holeAnim = null;
    this.goalKind = 'none';
    this.collapseAt = null;
    this.cardXY = null;
    this.cardAnim = null;
    this.side = null;
    this.sideBasis = null;
    this.dockTop = false;
    this.glidePending = false;
    this.pulsePending = false;
    this.settleUntil = 0;
    this.shown.set(null);
    this.slow.set(false);
  }

  private restoreFocus(): void {
    const target = this.returnFocus;
    this.returnFocus = null;
    if (this.keepFocus) {
      this.keepFocus = false;
      return;
    }
    const active = document.activeElement;
    // Only take focus back from the tour itself, or when it was lost.
    const fromTour =
      !active || active === document.body || !active.isConnected || !!active.closest('[data-me-tour-layer]');
    if (fromTour && target?.isConnected) target.focus({ preventScroll: true });
  }

  private onPhase(status: TourStatus, target: HTMLElement | null, navigating: boolean): void {
    clearTimeout(this.slowTimer);
    if (status !== 'locating') this.slow.set(false);

    if (status === 'showing' && target) {
      this.show(target);
      return;
    }
    if (status === 'locating') {
      if (navigating) {
        // Another page is opening: dim everything until its target turns up.
        this.el = null;
        this.setMode('collapse');
      } else {
        this.setMode(this.el ? 'hold' : 'collapse');
      }
      if (!this.shown()) this.slowTimer = setTimeout(() => this.slow.set(true), SLOW_MS);
      this.schedule();
      return;
    }
    if (status === 'overview') {
      this.shown.set(null);
      this.el = null;
      this.setMode('collapse');
      this.afterRender(() => this.focusPrimary());
      this.schedule();
    }
    // 'idle': the layer is leaving; attach()'s teardown resets the rest.
  }

  private show(target: HTMLElement): void {
    const step = this.tour.step();
    if (!step) return;
    const total = this.tour.steps().length;
    const index = this.tour.index();
    const next: ShownStep = {
      key: `${step.target}:${index + 1}/${total}`,
      step,
      n: index + 1,
      total,
      first: index === 0,
      last: index >= total - 1,
    };
    const prev = this.shown();
    const newStep = prev?.key !== next.key;
    const newEl = target !== this.el || this.mode !== 'target';

    this.shown.set(next);
    this.el = target;
    this.elName = step.target;
    this.elRadius = radiusOf(target);
    this.mode = 'target';
    this.watch(target);

    if (newStep) {
      this.side = null;
      if (prev) {
        const where = this.i18n.t('tour.stepOf', { n: next.n, total: next.total });
        this.announce(`${where}: ${this.i18n.t(step.title)}`);
      }
    }
    if (newStep || newEl) {
      this.reveal(target);
      this.glidePending = true;
      this.pulsePending = true;
      this.settleUntil = performance.now() + this.glideMs() + SETTLE_MS;
    }
    this.afterRender(() => {
      this.runFrame();
      this.focusPrimary();
    });
    this.schedule();
  }

  private setMode(mode: Mode): void {
    if (mode === this.mode) return;
    if (mode === 'collapse') this.glidePending = true;
    this.mode = mode;
  }

  /** Scrolls the target into view unless it is already comfortably visible. */
  private reveal(el: HTMLElement): void {
    this.sideBasis = null;
    if (isPinned(el)) return;
    const root = document.documentElement;
    const vw = root.clientWidth;
    const vh = root.clientHeight;
    const phone = this.phone();
    const r = el.getBoundingClientRect();
    const top = parseFloat(getComputedStyle(root).scrollPaddingTop) || 0;
    const below = phone ? (this.cardPos()?.nativeElement.offsetHeight || SHEET_GUESS) + MARGIN : MARGIN;
    if (r.top >= top && r.bottom <= vh - below && r.left >= 0 && r.right <= vw) return;

    // On phones the sheet covers the bottom of the screen, so bring the target to the top.
    const block: ScrollLogicalPosition = phone ? 'start' : 'center';
    el.scrollIntoView({ block, inline: 'nearest', behavior: this.settings.reducedMotion() ? 'instant' : 'smooth' });

    // Predict where it ends up, so the card can take its side before the scroll finishes.
    const docTop = r.top + window.scrollY;
    const wanted = block === 'start' ? docTop - top : docTop + r.height / 2 - (vh + top) / 2;
    const scrollTo = clamp(wanted, 0, Math.max(0, root.scrollHeight - vh));
    const pad = phone ? PAD_PHONE : PAD;
    this.sideBasis = { x: r.left - pad, y: docTop - scrollTo - pad, w: r.width + pad * 2, h: r.height + pad * 2, r: 0 };
  }

  private focusPrimary(): void {
    const zone = this.zone()?.nativeElement;
    const primary = this.primary()?.nativeElement;
    if (!zone || !primary) return;
    const active = document.activeElement;
    if (active instanceof Node && (zone.contains(active) || !!this.el?.contains(active))) return;
    primary.focus({ preventScroll: true });
  }

  private announce(text: string): void {
    clearTimeout(this.liveTimer);
    this.live.set('');
    this.liveTimer = setTimeout(() => this.live.set(text), 60);
  }

  private watch(el: Element): void {
    if (this.watched === el) return;
    if (this.watched) this.ro?.unobserve(this.watched);
    this.watched = el;
    this.ro?.observe(el);
  }

  private glideMs(): number {
    return this.settings.reducedMotion() ? 0 : GLIDE_MS;
  }

  private afterRender(fn: () => void): void {
    afterNextRender(fn, { injector: this.injector });
  }

  // ── Animation frames ────────────────────────────────────────

  private schedule(): void {
    if (this.raf || !this.tour.active()) return;
    this.raf = requestAnimationFrame((now) => this.frame(now));
  }

  /** Runs a frame now (after a render), replacing the scheduled one. */
  private runFrame(): void {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.frame(performance.now());
  }

  private frame(now: number): void {
    this.raf = 0;
    if (!this.tour.active()) return;
    const spot = this.spot()?.nativeElement;
    const shield = this.shield()?.nativeElement;
    if (!spot || !shield) return;

    // Read everything first…
    const root = document.documentElement;
    const vw = root.clientWidth;
    const vh = root.clientHeight;
    const phone = this.phone();
    const goal = this.mode === 'collapse' ? null : this.measure(vw, vh, phone);
    const pos = this.cardPos()?.nativeElement ?? null;
    const card: Size | null = pos ? { w: pos.offsetWidth, h: pos.offsetHeight } : null;

    // …then write.
    const kind = goal ? 'box' : 'none';
    if (kind !== this.goalKind) {
      this.goalKind = kind;
      this.glidePending = true;
    }
    let end: Box;
    if (goal) {
      end = goal;
      this.collapseAt = null;
    } else {
      // Shrink the cut-out into its own centre (or the middle of the window).
      const h = this.hole;
      this.collapseAt ??= h && h.w > 0 ? { x: h.x + h.w / 2, y: h.y + h.h / 2 } : { x: vw / 2, y: vh / 2 };
      end = { x: this.collapseAt.x, y: this.collapseAt.y, w: 0, h: 0, r: 0 };
    }

    if (this.glidePending) {
      this.glidePending = false;
      const dur = this.glideMs();
      const from = this.hole ?? (goal ? inflate(goal, 48) : end);
      this.holeAnim = dur > 0 ? { from: { ...from }, start: now, dur } : null;
      this.cardAnim = dur > 0 && this.cardXY ? { from: { ...this.cardXY }, start: now, dur } : null;
      if (this.pulsePending) {
        this.pulsePending = false;
        restartPulse(spot);
      }
    }

    let box = end;
    if (this.holeAnim) {
      const t = progress(this.holeAnim, now);
      box = lerpBox(this.holeAnim.from, end, easeOut(t));
      if (t >= 1) this.holeAnim = null;
    }
    this.hole = box;
    paint(spot, shield, box, this.mode === 'target' && !this.holeAnim && box.w > 0 && box.h > 0);

    if (pos && card && this.mode !== 'collapse') this.placeCard(pos, card, goal, now, vw, vh, phone);

    if (this.holeAnim || this.cardAnim || now < this.settleUntil) this.schedule();
  }

  /** The target's cut-out in viewport coordinates, or null when it is not on the page. */
  private measure(vw: number, vh: number, phone: boolean): Box | null {
    let el = this.el;
    if (!el || !isShown(el)) {
      // Re-rendered (a list refreshing) or swapped (sidebar and bottom bar): look again.
      el = this.mode === 'target' && this.elName ? findTarget(this.elName) : null;
      if (!el) return null;
      this.el = el;
      this.elRadius = radiusOf(el);
      this.watch(el);
    }
    const r = el.getBoundingClientRect();
    const pad = phone ? PAD_PHONE : PAD;
    let x = r.left - pad;
    let y = r.top - pad;
    let w = r.width + pad * 2;
    let h = r.height + pad * 2;
    if (r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw) {
      // Keep the ring inside the window, so a target at the very edge still shows it.
      const x1 = Math.min(x + w, vw - 4);
      const y1 = Math.min(y + h, vh - 4);
      x = Math.max(x, 4);
      y = Math.max(y, 4);
      w = Math.max(0, x1 - x);
      h = Math.max(0, y1 - y);
    }
    return { x, y, w, h, r: Math.min(Math.max(this.elRadius + pad, 10), Math.min(w, h) / 2) };
  }

  private placeCard(pos: HTMLElement, card: Size, goal: Box | null, now: number, vw: number, vh: number, phone: boolean): void {
    if (phone) {
      // A bottom sheet; it moves to the top while the highlight is under it (the bottom bar).
      const hole = goal ?? this.hole;
      if (hole && hole.w > 0) {
        const underBottom = hole.y + hole.h > vh - card.h;
        const underTop = hole.y < card.h;
        if (this.dockTop ? underTop && !underBottom : underBottom && !underTop) this.dockTop = !this.dockTop;
      }
      pos.classList.toggle('dock-top', this.dockTop);
      pos.style.transform = this.dockTop ? `translate3d(0, ${Math.round(card.h - vh)}px, 0)` : '';
      pos.classList.remove('detached');
      pos.classList.add('placed');
      return;
    }

    this.dockTop = false;
    pos.classList.remove('dock-top');
    let side: Side = 'center';
    let x = (vw - card.w) / 2;
    let y = (vh - card.h) / 2;
    if (goal && goal.w > 0) {
      const before = this.side;
      side = this.pickSide(this.holeAnim && this.sideBasis ? this.sideBasis : goal, card, vw, vh);
      // The side changed under a scroll: move the card there smoothly.
      if (before && before !== side && this.cardXY && !this.cardAnim && this.glideMs() > 0) {
        this.cardAnim = { from: { ...this.cardXY }, start: now, dur: this.glideMs() * 0.6 };
      }
      ({ x, y } = cardAt(side, goal, card));
    }
    const ideal = { x, y };
    x = clamp(x, MARGIN, vw - card.w - MARGIN);
    y = clamp(y, MARGIN, vh - card.h - MARGIN);

    let at: Point = { x, y };
    if (this.cardAnim) {
      const t = progress(this.cardAnim, now);
      at = lerpPoint(this.cardAnim.from, at, easeOut(t));
      if (t >= 1) this.cardAnim = null;
    }
    this.cardXY = at;
    pos.style.transform = `translate3d(${Math.round(at.x)}px, ${Math.round(at.y)}px, 0)`;
    pos.dataset['side'] = side;
    if (goal && side !== 'center') {
      const across = side === 'bottom' || side === 'top';
      const along = across ? goal.x + goal.w / 2 - at.x : goal.y + goal.h / 2 - at.y;
      pos.style.setProperty('--arrow', `${Math.round(clamp(along, 22, (across ? card.w : card.h) - 22))}px`);
      // Pushed away from the target (it is off screen): the arrow would point at nothing.
      const pushed = across ? Math.abs(ideal.y - y) > 2 : Math.abs(ideal.x - x) > 2;
      pos.classList.toggle('detached', pushed && !this.cardAnim);
    } else {
      pos.classList.remove('detached');
    }
    pos.classList.add('placed');
  }

  /** Below, above, right, left: the first with room. Kept for the whole step while it still fits. */
  private pickSide(b: Box, card: Size, vw: number, vh: number): Side {
    const room = {
      bottom: b.y + b.h + GAP + card.h + MARGIN <= vh,
      top: b.y - GAP - card.h - MARGIN >= 0,
      right: b.x + b.w + GAP + card.w + MARGIN <= vw,
      left: b.x - GAP - card.w - MARGIN >= 0,
    };
    if (this.side && this.side !== 'center' && room[this.side]) return this.side;
    const order = ['bottom', 'top', 'right', 'left'] as const;
    const side = order.find((s) => room[s]) ?? (vh - (b.y + b.h) >= b.y ? 'bottom' : 'top');
    this.side = side;
    return side;
  }
}

function cardAt(side: Side, b: Box, card: Size): Point {
  switch (side) {
    case 'bottom':
      return { x: b.x + b.w / 2 - card.w / 2, y: b.y + b.h + GAP };
    case 'top':
      return { x: b.x + b.w / 2 - card.w / 2, y: b.y - GAP - card.h };
    case 'right':
      return { x: b.x + b.w + GAP, y: b.y + b.h / 2 - card.h / 2 };
    case 'left':
      return { x: b.x - GAP - card.w, y: b.y + b.h / 2 - card.h / 2 };
    default:
      return { x: b.x, y: b.y };
  }
}

function paint(spot: HTMLElement, shield: HTMLElement, b: Box, clickable: boolean): void {
  spot.style.transform = `translate3d(${b.x}px, ${b.y}px, 0)`;
  spot.style.width = `${b.w}px`;
  spot.style.height = `${b.h}px`;
  spot.style.borderRadius = `${b.r}px`;
  spot.classList.toggle('lit', b.w > 1 && b.h > 1);
  const x1 = b.x + b.w;
  const y1 = b.y + b.h;
  shield.style.clipPath = clickable
    ? `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${b.x}px ${b.y}px, ${x1}px ${b.y}px, ${x1}px ${y1}px, ${b.x}px ${y1}px, ${b.x}px ${b.y}px)`
    : '';
}

function restartPulse(spot: HTMLElement): void {
  spot.classList.remove('pulse');
  void spot.offsetWidth; // restarts the CSS animation
  spot.classList.add('pulse');
}

/** The element's corner radius in px (percentages resolved against its size). */
function radiusOf(el: Element): number {
  const value = getComputedStyle(el).borderTopLeftRadius;
  const n = parseFloat(value);
  if (!Number.isFinite(n)) return 12;
  if (value.trim().endsWith('%')) {
    const r = el.getBoundingClientRect();
    return (n / 100) * Math.min(r.width, r.height);
  }
  return n;
}

function inflate(b: Box, by: number): Box {
  return { x: b.x - by, y: b.y - by, w: b.w + by * 2, h: b.h + by * 2, r: b.r + by };
}

function progress(t: Tween<unknown>, now: number): number {
  return t.dur <= 0 ? 1 : clamp((now - t.start) / t.dur, 0, 1);
}

/** easeOutQuint */
function easeOut(t: number): number {
  return 1 - Math.pow(1 - t, 5);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpBox(a: Box, b: Box, t: number): Box {
  return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t), w: mix(a.w, b.w, t), h: mix(a.h, b.h, t), r: mix(a.r, b.r, t) };
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return { x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) };
}

/** Like Math.min(max(…)), but `lo` wins when the range is empty (a card wider than the window). */
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/** Typing in a field: arrow keys belong to it, not to the tour. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) {
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'image', 'color', 'file'].includes(target.type);
  }
  return false;
}

/** Resolves once no <dialog> is open; a closing one stays open while it animates out. */
function dialogsClosed(maxMs = 1200): Promise<void> {
  const until = performance.now() + maxMs;
  return new Promise((resolve) => {
    const check = (): void => {
      if (!document.querySelector('dialog[open]') || performance.now() >= until) resolve();
      else setTimeout(check, 30);
    };
    setTimeout(check, 30);
  });
}
