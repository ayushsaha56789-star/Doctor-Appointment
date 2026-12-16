import type { ISODate, ISODateTime, Lang, TimeHM } from '@models';
import { daysBetween, parseISODate, toISODate } from './dates';

/**
 * Locale-aware formatting for English (en-IN) and Hindi (hi-IN).
 * Intl formatters are cached because constructing them is slow.
 */

const LOCALE: Record<Lang, string> = { en: 'en-IN', hi: 'hi-IN' };
const cache = new Map<string, unknown>();

function cached<T>(key: string, make: () => T): T {
  let value = cache.get(key) as T | undefined;
  if (value === undefined) {
    value = make();
    cache.set(key, value);
  }
  return value;
}

const dtf = (lang: Lang, opts: Intl.DateTimeFormatOptions) =>
  cached(`d|${lang}|${JSON.stringify(opts)}`, () => new Intl.DateTimeFormat(LOCALE[lang], opts));
const nf = (lang: Lang, opts: Intl.NumberFormatOptions) =>
  cached(`n|${lang}|${JSON.stringify(opts)}`, () => new Intl.NumberFormat(LOCALE[lang], opts));
const rtf = (lang: Lang) =>
  cached(`r|${lang}`, () => new Intl.RelativeTimeFormat(LOCALE[lang], { numeric: 'auto', style: 'long' }));

const capitalize = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** ₹1,23,456 (Indian digit grouping). */
export function formatINR(amount: number, lang: Lang, decimals = false): string {
  return nf(lang, {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals ? 2 : 0,
    maximumFractionDigits: decimals ? 2 : 0,
  }).format(amount);
}

export function formatNumber(value: number, lang: Lang, maxFractionDigits = 0): string {
  return nf(lang, { maximumFractionDigits: maxFractionDigits }).format(value);
}

/** 1.2K / 1.2 हज़ार */
export function formatCompact(value: number, lang: Lang): string {
  return nf(lang, { notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

export function formatPercent(value: number, lang: Lang, maxFractionDigits = 0): string {
  return nf(lang, { style: 'percent', maximumFractionDigits: maxFractionDigits }).format(value / 100);
}

/**
 * English: "10:30 AM". Hindi uses the time of day instead of AM/PM, the way
 * people say it: "सुबह 10:30", "दोपहर 2:00", "शाम 6:05", "रात 9:00".
 */
export function formatTime12(time: TimeHM, lang: Lang): string {
  const [h, m] = time.split(':').map(Number);
  const hour12 = h % 12 || 12;
  const mm = String(m).padStart(2, '0');
  if (lang === 'hi') {
    const part = h >= 4 && h < 12 ? 'सुबह' : h >= 12 && h < 16 ? 'दोपहर' : h >= 16 && h < 20 ? 'शाम' : 'रात';
    return `${part} ${hour12}:${mm}`;
  }
  return `${hour12}:${mm} ${h < 12 ? 'AM' : 'PM'}`;
}

/** Local `HH:mm` of an instant. */
export function timeOf(value: ISODateTime | Date): TimeHM {
  const d = typeof value === 'string' ? new Date(value) : value;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export type DatePreset =
  /** Fri, 18 Dec */
  | 'short'
  /** 18 Dec 2026 */
  | 'medium'
  /** 18 December 2026 */
  | 'long'
  /** Friday, 18 December 2026 */
  | 'full'
  /** 18 Dec */
  | 'dayMonth'
  /** Friday */
  | 'weekday'
  /** Fri */
  | 'weekdayShort'
  /** December 2026 */
  | 'month'
  /** Today / Tomorrow / Yesterday, else "Fri, 18 Dec" */
  | 'relative';

const PRESETS: Record<Exclude<DatePreset, 'relative'>, Intl.DateTimeFormatOptions> = {
  short: { weekday: 'short', day: 'numeric', month: 'short' },
  medium: { day: 'numeric', month: 'short', year: 'numeric' },
  long: { day: 'numeric', month: 'long', year: 'numeric' },
  full: { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' },
  dayMonth: { day: 'numeric', month: 'short' },
  weekday: { weekday: 'long' },
  weekdayShort: { weekday: 'short' },
  month: { month: 'long', year: 'numeric' },
};

const RELATIVE_DAYS: Record<string, readonly [string, string]> = {
  '-1': ['Yesterday', 'कल'],
  '0': ['Today', 'आज'],
  '1': ['Tomorrow', 'कल'],
};

/** Accepts `YYYY-MM-DD` (local date), a full ISO timestamp, or a Date. */
export function formatDate(value: ISODate | ISODateTime | Date, preset: DatePreset, lang: Lang): string {
  const date =
    value instanceof Date ? value : value.length <= 10 ? parseISODate(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  if (preset === 'relative') {
    const words = RELATIVE_DAYS[String(daysBetween(toISODate(new Date()), toISODate(date)))];
    if (words) return lang === 'hi' ? words[1] : words[0];
    return formatDate(date, 'short', lang);
  }
  return dtf(lang, PRESETS[preset]).format(date);
}

/** "Fri, 18 Dec · 10:30 AM" for an instant. */
export function formatDateTime(value: ISODateTime | Date, lang: Lang): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  return `${formatDate(d, 'relative', lang)} · ${formatTime12(timeOf(d), lang)}`;
}

/** "5 minutes ago", "Yesterday", "in 3 days" / "5 मिनट पहले", "कल", "3 दिन में". */
export function formatTimeAgo(value: ISODateTime | Date, lang: Lang, now: number = Date.now()): string {
  const d = typeof value === 'string' ? new Date(value) : value;
  const seconds = Math.round((d.getTime() - now) / 1000);
  const abs = Math.abs(seconds);
  if (abs < 45) return lang === 'hi' ? 'अभी-अभी' : 'Just now';
  const r = rtf(lang);
  let text: string;
  if (abs < 3_600) text = r.format(Math.round(seconds / 60), 'minute');
  else if (abs < 86_400) text = r.format(Math.round(seconds / 3_600), 'hour');
  else {
    const days = daysBetween(toISODate(new Date(now)), toISODate(d));
    if (Math.abs(days) < 7) text = r.format(days, 'day');
    else if (Math.abs(days) < 30) text = r.format(Math.round(days / 7), 'week');
    else if (Math.abs(days) < 365) text = r.format(Math.round(days / 30), 'month');
    else text = r.format(Math.round(days / 365), 'year');
  }
  return lang === 'en' ? capitalize(text) : text;
}

/** "45 min", "1 hr 15 min" / "45 मिनट", "1 घंटा 15 मिनट". */
export function formatDuration(minutes: number, lang: Lang): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (lang === 'hi') {
    const hours = h ? `${h} ${h === 1 ? 'घंटा' : 'घंटे'}` : '';
    return [hours, m ? `${m} मिनट` : ''].filter(Boolean).join(' ') || '0 मिनट';
  }
  return [h ? `${h} hr` : '', m ? `${m} min` : ''].filter(Boolean).join(' ') || '0 min';
}

/** "12.4 KB" */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const TITLES = /^(dr|mr|mrs|ms|miss|prof|smt|shri)\.?$/i;

/** "Dr. Ananya Rao" → "AR" */
export function initials(name: string | null | undefined): string {
  const words = (name ?? '').trim().split(/\s+/).filter((w) => w && !TITLES.test(w));
  if (!words.length) return '?';
  const first = words[0][0] ?? '';
  const last = words.length > 1 ? (words[words.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}
