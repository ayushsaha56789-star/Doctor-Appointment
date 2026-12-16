import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { NavigationEnd, Router, Scroll } from '@angular/router';
import { I18nService } from '@core/i18n/i18n.service';
import { StorageService } from '@core/storage.service';
import { ToastService } from '@core/toast.service';
import type { Role } from '@models';
import { AuthService } from '@services/auth.service';
import { findTarget, waitForTarget } from './tour-dom';
import { type TourId, type TourStep, tourStepsFor } from './tour-steps';
import './tour.i18n';

/** Guests' "tour finished or skipped" flag (StorageService adds the `mediease:` prefix). */
export const TOUR_DONE_KEY = 'me.tour.main.done';

/** How long a step waits for its target after a page change (lazy pages, loading lists). */
const PAGE_SETTLE_MS = 4000;
/** The shortest wait for a target that is not on screen yet. */
const STEP_MIN_MS = 600;
/** Cap on one step's search, however many pages it tries. */
const STEP_MAX_MS = 6500;
/** After opening a page, how long to wait for the router's own scroll-to-top. */
const SCROLL_WAIT_MS = 400;
/** After the user leaves the page mid-tour, how long to look for the step's target. */
const RECHECK_MS = 1500;

/**
 * - `locating`: looking for the current step's target (may be opening a page).
 * - `showing`: the target is highlighted.
 * - `overview`: none of the targets could be found, so all steps are listed in one card.
 */
export type TourStatus = 'idle' | 'locating' | 'showing' | 'overview';

type EndReason = 'finish' | 'skip' | 'silent';

/**
 * The guided product tour. `TourHost` (mounted once in the app root) draws it;
 * anything can start it:
 *
 *   inject(TourService).start();
 *
 * Patients and guests get a tour; for doctors and admins `start()` only shows a
 * toast. Steps whose target never appears are dropped, so the progress count
 * stays honest; when nothing at all can be found, an overview card is shown.
 * Finishing or skipping marks the tour as done: `markOnboarded()` for a signed-in
 * user, the `TOUR_DONE_KEY` flag for a guest.
 */
@Injectable({ providedIn: 'root' })
export class TourService {
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);
  private readonly storage = inject(StorageService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  private readonly _active = signal(false);
  private readonly _index = signal(0);
  private readonly _steps = signal<readonly TourStep[]>([]);
  private readonly _status = signal<TourStatus>('idle');
  private readonly _target = signal<HTMLElement | null>(null);
  private readonly _navigating = signal(false);
  private readonly _path = signal(pathOf(this.router.url));
  private readonly guestDone = signal(this.storage.get<unknown>(TOUR_DONE_KEY, false) === true);

  /** True from `start()` until the tour ends. */
  readonly active = this._active.asReadonly();
  /** Index of the current step in `steps()`. */
  readonly index = this._index.asReadonly();
  /** The remaining steps: ones whose target could not be found are removed. */
  readonly steps = this._steps.asReadonly();
  readonly status = this._status.asReadonly();
  /** The highlighted element, while `status()` is `showing`. */
  readonly target = this._target.asReadonly();
  /** True while the tour is opening a page for the next step. */
  readonly navigating = this._navigating.asReadonly();
  /** The current page's path, without query or hash. */
  readonly path = this._path.asReadonly();

  readonly step = computed<TourStep | null>(() => (this._active() ? (this._steps()[this._index()] ?? null) : null));
  readonly isFirst = computed(() => this._index() === 0);
  readonly isLast = computed(() => this._index() >= this._steps().length - 1);
  /** Whether this user (or guest) has finished or skipped the tour before. */
  readonly completed = computed(() => {
    const user = this.auth.user();
    return user ? !!user.onboarded : this.guestDone();
  });

  /** Every step of the running tour, including dropped ones (for the overview). */
  private allSteps: readonly TourStep[] = [];
  /** Bumped on every step change; async work from an older run bails out. */
  private run = 0;
  private abort: AbortController | null = null;
  private lastPageChange = 0;
  private scrolls = 0;
  /** > 0 while the tour itself is navigating. */
  private ownNav = 0;
  private shownAny = false;
  private startedRole: Role | null = null;

  constructor() {
    this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) {
        this.lastPageChange = performance.now();
        this._path.set(pathOf(this.router.url));
        if (this.ownNav === 0 && this._active() && this._status() === 'showing') this.onUserNavigated();
      } else if (e instanceof Scroll) {
        this.scrolls++;
      }
    });

    // Signing in or out mid-tour: the steps no longer fit, so stop quietly.
    effect(() => {
      const role = this.auth.role();
      untracked(() => {
        if (this._active() && role !== this.startedRole) this.end('silent');
      });
    });
  }

  /** Starts (or restarts) the tour from the first step. */
  start(id: TourId = 'main'): void {
    const role = this.auth.role();
    const steps = id === 'main' ? tourStepsFor(role) : null;
    if (!steps) {
      this.toast.info(this.i18n.t('tour.toast.roles.title'), this.i18n.t('tour.toast.roles.text'));
      return;
    }
    this.cancel();
    this.allSteps = steps;
    this.startedRole = role;
    this.shownAny = false;
    this._steps.set(steps);
    this._index.set(0);
    this._target.set(null);
    this._active.set(true);
    void this.goTo(0, 1);
  }

  /** Skips the rest of the tour (it still counts as done). */
  stop(): void {
    if (this._active()) this.end('skip');
  }

  /** Next step; finishes the tour on the last step and on the overview card. */
  next(): void {
    if (!this._active()) return;
    if (this._status() === 'overview' || this.isLast()) {
      this.end('finish');
      return;
    }
    void this.goTo(this._index() + 1, 1);
  }

  prev(): void {
    if (!this._active() || this._status() === 'overview' || this._index() === 0) return;
    void this.goTo(this._index() - 1, -1);
  }

  /** Records the tour as finished or skipped, without showing anything. */
  markDone(): void {
    if (this.auth.user()) {
      this.auth.markOnboarded();
      return;
    }
    this.storage.set(TOUR_DONE_KEY, true);
    this.guestDone.set(true);
  }

  private async goTo(index: number, dir: 1 | -1): Promise<void> {
    const run = this.begin();
    const signal = this.abort!.signal;
    let i = index;
    while (true) {
      const steps = this._steps();
      if (i < 0) {
        i = 0;
        dir = 1;
      }
      if (i >= steps.length) {
        if (this.shownAny) this.end('finish');
        else this.showOverview();
        return;
      }
      this._index.set(i);
      const step = steps[i]!;
      const el = await this.locate(step, signal);
      if (run !== this.run) return;
      if (el) {
        this.shownAny = true;
        this._target.set(el);
        this._status.set('showing');
        return;
      }
      // Not on this page or any page it can be on: drop it and move on.
      this._steps.update((list) => list.filter((s) => s !== step));
      if (dir < 0) i--;
    }
  }

  /** Looks on the current page first, then opens the step's pages in turn. */
  private async locate(step: TourStep, signal: AbortSignal): Promise<HTMLElement | null> {
    const started = performance.now();
    const deadline = (): number => {
      const settle = this.router.currentNavigation()
        ? Number.POSITIVE_INFINITY
        : Math.max(this.lastPageChange + PAGE_SETTLE_MS, started + STEP_MIN_MS);
      return Math.min(settle, started + STEP_MAX_MS);
    };
    const routes = step.routes ?? [];
    const tried = new Set<string>();

    if (routes.length === 0 || routes.includes(this._path())) {
      tried.add(this._path());
      const el = await waitForTarget(step.target, deadline, signal);
      if (el || signal.aborted) return el;
    }
    for (const route of routes) {
      if (tried.has(route) || performance.now() >= started + STEP_MAX_MS) continue;
      tried.add(route);
      if (!(await this.navigate(route, signal))) continue;
      const el = await waitForTarget(step.target, deadline, signal);
      if (el || signal.aborted) return el;
    }
    return null;
  }

  /** Opens a page and waits for the router's scroll-to-top, so the highlight can scroll after it. */
  private async navigate(url: string, signal: AbortSignal): Promise<boolean> {
    if (signal.aborted) return false;
    const scrollsBefore = this.scrolls;
    this.ownNav++;
    this._navigating.set(true);
    let ok = false;
    try {
      ok = await this.router.navigateByUrl(url);
    } catch {
      ok = false;
    } finally {
      this.ownNav--;
    }
    if (ok && !signal.aborted) {
      const until = performance.now() + SCROLL_WAIT_MS;
      while (this.scrolls === scrollsBefore && performance.now() < until && !signal.aborted) await nextFrame();
      // The router and the app shell scroll a new page to the top smoothly; finish that now,
      // so the highlight measures the page where it will stay.
      if (!signal.aborted) window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
    if (!signal.aborted) this._navigating.set(false);
    return ok && !signal.aborted;
  }

  /**
   * The user went to another page while a step was showing (usually by using the
   * highlighted element). Carry on if the target is on the new page too (the
   * navigation is in the app shell); otherwise they have moved on, so close the tour.
   */
  private onUserNavigated(): void {
    const step = this.step();
    if (!step) return;
    const here = findTarget(step.target);
    if (here) {
      this._target.set(here);
      return;
    }
    const run = this.begin();
    const signal = this.abort!.signal;
    const until = performance.now() + RECHECK_MS;
    void waitForTarget(step.target, () => until, signal).then((el) => {
      if (run !== this.run) return;
      if (el) {
        this._target.set(el);
        this._status.set('showing');
      } else {
        this.end('skip');
      }
    });
  }

  private showOverview(): void {
    this._steps.set(this.allSteps);
    this._index.set(0);
    this._target.set(null);
    this._status.set('overview');
  }

  /** Starts a new run: cancels pending work and freezes the highlight while locating. */
  private begin(): number {
    this.cancel();
    this.abort = new AbortController();
    this._target.set(null);
    this._status.set('locating');
    return this.run;
  }

  private cancel(): void {
    this.run++;
    this.abort?.abort();
    this.abort = null;
    this._navigating.set(false);
  }

  private end(reason: EndReason): void {
    this.cancel();
    this._active.set(false);
    this._status.set('idle');
    this._steps.set([]);
    this._index.set(0);
    this._target.set(null);
    this.allSteps = [];
    if (reason === 'silent') return;
    this.markDone();
    const again = this.i18n.t('tour.toast.again');
    if (reason === 'finish') this.toast.success(this.i18n.t('tour.toast.done.title'), again);
    else this.toast.info(this.i18n.t('tour.toast.skipped.title'), again);
  }
}

function pathOf(url: string): string {
  return url.split(/[?#]/)[0] || '/';
}

/** The next animation frame, or ~50ms when frames are paused (background tab). */
function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, 50);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}
