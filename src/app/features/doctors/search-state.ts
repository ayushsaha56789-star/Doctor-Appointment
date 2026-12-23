import type { ParamMap, Params } from '@angular/router';
import type { ConsultMode, Doctor } from '@models';
import type { AvailabilityFilter, DoctorFilters, DoctorService, DoctorSort } from '@services/doctor.service';
import { lowestFee } from './doctor-pipes';

/**
 * Everything the doctor search shows lives in the URL, so the back button,
 * reloads and shared links restore the exact same results.
 *
 *   q, specialization, city, mode   (names shared with the homepage search)
 *   hospital, exp, fee, rating, gender, lang, avail, sort, page
 */
export interface SearchState {
  q: string;
  specialization: string;
  city: string;
  hospital: string;
  mode: ConsultMode | '';
  exp: number;
  fee: number;
  rating: number;
  gender: 'male' | 'female' | '';
  lang: string;
  avail: AvailabilityFilter;
  sort: DoctorSort;
  page: number;
}

export type FilterKey = Exclude<keyof SearchState, 'sort' | 'page'>;

export const EMPTY_SEARCH: SearchState = {
  q: '',
  specialization: '',
  city: '',
  hospital: '',
  mode: '',
  exp: 0,
  fee: 0,
  rating: 0,
  gender: '',
  lang: '',
  avail: 'any',
  sort: 'relevance',
  page: 1,
};

export const SORTS: readonly DoctorSort[] = ['relevance', 'rating', 'experience', 'fee-asc', 'fee-desc', 'availability'];
export const AVAILABILITY: readonly AvailabilityFilter[] = ['any', 'today', 'tomorrow', 'week'];
export const EXPERIENCE_STEPS = [0, 5, 10, 15, 20] as const;
export const RATING_STEPS = [0, 4, 4.5, 4.8] as const;
export const FEE_STEP = 50;
export const PAGE_SIZE = 8;

const MODES: readonly string[] = ['in-person', 'video'];
const GENDERS: readonly string[] = ['male', 'female'];

function num(value: string | null, allowed?: readonly number[]): number {
  const n = Number(value);
  if (!value || !Number.isFinite(n) || n <= 0) return 0;
  if (allowed && !allowed.includes(n)) return 0;
  return n;
}

/** Reads (and sanitises) the search state from the query string. */
export function parseSearch(p: ParamMap): SearchState {
  const pick = <T extends string>(key: string, allowed: readonly string[], fallback: T): T => {
    const v = p.get(key) ?? '';
    return (allowed.includes(v) ? v : fallback) as T;
  };
  const page = Math.floor(Number(p.get('page')));
  return {
    q: (p.get('q') ?? '').slice(0, 80),
    specialization: p.get('specialization') ?? '',
    city: p.get('city') ?? '',
    hospital: p.get('hospital') ?? '',
    mode: pick<ConsultMode | ''>('mode', MODES, ''),
    exp: num(p.get('exp'), EXPERIENCE_STEPS),
    fee: num(p.get('fee')),
    rating: num(p.get('rating'), RATING_STEPS),
    gender: pick<'male' | 'female' | ''>('gender', GENDERS, ''),
    lang: p.get('lang') ?? '',
    avail: pick<AvailabilityFilter>('avail', AVAILABILITY, 'any'),
    sort: pick<DoctorSort>('sort', SORTS, 'relevance'),
    page: Number.isFinite(page) && page > 1 ? page : 1,
  };
}

/** Query params for a state, leaving out every default so URLs stay short. */
export function toParams(s: SearchState): Params {
  const out: Params = {};
  const q = s.q.trim();
  if (q) out['q'] = q;
  if (s.specialization) out['specialization'] = s.specialization;
  if (s.city) out['city'] = s.city;
  if (s.hospital) out['hospital'] = s.hospital;
  if (s.mode) out['mode'] = s.mode;
  if (s.exp) out['exp'] = s.exp;
  if (s.fee) out['fee'] = s.fee;
  if (s.rating) out['rating'] = s.rating;
  if (s.gender) out['gender'] = s.gender;
  if (s.lang) out['lang'] = s.lang;
  if (s.avail !== 'any') out['avail'] = s.avail;
  if (s.sort !== 'relevance') out['sort'] = s.sort;
  if (s.page > 1) out['page'] = s.page;
  return out;
}

/** Filters that narrow the results (the search text counts too). */
export function activeKeys(s: SearchState): FilterKey[] {
  const keys: FilterKey[] = [];
  if (s.q.trim()) keys.push('q');
  if (s.specialization) keys.push('specialization');
  if (s.city) keys.push('city');
  if (s.hospital) keys.push('hospital');
  if (s.mode) keys.push('mode');
  if (s.avail !== 'any') keys.push('avail');
  if (s.exp) keys.push('exp');
  if (s.fee) keys.push('fee');
  if (s.rating) keys.push('rating');
  if (s.gender) keys.push('gender');
  if (s.lang) keys.push('lang');
  return keys;
}

/** The state with one filter back at its default. */
export function without(s: SearchState, key: FilterKey): SearchState {
  const next: SearchState = { ...s, page: 1 };
  (next as unknown as Record<FilterKey, unknown>)[key] = EMPTY_SEARCH[key];
  return next;
}

/** Fee the user would pay for the chosen consultation type (or the lowest one). */
export function effectiveFee(service: DoctorService, d: Doctor, mode: ConsultMode | ''): number {
  return mode ? service.feeFor(d, mode) : lowestFee(d);
}

/** The search's filters. With the server, the fee limit is on the fee for the chosen consultation type (or the lowest one). */
export function toFilters(s: SearchState): DoctorFilters {
  return {
    q: s.q,
    specializationId: s.specialization || undefined,
    city: s.city || undefined,
    hospitalId: s.hospital || undefined,
    mode: s.mode,
    minExperience: s.exp || undefined,
    maxFee: s.fee || undefined,
    minRating: s.rating || undefined,
    gender: s.gender,
    language: s.lang || undefined,
    availability: s.avail,
    sort: s.sort,
  };
}

/**
 * Runs the search on the browser-only data. The service filters and sorts fees by
 * the in-clinic fee only, so the fee limit and fee sorts are applied here, by the
 * fee for the chosen consultation type, as the server does.
 */
export function runSearch(service: DoctorService, s: SearchState): Doctor[] {
  const list = service.search({ ...toFilters(s), maxFee: undefined });
  const fee = (d: Doctor) => effectiveFee(service, d, s.mode);
  const filtered = s.fee ? list.filter((d) => fee(d) <= s.fee) : list;
  if (s.sort === 'fee-asc') return [...filtered].sort((a, b) => fee(a) - fee(b));
  if (s.sort === 'fee-desc') return [...filtered].sort((a, b) => fee(b) - fee(a));
  return filtered;
}

/** Highest fee across every mode, rounded up to the slider step. */
export function feeCeiling(service: DoctorService): number {
  const max = Math.max(0, ...service.doctors().flatMap((d) => [d.fee, d.videoFee ?? 0]));
  return Math.ceil(max / FEE_STEP) * FEE_STEP;
}

/** Lowest fee across every mode, rounded down to the slider step. */
export function feeFloor(service: DoctorService): number {
  const fees = service.doctors().map((d) => lowestFee(d));
  const min = fees.length ? Math.min(...fees) : 0;
  return Math.floor(min / FEE_STEP) * FEE_STEP;
}
