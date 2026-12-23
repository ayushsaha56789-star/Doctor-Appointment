import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import { BackendService } from '@core/api/backend.service';
import type { ConsultationNote, ID, ISODate, ISODateTime, MedicineTiming, Prescription, TimeHM, Vitals } from '@models';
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

/** A cached note or prescription keeps the version to send back when saving. */
type Versioned<T> = T & { version?: number };

const DOCTOR_RX_PAGE = 50;
/** Enough for any demo doctor; a longer list stops here rather than read for ever. */
const DOCTOR_RX_MAX_PAGES = 20;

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

  private readonly doctorId = computed(() => this.auth.doctor()?.id);
  private readonly patientId = computed(() => this.auth.patient()?.id);

  constructor() {
    // With the server: the prescriptions the signed-in doctor wrote, or the patient's own,
    // read once per sign-in (records, reminders and the clinical pages look them up by id).
    effect(() => {
      const doctorId = this.doctorId();
      const patientId = this.patientId();
      if (!this.backend.isApi() || (!doctorId && !patientId)) return;
      untracked(() => void this.loadPrescriptions().catch((err) => console.warn('[MediEase] Could not load the prescriptions', err)));
    });
  }

  /** With the server: reads the signed-in doctor's or patient's prescriptions into the cache. */
  async loadPrescriptions(): Promise<void> {
    if (!this.backend.isApi()) return;
    const doctorId = this.doctorId();
    const patientId = this.patientId();
    if (doctorId) {
      const views: PrescriptionView[] = [];
      for (let page = 0; page < DOCTOR_RX_MAX_PAGES; page++) {
        const got = await this.api.get<PrescriptionPage>('/api/doctor/prescriptions', { query: { page, size: DOCTOR_RX_PAGE } });
        views.push(...got.items);
        if (!got.items.length || views.length >= got.total) break;
      }
      if (this.doctorId() !== doctorId) return;
      this.db.update('prescriptions', (all) => [...views.map(toPrescription), ...all.filter((p) => p.doctorId !== doctorId)]);
    } else if (patientId) {
      const views = await this.api.get<PrescriptionView[]>('/api/patient/prescriptions');
      if (this.patientId() !== patientId) return;
      this.db.update('prescriptions', (all) => [...views.map(toPrescription), ...all.filter((p) => p.patientId !== patientId)]);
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
