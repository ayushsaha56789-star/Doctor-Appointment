import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { ApiClient, randomId } from '@core/api/api-client';
import type { AppointmentView, CancelResultView, Page, PaymentView, PriceView } from '@core/api/api-types';
import { BackendService } from '@core/api/backend.service';
import { ServerStatus } from '@core/api/server-status';
import { toAppointment, toPayment } from '@core/api/mappers';
import { ClockService } from '@core/clock.service';
import { POLICIES } from '@core/policies';
import type {
  Appointment,
  AppointmentEvent,
  AppointmentStatus,
  ConsultMode,
  ConsultationNote,
  ID,
  ISODate,
  NotificationType,
  Payment,
  PaymentMethod,
  Prescription,
  Role,
  TimeHM,
} from '@models';
import { addDays, combine, daysBetween, toISODate } from '@shared/utils/dates';
import { formatDate, formatTime12 } from '@shared/utils/format';
import { appointmentCode, simulatedTxnRef, uid } from '@shared/utils/ids';
import { AuthService } from './auth.service';
import { ClinicalService } from './clinical.service';
import { ApiError, DbService, isApiError, latency } from './db.service';
import { DoctorService } from './doctor.service';
import { NotificationService } from './notification.service';
import { RecordService } from './record.service';
import { ReminderService } from './reminder.service';

/** Demo coupon codes (shown on the payment step). */
export const COUPONS: Record<string, { label: string; percent?: number; flat?: number; max?: number }> = {
  WELCOME50: { label: '₹50 off your first booking', flat: 50 },
  CARE10: { label: '10% off the consultation fee (up to ₹150)', percent: 10, max: 150 },
};

export interface BookingDraft {
  doctorId: ID;
  /** A family member; omit when booking for yourself. */
  memberId?: ID;
  date: ISODate;
  time: TimeHM;
  mode: ConsultMode;
  reason: string;
  symptoms: string[];
  notes?: string;
  sharedRecordIds: ID[];
  method: PaymentMethod;
  /** e.g. "UPI · demo@upi", "Card •••• 4242". */
  methodLabel: string;
  coupon?: string;
  /** The earlier appointment this visit follows up on. */
  followUpOf?: ID;
  reminderMinutesBefore?: number;
  /** Demo: lets the payment step show the failure path. */
  simulateFailure?: boolean;
}

export interface PriceBreakdown {
  fee: number;
  platformFee: number;
  discount: number;
  total: number;
  coupon?: string;
}

export type PrescriptionInput = Omit<Prescription, 'id' | 'appointmentId' | 'doctorId' | 'patientId' | 'memberId' | 'patientName' | 'date'>;
export type NoteInput = Omit<ConsultationNote, 'id' | 'appointmentId' | 'doctorId' | 'patientId' | 'createdAt'>;

const ACTIVE = new Set<AppointmentStatus>(['pending', 'confirmed']);
/** Notifications the server sends when a booking changes. */
const APPOINTMENT_NEWS = new Set<NotificationType>(['appointment', 'request', 'prescription']);

/** The most the server lists in one page. */
const API_PAGE_SIZE = 50;

const BAD_COUPON = { en: "This coupon code isn't valid.", hi: 'यह कूपन कोड मान्य नहीं है।' };

/** Who the server's appointment lists and actions are for. */
type Side = 'patient' | 'doctor';

/**
 * The appointment lifecycle: booking, payment, reschedule, cancel, accept/reject, visit and follow-up.
 *
 * With the server (`BackendService`), the signed-in patient's appointments (family members'
 * included) and payments, or the signed-in doctor's appointments, are read on sign-in
 * (`loadMine`, `loadPayments`) and pages wait for them. Booking and every action are sent
 * to the server, and what it returns replaces the cached appointment; the rules below
 * (`rescheduleBlock`, `refundFor`, `price`…) are the same as the server's, for what pages show
 * before asking. The admin actions and the clinical notes stay in the browser for now.
 */
@Injectable({ providedIn: 'root' })
export class AppointmentService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly doctors = inject(DoctorService);
  private readonly notifications = inject(NotificationService);
  private readonly clock = inject(ClockService);
  private readonly backend = inject(BackendService);
  private readonly server = inject(ServerStatus);
  private readonly clinical = inject(ClinicalService);
  private readonly api = inject(ApiClient);
  private readonly records = inject(RecordService);
  private readonly reminders = inject(ReminderService);

  private readonly patientId = computed(() => this.auth.patient()?.id);
  private readonly doctorId = computed(() => this.auth.doctor()?.id);
  private mineLoad: { key: string; done: Promise<void> } | null = null;
  private paymentsLoad: { patientId: ID; done: Promise<void> } | null = null;
  /**
   * `Idempotency-Key`s by booking request, kept while a retry may be the same booking (the
   * server could not be reached or failed), so it is not booked twice.
   */
  private readonly bookingKeys = new Map<string, string>();

  /**
   * With the server: what the signed-in patient or doctor has booked, read once per sign-in.
   * Pages show their placeholders until it arrives (the dashboards, visits and payments use it).
   */
  private readonly loadOnSignIn = effect(() => {
    if (!this.backend.isApi()) return;
    const patientId = this.patientId();
    const doctorId = this.doctorId();
    if (!patientId && !doctorId) return;
    untracked(() => {
      const first = Promise.all([this.loadMine(), patientId ? this.loadPayments() : undefined]);
      this.db.holdReady(first.catch((err) => console.warn('[MediEase] Could not load the appointments', err)));
    });
  });

  /**
   * With the server: a live notification about a booking (a new one, an answer, a move, a
   * cancellation, a finished visit) means the lists changed, so they are read again.
   */
  private readonly readOnNews = effect(() => {
    const news = this.notifications.arrived();
    if (news && APPOINTMENT_NEWS.has(news.type)) untracked(() => this.readAgain());
  });
  /** With the server: after it couldn't be reached, the lists may have changed meanwhile. */
  private readonly readWhenBack = effect(() => {
    if (this.server.back() && untracked(() => this.patientId() || this.doctorId())) untracked(() => this.readAgain());
  });
  private rereading = false;
  private rereadAgain = false;

  readonly all = computed(() => sortByStart(this.db.select('appointments')()));
  readonly payments = this.db.select('payments');
  readonly prescriptions = this.db.select('prescriptions');
  readonly notes = this.db.select('consultationNotes');

  /** The signed-in patient's appointments (including family members'). */
  readonly mine = computed(() => {
    const id = this.auth.patient()?.id;
    return id ? this.all().filter((a) => a.patientId === id) : [];
  });
  readonly myUpcoming = computed(() => this.mine().filter((a) => this.isUpcoming(a)).reverse());
  readonly myPast = computed(() => this.mine().filter((a) => !this.isUpcoming(a)));
  readonly myPayments = computed(() => {
    const id = this.auth.patient()?.id;
    return id ? this.payments().filter((p) => p.patientId === id).sort(newest) : [];
  });

  /** The signed-in doctor's appointments. */
  readonly doctorMine = computed(() => {
    const id = this.auth.doctor()?.id;
    return id ? this.all().filter((a) => a.doctorId === id) : [];
  });
  readonly doctorToday = computed(() => {
    const today = this.clock.today();
    return this.doctorMine()
      .filter((a) => a.date === today && a.status !== 'rejected')
      .sort((a, b) => a.time.localeCompare(b.time));
  });
  readonly doctorRequests = computed(() => this.doctorMine().filter((a) => a.status === 'pending').reverse());

  byId(id: ID | null | undefined): Appointment | undefined {
    return id ? this.all().find((a) => a.id === id) : undefined;
  }

  forPatient(patientId: ID): Appointment[] {
    return this.all().filter((a) => a.patientId === patientId);
  }

  forDoctor(doctorId: ID): Appointment[] {
    return this.all().filter((a) => a.doctorId === doctorId);
  }

  payment(id: ID | null | undefined): Payment | undefined {
    return id ? this.payments().find((p) => p.id === id) : undefined;
  }

  prescription(id: ID | null | undefined): Prescription | undefined {
    return id ? this.prescriptions().find((p) => p.id === id) : undefined;
  }

  note(id: ID | null | undefined): ConsultationNote | undefined {
    return id ? this.notes().find((n) => n.id === id) : undefined;
  }

  start(a: Appointment): Date {
    return combine(a.date, a.time);
  }

  minutesUntil(a: Appointment): number {
    return Math.round((this.start(a).getTime() - this.clock.now()) / 60_000);
  }

  isUpcoming(a: Appointment): boolean {
    return ACTIVE.has(a.status) && this.minutesUntil(a) > -a.durationMin;
  }

  // ---- Rules (all from POLICIES) ---------------------------------------------

  price(doctorId: ID, mode: ConsultMode, coupon?: string): PriceBreakdown {
    const doctor = this.doctors.byId(doctorId);
    const fee = doctor ? this.doctors.feeFor(doctor, mode) : 0;
    const c = coupon ? COUPONS[coupon.trim().toUpperCase()] : undefined;
    let discount = 0;
    if (c?.flat) discount = c.flat;
    if (c?.percent) discount = Math.round((fee * c.percent) / 100);
    if (c?.max) discount = Math.min(discount, c.max);
    discount = Math.min(discount, fee);
    return { fee, platformFee: POLICIES.platformFee, discount, total: fee + POLICIES.platformFee - discount, coupon: c ? coupon!.trim().toUpperCase() : undefined };
  }

  /**
   * The price with a coupon checked: by the server (`GET /api/doctors/{id}/price`), or by
   * the demo codes without it. A code that isn't valid fails with a `coupon` field message.
   * The server checks a first-booking-only coupon again when booking.
   */
  async quote(doctorId: ID, mode: ConsultMode, coupon?: string): Promise<PriceBreakdown> {
    const code = coupon?.trim().toUpperCase() || undefined;
    if (!this.backend.isApi()) {
      if (code && !COUPONS[code]) throw new ApiError('validation-failed', BAD_COUPON, { fields: { coupon: BAD_COUPON.en } });
      return this.price(doctorId, mode, code);
    }
    return this.api.get<PriceView>(`/api/doctors/${encodeURIComponent(doctorId)}/price`, { query: { mode, coupon: code } });
  }

  /** null when allowed, otherwise the reason (bilingual). */
  rescheduleBlock(a: Appointment): { en: string; hi: string } | null {
    if (!ACTIVE.has(a.status)) return { en: 'Only upcoming appointments can be rescheduled.', hi: 'केवल आने वाले अपॉइंटमेंट ही बदले जा सकते हैं।' };
    if (a.rescheduleCount >= POLICIES.maxReschedules) {
      return {
        en: `This appointment has already been rescheduled ${POLICIES.maxReschedules} times, the maximum.`,
        hi: `यह अपॉइंटमेंट पहले ही ${POLICIES.maxReschedules} बार बदला जा चुका है, जो अधिकतम सीमा है।`,
      };
    }
    if (this.minutesUntil(a) < POLICIES.rescheduleCutoffHours * 60) {
      return {
        en: `Appointments can't be moved less than ${POLICIES.rescheduleCutoffHours} hours before they start.`,
        hi: `शुरू होने से ${POLICIES.rescheduleCutoffHours} घंटे से कम पहले अपॉइंटमेंट नहीं बदले जा सकते।`,
      };
    }
    return null;
  }

  canReschedule(a: Appointment): boolean {
    return this.rescheduleBlock(a) === null;
  }

  canCancel(a: Appointment): boolean {
    return ACTIVE.has(a.status) && this.minutesUntil(a) > 0;
  }

  /** Simulated refund if the patient cancels now. */
  refundFor(a: Appointment): number {
    if (a.paymentStatus !== 'paid') return 0;
    if (a.status === 'pending') return a.total;
    if (this.minutesUntil(a) >= POLICIES.freeCancelHours * 60) return a.total;
    return Math.round((a.fee * POLICIES.lateCancelRefundPercent) / 100);
  }

  /** Video visits open a few minutes early and stay open until the slot ends. */
  canJoin(a: Appointment): boolean {
    if (a.mode !== 'video' || a.status !== 'confirmed') return false;
    const m = this.minutesUntil(a);
    return m <= POLICIES.videoJoinEarlyMinutes && m > -(a.durationMin + 15);
  }

  canReview(a: Appointment): boolean {
    return a.status === 'completed' && !a.reviewId && daysBetween(a.date, this.clock.today()) <= POLICIES.reviewWindowDays;
  }

  // ---- With the server ------------------------------------------------------------

  /**
   * With the server: reads every appointment of the signed-in patient (family members'
   * included) or doctor into the cache. Calls at the same time share one read.
   */
  loadMine(): Promise<void> {
    const side = this.side();
    const id = side === 'doctor' ? this.doctorId() : this.patientId();
    if (!this.backend.isApi() || !side || !id) return Promise.resolve();
    const key = `${side}|${id}`;
    if (this.mineLoad?.key === key) return this.mineLoad.done;
    const done = this.fetchMine(side, id).finally(() => {
      if (this.mineLoad?.done === done) this.mineLoad = null;
    });
    this.mineLoad = { key, done };
    return done;
  }

  /**
   * Reads the lists again after a change was announced. A read already under way may have
   * started before the change, so this one waits for it; news meanwhile reads once more.
   */
  private readAgain(): void {
    if (this.rereading) {
      this.rereadAgain = true;
      return;
    }
    this.rereading = true;
    void (async () => {
      try {
        do {
          this.rereadAgain = false;
          await Promise.all([this.mineLoad?.done, this.paymentsLoad?.done].map((p) => p?.catch(() => undefined)));
          await Promise.all([this.loadMine(), this.patientId() ? this.loadPayments() : undefined]);
        } while (this.rereadAgain);
      } catch (err) {
        console.warn('[MediEase] Could not refresh the appointments', err);
      } finally {
        this.rereading = false;
      }
    })();
  }

  /**
   * With the server: reads one appointment of the signed-in patient or doctor, as a link
   * to it opens or after an action was refused. Returns undefined when there is no such
   * appointment (it leaves the cache).
   */
  async loadOne(id: ID): Promise<Appointment | undefined> {
    const side = this.side();
    if (!this.backend.isApi() || !side) return this.byId(id);
    try {
      return this.keep(await this.api.get<AppointmentView>(`/api/${side}/appointments/${encodeURIComponent(id)}`));
    } catch (err) {
      if (!isApiError(err) || err.code !== 'not-found') throw err;
      this.db.remove('appointments', id);
      return undefined;
    }
  }

  /** With the server: reads the signed-in patient's simulated payments into the cache. */
  loadPayments(): Promise<void> {
    const patientId = this.patientId();
    if (!this.backend.isApi() || !patientId) return Promise.resolve();
    if (this.paymentsLoad?.patientId === patientId) return this.paymentsLoad.done;
    const done = this.fetchPayments(patientId).finally(() => {
      if (this.paymentsLoad?.done === done) this.paymentsLoad = null;
    });
    this.paymentsLoad = { patientId, done };
    return done;
  }

  private side(): Side | null {
    return this.patientId() ? 'patient' : this.doctorId() ? 'doctor' : null;
  }

  private async fetchMine(side: Side, id: ID): Promise<void> {
    const views = await this.everyPage<AppointmentView>(`/api/${side}/appointments`, { scope: 'all' });
    if ((side === 'doctor' ? this.doctorId() : this.patientId()) !== id) return;
    const mine = (a: Appointment) => (side === 'doctor' ? a.doctorId : a.patientId) === id;
    this.db.update('appointments', (all) => [...views.map(toAppointment), ...all.filter((a) => !mine(a))]);
  }

  private async fetchPayments(patientId: ID): Promise<void> {
    const views = await this.everyPage<PaymentView>('/api/patient/payments', { sort: 'newest' });
    if (this.patientId() !== patientId) return;
    this.db.update('payments', (all) => [...views.map(toPayment), ...all.filter((p) => p.patientId !== patientId)]);
  }

  private async everyPage<T>(path: string, query: Record<string, string>): Promise<T[]> {
    const items: T[] = [];
    for (let page = 0; ; page++) {
      const res = await this.api.get<Page<T>>(path, { query: { ...query, page, size: API_PAGE_SIZE } });
      items.push(...res.items);
      if (!res.items.length || items.length >= res.total) return items;
    }
  }

  /** Puts what the server returned in place of the cached appointment. */
  private keep(view: AppointmentView): Appointment {
    return this.db.upsert('appointments', toAppointment(view));
  }

  /**
   * Books on the server. A retry of the same booking after the server could not be reached
   * or failed sends the same `Idempotency-Key`, so it returns the appointment already made.
   */
  private async bookOnServer(draft: BookingDraft): Promise<Appointment> {
    const request = JSON.stringify(draft);
    const key = this.bookingKeys.get(request) ?? randomId();
    this.bookingKeys.set(request, key);
    try {
      const appt = this.keep(await this.api.post<AppointmentView>('/api/patient/appointments', draft, { idempotencyKey: key }));
      this.bookingKeys.delete(request);
      this.changed(appt.doctorId, { payments: true, reminders: true, records: draft.sharedRecordIds.length > 0 });
      return appt;
    } catch (err) {
      if (!mayBeDone(err)) this.bookingKeys.delete(request);
      if (isApiError(err) && err.code === 'slot-taken') this.doctors.forgetTimes(draft.doctorId);
      throw err;
    }
  }

  /**
   * Sends an action on an appointment to the server, as the patient or doctor. When it is
   * refused because the appointment changed (the doctor answered, the time passed…), the
   * appointment is read again so pages show it as it now is.
   */
  private async act<T>(side: Side, id: ID, action: string, body: object = {}): Promise<T> {
    try {
      return await this.api.post<T>(`/api/${side}/appointments/${encodeURIComponent(id)}/${action}`, body);
    } catch (err) {
      if (isApiError(err) && err.code === 'slot-taken') {
        const doctorId = this.byId(id)?.doctorId;
        if (doctorId) this.doctors.forgetTimes(doctorId);
      } else if (isApiError(err) && !mayBeDone(err) && !Object.keys(err.fields).length) {
        void this.loadOne(id).catch(() => undefined);
      }
      throw err;
    }
  }

  /** After a change on the server: the doctor's times, and what else it changed for the patient, are read again. */
  private changed(doctorId: ID, also: { payments?: boolean; reminders?: boolean; records?: boolean } = {}): void {
    this.doctors.forgetTimes(doctorId);
    if (!this.patientId()) return;
    const warn = (what: string) => (err: unknown) => console.warn(`[MediEase] Could not refresh the ${what}`, err);
    if (also.payments) void this.loadPayments().catch(warn('payments'));
    if (also.reminders) void this.reminders.load().catch(warn('reminders'));
    if (also.records) void this.records.loadMine().catch(warn('records'));
  }

  // ---- Booking ---------------------------------------------------------------

  async book(draft: BookingDraft): Promise<Appointment> {
    if (this.backend.isApi()) return this.bookOnServer(draft);
    await latency(700, 1200);
    const patient = this.auth.patient();
    if (!patient) throw new ApiError('signed-out', { en: 'Please log in as a patient to book.', hi: 'बुक करने के लिए मरीज़ के रूप में लॉग इन करें।' });
    const doctor = this.doctors.byId(draft.doctorId);
    if (!doctor || doctor.status !== 'active') {
      throw new ApiError('doctor-unavailable', { en: 'This doctor is not taking bookings right now.', hi: 'ये डॉक्टर अभी बुकिंग नहीं ले रहे हैं।' });
    }
    if (!doctor.modes.includes(draft.mode)) {
      throw new ApiError('mode-unavailable', { en: 'This doctor does not offer that consultation type.', hi: 'ये डॉक्टर यह परामर्श प्रकार नहीं देते।' });
    }
    if (daysBetween(toISODate(new Date()), draft.date) >= POLICIES.bookingWindowDays) {
      throw new ApiError('too-far', {
        en: `You can book up to ${POLICIES.bookingWindowDays} days ahead.`,
        hi: `आप ${POLICIES.bookingWindowDays} दिन आगे तक बुक कर सकते हैं।`,
      });
    }
    if (!this.doctors.isFree(doctor.id, draft.date, draft.time)) {
      throw new ApiError('slot-taken', {
        en: 'Sorry, someone just booked that time. Please pick another slot.',
        hi: 'माफ़ करें, यह समय अभी किसी और ने बुक कर लिया। कृपया दूसरा स्लॉट चुनें।',
      });
    }
    if (draft.simulateFailure) {
      throw new ApiError('payment-failed', {
        en: 'The simulated payment did not go through. Nothing was charged; try again or pick another method.',
        hi: 'सिम्युलेटेड भुगतान नहीं हो पाया। कोई पैसा नहीं कटा; फिर कोशिश करें या दूसरा तरीका चुनें।',
      });
    }

    const member = draft.memberId ? this.db.snapshot('family').find((f) => f.id === draft.memberId && f.ownerId === patient.id) : undefined;
    const price = this.price(doctor.id, draft.mode, draft.coupon);
    const now = new Date().toISOString();
    const id = uid('a');
    const payLater = draft.method === 'pay-later';
    const status: AppointmentStatus = doctor.instantBooking ? 'confirmed' : 'pending';
    const history: AppointmentEvent[] = [{ at: now, type: 'booked', by: 'patient' }];
    let paymentId: ID | undefined;

    if (!payLater) {
      paymentId = uid('pay');
      this.db.insert('payments', {
        id: paymentId,
        appointmentId: id,
        patientId: patient.id,
        doctorId: doctor.id,
        fee: price.fee,
        platformFee: price.platformFee,
        discount: price.discount,
        coupon: price.coupon,
        amount: price.total,
        method: draft.method,
        methodLabel: draft.methodLabel,
        status: 'success',
        txnRef: simulatedTxnRef(),
        createdAt: now,
        simulated: true,
      });
      history.push({ at: now, type: 'payment', by: 'patient', note: `Simulated payment of ₹${price.total}` });
    }
    if (status === 'confirmed') history.push({ at: now, type: 'confirmed', by: 'system', note: 'Instant booking' });

    const appt: Appointment = {
      id,
      code: appointmentCode(),
      patientId: patient.id,
      memberId: member?.id,
      patientName: member?.name ?? patient.name,
      doctorId: doctor.id,
      hospitalId: doctor.hospitalId,
      date: draft.date,
      time: draft.time,
      durationMin: doctor.slotMinutes,
      mode: draft.mode,
      status,
      reason: draft.reason.trim(),
      symptoms: draft.symptoms,
      notes: draft.notes?.trim() || undefined,
      sharedRecordIds: draft.sharedRecordIds,
      fee: price.fee,
      platformFee: price.platformFee,
      discount: price.discount,
      coupon: price.coupon,
      total: price.total,
      paymentStatus: payLater ? 'pay-later' : 'paid',
      paymentId,
      rescheduleCount: 0,
      history,
      reminderMinutesBefore: draft.reminderMinutesBefore ?? 60,
      followUpOf: draft.followUpOf,
      createdAt: now,
      updatedAt: now,
    };
    this.db.insert('appointments', appt);

    // Share the chosen records with this doctor.
    if (draft.sharedRecordIds.length) {
      const ids = new Set(draft.sharedRecordIds);
      this.db.update('records', (items) =>
        items.map((r) => (ids.has(r.id) && !r.sharedWithDoctorIds.includes(doctor.id) ? { ...r, sharedWithDoctorIds: [...r.sharedWithDoctorIds, doctor.id] } : r)),
      );
    }

    this.db.insert('reminders', {
      id: uid('rm'),
      patientId: patient.id,
      memberId: member?.id,
      type: 'appointment',
      title: `${draft.mode === 'video' ? 'Video consultation' : 'Visit'} with ${doctor.name}`,
      date: draft.date,
      time: draft.time,
      notes: `Booking ${appt.code}`,
      repeat: 'none',
      done: false,
      appointmentId: id,
      createdAt: now,
    });

    const when = slotText(draft.date, draft.time);
    this.notifications.pushToPatient(patient.id, {
      type: 'appointment',
      title: status === 'confirmed' ? { en: 'Appointment confirmed', hi: 'अपॉइंटमेंट कन्फ़र्म हो गया' } : { en: 'Request sent to the doctor', hi: 'डॉक्टर को अनुरोध भेजा गया' },
      body:
        status === 'confirmed'
          ? { en: `${doctor.name} · ${when.en} · ${appt.code}`, hi: `${doctor.name} · ${when.hi} · ${appt.code}` }
          : {
              en: `${doctor.name} will respond within ${POLICIES.requestResponseHours} hours. Booking ${appt.code}.`,
              hi: `${doctor.name} ${POLICIES.requestResponseHours} घंटे में जवाब देंगे। बुकिंग ${appt.code}।`,
            },
      link: `/patient/appointments/${id}`,
    });
    this.notifications.pushToDoctor(doctor.id, {
      type: status === 'confirmed' ? 'appointment' : 'request',
      title: status === 'confirmed' ? { en: 'New appointment', hi: 'नया अपॉइंटमेंट' } : { en: 'New appointment request', hi: 'नया अपॉइंटमेंट अनुरोध' },
      body: { en: `${appt.patientName} · ${when.en} · ${draft.mode === 'video' ? 'Video' : 'In-person'}`, hi: `${appt.patientName} · ${when.hi} · ${draft.mode === 'video' ? 'वीडियो' : 'क्लिनिक'}` },
      link: status === 'confirmed' ? '/doctor/appointments' : '/doctor/requests',
      priority: status === 'pending' ? 'high' : 'normal',
    });
    this.db.log({ actor: this.auth.actor(), action: 'appointment.booked', target: `Appointment ${appt.code}`, details: `${doctor.name} · ${when.en}` });
    return appt;
  }

  // ---- Lifecycle ---------------------------------------------------------------

  async reschedule(id: ID, date: ISODate, time: TimeHM, by: Role = 'patient'): Promise<Appointment> {
    if (this.backend.isApi() && by !== 'admin') {
      const moved = this.keep(await this.act<AppointmentView>(by, id, 'reschedule', { date, time }));
      this.changed(moved.doctorId, { reminders: true });
      return moved;
    }
    await latency();
    const a = this.must(id);
    const block = by === 'patient' ? this.rescheduleBlock(a) : ACTIVE.has(a.status) ? null : this.rescheduleBlock(a);
    if (block) throw new ApiError('reschedule-blocked', block);
    if (!this.doctors.isFree(a.doctorId, date, time, a.id)) {
      throw new ApiError('slot-taken', { en: 'That time is no longer free. Please pick another slot.', hi: 'यह समय अब खाली नहीं है। कृपया दूसरा स्लॉट चुनें।' });
    }
    const from = slotText(a.date, a.time);
    const to = slotText(date, time);
    const updated = this.write(a, {
      date,
      time,
      rescheduleCount: a.rescheduleCount + (by === 'patient' ? 1 : 0),
      event: { type: 'rescheduled', by, note: `${from.en} → ${to.en}` },
    });
    this.db.update('reminders', (items) => items.map((r) => (r.appointmentId === id ? { ...r, date, time, done: false } : r)));
    const doctor = this.doctors.byId(a.doctorId);
    const notice = {
      type: 'appointment' as const,
      title: { en: 'Appointment rescheduled', hi: 'अपॉइंटमेंट का समय बदला' },
      body: { en: `${a.code}: ${from.en} → ${to.en}`, hi: `${a.code}: ${from.hi} → ${to.hi}` },
    };
    if (by === 'patient') this.notifications.pushToDoctor(a.doctorId, { ...notice, link: '/doctor/appointments' });
    else this.notifications.pushToPatient(a.patientId, { ...notice, body: { en: `${doctor?.name}: ${notice.body.en}`, hi: `${doctor?.name}: ${notice.body.hi}` }, link: `/patient/appointments/${id}` });
    this.db.log({ actor: this.auth.actor(), action: 'appointment.rescheduled', target: `Appointment ${a.code}`, details: `${from.en} → ${to.en}` });
    return updated;
  }

  /** Cancels with the refund rules; returns the refunded amount. */
  async cancel(id: ID, reason: string, by: Role = 'patient'): Promise<number> {
    if (this.backend.isApi() && by !== 'admin') {
      const res = await this.act<CancelResultView>(by, id, 'cancel', { reason });
      const cancelled = this.keep(res.appointment);
      this.changed(cancelled.doctorId, { payments: res.refund > 0, reminders: true });
      return res.refund;
    }
    await latency();
    const a = this.must(id);
    if (!ACTIVE.has(a.status)) throw new ApiError('not-active', { en: 'This appointment is no longer active.', hi: 'यह अपॉइंटमेंट अब सक्रिय नहीं है।' });
    // A doctor or admin cancelling always refunds in full.
    const refund = by === 'patient' ? this.refundFor(a) : a.paymentStatus === 'paid' ? a.total : 0;
    this.write(a, { status: 'cancelled', cancelReason: reason, cancelledBy: by, event: { type: 'cancelled', by, note: reason } });
    this.applyRefund(a, refund);
    this.db.update('reminders', (items) => items.filter((r) => r.appointmentId !== id));
    const doctor = this.doctors.byId(a.doctorId);
    const refundText = refund > 0 ? { en: ` A simulated refund of ₹${refund} was issued.`, hi: ` ₹${refund} का सिम्युलेटेड रिफ़ंड जारी किया गया।` } : { en: '', hi: '' };
    if (by === 'patient') {
      this.notifications.pushToDoctor(a.doctorId, {
        type: 'appointment',
        title: { en: 'Appointment cancelled by patient', hi: 'मरीज़ ने अपॉइंटमेंट रद्द किया' },
        body: { en: `${a.patientName} · ${slotText(a.date, a.time).en} (${a.code})`, hi: `${a.patientName} · ${slotText(a.date, a.time).hi} (${a.code})` },
        link: '/doctor/appointments',
      });
    }
    this.notifications.pushToPatient(a.patientId, {
      type: 'appointment',
      title: { en: 'Appointment cancelled', hi: 'अपॉइंटमेंट रद्द हुआ' },
      body: { en: `${doctor?.name} · ${a.code}.${refundText.en}`, hi: `${doctor?.name} · ${a.code}।${refundText.hi}` },
      link: `/patient/appointments/${id}`,
      priority: by === 'patient' ? 'normal' : 'high',
    });
    this.db.log({ actor: this.auth.actor(), action: 'appointment.cancelled', target: `Appointment ${a.code}`, details: reason, level: by === 'admin' ? 'warning' : 'info' });
    return refund;
  }

  async accept(id: ID): Promise<void> {
    if (this.backend.isApi()) {
      this.keep(await this.act<AppointmentView>('doctor', id, 'accept'));
      return;
    }
    await latency();
    const a = this.must(id);
    if (a.status !== 'pending') return;
    this.write(a, { status: 'confirmed', event: { type: 'confirmed', by: 'doctor' } });
    const doctor = this.doctors.byId(a.doctorId);
    this.notifications.pushToPatient(a.patientId, {
      type: 'appointment',
      title: { en: 'Your appointment is confirmed', hi: 'आपका अपॉइंटमेंट कन्फ़र्म हो गया' },
      body: { en: `${doctor?.name} accepted your request for ${slotText(a.date, a.time).en}.`, hi: `${doctor?.name} ने ${slotText(a.date, a.time).hi} का आपका अनुरोध स्वीकार किया।` },
      link: `/patient/appointments/${id}`,
    });
    this.db.log({ actor: this.auth.actor(), action: 'appointment.accepted', target: `Appointment ${a.code}` });
  }

  async reject(id: ID, reason: string): Promise<void> {
    if (this.backend.isApi()) {
      this.changed(this.keep(await this.act<AppointmentView>('doctor', id, 'reject', { reason })).doctorId);
      return;
    }
    await latency();
    const a = this.must(id);
    if (a.status !== 'pending') return;
    this.write(a, { status: 'rejected', rejectReason: reason, event: { type: 'rejected', by: 'doctor', note: reason } });
    const refund = a.paymentStatus === 'paid' ? a.total : 0;
    this.applyRefund(a, refund);
    this.db.update('reminders', (items) => items.filter((r) => r.appointmentId !== id));
    const doctor = this.doctors.byId(a.doctorId);
    this.notifications.pushToPatient(a.patientId, {
      type: 'appointment',
      title: { en: 'Appointment request declined', hi: 'अपॉइंटमेंट अनुरोध अस्वीकार' },
      body: {
        en: `${doctor?.name} couldn't take this booking: ${reason}.${refund ? ` A full simulated refund of ₹${refund} was issued.` : ''}`,
        hi: `${doctor?.name} यह बुकिंग नहीं ले सके: ${reason}।${refund ? ` ₹${refund} का पूरा सिम्युलेटेड रिफ़ंड जारी किया गया।` : ''}`,
      },
      link: `/patient/appointments/${id}`,
      priority: 'high',
    });
    this.db.log({ actor: this.auth.actor(), action: 'appointment.rejected', target: `Appointment ${a.code}`, details: reason });
  }

  async complete(id: ID): Promise<void> {
    if (this.backend.isApi()) {
      this.keep(await this.act<AppointmentView>('doctor', id, 'complete'));
      return;
    }
    await latency();
    const a = this.must(id);
    if (a.status === 'completed') return;
    const changes: Partial<Appointment> = {};
    if (a.paymentStatus === 'pay-later') {
      const paymentId = uid('pay');
      this.db.insert('payments', {
        id: paymentId,
        appointmentId: a.id,
        patientId: a.patientId,
        doctorId: a.doctorId,
        fee: a.fee,
        platformFee: a.platformFee,
        discount: a.discount,
        amount: a.total,
        method: 'pay-later',
        methodLabel: 'Paid at clinic (simulated)',
        status: 'success',
        txnRef: simulatedTxnRef(),
        createdAt: new Date().toISOString(),
        simulated: true,
      });
      Object.assign(changes, { paymentStatus: 'paid', paymentId });
    }
    this.write(a, { ...changes, status: 'completed', event: { type: 'completed', by: 'doctor' } });
    this.db.patch('doctors', a.doctorId, (d) => ({ patientsServed: d.patientsServed + 1 }));
    this.db.update('reminders', (items) => items.map((r) => (r.appointmentId === id ? { ...r, done: true } : r)));
    const doctor = this.doctors.byId(a.doctorId);
    this.notifications.pushToPatient(a.patientId, {
      type: 'review',
      title: { en: 'How was your visit?', hi: 'आपकी विज़िट कैसी रही?' },
      body: { en: `Rate your consultation with ${doctor?.name}. It helps other patients.`, hi: `${doctor?.name} के साथ अपने परामर्श को रेटिंग दें। इससे दूसरे मरीज़ों को मदद मिलती है।` },
      link: `/patient/appointments/${id}`,
    });
    this.db.log({ actor: this.auth.actor(), action: 'appointment.completed', target: `Appointment ${a.code}` });
  }

  async markNoShow(id: ID): Promise<void> {
    if (this.backend.isApi()) {
      this.keep(await this.act<AppointmentView>('doctor', id, 'no-show'));
      return;
    }
    await latency();
    const a = this.must(id);
    this.write(a, { status: 'no-show', event: { type: 'no-show', by: 'doctor', note: 'Marked as missed' } });
    this.notifications.pushToPatient(a.patientId, {
      type: 'appointment',
      title: { en: 'Missed appointment', hi: 'छूटा हुआ अपॉइंटमेंट' },
      body: { en: `Your appointment ${a.code} was marked as missed. You can book a new time any time.`, hi: `आपका अपॉइंटमेंट ${a.code} छूटा हुआ दर्ज हुआ। आप कभी भी नया समय बुक कर सकते हैं।` },
      link: `/patient/appointments/${id}`,
    });
    this.db.log({ actor: this.auth.actor(), action: 'appointment.no-show', target: `Appointment ${a.code}` });
  }

  /** Admin override (activity-logged). */
  async adminSetStatus(id: ID, status: AppointmentStatus): Promise<void> {
    await latency();
    const a = this.must(id);
    this.write(a, { status, event: { type: status === 'pending' ? 'booked' : (status as AppointmentEvent['type']), by: 'admin', note: 'Changed by admin' } });
    this.db.log({ actor: this.auth.actor(), action: 'appointment.status-changed', target: `Appointment ${a.code}`, details: `${a.status} → ${status}`, level: 'warning' });
  }

  // ---- Clinical ---------------------------------------------------------------

  async saveNote(appointmentId: ID, input: NoteInput): Promise<ConsultationNote> {
    if (this.backend.isApi()) return this.clinical.saveNote(appointmentId, input);
    await latency();
    const a = this.must(appointmentId);
    const existing = this.note(a.consultationNoteId);
    if (existing) {
      return this.db.patch('consultationNotes', existing.id, input) as ConsultationNote;
    }
    const note: ConsultationNote = { ...input, id: uid('cn'), appointmentId, doctorId: a.doctorId, patientId: a.patientId, createdAt: new Date().toISOString() };
    this.db.insert('consultationNotes', note);
    this.db.patch('appointments', a.id, { consultationNoteId: note.id, updatedAt: note.createdAt });
    return note;
  }

  /** Saves the prescription, files it in the patient's records and notifies them. */
  async savePrescription(appointmentId: ID, input: PrescriptionInput): Promise<Prescription> {
    if (this.backend.isApi()) return this.clinical.savePrescription(appointmentId, input);
    await latency();
    const a = this.must(appointmentId);
    const doctor = this.doctors.byId(a.doctorId);
    const existing = this.prescription(a.prescriptionId);
    let rx: Prescription;
    if (existing) {
      rx = this.db.patch('prescriptions', existing.id, input) as Prescription;
    } else {
      rx = {
        ...input,
        id: uid('rx'),
        appointmentId,
        doctorId: a.doctorId,
        patientId: a.patientId,
        memberId: a.memberId,
        patientName: a.patientName,
        date: toISODate(new Date()),
      };
      this.db.insert('prescriptions', rx);
      this.write(a, { prescriptionId: rx.id, event: { type: 'prescription', by: 'doctor' } });
      this.db.insert('records', {
        id: uid('rec'),
        patientId: a.patientId,
        memberId: a.memberId,
        title: `Prescription · ${doctor?.name ?? ''}`.trim(),
        type: 'prescription',
        date: rx.date,
        doctorName: doctor?.name,
        facility: this.doctors.hospital(a.hospitalId)?.name,
        tags: ['MediEase'],
        notes: rx.diagnosis,
        sharedWithDoctorIds: [a.doctorId],
        source: 'generated',
        appointmentId,
        createdAt: new Date().toISOString(),
      });
      this.notifications.pushToPatient(a.patientId, {
        type: 'prescription',
        title: { en: 'New prescription', hi: 'नया पर्चा' },
        body: { en: `${doctor?.name} added a prescription for ${a.patientName}. It's in your records.`, hi: `${doctor?.name} ने ${a.patientName} के लिए पर्चा जोड़ा। यह आपके रिकॉर्ड में है।` },
        link: `/patient/appointments/${appointmentId}`,
      });
    }
    if (input.followUpDate && input.followUpDate !== a.followUpDate) await this.scheduleFollowUp(appointmentId, input.followUpDate, false);
    this.db.log({ actor: this.auth.actor(), action: existing ? 'prescription.updated' : 'prescription.created', target: `Appointment ${a.code}` });
    return rx;
  }

  async scheduleFollowUp(appointmentId: ID, date: ISODate, wait = true): Promise<void> {
    if (this.backend.isApi()) return this.clinical.setFollowUp(appointmentId, date);
    if (wait) await latency();
    const a = this.must(appointmentId);
    const doctor = this.doctors.byId(a.doctorId);
    this.db.patch('appointments', a.id, { followUpDate: date, updatedAt: new Date().toISOString() });
    this.db.update('reminders', (items) => items.filter((r) => !(r.type === 'follow-up' && r.appointmentId === a.id)));
    this.db.insert('reminders', {
      id: uid('rm'),
      patientId: a.patientId,
      memberId: a.memberId,
      type: 'follow-up',
      title: `Follow-up with ${doctor?.name ?? 'your doctor'}`,
      date,
      notes: `Suggested after visit ${a.code}`,
      repeat: 'none',
      done: false,
      appointmentId: a.id,
      createdAt: new Date().toISOString(),
    });
    this.notifications.pushToPatient(a.patientId, {
      type: 'reminder',
      title: { en: 'Follow-up suggested', hi: 'फ़ॉलो-अप सुझाया गया' },
      body: { en: `${doctor?.name} suggested a follow-up around ${formatDate(date, 'medium', 'en')}. Book it when you're ready.`, hi: `${doctor?.name} ने ${formatDate(date, 'medium', 'hi')} के आसपास फ़ॉलो-अप सुझाया है। सुविधा अनुसार बुक करें।` },
      link: `/patient/book/${a.doctorId}?followUpOf=${a.id}`,
    });
  }

  // ---- Helpers -----------------------------------------------------------------

  /** Dates a patient may pick: today and the next `bookingWindowDays - 1` days, as on the server. */
  bookingWindow(): { min: ISODate; max: ISODate } {
    const min = this.clock.today();
    return { min, max: addDays(min, POLICIES.bookingWindowDays - 1) };
  }

  private must(id: ID): Appointment {
    const a = this.db.snapshot('appointments').find((x) => x.id === id);
    if (!a) throw new ApiError('not-found', { en: 'Appointment not found.', hi: 'अपॉइंटमेंट नहीं मिला।' });
    return a;
  }

  private write(a: Appointment, changes: Partial<Appointment> & { event?: Omit<AppointmentEvent, 'at'> }): Appointment {
    const { event, ...rest } = changes;
    const at = new Date().toISOString();
    return this.db.patch('appointments', a.id, (x) => ({
      ...rest,
      history: event ? [...x.history, { ...event, at }] : x.history,
      updatedAt: at,
    })) as Appointment;
  }

  private applyRefund(a: Appointment, amount: number): void {
    if (amount <= 0 || !a.paymentId) return;
    const at = new Date().toISOString();
    this.db.patch('payments', a.paymentId, { status: 'refunded', refundedAt: at, refundAmount: amount });
    this.write({ ...a }, { paymentStatus: 'refunded', event: { type: 'refund', by: 'system', note: `Simulated refund of ₹${amount}` } });
  }
}

/** "Fri, 18 Dec · 10:30 AM" in both languages, for notification text. */
function slotText(date: ISODate, time: TimeHM): { en: string; hi: string } {
  return {
    en: `${formatDate(date, 'short', 'en')} · ${formatTime12(time, 'en')}`,
    hi: `${formatDate(date, 'short', 'hi')} · ${formatTime12(time, 'hi')}`,
  };
}

/** True when a request may have been carried out although no answer came: the server could not be reached, was busy or failed. */
function mayBeDone(err: unknown): boolean {
  const status = isApiError(err) ? (err.details.status ?? 0) : 0;
  return status === 0 || status === 429 || status >= 500;
}

function sortByStart(items: Appointment[]): Appointment[] {
  return [...items].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
}

function newest<T extends { createdAt: string }>(a: T, b: T): number {
  return b.createdAt.localeCompare(a.createdAt);
}
