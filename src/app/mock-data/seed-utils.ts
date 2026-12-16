import type { Doctor, ISODateTime, TimeHM } from '@models';
import { createRng, day, dayKey } from './mock-time';

/** Shared helpers for building the seed. Pure functions, no Angular. */

export type Rng = ReturnType<typeof createRng>;

const pad = (n: number): string => String(n).padStart(2, '0');

export function toMin(t: TimeHM): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

export function toHM(min: number): TimeHM {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

/** The current calendar year, derived from the mock clock. */
export function currentYear(): number {
  return Number(day(0).slice(0, 4));
}

/** Bookable start times for a doctor on the day `offset` days from today. */
export function gridFor(doctor: Doctor, offset: number): TimeHM[] {
  if (doctor.blockedDates.includes(day(offset))) return [];
  const ranges = doctor.schedule[dayKey(offset)] ?? [];
  const out: TimeHM[] = [];
  for (const r of ranges) {
    for (let t = toMin(r.start); t + doctor.slotMinutes <= toMin(r.end); t += doctor.slotMinutes) out.push(toHM(t));
  }
  return out;
}

/** First day offset from `start` (moving in `dir`) on which the doctor works. */
export function nextWorkingOffset(doctor: Doctor, start: number, dir: 1 | -1 = 1): number {
  for (let i = 0; i < 60; i++) {
    const o = start + i * dir;
    if (gridFor(doctor, o).length) return o;
  }
  throw new Error(`No working day found for ${doctor.id} near offset ${start}`);
}

/** Tracks booked slots so no doctor is ever double-booked. */
export class SlotBook {
  private readonly taken = new Set<string>();

  private key(doctorId: string, offset: number, time: TimeHM): string {
    return `${doctorId}|${day(offset)}|${time}`;
  }

  isFree(doctor: Doctor, offset: number, time: TimeHM): boolean {
    return gridFor(doctor, offset).includes(time) && !this.taken.has(this.key(doctor.id, offset, time));
  }

  /**
   * Books the free grid time nearest at/after `preferred` (falling back to the
   * latest earlier one). Returns null when the day is full or a day off.
   */
  pick(doctor: Doctor, offset: number, preferred: TimeHM = '00:00'): TimeHM | null {
    const grid = gridFor(doctor, offset).filter((t) => !this.taken.has(this.key(doctor.id, offset, t)));
    if (!grid.length) return null;
    const p = toMin(preferred);
    const time = grid.find((t) => toMin(t) >= p) ?? grid[grid.length - 1];
    this.taken.add(this.key(doctor.id, offset, time));
    return time;
  }

  /** Books `n` free times spread evenly across the doctor's day. */
  spread(doctor: Doctor, offset: number, n: number): TimeHM[] {
    const grid = gridFor(doctor, offset).filter((t) => !this.taken.has(this.key(doctor.id, offset, t)));
    if (!grid.length) return [];
    const out: TimeHM[] = [];
    for (let i = 0; i < n && i < grid.length; i++) {
      const idx = Math.min(grid.length - 1, Math.floor(((i + 0.5) * grid.length) / n));
      const time = grid[idx];
      if (!out.includes(time)) {
        out.push(time);
        this.taken.add(this.key(doctor.id, offset, time));
      }
    }
    return out;
  }
}

export function addMinutes(iso: ISODateTime, minutes: number): ISODateTime {
  return new Date(Date.parse(iso) + minutes * 60_000).toISOString();
}

/** Keeps a timestamp in the past (events can't happen after "now"). */
export function clampPast(iso: ISODateTime): ISODateTime {
  const limit = Date.now() - 60_000;
  return Date.parse(iso) > limit ? new Date(limit).toISOString() : iso;
}

export function isPast(iso: ISODateTime): boolean {
  return Date.parse(iso) < Date.now();
}

/** Sequential id factory: counter('a')() → "a1", "a2", … */
export function counter(prefix: string, start = 0): () => string {
  let n = start;
  return () => `${prefix}${++n}`;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Unique, deterministic random codes such as "ME-7K2Q9" or "SIM-4F8K2M9QXA". */
export function codeFactory(seed: number) {
  const rng = createRng(seed);
  const used = new Set<string>();
  return (prefix: string, length: number): string => {
    for (;;) {
      let s = '';
      for (let i = 0; i < length; i++) s += CODE_CHARS[Math.floor(rng.next() * CODE_CHARS.length)];
      const code = `${prefix}${s}`;
      if (!used.has(code)) {
        used.add(code);
        return code;
      }
    }
  };
}

/** Shortened display name: "Rahul Kadam" → "Rahul K." */
export function shortName(name: string): string {
  const parts = name.replace(/^Dr\.\s*/, '').split(' ');
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
}
