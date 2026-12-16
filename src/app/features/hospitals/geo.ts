import type { I18nService } from '@core/i18n/i18n.service';
import type { Hospital } from '@models';
import { formatTime12 } from '@shared/utils/format';

export interface LatLng {
  lat: number;
  lng: number;
}

/** Great-circle distance in km (haversine). */
export function distanceKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
type Day = (typeof DAYS)[number];

export interface ParsedHours {
  fromDay: Day;
  toDay: Day;
  /** Minutes after midnight. */
  open: number;
  close: number;
}

const HOURS_RE = /(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s*[–-]\s*(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\D*?(\d{1,2}):(\d{2})\s*(AM|PM)\s*[–-]\s*(\d{1,2}):(\d{2})\s*(AM|PM)/i;

function toMinutes(h: string, m: string, ap: string): number {
  let hour = Number(h) % 12;
  if (ap.toUpperCase() === 'PM') hour += 12;
  return hour * 60 + Number(m);
}

/** Reads "Mon–Sat · 9:00 AM – 8:00 PM" (also the OPD part of 24-hour places). */
export function parseHours(timings: string): ParsedHours | null {
  const m = HOURS_RE.exec(timings);
  if (!m) return null;
  return {
    fromDay: cap(m[1]) as Day,
    toDay: cap(m[2]) as Day,
    open: toMinutes(m[3], m[4], m[5]),
    close: toMinutes(m[6], m[7], m[8]),
  };
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1, 3).toLowerCase();
}

function dayInRange(day: number, from: Day, to: Day): boolean {
  const a = DAYS.indexOf(from);
  const b = DAYS.indexOf(to);
  return a <= b ? day >= a && day <= b : day >= a || day <= b;
}

/** Open right now? 24×7 places always are; others by their parsed weekly hours. */
export function isOpenNow(h: Hospital, now: Date): boolean {
  if (h.open24x7) return true;
  const p = parseHours(h.timings);
  if (!p) return false;
  const mins = now.getHours() * 60 + now.getMinutes();
  return dayInRange(now.getDay(), p.fromDay, p.toDay) && mins >= p.open && mins < p.close;
}

function hm(mins: number): string {
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

/** Localised opening hours; falls back to the stored text when it can't be read. */
export function hoursLabel(h: Hospital, i18n: I18nService): string {
  const p = parseHours(h.timings);
  if (!p) return h.timings;
  const lang = i18n.lang();
  const days = `${i18n.t(`hosp.day.${p.fromDay}`)}–${i18n.t(`hosp.day.${p.toDay}`)}`;
  const range = `${formatTime12(hm(p.open), lang)} – ${formatTime12(hm(p.close), lang)}`;
  return h.open24x7 ? i18n.t('hosp.hours24', { opd: `${days} ${range}` }) : `${days} · ${range}`;
}

export function distanceText(km: number, i18n: I18nService): string {
  if (km < 1) return i18n.t('hosp.distanceM', { m: Math.max(50, Math.round((km * 1000) / 50) * 50) });
  return i18n.t('hosp.distanceKm', { km: km < 10 ? km.toFixed(1) : String(Math.round(km)) });
}

/** OpenStreetMap directions, from the user's location when known. */
export function directionsUrl(h: LatLng, from?: LatLng | null): string {
  const a = from ? `${from.lat.toFixed(5)},${from.lng.toFixed(5)}` : '';
  return `https://www.openstreetmap.org/directions?route=${encodeURIComponent(`${a};${h.lat},${h.lng}`)}#map=14/${h.lat}/${h.lng}`;
}
