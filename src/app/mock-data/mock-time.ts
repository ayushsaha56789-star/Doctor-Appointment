import type { DayKey, ISODate, ISODateTime, TimeHM } from '@models';

/**
 * Helpers that keep seed data fresh: every date is relative to "now" at the
 * moment the seed is created (first visit or "Reset demo data").
 */

const DAY_KEY_BY_INDEX: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Local `YYYY-MM-DD` for a Date (never UTC, so Indian mornings stay on the right day). */
export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local calendar date `offset` days from today (negative = past). */
export function day(offset = 0): ISODate {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return toISODate(d);
}

/** ISO timestamp for local `time` on the day `offset` days from today. */
export function at(offset: number, time: TimeHM = '09:00'): ISODateTime {
  const [h, m] = time.split(':').map(Number);
  const d = new Date();
  d.setDate(d.getDate() + offset);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
}

/** Timestamp `minutes` before now (for "5 min ago" style notifications). */
export function minutesAgo(minutes: number): ISODateTime {
  return new Date(Date.now() - minutes * 60_000).toISOString();
}

/** Weekday key of the day `offset` days from today. */
export function dayKey(offset = 0): DayKey {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return DAY_KEY_BY_INDEX[d.getDay()];
}

/**
 * The n-th working day from today, skipping the given days off (Sunday by default).
 * workday(1) = next working day, workday(-1) = previous one, workday(0) = today.
 * Returns the day offset, ready for `day()` / `at()`.
 */
export function workday(n: number, daysOff: DayKey[] = ['sun']): number {
  if (n === 0) return 0;
  const step = n > 0 ? 1 : -1;
  let offset = 0;
  let count = 0;
  while (count < Math.abs(n)) {
    offset += step;
    if (!daysOff.includes(dayKey(offset))) count++;
  }
  return offset;
}

/** Date of birth for someone who is `age` years old today. */
export function dobForAge(age: number, monthDay = '06-15'): ISODate {
  return `${new Date().getFullYear() - age}-${monthDay}`;
}

/** Deterministic PRNG (mulberry32) so generated history is identical on every reset. */
export function createRng(seed: number) {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    /** Integer in [min, max]. */
    int: (min: number, max: number): number => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)],
    chance: (p: number): boolean => next() < p,
  };
}
