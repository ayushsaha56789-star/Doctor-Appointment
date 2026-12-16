/** Shared primitive types used across every model. */

export type ID = string;
/** Local calendar date, `YYYY-MM-DD`. */
export type ISODate = string;
/** Full ISO-8601 timestamp (an instant), e.g. `2026-12-16T09:30:00.000Z`. */
export type ISODateTime = string;
/** 24-hour local wall-clock time, `HH:mm`. */
export type TimeHM = string;

export type Lang = 'en' | 'hi';
/** Text that exists in both supported languages. */
export interface L10n {
  en: string;
  hi: string;
}

export type Role = 'patient' | 'doctor' | 'admin';
export type Gender = 'male' | 'female' | 'other';
export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';
export type ConsultMode = 'in-person' | 'video';

export type DayKey = 'sun' | 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat';
export const DAY_KEYS: readonly DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export interface TimeRange {
  start: TimeHM;
  end: TimeHM;
}

/** Colour families shared by tiles, badges and charts (see _components.scss). */
export type Tone = 'teal' | 'green' | 'blue' | 'amber' | 'red' | 'purple' | 'pink' | 'navy';
