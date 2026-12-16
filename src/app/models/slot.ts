import { ISODate, TimeHM } from './common';

export type DayPeriod = 'morning' | 'afternoon' | 'evening';

/** A bookable time, computed from a doctor's schedule (never stored). */
export interface Slot {
  date: ISODate;
  time: TimeHM;
  period: DayPeriod;
  available: boolean;
  reason?: 'booked' | 'past' | 'blocked';
}

export interface DayAvailability {
  date: ISODate;
  /** Doctor works this day at all. */
  working: boolean;
  /** Number of free slots. */
  free: number;
}
