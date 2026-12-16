import { DAY_KEYS, type DayKey, type DayPeriod, type ISODate, type TimeHM } from '@models';

/**
 * Calendar helpers. Dates are local `YYYY-MM-DD` strings and times are local
 * `HH:mm`, so an appointment at 09:00 in India never drifts across midnight.
 */

const pad = (n: number): string => String(n).padStart(2, '0');
const DAY_MS = 86_400_000;

export function toISODate(d: Date): ISODate {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** `YYYY-MM-DD` (or a full ISO timestamp's date part) as local midnight. */
export function parseISODate(iso: ISODate): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO(now: Date = new Date()): ISODate {
  return toISODate(now);
}

export function addDays(iso: ISODate, n: number): ISODate {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** First day of the month `n` months after the month of `d`. */
export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** Whole calendar days from `a` to `b` (positive when b is later). */
export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / DAY_MS);
}

export function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

export function dayKeyOf(iso: ISODate): DayKey {
  return DAY_KEYS[parseISODate(iso).getDay()];
}

export function toMinutes(time: TimeHM): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function fromMinutes(minutes: number): TimeHM {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** The instant that a local date and time describe. */
export function combine(date: ISODate, time: TimeHM): Date {
  const d = parseISODate(date);
  const [h, m] = time.split(':').map(Number);
  d.setHours(h, m, 0, 0);
  return d;
}

/** Minutes from `now` until the local date and time (negative once it has passed). */
export function minutesUntil(date: ISODate, time: TimeHM, now: number = Date.now()): number {
  return Math.round((combine(date, time).getTime() - now) / 60_000);
}

/** Slot grouping: before noon, before 5 pm, then evening. */
export function periodOf(time: TimeHM): DayPeriod {
  const h = Number(time.slice(0, 2));
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
}

export function ageFrom(dob: ISODate, now: Date = new Date()): number {
  const birth = parseISODate(dob);
  let age = now.getFullYear() - birth.getFullYear();
  const beforeBirthday =
    now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate());
  if (beforeBirthday) age--;
  return Math.max(age, 0);
}

/** Six rows of seven days covering the month of `month`, weeks starting on Sunday. */
export function monthMatrix(month: Date): ISODate[][] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(first);
  start.setDate(1 - first.getDay());
  const weeks: ISODate[][] = [];
  for (let w = 0; w < 6; w++) {
    const week: ISODate[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(toISODate(start));
      start.setDate(start.getDate() + 1);
    }
    weeks.push(week);
  }
  return weeks;
}
