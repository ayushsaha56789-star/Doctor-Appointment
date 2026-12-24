import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import { BackendService } from '@core/api/backend.service';
import { ServerStatus } from '@core/api/server-status';
import type { BloodGroup, ConsultationNote, Gender, ID, ISODate, ISODateTime, MedicineTiming, Prescription, Relation, TimeHM, Vitals } from '@models';
import type { NoteInput, PrescriptionInput } from './appointment.service';
import { AuthService } from './auth.service';
import { DbService, isApiError } from './db.service';
import { RecordService } from './record.service';

// ---- What the server sends ------------------------------------------------------------
// Jackson leaves out empty values, so anything that may be missing is optional.

interface NoteView {
  id: ID;
  appointmentId: ID;
  doctorId: ID;
  patientId: ID;
  chiefComplaint: string;
  observations?: string;
  vitals?: Vitals;
  plan: string;
  privateNote?: string;
  createdAt: ISODateTime;
  version: number;
}

interface MedicineView {
  name: string;
  dosage: string;
  frequency: string;
  timing: MedicineTiming;
  durationDays?: number;
  instructions?: string;
}

interface PrescriptionView {
  id: ID;
  appointmentId: ID;
  code?: string;
  doctorId: ID;
  doctorName?: string;
  hospitalName?: string;
  patientId: ID;
  memberId?: ID;
  patientName: string;
  date: ISODate;
  diagnosis: string;
  medicines?: MedicineView[];
  advice?: string[];
  tests?: string[];
  followUpDate?: ISODate;
  notes?: string;
  version: number;
}

/** A booking as the clinical views name it. */
interface VisitRef {
  id: ID;
  code: string;
  status: string;
  date: ISODate;
  time: TimeHM;
  mode: string;
  patientId: ID;
  memberId?: ID;
  patientName: string;
  reason?: string;
  followUpDate?: ISODate;
  followUpOf?: ID;
}

interface ConsultationView {
  visit: VisitRef;
  editable: boolean;
  note?: NoteView;
  prescription?: PrescriptionView;
}

interface PrescriptionPage {
  items: PrescriptionView[];
  page: number;
  size: number;
  total: number;
}

/** Someone the doctor has a booking with (an account holder or a family member), as the server sums them up. */
export interface PatientSummaryView {
  /** `patientId` or `patientId~memberId`. */
  key: string;
  patientId: ID;
  memberId?: ID;
  name: string;
  gender: Gender;
  dob: ISODate;
  age: number;
  relation?: Relation;
  ownerName?: string;
  bloodGroup?: BloodGroup;
  allergies?: string[];
  conditions?: string[];
  medications?: string[];
  phone?: string;
  city?: string;
  bookings: number;
  visits: number;
  lastVisit?: VisitRef;
  nextVisit?: VisitRef;
}

interface PatientPage {
  items: PatientSummaryView[];
  page: number;
  size: number;
  total: number;
}

/** A cached note or prescription keeps the version to send back when saving. */
type Versioned<T> = T & { version?: number };

/** The largest page the doctor's lists allow. */
const DOCTOR_PAGE = 50;
/** Enough for any demo doctor; a longer list stops here rather than read for ever. */
const DOCTOR_MAX_PAGES = 20;

/**
 * Consultation notes, prescriptions and follow-ups with the server (?api=1). The appointment
 * service hands its saves here in that mode; without the server nothing here is used.
 */
@Injectable({ providedIn: 'root' })
export class ClinicalService {
  private readonly db = inject(DbService);
  private readonly api = inject(ApiClient);
  private readonly backend = inject(BackendService);
  private readonly auth = inject(AuthService);
  private readonly records = inject(RecordService);
  private readonly server = inject(ServerStatus);

  private readonly doctorId = computed(() => this.auth.doctor()?.id);
  private readonly patientId = computed(() => this.auth.patient()?.id);
  private readonly signedInId = computed(() => this.doctorId() ?? this.patientId());

  /** Whose prescriptions are in the cache (the doctor's or the patient's id). */
  private readonly rxReadFor = signal<ID | null>(null);
  /** True once the signed-in doctor's or patient's prescriptions have been read (always, without the server). */
  readonly prescriptionsRead = computed(() => !this.backend.isApi() || (!!this.signedInId() && this.rxReadFor() === this.signedInId()));
  readonly prescriptionsFailed = signal(false);

  /** With the server: the signed-in doctor's patients, by key, for their age, gender and health details. */
  private readonly summaries = signal<{ doctorId: ID; byKey: ReadonlyMap<string, PatientSummaryView> } | null>(null);

  constructor() {
    // With the server: the prescriptions the signed-in doctor wrote, or the patient's own, read
    // once per sign-in (records, reminders and the clinical pages look them up by id). A doctor's
    // patients are read too: their details are not in the cache. All are read again when the server
    // answers after it couldn't be reached.
    effect(() => {
      this.server.back();
      const doctorId = this.doctorId();
      const patientId = this.patientId();
      if (!this.backend.isApi() || (!doctorId && !patientId)) return;
      untracked(() => {
        void this.loadPrescriptions().catch((err) => console.warn('[MediEase] Could not load the prescriptions', err));
        if (doctorId) void this.loadPatients().catch((err) => console.warn('[MediEase] Could not load the patients', err));
      });
    });
  }

  /** With the server: one of the signed-in doctor's patients by key (`patientId` or `patientId~memberId`). */
  summary(key: string): PatientSummaryView | undefined {
    const s = this.summaries();
    return s && s.doctorId === this.doctorId() ? s.byKey.get(key) : undefined;
  }

  /** With the server: reads everyone with a booking with the signed-in doctor. */
  async loadPatients(): Promise<void> {
    const doctorId = this.doctorId();
    if (!this.backend.isApi() || !doctorId) return;
    const views: PatientSummaryView[] = [];
    for (let page = 0; page < DOCTOR_MAX_PAGES; page++) {
      const got = await this.api.get<PatientPage>('/api/doctor/patients', { query: { show: 'all', page, size: DOCTOR_PAGE } });
      views.push(...got.items);
      if (!got.items.length || views.length >= got.total) break;
    }
    if (this.doctorId() === doctorId) this.summaries.set({ doctorId, byKey: new Map(views.map((v) => [v.key, v])) });
  }

  /** With the server: reads the signed-in doctor's or patient's prescriptions into the cache. */
  async loadPrescriptions(): Promise<void> {
    if (!this.backend.isApi()) return;
    this.prescriptionsFailed.set(false);
    try {
      await this.readPrescriptions();
    } catch (err) {
      this.prescriptionsFailed.set(true);
      throw err;
    }
  }

  private async readPrescriptions(): Promise<void> {
    const doctorId = this.doctorId();
    const patientId = this.patientId();
    if (doctorId) {
      const views: PrescriptionView[] = [];
      for (let page = 0; page < DOCTOR_MAX_PAGES; page++) {
        const got = await this.api.get<PrescriptionPage>('/api/doctor/prescriptions', { query: { page, size: DOCTOR_PAGE } });
        views.push(...got.items);
        if (!got.items.length || views.length >= got.total) break;
      }
      if (this.doctorId() !== doctorId) return;
      this.db.update('prescriptions', (all) => [...views.map(toPrescription), ...all.filter((p) => p.doctorId !== doctorId)]);
      this.rxReadFor.set(doctorId);
    } else if (patientId) {
      const views = await this.api.get<PrescriptionView[]>('/api/patient/prescriptions');
      if (this.patientId() !== patientId) return;
      this.db.update('prescriptions', (all) => [...views.map(toPrescription), ...all.filter((p) => p.patientId !== patientId)]);
      this.rxReadFor.set(patientId);
    }
  }

  /** Doctor: reads a visit's notes and prescription into the cache. */
  async loadConsultation(appointmentId: ID): Promise<void> {
    this.keep(await this.api.get<ConsultationView>(this.consultPath(appointmentId)));
  }

  /** Doctor: writes or replaces a visit's notes (confirmed or completed visits only). */
  async saveNote(appointmentId: ID, input: NoteInput): Promise<ConsultationNote> {
    const existing = this.cachedNote(appointmentId);
    const body = {
      chiefComplaint: input.chiefComplaint,
      observations: input.observations,
      vitals: input.vitals,
      plan: input.plan,
      privateNote: input.privateNote,
      version: existing?.version,
    };
    const view = await this.reloadOnMiss(appointmentId, () => this.api.put<ConsultationView>(`${this.consultPath(appointmentId)}/note`, body));
    this.keep(view);
    return this.cachedNote(appointmentId) ?? toNote(view.note!);
  }

  /**
   * Doctor: writes or replaces a visit's prescription. The server files the first one in the
   * patient's records and sets the patient's follow-up reminder for a new follow-up date.
   */
  async savePrescription(appointmentId: ID, input: PrescriptionInput): Promise<Prescription> {
    const existing = this.cachedPrescription(appointmentId);
    const body = {
      diagnosis: input.diagnosis,
      medicines: input.medicines,
      advice: input.advice,
      tests: input.tests,
      followUpDate: input.followUpDate,
      notes: input.notes,
      version: existing?.version,
    };
    const view = await this.reloadOnMiss(appointmentId, () =>
      this.api.put<ConsultationView>(`${this.consultPath(appointmentId)}/prescription`, body),
    );
    this.keep(view);
    // The first save adds a prescription record shared with this doctor.
    if (!existing) void this.records.loadSharedWithMe().catch(() => undefined);
    return this.cachedPrescription(appointmentId) ?? toPrescription(view.prescription!);
  }

  /** Doctor: suggests a follow-up date after a confirmed or completed visit (the patient gets a reminder). */
  async setFollowUp(appointmentId: ID, date: ISODate): Promise<void> {
    await this.api.put(`/api/doctor/follow-ups/${encodeURIComponent(appointmentId)}`, { date });
    this.db.patch('appointments', appointmentId, { followUpDate: date });
  }

  private consultPath(appointmentId: ID): string {
    return `/api/doctor/consultations/${encodeURIComponent(appointmentId)}`;
  }

  private cachedNote(appointmentId: ID): Versioned<ConsultationNote> | undefined {
    return this.db.snapshot('consultationNotes').find((n) => n.appointmentId === appointmentId);
  }

  private cachedPrescription(appointmentId: ID): Versioned<Prescription> | undefined {
    return this.db.snapshot('prescriptions').find((p) => p.appointmentId === appointmentId);
  }

  /** Puts a visit's notes and prescription in the cache, and links them from the booking if it is cached. */
  private keep(view: ConsultationView): void {
    const { visit, note, prescription } = view;
    if (note) this.db.upsert('consultationNotes', toNote(note));
    if (prescription) this.db.upsert('prescriptions', toPrescription(prescription));
    this.db.patch('appointments', visit.id, {
      ...(note ? { consultationNoteId: note.id } : {}),
      ...(prescription ? { prescriptionId: prescription.id } : {}),
      followUpDate: visit.followUpDate,
    });
  }

  /** Runs a save; when the notes moved on or the visit is gone (another tab), reads them again, then fails as before. */
  private async reloadOnMiss<T>(appointmentId: ID, save: () => Promise<T>): Promise<T> {
    try {
      return await save();
    } catch (err) {
      if (isApiError(err) && (err.code === 'conflict' || err.code === 'not-found')) await this.loadConsultation(appointmentId).catch(() => undefined);
      throw err;
    }
  }
}

function toNote(view: NoteView): Versioned<ConsultationNote> {
  return { ...view, observations: view.observations ?? '' };
}

function toPrescription(view: PrescriptionView): Versioned<Prescription> {
  return {
    ...view,
    medicines: (view.medicines ?? []).map((m) => ({ ...m, durationDays: m.durationDays ?? 0 })),
    advice: view.advice ?? [],
    tests: view.tests ?? [],
  };
}
