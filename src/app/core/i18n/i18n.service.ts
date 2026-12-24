import { Injectable, computed, inject, isDevMode, signal } from '@angular/core';
import type { L10n, Lang } from '@models';
import { BackendService } from '../api/backend.service';
import { SettingsService } from '../settings.service';
import { COMMON_DICT } from './dict/common';

/** [English, Hindi] */
export type DictEntry = readonly [en: string, hi: string];
export type Dict = Readonly<Record<string, DictEntry>>;
export type I18nParams = Readonly<Record<string, string | number | null | undefined>>;

/**
 * One registry for every dictionary. Feature files call `registerDict()` at module
 * top level, so their keys exist before any of their components render. The
 * version signal lets already-rendered text pick up keys that arrive later.
 *
 * A text that is only true without the server ("saved in this browser") gets a
 * second entry, `key@server`, with what is true when the app runs on the MediEase
 * server. `t(key)` picks it in API mode, so the pages showing it need no change.
 */
const REGISTRY = new Map<string, DictEntry>(Object.entries(COMMON_DICT));
const version = signal(0);
/** Suffix of a key's wording for API mode. */
const SERVER_VARIANT = '@server';

export function registerDict(...dicts: Dict[]): void {
  for (const dict of dicts) {
    for (const [key, entry] of Object.entries(dict)) REGISTRY.set(key, entry);
  }
  version.update((v) => v + 1);
}

function interpolate(text: string, params: I18nParams): string {
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value == null ? match : String(value);
  });
}

@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly settings = inject(SettingsService);
  private readonly backend = inject(BackendService);
  private readonly warned = new Set<string>();

  readonly lang = this.settings.lang;
  /** BCP-47 locale for Intl APIs. */
  readonly locale = computed(() => (this.lang() === 'hi' ? 'hi-IN' : 'en-IN'));

  has(key: string): boolean {
    version();
    return REGISTRY.has(key);
  }

  /** Translate a key; `{name}` placeholders are filled from params. Reactive to language changes. */
  t(key: string, params?: I18nParams): string {
    const lang = this.lang();
    version();
    const entry = (this.backend.isApi() && REGISTRY.get(key + SERVER_VARIANT)) || REGISTRY.get(key);
    let text: string;
    if (entry) {
      text = (lang === 'hi' ? entry[1] : entry[0]) || entry[0];
    } else {
      text = key;
      if (isDevMode() && !this.warned.has(key)) {
        this.warned.add(key);
        console.warn(`[i18n] Missing key "${key}"`);
      }
    }
    return params ? interpolate(text, params) : text;
  }

  /** Pick the current language from bilingual data; plain strings pass through. */
  l(value: L10n | string | null | undefined): string {
    if (value == null) return '';
    if (typeof value === 'string') return value;
    return this.lang() === 'hi' ? value.hi || value.en : value.en;
  }

  setLang(lang: Lang): void {
    this.settings.setLang(lang);
  }

  toggleLang(): void {
    this.setLang(this.lang() === 'hi' ? 'en' : 'hi');
  }
}
