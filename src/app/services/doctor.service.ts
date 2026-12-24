import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import type {
  DoctorCardView,
  DoctorProfileView,
  HospitalView,
  NextSlotView,
  OwnProfileView,
  Page,
  SpecializationView,
} from '@core/api/api-types';
import { BackendService } from '@core/api/backend.service';
import { ServerStatus } from '@core/api/server-status';
import { fromCard, toDoctor, toHospital, toSpecialization } from '@core/api/mappers';
import type {
  ConsultMode,
  DayAvailability,
  Doctor,
  DoctorStatus,
  Hospital,
  ID,
  ISODate,
  Slot,
  Specialization,
  TimeHM,
} from '@models';
import { addDays, combine, dayKeyOf, fromMinutes, periodOf, toISODate, toMinutes } from '@shared/utils/dates';
import { uid } from '@shared/utils/ids';
import { AuthService } from './auth.service';
import { ApiError, DbService, isApiError, latency } from './db.service';
import { NotificationService } from './notification.service';

/** Appointment statuses that hold a slot. */
const HOLDS_SLOT = new Set(['pending', 'confirmed']);
/** Slots closer than this are no longer bookable. */
const MIN_LEAD_MINUTES = 15;
/** How far ahead availability is searched. */
const SEARCH_DAYS = 30;
/** The largest page of doctors the server sends. */
const API_PAGE_SIZE = 50;
/** The most days of availability the server reads at once. */
const API_DAYS = 30;

export type DoctorSort = 'relevance' | 'rating' | 'experience' | 'fee-asc' | 'fee-desc' | 'availability';
export type AvailabilityFilter = 'any' | 'today' | 'tomorrow' | 'week';

/** What a doctor edits on their profile page. */
export type ProfileChanges = Pick<Doctor, 'bio' | 'fee' | 'videoFee' | 'modes' | 'languages' | 'expertise' | 'services' | 'awards'>;

/** One page of a search with the server: the doctors' ids in order (they are in the cache). */
export interface SearchPage {
  ids: ID[];
  /** Counts from 0. */
  page: number;
  total: number;
}

export interface DoctorFilters {
  q?: string;
  specializationId?: string;
  city?: string;
  hospitalId?: string;
  mode?: ConsultMode | '';
  minExperience?: number;
  maxFee?: number;
  minRating?: number;
  gender?: 'male' | 'female' | '';
  language?: string;
  availability?: AvailabilityFilter;
  sort?: DoctorSort;
}

/**
 * Doctors, specializations, hospitals and slot availability.
 *
 * With the server (`BackendService`), the catalogue is read once at start-up
 * (`loadCatalogue`) and kept in the cache: every specialization and hospital, and
 * every bookable doctor as a search result lists them. A doctor's full profile is
 * read when it is opened (`loadProfile`), and their days and slots when a calendar
 * shows them (`loadAvailability`, `loadSlots`); the reads below (`availability`,
 * `slots`, `nextSlots`, `freeCount`) then answer from what was read, marking slots
 * that have since become too soon to book. Search asks the server (`searchPage`).
 */
@Injectable({ providedIn: 'root' })
export class DoctorService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationService);
  private readonly backend = inject(BackendService);
  private readonly server = inject(ServerStatus);
  private readonly api = inject(ApiClient);

  /** Every doctor, including pending and inactive (admin views). */
  readonly all = this.db.select('doctors');
  /** Doctors patients can see and book. */
  readonly doctors = computed(() => this.all().filter((d) => d.status === 'active'));
  readonly allSpecializations = this.db.select('specializations');
  readonly specializations = computed(() => this.allSpecializations().filter((s) => s.active));
  readonly hospitals = this.db.select('hospitals');
  readonly featured = computed(() =>
    [...this.doctors()].sort((a, b) => Number(!!b.featured) - Number(!!a.featured) || b.rating - a.rating).slice(0, 8),
  );
  readonly cities = computed(() => [...new Set(this.hospitals().map((h) => h.city))].sort());
  readonly languages = computed(() => [...new Set(this.doctors().flatMap((d) => d.languages))].sort());
  readonly maxFee = computed(() => Math.max(0, ...this.doctors().map((d) => d.fee)));

  // ---- What was read from the server ----------------------------------------

  /** Doctors whose full profile has been read (or found to be gone). */
  private readonly profilesRead = signal<ReadonlySet<ID>>(new Set());
  /** The soonest free slots per doctor, from search results and profiles. */
  private readonly soonest = signal<Readonly<Record<ID, readonly NextSlotView[]>>>({});
  /** Each doctor's days, by date. */
  private readonly days = signal<Readonly<Record<ID, Readonly<Record<ISODate, DayAvailability>>>>>({});
  /** A doctor's slots on a date, by `slotKey` (one appointment's own time free, when moving it). */
  private readonly daySlots = signal<Readonly<Record<string, readonly Slot[]>>>({});
  /** Bumped per doctor by `forgetTimes`, so pages showing their times read them again. */
  private readonly timesForgotten = signal<Readonly<Record<ID, number>>>({});
  /** Days (`days|doctorId`) and slots (`slots|slotKey`) whose last read failed. */
  private readonly timesFailed = signal<ReadonlySet<string>>(new Set());
  private catalogue: Promise<void> | null = null;
  /** With the server: when it is back after a miss, the days and slots that failed are read again. */
  private readonly retryWhenBack = effect(() => {
    if (!this.server.back()) return;
    untracked(() => {
      for (const id of new Set([...this.timesFailed()].map((key) => key.split('|')[1]))) this.retryTimes(id);
    });
  });

  /** doctorId → set of "date|time" keys already taken. */
  private readonly taken = computed(() => {
    const map = new Map<ID, Map<string, ID>>();
    for (const a of this.db.select('appointments')()) {
      if (!HOLDS_SLOT.has(a.status)) continue;
      let m = map.get(a.doctorId);
      if (!m) map.set(a.doctorId, (m = new Map()));
      m.set(`${a.date}|${a.time}`, a.id);
    }
    return map;
  });

  byId(id: ID | null | undefined): Doctor | undefined {
    return id ? this.all().find((d) => d.id === id) : undefined;
  }

  specialization(id: string | null | undefined): Specialization | undefined {
    return id ? this.allSpecializations().find((s) => s.id === id) : undefined;
  }

  hospital(id: ID | null | undefined): Hospital | undefined {
    return id ? this.hospitals().find((h) => h.id === id) : undefined;
  }

  /** Fee for a consultation mode (video falls back to the clinic fee). */
  feeFor(doctor: Doctor, mode: ConsultMode): number {
    return mode === 'video' ? (doctor.videoFee ?? doctor.fee) : doctor.fee;
  }

  bySpecialization(id: string): Doctor[] {
    return this.doctors().filter((d) => d.specializationId === id);
  }

  countFor(specializationId: string): number {
    return this.doctors().filter((d) => d.specializationId === specializationId).length;
  }

  // ---- With the server ------------------------------------------------------

  /**
   * Reads what every page lists: the specializations, the hospitals and every bookable
   * doctor (as search results; profiles are read when opened). Doctors no longer listed
   * leave the cache, except a signed-in doctor's own record.
   */
  loadCatalogue(): Promise<void> {
    if (!this.backend.isApi()) return Promise.resolve();
    this.catalogue ??= this.readCatalogue().finally(() => (this.catalogue = null));
    return this.catalogue;
  }

  /** True once a doctor's full profile has been read (always, without the server). */
  profileRead(id: ID): boolean {
    return !this.backend.isApi() || this.profilesRead().has(id);
  }

  /** True once a doctor's days have been read (always, without the server). */
  daysRead(doctorId: ID): boolean {
    return !this.backend.isApi() || doctorId in this.days();
  }

  /** True once a doctor's slots on a date have been read (always, without the server). */
  slotsRead(doctorId: ID, date: ISODate, ignoreAppointmentId?: ID): boolean {
    return !this.backend.isApi() || slotKey(doctorId, date, ignoreAppointmentId) in this.daySlots();
  }

  /** True when the last read of a doctor's days failed (never, without the server). */
  daysFailed(doctorId: ID): boolean {
    return this.backend.isApi() && this.timesFailed().has(`days|${doctorId}`);
  }

  /** True when the last read of a doctor's slots on a date failed (never, without the server). */
  slotsFailed(doctorId: ID, date: ISODate, ignoreAppointmentId?: ID): boolean {
    return this.backend.isApi() && this.timesFailed().has(`slots|${slotKey(doctorId, date, ignoreAppointmentId)}`);
  }

  /** After a failed read: reads the doctor's days and slots again on the pages showing them. */
  retryTimes(doctorId: ID): void {
    const days = `days|${doctorId}`;
    const slots = `slots|${doctorId}|`;
    this.timesFailed.update((all) => new Set([...all].filter((key) => key !== days && !key.startsWith(slots))));
    this.timesForgotten.update((all) => ({ ...all, [doctorId]: (all[doctorId] ?? 0) + 1 }));
  }

  /**
   * Changes when `forgetTimes` drops a doctor's days and slots. A page that loads them reads
   * this in its load effect, so it reads them again.
   */
  timesVersion(doctorId: ID): number {
    return this.timesForgotten()[doctorId] ?? 0;
  }

  /**
   * With the server: after a booking, a move or a cancellation, drops the doctor's days and
   * slots read so far, so open pages read them again (`timesVersion`), and refreshes their
   * soonest free slots if a card showed them.
   */
  forgetTimes(doctorId: ID): void {
    if (!this.backend.isApi()) return;
    const prefix = `${doctorId}|`;
    this.days.update(({ [doctorId]: _gone, ...rest }) => rest);
    this.daySlots.update((all) => Object.fromEntries(Object.entries(all).filter(([key]) => !key.startsWith(prefix))));
    this.timesForgotten.update((all) => ({ ...all, [doctorId]: (all[doctorId] ?? 0) + 1 }));
    if (doctorId in untracked(this.soonest)) void this.loadProfile(doctorId).catch(() => undefined);
  }

  /** Reads a doctor's public profile. One who is no longer public leaves the cache. */
  async loadProfile(id: ID): Promise<void> {
    if (!this.backend.isApi()) return;
    try {
      this.keepProfile(await this.api.get<DoctorProfileView>(`/api/doctors/${encodeURIComponent(id)}`), 'active');
    } catch (err) {
      this.markRead(id);
      if (!isApiError(err) || err.code !== 'not-found') throw err;
      if (id !== this.auth.user()?.doctorId) this.db.remove('doctors', id);
    }
  }

  /**
   * One page of a search, `page` counting from 0. The server applies every filter and
   * sort (fees by the chosen consultation type, or the lowest one offered).
   */
  async searchPage(f: DoctorFilters, page: number, size: number, signal?: AbortSignal): Promise<SearchPage> {
    const res = await this.api.get<Page<DoctorCardView>>('/api/doctors', {
      query: {
        q: f.q?.trim() || undefined,
        specializationId: f.specializationId || undefined,
        city: f.city || undefined,
        hospitalId: f.hospitalId || undefined,
        mode: f.mode || undefined,
        minExperience: f.minExperience || undefined,
        maxFee: f.maxFee || undefined,
        minRating: f.minRating || undefined,
        gender: f.gender || undefined,
        language: f.language || undefined,
        availability: f.availability ?? 'any',
        sort: f.sort ?? 'relevance',
        page,
        size,
      },
      signal,
    });
    this.keepCards(res.items);
    return { ids: res.items.map((d) => d.id), page: res.page, total: res.total };
  }

  /**
   * Reads which days a doctor works and how many slots are free on each, in parts the server
   * allows. Parts read before one fails are kept; the failure shows in `daysFailed`.
   */
  async loadAvailability(doctorId: ID, from: ISODate, days = SEARCH_DAYS, signal?: AbortSignal): Promise<void> {
    if (!this.backend.isApi()) return;
    const path = `/api/doctors/${encodeURIComponent(doctorId)}/availability`;
    await this.tracked(`days|${doctorId}`, async () => {
      for (let start = 0; start < days; start += API_DAYS) {
        const query = { from: addDays(from, start), days: Math.min(API_DAYS, days - start) };
        const found = await this.api.get<DayAvailability[]>(path, { query, signal });
        this.days.update((all) => ({ ...all, [doctorId]: { ...all[doctorId], ...Object.fromEntries(found.map((d) => [d.date, d])) } }));
      }
    });
  }

  /**
   * Reads a doctor's slots on a date. With `ignoreAppointmentId`, as the signed-in patient or
   * doctor moving that appointment: its own time counts as free.
   */
  async loadSlots(doctorId: ID, date: ISODate, signal?: AbortSignal, ignoreAppointmentId?: ID): Promise<void> {
    if (!this.backend.isApi()) return;
    const path = ignoreAppointmentId
      ? `/api/${this.auth.doctor() ? 'doctor' : 'patient'}/appointments/${encodeURIComponent(ignoreAppointmentId)}/slots`
      : `/api/doctors/${encodeURIComponent(doctorId)}/slots`;
    const key = slotKey(doctorId, date, ignoreAppointmentId);
    await this.tracked(`slots|${key}`, async () => {
      const slots = await this.api.get<Slot[]>(path, { query: { date }, signal });
      this.daySlots.update((all) => ({ ...all, [key]: slots }));
    });
  }

  /** Runs a read of days or slots, noting in `timesFailed` whether it failed (a cancelled read doesn't count). */
  private async tracked(key: string, read: () => Promise<void>): Promise<void> {
    const mark = (failed: boolean) =>
      this.timesFailed.update((all) => {
        if (all.has(key) === failed) return all;
        const next = new Set(all);
        if (failed) next.add(key);
        else next.delete(key);
        return next;
      });
    try {
      await read();
      mark(false);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) mark(true);
      throw err;
    }
  }

  /** Saves the signed-in doctor's profile page. */
  async saveOwnProfile(changes: ProfileChanges): Promise<Doctor> {
    const own = this.auth.doctor();
    if (!own) throw new ApiError('not-found', { en: 'Doctor not found.', hi: 'डॉक्टर नहीं मिले।' });
    if (!this.backend.isApi()) return this.update(own.id, changes);
    const view = await this.api.put<OwnProfileView>('/api/doctor/profile', changes);
    return this.keepProfile(view, view.status);
  }

  private async readCatalogue(): Promise<void> {
    const [specializations, hospitals, cards] = await Promise.all([
      this.api.get<SpecializationView[]>('/api/specializations'),
      this.api.get<HospitalView[]>('/api/hospitals'),
      this.everyDoctor(),
    ]);
    this.db.replace('specializations', specializations.map(toSpecialization));
    this.db.replace('hospitals', hospitals.map(toHospital));
    const listed = new Set(cards.map((c) => c.id));
    const own = this.auth.user()?.doctorId;
    this.db.update('doctors', (current) => {
      const known = new Map(current.map((d) => [d.id, d]));
      return [...cards.map((c) => fromCard(c, known.get(c.id))), ...current.filter((d) => d.id === own && !listed.has(d.id))];
    });
    this.keepSoonest(cards);
  }

  private async everyDoctor(): Promise<DoctorCardView[]> {
    const items: DoctorCardView[] = [];
    for (let page = 0; ; page++) {
      const res = await this.api.get<Page<DoctorCardView>>('/api/doctors', { query: { page, size: API_PAGE_SIZE } });
      items.push(...res.items);
      if (!res.items.length || items.length >= res.total) return items;
    }
  }

  private keepCards(cards: readonly DoctorCardView[]): void {
    const known = new Map(this.db.snapshot('doctors').map((d) => [d.id, d]));
    this.db.upsertMany('doctors', cards.map((c) => fromCard(c, known.get(c.id))));
    this.keepSoonest(cards);
  }

  private keepProfile(view: DoctorProfileView, status: DoctorStatus): Doctor {
    const known = this.db.snapshot('doctors').find((d) => d.id === view.id);
    const { doctor, hospital } = toDoctor(view, status, known);
    this.db.upsert('hospitals', hospital);
    this.db.upsert('doctors', doctor);
    this.keepSoonest([view]);
    this.markRead(view.id);
    return doctor;
  }

  private keepSoonest(doctors: readonly { id: ID; nextSlots: NextSlotView[] }[]): void {
    if (!doctors.length) return;
    this.soonest.update((all) => ({ ...all, ...Object.fromEntries(doctors.map((d) => [d.id, d.nextSlots])) }));
  }

  private markRead(id: ID): void {
    if (!this.profilesRead().has(id)) this.profilesRead.update((ids) => new Set([...ids, id]));
  }

  /** The earliest start time that can still be booked. */
  private soonestBookable(): number {
    return Date.now() + (this.backend.config()?.policies.minLeadMinutes ?? MIN_LEAD_MINUTES) * 60_000;
  }

  /** Slots read from the server, with those now too soon to book marked as past. */
  private readSlots(doctorId: ID, date: ISODate, ignoreAppointmentId?: ID): Slot[] | undefined {
    const slots = this.daySlots()[slotKey(doctorId, date, ignoreAppointmentId)];
    if (!slots) return undefined;
    const soonest = this.soonestBookable();
    return slots.map((s) => (s.available && combine(s.date, s.time).getTime() < soonest ? { ...s, available: false, reason: 'past' } : s));
  }

  /** Free slots on a date, from its slots if they were read, else from the day's count. */
  private readFree(doctorId: ID, date: ISODate): number {
    const slots = this.readSlots(doctorId, date);
    return slots ? slots.filter((s) => s.available).length : (this.days()[doctorId]?.[date]?.free ?? 0);
  }

  // ---- Browser-only data --------------------------------------------------

  /** Filters and sorts doctors; every filter is optional and they combine. Without the server only. */
  search(f: DoctorFilters): Doctor[] {
    const q = (f.q ?? '').trim().toLowerCase();
    const today = toISODate(new Date());
    let list = this.doctors().filter((d) => {
      if (f.specializationId && d.specializationId !== f.specializationId) return false;
      const h = this.hospital(d.hospitalId);
      if (f.city && h?.city !== f.city) return false;
      if (f.hospitalId && d.hospitalId !== f.hospitalId) return false;
      if (f.mode && !d.modes.includes(f.mode)) return false;
      if (f.minExperience && d.experienceYears < f.minExperience) return false;
      if (f.maxFee && d.fee > f.maxFee) return false;
      if (f.minRating && d.rating < f.minRating) return false;
      if (f.gender && d.gender !== f.gender) return false;
      if (f.language && !d.languages.includes(f.language)) return false;
      if (q) {
        const spec = this.specialization(d.specializationId);
        const hay = [
          d.name,
          d.subSpecialty,
          spec?.name.en,
          spec?.name.hi,
          spec?.specialist.en,
          spec?.specialist.hi,
          h?.name,
          h?.city,
          h?.area,
          ...d.expertise,
          ...d.services,
          ...(spec?.commonConcerns.flatMap((c) => [c.en, c.hi]) ?? []),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!q.split(/\s+/).every((word) => hay.includes(word))) return false;
      }
      if (f.availability && f.availability !== 'any') {
        const days = f.availability === 'today' ? [today] : f.availability === 'tomorrow' ? [addDays(today, 1)] : range(today, 7);
        if (!days.some((date) => this.freeCount(d, date) > 0)) return false;
      }
      return true;
    });

    const sort = f.sort ?? 'relevance';
    const next = (d: Doctor) => {
      const s = this.nextSlot(d.id);
      return s ? combine(s.date, s.time).getTime() : Infinity;
    };
    list = [...list].sort((a, b) => {
      switch (sort) {
        case 'rating':
          return b.rating - a.rating || b.reviewCount - a.reviewCount;
        case 'experience':
          return b.experienceYears - a.experienceYears;
        case 'fee-asc':
          return a.fee - b.fee;
        case 'fee-desc':
          return b.fee - a.fee;
        case 'availability':
          return next(a) - next(b);
        default:
          return Number(!!b.featured) - Number(!!a.featured) || b.rating * Math.log10(b.reviewCount + 10) - a.rating * Math.log10(a.reviewCount + 10);
      }
    });
    return list;
  }

  // ---- Availability ---------------------------------------------------------

  /** Start times the doctor works on a date (empty on days off and leave). */
  grid(doctor: Doctor, date: ISODate): TimeHM[] {
    if (doctor.blockedDates.includes(date)) return [];
    const out: TimeHM[] = [];
    for (const r of doctor.schedule[dayKeyOf(date)] ?? []) {
      for (let t = toMinutes(r.start); t + doctor.slotMinutes <= toMinutes(r.end); t += doctor.slotMinutes) out.push(fromMinutes(t));
    }
    return out;
  }

  /**
   * Every slot on a date with its state. `ignoreAppointmentId` frees that
   * appointment's own slot (used when rescheduling it).
   */
  slots(doctorId: ID, date: ISODate, ignoreAppointmentId?: ID): Slot[] {
    if (this.backend.isApi()) return this.readSlots(doctorId, date, ignoreAppointmentId) ?? [];
    const doctor = this.byId(doctorId);
    if (!doctor) return [];
    const taken = this.taken().get(doctorId);
    const now = Date.now() + MIN_LEAD_MINUTES * 60_000;
    return this.grid(doctor, date).map((time): Slot => {
      const holder = taken?.get(`${date}|${time}`);
      const booked = !!holder && holder !== ignoreAppointmentId;
      const past = combine(date, time).getTime() < now;
      return {
        date,
        time,
        period: periodOf(time),
        available: !booked && !past,
        reason: booked ? 'booked' : past ? 'past' : undefined,
      };
    });
  }

  isFree(doctorId: ID, date: ISODate, time: TimeHM, ignoreAppointmentId?: ID): boolean {
    return this.slots(doctorId, date, ignoreAppointmentId).some((s) => s.time === time && s.available);
  }

  freeCount(doctor: Doctor, date: ISODate): number {
    if (this.backend.isApi()) return this.readFree(doctor.id, date);
    return this.slots(doctor.id, date).filter((s) => s.available).length;
  }

  /** Per-day summary for calendars. */
  availability(doctorId: ID, from: ISODate, days = SEARCH_DAYS): DayAvailability[] {
    if (this.backend.isApi()) {
      const known = this.days()[doctorId];
      if (!known) return [];
      return range(from, days).flatMap((date) => {
        const day = known[date];
        return day ? [{ ...day, free: day.working ? this.readFree(doctorId, date) : 0 }] : [];
      });
    }
    const doctor = this.byId(doctorId);
    if (!doctor) return [];
    return range(from, days).map((date) => {
      const working = this.grid(doctor, date).length > 0;
      return { date, working, free: working ? this.freeCount(doctor, date) : 0 };
    });
  }

  /** The next `count` free slots within the booking window. */
  nextSlots(doctorId: ID, count = 3): Slot[] {
    if (this.backend.isApi()) {
      const soonest = this.soonestBookable();
      return (this.soonest()[doctorId] ?? [])
        .filter((s) => combine(s.date, s.time).getTime() >= soonest)
        .slice(0, count)
        .map((s) => ({ date: s.date, time: s.time, period: periodOf(s.time), available: true }));
    }
    const out: Slot[] = [];
    for (const date of range(toISODate(new Date()), SEARCH_DAYS)) {
      for (const s of this.slots(doctorId, date)) {
        if (s.available) out.push(s);
        if (out.length >= count) return out;
      }
    }
    return out;
  }

  nextSlot(doctorId: ID): Slot | undefined {
    return this.nextSlots(doctorId, 1)[0];
  }

  // ---- Writes (doctor profile and admin) ------------------------------------

  async update(id: ID, changes: Partial<Doctor>): Promise<Doctor> {
    await latency();
    const doctor = this.db.patch('doctors', id, changes);
    if (!doctor) throw new ApiError('not-found', { en: 'Doctor not found.', hi: 'डॉक्टर नहीं मिले।' });
    this.db.log({ actor: this.auth.actor(), action: 'doctor.updated', target: doctor.name });
    return doctor;
  }

  /** Admin: adds a doctor (with a login, so they can sign in with the demo password). */
  async create(input: Omit<Doctor, 'id' | 'rating' | 'reviewCount' | 'patientsServed' | 'joinedAt'>, email: string, password: string): Promise<Doctor> {
    await latency();
    if (this.db.snapshot('users').some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      throw new ApiError('email-taken', { en: 'An account with this email already exists.', hi: 'इस ईमेल से खाता पहले से है।' });
    }
    const id = uid('d');
    const userId = uid('u');
    const doctor: Doctor = { ...input, id, userId, rating: 0, reviewCount: 0, patientsServed: 0, joinedAt: toISODate(new Date()) };
    this.db.insert('doctors', doctor);
    this.db.insert('users', {
      id: userId,
      role: 'doctor',
      name: doctor.name,
      email,
      phone: '',
      password,
      status: 'active',
      createdAt: new Date().toISOString(),
      doctorId: id,
      onboarded: true,
    });
    this.db.log({ actor: this.auth.actor(), action: 'doctor.created', target: doctor.name });
    return doctor;
  }

  /** Admin: verify (active), suspend (inactive) or send back to pending. */
  async setStatus(id: ID, status: DoctorStatus): Promise<void> {
    await latency();
    const doctor = this.db.patch('doctors', id, { status });
    if (!doctor) return;
    this.db.log({
      actor: this.auth.actor(),
      action: status === 'active' ? 'doctor.approved' : status === 'inactive' ? 'doctor.deactivated' : 'doctor.pending',
      target: doctor.name,
      level: status === 'inactive' ? 'warning' : 'info',
    });
    this.notifications.pushToDoctor(id, {
      type: 'account',
      title:
        status === 'active'
          ? { en: 'Your profile is verified', hi: 'आपकी प्रोफ़ाइल सत्यापित हो गई' }
          : { en: 'Your profile status changed', hi: 'आपकी प्रोफ़ाइल की स्थिति बदली' },
      body:
        status === 'active'
          ? { en: 'Patients can now find and book you.', hi: 'अब मरीज़ आपको ढूँढकर बुक कर सकते हैं।' }
          : { en: `An admin set your profile to “${status}”.`, hi: `एडमिन ने आपकी प्रोफ़ाइल “${status}” कर दी।` },
    });
  }

  async saveSpecialization(spec: Specialization): Promise<void> {
    await latency();
    const exists = this.db.snapshot('specializations').some((s) => s.id === spec.id);
    if (exists) this.db.patch('specializations', spec.id, spec);
    else this.db.update('specializations', (items) => [...items, spec]);
    this.db.log({ actor: this.auth.actor(), action: exists ? 'specialization.updated' : 'specialization.created', target: spec.name.en });
  }
}

function range(from: ISODate, days: number): ISODate[] {
  return Array.from({ length: days }, (_, i) => addDays(from, i));
}

/** Where a doctor's slots on a date are kept; moving an appointment reads them with its own time free. */
function slotKey(doctorId: ID, date: ISODate, ignoreAppointmentId?: ID): string {
  return ignoreAppointmentId ? `${doctorId}|${date}|${ignoreAppointmentId}` : `${doctorId}|${date}`;
}
