import { Injectable, computed, inject } from '@angular/core';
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
import { ApiError, DbService, latency } from './db.service';
import { NotificationService } from './notification.service';

/** Appointment statuses that hold a slot. */
const HOLDS_SLOT = new Set(['pending', 'confirmed']);
/** Slots closer than this are no longer bookable. */
const MIN_LEAD_MINUTES = 15;
/** How far ahead availability is searched. */
const SEARCH_DAYS = 30;

export type DoctorSort = 'relevance' | 'rating' | 'experience' | 'fee-asc' | 'fee-desc' | 'availability';
export type AvailabilityFilter = 'any' | 'today' | 'tomorrow' | 'week';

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

/** Doctors, specializations, hospitals and slot availability. */
@Injectable({ providedIn: 'root' })
export class DoctorService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationService);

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

  /** Filters and sorts doctors; every filter is optional and they combine. */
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
    return this.slots(doctor.id, date).filter((s) => s.available).length;
  }

  /** Per-day summary for calendars. */
  availability(doctorId: ID, from: ISODate, days = SEARCH_DAYS): DayAvailability[] {
    const doctor = this.byId(doctorId);
    if (!doctor) return [];
    return range(from, days).map((date) => {
      const working = this.grid(doctor, date).length > 0;
      return { date, working, free: working ? this.freeCount(doctor, date) : 0 };
    });
  }

  /** The next `count` free slots within the booking window. */
  nextSlots(doctorId: ID, count = 3): Slot[] {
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
