import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { showServerErrors } from '@core/api/form-errors';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import type { ConsultMode, ID, ISODate, L10n, PaymentMethod, TimeHM } from '@models';
import { AppointmentService, BookingDraft, COUPONS } from '@services/appointment.service';
import { ApiError, DbService, isApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { RecordService } from '@services/record.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { Calendar } from '@shared/ui/calendar';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { Crumb, PageHeader } from '@shared/ui/page-header';
import { Rating } from '@shared/ui/rating';
import { SegmentOption, Segmented } from '@shared/ui/segmented';
import { Skeleton } from '@shared/ui/skeleton';
import { SlotPicker } from '@shared/ui/slot-picker';
import { StepItem, Stepper } from '@shared/ui/stepper';
import { ageFrom, daysBetween } from '@shared/utils/dates';
import { formatINR } from '@shared/utils/format';
import { relationKey } from '@features/appointments/appt-utils';
import '@features/appointments/appointments.i18n';
import './booking.i18n';

const STORAGE_KEY = 'mediease:booking-draft';
const QP_KEYS = ['mode', 'date', 'time', 'followUpOf', 'memberId'] as const;
const STEP_IDS = ['doctor', 'type', 'date', 'time', 'patient', 'details', 'review', 'payment', 'confirm'] as const;
type StepId = (typeof STEP_IDS)[number];
const S = Object.fromEntries(STEP_IDS.map((id, i) => [id, i])) as Record<StepId, number>;

/** Symptom chips; the English label is what gets stored. */
const SYMPTOMS: readonly { key: string; en: string }[] = [
  { key: 'fever', en: 'Fever' },
  { key: 'cough', en: 'Cough' },
  { key: 'cold', en: 'Cold' },
  { key: 'headache', en: 'Headache' },
  { key: 'bodyache', en: 'Body ache' },
  { key: 'fatigue', en: 'Fatigue' },
  { key: 'nausea', en: 'Nausea' },
  { key: 'dizziness', en: 'Dizziness' },
  { key: 'breath', en: 'Shortness of breath' },
  { key: 'chest', en: 'Chest discomfort' },
  { key: 'stomach', en: 'Stomach pain' },
  { key: 'rash', en: 'Skin rash' },
  { key: 'joint', en: 'Joint pain' },
  { key: 'sleep', en: 'Poor sleep' },
  { key: 'anxiety', en: 'Anxiety' },
];
const SYMPTOM_KEY = new Map(SYMPTOMS.map((s) => [s.en, s.key]));

/** Fictional banks and wallets for the simulated payment. */
const BANKS = ['Kaveri Demo Bank', 'Sahyadri Demo Bank', 'Ganga Demo Bank', 'Narmada Demo Co-operative Bank', 'Vindhya Demo Bank'];
const WALLETS = ['MediEase Wallet (demo)', 'Tulsi Wallet (demo)', 'Neem Pay (demo)'];
const METHODS: readonly { id: PaymentMethod; icon: string }[] = [
  { id: 'upi', icon: 'qr-code' },
  { id: 'card', icon: 'credit-card' },
  { id: 'netbanking', icon: 'landmark' },
  { id: 'wallet', icon: 'wallet' },
  { id: 'pay-later', icon: 'banknote' },
];
const REMINDERS = [30, 60, 1440] as const;
const UPI_RE = /^[\w.-]{2,}@[a-z]{2,}$/i;
/** A UPI ID may be a mobile number with its country code, never a card number (13 to 19 digits). The server checks the same. */
const MAX_UPI_DIGITS = 12;

/** What survives a refresh (sessionStorage). Card details are never part of it. */
interface StoredDraft {
  v: 1;
  doctorId: ID;
  qp: string;
  step: number;
  mode: ConsultMode | null;
  date: ISODate | null;
  time: TimeHM | null;
  memberId: ID | null;
  reason: string;
  symptoms: string[];
  notes: string;
  sharedRecordIds: ID[];
  reminder: number;
  coupon: string | null;
  agreed: boolean;
  method: PaymentMethod;
  upiId: string;
  bank: string;
  wallet: string;
  followUpOf: ID | null;
  simulateFailure: boolean;
}

function readStored(): StoredDraft | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    const v = raw ? (JSON.parse(raw) as StoredDraft) : null;
    return v && v.v === 1 ? v : null;
  } catch {
    return null;
  }
}

function clearStored(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage unavailable */
  }
}

function luhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = +digits[digits.length - 1 - i];
    if (i % 2) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

function cardBrand(digits: string): string {
  if (/^4/.test(digits)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^3[47]/.test(digits)) return 'Amex';
  if (/^(60|65|81|82|508)/.test(digits)) return 'RuPay';
  return '';
}

/** A 21x21 pattern that looks like a QR code. Decorative: it encodes nothing. */
function fakeQr(seed: string): { x: number; y: number }[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const rnd = () => {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    return (h >>> 0) / 4294967296;
  };
  const cells: { x: number; y: number }[] = [];
  const finder = (x: number, y: number) => (x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12);
  for (let y = 0; y < 21; y++) {
    for (let x = 0; x < 21; x++) {
      if (finder(x, y)) continue;
      if (rnd() > 0.52) cells.push({ x, y });
    }
  }
  return cells;
}

/**
 * The booking wizard: type, date, time, patient, details, review, simulated
 * payment and confirmation. The doctor comes from the route. Progress is kept
 * in sessionStorage so a refresh doesn't lose it.
 */
@Component({
  selector: 'me-booking-page',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    PageHeader,
    Stepper,
    Calendar,
    SlotPicker,
    Skeleton,
    Segmented,
    EmptyState,
    FieldError,
    Icon,
    Avatar,
    DoctorPortrait,
    Rating,
    TPipe,
    L10nPipe,
    ...FORMAT_PIPES,
  ],
  templateUrl: './booking-page.html',
  styleUrl: './booking-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingPage {
  private readonly db = inject(DbService);
  private readonly appointments = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly patients = inject(PatientService);
  private readonly recordService = inject(RecordService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(NonNullableFormBuilder);

  /** Route param. */
  readonly doctorId = input<string>('');

  protected readonly S = S;
  protected readonly P = POLICIES;
  protected readonly symptomsList = SYMPTOMS;
  protected readonly banks = BANKS;
  protected readonly wallets = WALLETS;
  protected readonly methods = METHODS;
  protected readonly couponCodes = Object.keys(COUPONS).join(', ');
  protected readonly window = this.appointments.bookingWindow();

  // ---- Draft state ----------------------------------------------------------
  protected readonly step = signal<number>(S.type);
  protected readonly mode = signal<ConsultMode | null>(null);
  protected readonly date = signal<ISODate | null>(null);
  protected readonly time = signal<TimeHM | null>(null);
  protected readonly memberId = signal<ID | null>(null);
  protected readonly symptoms = signal<string[]>([]);
  protected readonly sharedRecordIds = signal<ID[]>([]);
  protected readonly reminder = signal<number>(60);
  protected readonly coupon = signal<string | null>(null);
  protected readonly agreed = signal(false);
  protected readonly method = signal<PaymentMethod>('upi');
  protected readonly upiId = signal('');
  /** A UPI ID the server refused, shown as invalid until it is changed. */
  private readonly upiRefused = signal<string | null>(null);
  protected readonly bank = signal('');
  protected readonly wallet = signal('');
  protected readonly followUpOf = signal<ID | null>(null);
  protected readonly simulateFailure = signal(false);

  // ---- UI state --------------------------------------------------------------
  private readonly ready = signal(false);
  private readonly qpSig = signal('');
  protected readonly restored = signal(false);
  /** Bumped after slot-taken so availability and times re-read. */
  private readonly refresh = signal(0);
  protected readonly slotsRefreshed = signal(false);
  /** Set when Next was pressed on an invalid step. */
  protected readonly tried = signal(false);
  protected readonly couponInput = signal('');
  /** Why the code entered was refused (a text key), or null. */
  protected readonly couponError = signal<string | null>(null);
  protected readonly couponChecking = signal(false);
  protected readonly customSymptom = signal('');
  protected readonly processing = signal(false);
  protected readonly procStage = signal(0);
  protected readonly failure = signal<string | null>(null);

  protected readonly details = this.fb.group({
    reason: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(300)]],
    notes: ['', [Validators.maxLength(1000)]],
  });
  private readonly detailValues = signal({ reason: '', notes: '' });

  /** Never stored or sent anywhere; only used to build the "Card •••• 4242" label. */
  protected readonly card = this.fb.group({
    number: ['', [Validators.required, (c: AbstractControl) => this.cardNumberError(c)]],
    expiry: ['', [Validators.required, (c: AbstractControl) => this.expiryError(c)]],
    cvv: ['', [Validators.required, Validators.pattern(/^\d{3,4}$/)]],
    name: ['', [Validators.required, Validators.minLength(2)]],
  });
  private readonly cardValid = signal(false);
  private readonly cardDigits = signal('');

  // ---- Derived -------------------------------------------------------------------
  /** False while what the page needs first (the doctors, your family and records…) loads from the server. */
  protected readonly loaded = this.db.ready;
  protected readonly doctor = computed(() => {
    const d = this.doctors.byId(this.doctorId());
    return d && d.status === 'active' ? d : undefined;
  });
  protected readonly spec = computed(() => this.doctors.specialization(this.doctor()?.specializationId));
  protected readonly hospital = computed(() => this.doctors.hospital(this.doctor()?.hospitalId));
  protected readonly instant = computed(() => !!this.doctor()?.instantBooking);

  protected readonly stepItems = computed<StepItem[]>(() => {
    this.i18n.lang();
    return STEP_IDS.map((id) => ({ id, label: this.i18n.t(`booking.step.${id}`) }));
  });
  protected readonly stepLabel = computed(() => this.stepItems()[this.step()]?.label ?? '');
  protected readonly stepTitle = computed(() => {
    this.i18n.lang();
    const titles: Record<StepId, string> = {
      doctor: 'booking.step.doctor',
      type: 'booking.type.title',
      date: 'booking.date.title',
      time: 'booking.time.title',
      patient: 'booking.patient.title',
      details: 'booking.details.title',
      review: 'booking.review.title',
      payment: 'booking.pay.title',
      confirm: 'booking.confirm.title',
    };
    return this.i18n.t(titles[STEP_IDS[this.step()]]);
  });
  protected readonly crumbs = computed<Crumb[]>(() => {
    const d = this.doctor();
    return [
      { label: this.i18n.t('nav.findDoctors'), link: '/patient/doctors' },
      ...(d ? [{ label: d.name, link: ['/patient/doctors', d.id] }] : []),
      { label: this.i18n.t('booking.title') },
    ];
  });

  protected readonly modeCards = computed(() => {
    const d = this.doctor();
    if (!d) return [];
    return (['in-person', 'video'] as const).map((m) => ({
      mode: m,
      available: d.modes.includes(m),
      fee: d.modes.includes(m) ? this.doctors.feeFor(d, m) : 0,
    }));
  });

  protected readonly availability = computed(() => {
    const d = this.doctor();
    this.refresh();
    return d ? this.doctors.availability(d.id, this.window.min, POLICIES.bookingWindowDays) : [];
  });
  protected readonly quickDates = computed(() =>
    this.availability()
      .filter((a) => a.free > 0)
      .slice(0, 4),
  );
  protected readonly dayFree = computed(() => {
    const d = this.date();
    return d ? (this.availability().find((a) => a.date === d)?.free ?? 0) : 0;
  });
  protected readonly slots = computed(() => {
    const d = this.doctor();
    const date = this.date();
    this.refresh();
    return d && date ? this.doctors.slots(d.id, date) : [];
  });
  protected readonly freeSlots = computed(() => this.slots().filter((s) => s.available).length);

  /**
   * With the server: the calendar's days and the chosen day's times are read as they are
   * shown, and again after a booking or a refused time made the doctor's times change.
   */
  private readonly shownId = computed(() => this.doctor()?.id);
  private readonly daysLoad = effect((onCleanup) => {
    const id = this.shownId();
    if (!id) return;
    this.doctors.timesVersion(id);
    const ctrl = new AbortController();
    onCleanup(() => ctrl.abort());
    untracked(
      () => void this.doctors.loadAvailability(id, this.window.min, POLICIES.bookingWindowDays, ctrl.signal).catch(() => undefined),
    );
  });
  private readonly slotsLoad = effect((onCleanup) => {
    const id = this.shownId();
    const date = this.date();
    if (!id || !date) return;
    this.doctors.timesVersion(id);
    const ctrl = new AbortController();
    onCleanup(() => ctrl.abort());
    untracked(() => void this.doctors.loadSlots(id, date, ctrl.signal).catch(() => undefined));
  });
  protected readonly daysFailed = computed(() => {
    const id = this.shownId();
    return !!id && this.doctors.daysFailed(id);
  });
  protected readonly slotsFailed = computed(() => {
    const id = this.shownId();
    const date = this.date();
    return !!id && !!date && this.doctors.slotsFailed(id, date);
  });
  protected readonly daysLoading = computed(() => {
    const id = this.shownId();
    return !!id && !this.doctors.daysRead(id) && !this.daysFailed();
  });
  protected readonly slotsLoading = computed(() => {
    const id = this.shownId();
    const date = this.date();
    return !!id && !!date && !this.doctors.slotsRead(id, date) && !this.slotsFailed();
  });

  /** After the server couldn't be reached: reads the doctor's days and times again. */
  protected retryTimes(): void {
    const id = this.shownId();
    if (id) this.doctors.retryTimes(id);
  }

  protected readonly people = this.patients.people;
  protected readonly person = computed(() => this.people().find((p) => (p.memberId ?? null) === this.memberId()) ?? this.people()[0]);
  protected readonly records = computed(() => {
    const me = this.patients.me();
    return me ? this.recordService.forPatient(me.id, this.memberId()) : [];
  });
  protected readonly sharedRecords = computed(() => {
    const ids = new Set(this.sharedRecordIds());
    return this.records().filter((r) => ids.has(r.id));
  });
  protected readonly concerns = computed(() => (this.spec()?.commonConcerns ?? []).slice(0, 6));
  protected readonly customSymptoms = computed(() => this.symptoms().filter((s) => !SYMPTOM_KEY.has(s)));

  protected readonly price = computed(() => {
    const d = this.doctor();
    return d ? this.appointments.price(d.id, this.mode() ?? d.modes[0], this.coupon() ?? undefined) : null;
  });
  protected readonly qrCells = computed(() => fakeQr(`${this.doctorId()}|${this.date()}|${this.time()}|${this.price()?.total}`));
  protected readonly originalVisit = computed(() => {
    const id = this.followUpOf();
    return id ? this.appointments.mine().find((a) => a.id === id) : undefined;
  });

  protected readonly reminderOptions = computed<SegmentOption[]>(() => {
    this.i18n.lang();
    return REMINDERS.map((m) => ({ value: String(m), label: this.i18n.t(`booking.reminder.${m}`) }));
  });

  protected readonly brand = computed(() => cardBrand(this.cardDigits()));
  /** Why the UPI ID can't be used, if it can't: not the form of one, more digits than one has, or the server refused it. */
  protected readonly upiError = computed<string | null>(() => {
    const id = this.upiId().trim();
    if (!id) return null;
    if (!UPI_RE.test(id)) return 'booking.pay.upiInvalid';
    if ((id.match(/\d/g)?.length ?? 0) > MAX_UPI_DIGITS) return 'booking.pay.upiDigits';
    return id === this.upiRefused() ? 'booking.pay.upiInvalid' : null;
  });
  protected readonly upiValid = computed(() => this.upiError() === null);
  protected readonly methodLabel = computed(() => {
    switch (this.method()) {
      case 'upi':
        return `UPI · ${this.upiId().trim() || 'QR'}`;
      case 'card':
        return `${this.brand() || 'Card'} •••• ${this.cardDigits().slice(-4)}`;
      case 'netbanking':
        return `Net banking · ${this.bank()}`;
      case 'wallet':
        return `Wallet · ${this.wallet()}`;
      default:
        return 'Pay at clinic';
    }
  });

  /** First step (1..7) that isn't complete, or confirm when all are. */
  private readonly firstIncomplete = computed(() => {
    for (let i = S.type; i < S.confirm; i++) if (!this.stepValid(i)) return i;
    return S.confirm;
  });

  constructor() {
    this.details.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      const v = this.details.getRawValue();
      this.detailValues.set({ reason: v.reason, notes: v.notes });
    });
    this.card.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      this.cardValid.set(this.card.valid);
      this.cardDigits.set(this.card.controls.number.value.replace(/\D/g, ''));
    });

    // Persist the draft (minus card details) whenever it changes.
    effect(() => {
      if (!this.ready()) return;
      const d = this.doctor();
      if (!d) return;
      const stored: StoredDraft = {
        v: 1,
        doctorId: d.id,
        qp: this.qpSig(),
        step: this.step(),
        mode: this.mode(),
        date: this.date(),
        time: this.time(),
        memberId: this.memberId(),
        reason: this.detailValues().reason,
        symptoms: this.symptoms(),
        notes: this.detailValues().notes,
        sharedRecordIds: this.sharedRecordIds(),
        reminder: this.reminder(),
        coupon: this.coupon(),
        agreed: this.agreed(),
        method: this.method(),
        upiId: this.upiId(),
        bank: this.bank(),
        wallet: this.wallet(),
        followUpOf: this.followUpOf(),
        simulateFailure: this.simulateFailure(),
      };
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
      } catch {
        /* storage full or blocked: the wizard still works */
      }
    });
  }

  /** The draft is restored, or taken from the link, once the page has what it needs. */
  private started = false;
  private readonly init = effect(() => {
    if (this.started || !this.loaded() || !this.doctor()) return;
    this.started = true;
    untracked(() => this.start());
  });

  private start(): void {
    const d = this.doctor()!;
    const qp = this.route.snapshot.queryParamMap;
    const sig = QP_KEYS.map((k) => `${k}=${qp.get(k) ?? ''}`).join('&');
    this.qpSig.set(sig);
    const stored = readStored();
    if (stored && stored.doctorId === d.id && stored.qp === sig) {
      this.applyStored(stored);
      const hasData = stored.step > S.type || !!stored.mode;
      this.restored.set(hasData);
      this.step.set(Math.max(S.type, Math.min(stored.step, this.firstIncomplete())));
    } else {
      this.applyQuery();
    }
    this.ready.set(true);
  }

  // ---- Restore ---------------------------------------------------------------------

  private applyStored(s: StoredDraft): void {
    const d = this.doctor()!;
    this.mode.set(s.mode && d.modes.includes(s.mode) ? s.mode : null);
    this.date.set(s.date && this.inWindow(s.date) ? s.date : null);
    this.time.set(this.date() && s.time ? s.time : null);
    this.memberId.set(s.memberId && this.people().some((p) => p.memberId === s.memberId) ? s.memberId : null);
    this.details.setValue({ reason: s.reason ?? '', notes: s.notes ?? '' });
    this.symptoms.set(Array.isArray(s.symptoms) ? s.symptoms : []);
    const own = new Set(this.records().map((r) => r.id));
    this.sharedRecordIds.set((s.sharedRecordIds ?? []).filter((id) => own.has(id)));
    this.reminder.set(REMINDERS.includes(s.reminder as (typeof REMINDERS)[number]) ? s.reminder : 60);
    this.coupon.set(s.coupon && COUPONS[s.coupon] ? s.coupon : null);
    this.couponInput.set(this.coupon() ?? '');
    this.agreed.set(!!s.agreed);
    this.method.set(METHODS.some((m) => m.id === s.method) ? s.method : 'upi');
    this.upiId.set(s.upiId ?? '');
    this.bank.set(BANKS.includes(s.bank) ? s.bank : '');
    this.wallet.set(WALLETS.includes(s.wallet) ? s.wallet : '');
    this.followUpOf.set(s.followUpOf ?? null);
    this.simulateFailure.set(!!s.simulateFailure);
    this.fixPayLater();
  }

  private applyQuery(): void {
    const d = this.doctor()!;
    const qp = this.route.snapshot.queryParamMap;
    const mode = qp.get('mode') as ConsultMode | null;
    if (mode && d.modes.includes(mode)) this.mode.set(mode);
    else if (d.modes.length === 1) this.mode.set(d.modes[0]);
    const date = qp.get('date');
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date) && this.inWindow(date)) {
      this.date.set(date);
      const time = qp.get('time');
      // Without the times yet (from the server), the time is checked when they arrive and on booking.
      if (time && (!this.doctors.slotsRead(d.id, date) || this.doctors.isFree(d.id, date, time))) this.time.set(time);
    }
    const memberId = qp.get('memberId');
    if (memberId && this.people().some((p) => p.memberId === memberId)) this.memberId.set(memberId);
    const followUpOf = qp.get('followUpOf');
    const original = followUpOf ? this.appointments.mine().find((a) => a.id === followUpOf) : undefined;
    if (original) {
      this.followUpOf.set(original.id);
      this.details.setValue({ reason: this.i18n.t('booking.followUpReason', { reason: original.reason }).slice(0, 300), notes: '' });
    }
    this.fixPayLater();
    // Skip ahead past what the link already chose.
    if (qp.get('mode') || qp.get('date')) {
      let start: number = S.type;
      if (this.mode()) start = S.date;
      if (this.mode() && this.date()) start = S.time;
      if (this.mode() && this.date() && this.time()) start = S.patient;
      this.step.set(start);
    }
  }

  protected startOver(): void {
    clearStored();
    this.restored.set(false);
    this.mode.set(this.doctor()?.modes.length === 1 ? this.doctor()!.modes[0] : null);
    this.date.set(null);
    this.time.set(null);
    this.memberId.set(null);
    this.details.reset({ reason: '', notes: '' });
    this.symptoms.set([]);
    this.sharedRecordIds.set([]);
    this.reminder.set(60);
    this.coupon.set(null);
    this.couponInput.set('');
    this.couponError.set(null);
    this.agreed.set(false);
    this.method.set('upi');
    this.upiId.set('');
    this.bank.set('');
    this.wallet.set('');
    this.card.reset();
    this.followUpOf.set(null);
    this.simulateFailure.set(false);
    this.failure.set(null);
    this.tried.set(false);
    this.step.set(S.type);
    this.qpSig.set(QP_KEYS.map((k) => `${k}=`).join('&'));
    void this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  // ---- Navigation ----------------------------------------------------------------------

  protected stepValid(i: number): boolean {
    const d = this.doctor();
    if (!d) return false;
    switch (i) {
      case S.doctor:
        return true;
      case S.type:
        return !!this.mode() && d.modes.includes(this.mode()!);
      case S.date:
        return !!this.date() && this.inWindow(this.date()!);
      case S.time: {
        const date = this.date();
        const time = this.time();
        if (!date || !time) return false;
        // A time restored before the server's times arrive stands until they do.
        return !this.doctors.slotsRead(d.id, date) || this.slots().some((s) => s.time === time && s.available);
      }
      case S.patient:
        return !!this.person();
      case S.details:
        this.detailValues();
        return this.details.valid;
      case S.review:
        return this.agreed();
      case S.payment:
        return this.paymentValid();
      default:
        return this.firstIncomplete() === S.confirm;
    }
  }

  private paymentValid(): boolean {
    switch (this.method()) {
      case 'upi':
        return this.upiValid();
      case 'card':
        return this.cardValid();
      case 'netbanking':
        return !!this.bank();
      case 'wallet':
        return !!this.wallet();
      default:
        return this.mode() !== 'video';
    }
  }

  protected stepError(): string | null {
    if (!this.tried()) return null;
    switch (this.step()) {
      case S.type:
        return this.i18n.t('booking.err.pickMode');
      case S.date:
        return this.i18n.t('booking.err.pickDate');
      case S.time:
        return this.i18n.t('booking.err.pickTime');
      case S.review:
        return this.i18n.t('booking.agreeRequired');
      default:
        return this.i18n.t('booking.err.fixForm');
    }
  }

  protected next(): void {
    const i = this.step();
    if (!this.stepValid(i)) {
      this.tried.set(true);
      if (i === S.details) this.details.markAllAsTouched();
      if (i === S.payment && this.method() === 'card') this.card.markAllAsTouched();
      this.focusFirstError();
      return;
    }
    this.go(Math.min(i + 1, S.confirm));
  }

  protected back(): void {
    if (this.step() > S.type) this.go(this.step() - 1);
  }

  protected onStepClick(i: number): void {
    if (i === S.doctor) {
      void this.router.navigate(['/patient/doctors'], { queryParams: this.spec() ? { specialization: this.spec()!.id } : {} });
      return;
    }
    if (i < this.step()) this.go(i);
  }

  protected go(i: number): void {
    this.tried.set(false);
    this.failure.set(null);
    if (i !== S.time) this.slotsRefreshed.set(false);
    this.step.set(i);
    setTimeout(() => {
      const el = document.getElementById('booking-step-title');
      el?.focus({ preventScroll: true });
      document.getElementById('booking-top')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  private focusFirstError(): void {
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>('.wizard .ng-invalid.ng-touched, .wizard [aria-invalid="true"]');
      (el ?? document.getElementById('booking-step-error'))?.focus();
    });
  }

  // ---- Step actions ----------------------------------------------------------------------

  protected pickMode(m: ConsultMode): void {
    this.mode.set(m);
    this.fixPayLater();
  }

  protected pickDate(d: ISODate | null): void {
    if (d === this.date()) return;
    this.date.set(d);
    this.time.set(null);
    this.tried.set(false);
  }

  protected pickTime(t: TimeHM | null): void {
    this.time.set(t);
    this.tried.set(false);
  }

  protected pickMember(id: ID | null): void {
    if (id === this.memberId()) return;
    this.memberId.set(id);
    // Records belong to one person; drop the previous person's picks.
    const own = new Set(this.records().map((r) => r.id));
    this.sharedRecordIds.update((ids) => ids.filter((x) => own.has(x)));
  }

  protected useConcern(text: L10n): void {
    this.details.controls.reason.setValue(this.i18n.l(text));
    this.details.controls.reason.markAsTouched();
  }

  protected symptomKey(s: string): string | undefined {
    return SYMPTOM_KEY.get(s);
  }

  protected hasSymptom(en: string): boolean {
    return this.symptoms().includes(en);
  }

  protected toggleSymptom(en: string): void {
    this.symptoms.update((list) => (list.includes(en) ? list.filter((s) => s !== en) : [...list, en]));
  }

  protected addSymptom(event?: Event): void {
    event?.preventDefault();
    const s = this.customSymptom().trim().slice(0, 40);
    if (!s) return;
    if (!this.symptoms().some((x) => x.toLowerCase() === s.toLowerCase())) this.symptoms.update((list) => [...list, s]);
    this.customSymptom.set('');
  }

  protected isShared(id: ID): boolean {
    return this.sharedRecordIds().includes(id);
  }

  protected toggleRecord(id: ID, on: boolean): void {
    this.sharedRecordIds.update((ids) => (on ? [...new Set([...ids, id])] : ids.filter((x) => x !== id)));
  }

  protected setReminder(v: string | null): void {
    this.reminder.set(Number(v) || 60);
  }

  /** Checks the code (with the server, by asking it for the price) before applying it. */
  protected async applyCoupon(event?: Event): Promise<void> {
    event?.preventDefault();
    const d = this.doctor();
    const code = this.couponInput().trim().toUpperCase();
    if (!d || !code || this.couponChecking()) return;
    this.couponChecking.set(true);
    try {
      const price = await this.appointments.quote(d.id, this.mode() ?? d.modes[0], code);
      this.coupon.set(price.coupon ?? code);
      this.couponInput.set(price.coupon ?? code);
      this.couponError.set(null);
    } catch (err) {
      const refused = isApiError(err) ? err.fields['coupon'] : undefined;
      if (refused) {
        this.couponError.set(couponErrorKey(refused));
        setTimeout(() => document.getElementById('bk-coupon')?.focus());
      } else {
        this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
      }
    } finally {
      this.couponChecking.set(false);
    }
  }

  protected removeCoupon(): void {
    this.coupon.set(null);
    this.couponInput.set('');
    this.couponError.set(null);
  }

  protected pickMethod(m: PaymentMethod): void {
    if (m === 'pay-later' && this.mode() === 'video') return;
    this.method.set(m);
    this.tried.set(false);
  }

  protected setUpi(v: string): void {
    this.upiId.set(v);
  }

  /** Groups the card number in fours as the user types. */
  protected formatCardNumber(event: Event): void {
    const el = event.target as HTMLInputElement;
    const digits = el.value.replace(/\D/g, '').slice(0, 19);
    const formatted = digits.replace(/(.{4})/g, '$1 ').trim();
    if (formatted !== el.value) this.card.controls.number.setValue(formatted);
  }

  protected formatExpiry(event: Event): void {
    const el = event.target as HTMLInputElement;
    const digits = el.value.replace(/\D/g, '').slice(0, 4);
    const formatted = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
    if (formatted !== el.value) this.card.controls.expiry.setValue(formatted);
  }

  private cardNumberError(c: AbstractControl): ValidationErrors | null {
    const digits = String(c.value ?? '').replace(/\D/g, '');
    if (!digits) return null;
    return digits.length >= 12 && digits.length <= 19 && luhn(digits) ? null : { card: { message: this.i18n.t('booking.pay.cardInvalid') } };
  }

  private expiryError(c: AbstractControl): ValidationErrors | null {
    const v = String(c.value ?? '');
    if (!v) return null;
    const m = /^(\d{2})\/(\d{2})$/.exec(v);
    const bad = { expiry: { message: this.i18n.t('booking.pay.expiryInvalid') } };
    if (!m) return bad;
    const month = +m[1];
    const year = 2000 + +m[2];
    if (month < 1 || month > 12) return bad;
    const now = new Date();
    const endOfMonth = new Date(year, month, 0, 23, 59, 59);
    return endOfMonth >= now && year <= now.getFullYear() + 20 ? null : bad;
  }

  /** Pay at clinic only works for in-person visits. */
  private fixPayLater(): void {
    if (this.mode() === 'video' && this.method() === 'pay-later') this.method.set('upi');
  }

  // ---- Submit -------------------------------------------------------------------------------

  protected async confirm(retryWithoutFailure = false): Promise<void> {
    if (this.processing()) return;
    if (retryWithoutFailure) this.simulateFailure.set(false);
    const first = this.firstIncomplete();
    if (first !== S.confirm) {
      this.go(first);
      this.tried.set(true);
      return;
    }
    const d = this.doctor()!;
    const v = this.details.getRawValue();
    const draft: BookingDraft = {
      doctorId: d.id,
      memberId: this.memberId() ?? undefined,
      date: this.date()!,
      time: this.time()!,
      mode: this.mode()!,
      reason: v.reason.trim(),
      symptoms: this.symptoms(),
      notes: v.notes.trim() || undefined,
      sharedRecordIds: this.sharedRecordIds(),
      method: this.method(),
      methodLabel: this.methodLabel(),
      coupon: this.coupon() ?? undefined,
      reminderMinutesBefore: this.reminder(),
      followUpOf: this.followUpOf() ?? undefined,
      simulateFailure: this.simulateFailure(),
    };

    this.failure.set(null);
    this.processing.set(true);
    this.procStage.set(0);
    const t1 = setTimeout(() => this.procStage.set(1), 500);
    const t2 = setTimeout(() => this.procStage.set(2), 1000);
    const minWait = new Promise((r) => setTimeout(r, 1400));
    try {
      const [appt] = await Promise.all([this.appointments.book(draft), minWait]);
      clearStored();
      this.ready.set(false);
      await this.router.navigate(['/patient/booking', appt.id, 'confirmed'], { replaceUrl: true });
    } catch (err) {
      await minWait;
      const e = err instanceof ApiError ? err : null;
      const msg = e ? this.i18n.l(e.text) : this.i18n.t('error.generic');
      if (e?.code === 'payment-failed') {
        this.failure.set(msg);
        setTimeout(() => document.getElementById('booking-failure')?.focus());
      } else if (e?.code === 'slot-taken') {
        this.toast.warning(this.i18n.t('booking.slotTaken'), this.i18n.t('booking.slotTakenMsg'));
        this.time.set(null);
        this.refresh.update((n) => n + 1);
        this.go(S.time);
        this.slotsRefreshed.set(true);
      } else if (e?.fields['coupon']) {
        // The server checks the coupon again: a first-booking code once you have booked before.
        const key = couponErrorKey(e.fields['coupon']);
        this.coupon.set(null);
        this.couponInput.set(draft.coupon ?? '');
        this.couponError.set(key);
        this.toast.warning(this.i18n.t(key), this.i18n.t('booking.couponRemoved'));
        this.go(S.review);
      } else if (e?.fields['methodLabel']) {
        // The server checks how the payment is labelled: a UPI ID it can't take goes back to its field.
        const upi = draft.method === 'upi';
        if (upi) this.upiRefused.set(this.upiId().trim());
        this.go(S.payment);
        this.tried.set(true);
        this.toast.warning(this.i18n.t((upi && this.upiError()) || 'booking.pay.fullNumber'), this.i18n.t('booking.err.fixForm'));
        this.focusFirstError();
      } else if (e && showServerErrors(this.details, e)) {
        this.go(S.details);
        this.tried.set(true);
        this.focusFirstError();
      } else {
        this.toast.error(msg, e ? Object.values(e.fields)[0] : undefined);
      }
    } finally {
      clearTimeout(t1);
      clearTimeout(t2);
      this.processing.set(false);
    }
  }

  // ---- Helpers --------------------------------------------------------------------------------

  protected couponDisabled(): boolean {
    return !this.couponInput().trim() || this.couponChecking();
  }

  private inWindow(date: ISODate): boolean {
    return daysBetween(this.window.min, date) >= 0 && daysBetween(date, this.window.max) >= 0;
  }

  protected age(dob: ISODate): number {
    return ageFrom(dob);
  }

  protected rel(relation: string | undefined): string {
    return relationKey(relation);
  }

  protected inr(n: number): string {
    return formatINR(n, this.i18n.lang());
  }

  protected methodName(m: PaymentMethod): string {
    return this.i18n.t(m === 'pay-later' ? 'booking.pay.later' : `booking.pay.${m}`);
  }

  protected recTypeKey(type: string): string {
    return `booking.recType.${type}`;
  }
}

/** The text key for the server's reason a coupon was refused (its field messages are in English). */
function couponErrorKey(message: string): string {
  return /first booking/i.test(message) ? 'booking.couponFirstOnly' : 'booking.couponInvalid';
}
