import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';
import type { Lang } from '@models';
import { mediaSignal } from './media';
import { StorageService } from './storage.service';

export type ThemePref = 'light' | 'dark' | 'system';
export type TextSize = 'normal' | 'large' | 'xlarge';
export type MotionPref = 'system' | 'reduced' | 'full';

export interface AppSettings {
  theme: ThemePref;
  lang: Lang;
  textSize: TextSize;
  highContrast: boolean;
  motion: MotionPref;
  /** Larger controls, fewer decorations, calmer layout. */
  simpleMode: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  lang: 'en',
  textSize: 'normal',
  highContrast: false,
  motion: 'system',
  simpleMode: false,
};

type ViewTransitionDoc = Document & {
  startViewTransition?: (cb: () => void) => { finished: Promise<void> };
};

/** Appearance & accessibility preferences, applied as attributes on <html>. */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly storage = inject(StorageService);
  private readonly doc = inject(DOCUMENT) as ViewTransitionDoc;
  private readonly systemDark = mediaSignal('(prefers-color-scheme: dark)');
  private readonly systemReducedMotion = mediaSignal('(prefers-reduced-motion: reduce)');

  readonly settings = signal<AppSettings>({
    ...DEFAULT_SETTINGS,
    ...this.storage.get<Partial<AppSettings>>('settings', {}),
  });

  readonly lang = computed(() => this.settings().lang);
  readonly theme = computed<'light' | 'dark'>(() => {
    const pref = this.settings().theme;
    return pref === 'system' ? (this.systemDark() ? 'dark' : 'light') : pref;
  });
  readonly reducedMotion = computed(() => {
    const pref = this.settings().motion;
    return pref === 'reduced' || (pref === 'system' && this.systemReducedMotion());
  });

  constructor() {
    effect(() => this.apply());
    effect(() => this.storage.set('settings', this.settings()));
  }

  update(patch: Partial<AppSettings>): void {
    this.settings.update((s) => ({ ...s, ...patch }));
  }

  reset(): void {
    this.settings.set({ ...DEFAULT_SETTINGS });
  }

  setLang(lang: Lang): void {
    this.update({ lang });
  }

  /**
   * Switch light/dark. With motion allowed, the new theme spreads out as a circle
   * from `origin` (usually the toggle button) via the View Transitions API.
   */
  toggleTheme(origin?: { x: number; y: number }): void {
    const next = this.theme() === 'dark' ? 'light' : 'dark';
    const root = this.doc.documentElement;
    if (!this.doc.startViewTransition || this.reducedMotion()) {
      this.update({ theme: next });
      return;
    }
    const w = window.innerWidth;
    const h = window.innerHeight;
    const x = origin?.x ?? w / 2;
    const y = origin?.y ?? h / 2;
    root.style.setProperty('--vt-x', `${x}px`);
    root.style.setProperty('--vt-y', `${y}px`);
    root.style.setProperty('--vt-r', `${Math.hypot(Math.max(x, w - x), Math.max(y, h - y))}px`);
    root.classList.add('theme-transition');
    const transition = this.doc.startViewTransition(() => {
      this.update({ theme: next });
      this.apply();
    });
    transition.finished.finally(() => root.classList.remove('theme-transition'));
  }

  /** Writes the current settings to <html> synchronously. */
  private apply(): void {
    const s = this.settings();
    const root = this.doc.documentElement;
    root.setAttribute('data-theme', this.theme());
    root.setAttribute('lang', s.lang);
    if (s.highContrast) root.setAttribute('data-contrast', 'high');
    else root.removeAttribute('data-contrast');
    if (s.textSize === 'normal') root.removeAttribute('data-text');
    else root.setAttribute('data-text', s.textSize);
    if (this.reducedMotion()) root.setAttribute('data-motion', 'reduced');
    else root.removeAttribute('data-motion');
    if (s.simpleMode) root.setAttribute('data-simple', 'true');
    else root.removeAttribute('data-simple');
    this.doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', this.theme() === 'dark' ? '#07121f' : '#0b7d76');
  }
}
