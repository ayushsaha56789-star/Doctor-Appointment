import { Injectable, inject, signal } from '@angular/core';
import { ApiClient, type QueryValue } from '@core/api/api-client';
import type { AppointmentView, CancelResultView, Page, ProfileView } from '@core/api/api-types';
import type {
  ActivityLog,
  AppointmentPaymentStatus,
  AppointmentStatus,
  ConsultMode,
  DoctorStatus,
  FamilyMember,
  ID,
  ISODate,
  ISODateTime,
  L10n,
  PaymentMethod,
  PaymentStatus,
  PortraitSeed,
  Role,
  SpecializationId,
  Tone,
  WeeklySchedule,
} from '@models';

export type AdminQuery = Record<string, QueryValue>;

/** `GET /api/admin/stats`: the dashboard's figures, worked out by the server. Days and weeks are India dates. */
export interface AdminStats {
  totals: {
    patients: number;
    /** Active doctors. */
    doctors: number;
    pendingDoctors: number;
    appointments: number;
    /** Appointments waiting for the doctor. */
    pending: number;
    completed: number;
    cancelled: number;
    completedRate: number;
    cancelledRate: number;
    revenue: number;
    platformFees: number;
  };
  /** The last 30 days, oldest first, ending today. */
  days: { date: ISODate; all: number; completed: number }[];
  bySpecialization: { id: SpecializationId; name: L10n; appointments: number }[];
  /** The last 8 weeks (Monday starts), oldest first. */
  revenueByWeek: { weekStart: ISODate; amount: number }[];
  /** The last 12 weeks, oldest first. */
  signupsByWeek: { weekStart: ISODate; patients: number; doctors: number }[];
  /** Longest waiting first. */
  pendingDoctors: AdminPendingDoctor[];
  recentActivity: ActivityLog[];
}

export interface AdminPendingDoctor {
  id: ID;
  name: string;
  gender: 'male' | 'female';
  specializationId: SpecializationId;
  specialization: L10n;
  hospitalName: string;
  hospitalCity: string;
  qualifications: string[];
  registrationNo: string;
  experienceYears: number;
  joinedAt: ISODate;
  portrait: PortraitSeed;
}

/** A page of the activity log, newest first, with how many entries of each level match the other filters. */
export interface AdminActivityPage extends Page<ActivityLog> {
  levels: Record<ActivityLog['level'], number>;
}

/** An account as the admin sees it (never with a password). */
export interface AdminUser {
  id: ID;
  role: Role;
  name: string;
  email: string;
  phone: string;
  status: 'active' | 'suspended';
  onboarded: boolean;
  createdAt: ISODateTime;
  lastLoginAt?: ISODateTime;
  patientId?: ID;
  doctorId?: ID;
}

export interface AdminUserPage extends Page<AdminUser> {
  roles: { all: number; patient: number; doctor: number; admin: number };
}

export interface AdminPatient {
  id: ID;
  userId?: ID;
  name: string;
  email: string;
  phone: string;
  gender?: string;
  dob?: ISODate;
  city?: string;
  bloodGroup?: string;
  status: 'active' | 'inactive';
  createdAt: ISODateTime;
  visits: number;
}

export interface AdminPatientPage extends Page<AdminPatient> {
  statuses: { all: number; active: number; inactive: number };
  cities: string[];
}

export interface AdminAppointment {
  id: ID;
  code: string;
  patientId: ID;
  memberId?: ID;
  patientName: string;
  doctorId: ID;
  doctorName: string;
  specializationId: SpecializationId;
  hospitalId: ID;
  hospitalName: string;
  date: ISODate;
  time: string;
  durationMin: number;
  mode: ConsultMode;
  status: AppointmentStatus;
  reason?: string;
  fee: number;
  platformFee: number;
  discount: number;
  coupon?: string;
  total: number;
  paymentStatus: AppointmentPaymentStatus;
  cancelReason?: string;
  cancelledBy?: Role;
  rejectReason?: string;
  createdAt: ISODateTime;
}

export interface AdminAppointmentPage extends Page<AdminAppointment> {
  /** The total of every match, not only this page. */
  totalValue: number;
  /** How many appointments have each status, whatever the filters. */
  statuses: Partial<Record<AppointmentStatus, number>>;
}

export interface AdminPatientDetail {
  profile: ProfileView;
  accountStatus: 'active' | 'suspended';
  visits: { all: number; upcoming: number; completed: number; cancelled: number; noShow: number };
  family: (FamilyMember & { version: number })[];
  recent: AdminAppointment[];
}

/** A doctor in the admin's list. */
export interface AdminDoctorItem {
  id: ID;
  name: string;
  gender: 'male' | 'female';
  specializationId: SpecializationId;
  specialization: L10n;
  subSpecialty?: string;
  hospitalName: string;
  city: string;
  registrationNo: string;
  experienceYears: number;
  fee: number;
  videoFee?: number;
  modes: ConsultMode[];
  rating: number;
  reviewCount: number;
  status: DoctorStatus;
  joinedAt: ISODate;
  featured: boolean;
  portrait: PortraitSeed;
  appointments: number;
}

export interface AdminDoctorPage extends Page<AdminDoctorItem> {
  statuses: { all: number; active: number; pending: number; inactive: number };
}

/** One doctor in full, with the version a save must send back. */
export interface AdminDoctor {
  id: ID;
  userId?: ID;
  name: string;
  email?: string;
  phone?: string;
  accountStatus?: 'active' | 'suspended';
  gender: 'male' | 'female';
  specializationId: SpecializationId;
  specialization: L10n;
  hospitalId: ID;
  hospitalName: string;
  hospitalCity: string;
  subSpecialty?: string;
  qualifications: string[];
  registrationNo: string;
  experienceYears: number;
  languages: string[];
  fee: number;
  videoFee?: number;
  modes: ConsultMode[];
  rating: number;
  reviewCount: number;
  patientsServed: number;
  bio: L10n;
  expertise: string[];
  services: string[];
  schedule: WeeklySchedule;
  slotMinutes: 15 | 20 | 30;
  instantBooking: boolean;
  acceptingNewPatients: boolean;
  featured: boolean;
  status: DoctorStatus;
  joinedAt: ISODate;
  portrait: PortraitSeed;
  appointments: number;
  version: number;
}

/** What an admin may change in a doctor's profile (`PUT /api/admin/doctors/{id}`). */
export interface AdminDoctorForm {
  name: string;
  gender: 'male' | 'female';
  specializationId: SpecializationId;
  hospitalId: ID;
  subSpecialty?: string;
  qualifications: string[];
  registrationNo: string;
  experienceYears: number;
  languages: string[];
  fee: number;
  videoFee?: number | null;
  modes: ConsultMode[];
  bioEn: string;
  bioHi?: string;
  expertise: string[];
  services: string[];
  schedule: WeeklySchedule;
  slotMinutes: number;
  instantBooking: boolean;
  acceptingNewPatients: boolean;
  featured: boolean;
  portrait: PortraitSeed;
}

export interface AdminSpecialization {
  id: SpecializationId;
  name: L10n;
  specialist: L10n;
  description: L10n;
  icon: string;
  tone: Tone;
  /** Each in English and Hindi, as the server keeps them. */
  commonConcerns: L10n[];
  active: boolean;
  sortOrder: number;
  activeDoctors: number;
  doctors: number;
  version: number;
}

/** A new specialization, or the changes to one (with its version). */
export interface AdminSpecializationInput {
  nameEn: string;
  nameHi?: string;
  specialistEn: string;
  specialistHi?: string;
  descEn: string;
  descHi?: string;
  icon: string;
  tone: Tone;
  active?: boolean;
  version?: number;
}

export interface AdminPayment {
  id: ID;
  txnRef: string;
  appointmentId: ID;
  appointmentCode: string;
  patientId: ID;
  patientName: string;
  doctorId: ID;
  doctorName: string;
  fee: number;
  platformFee: number;
  discount: number;
  coupon?: string;
  amount: number;
  method: PaymentMethod;
  methodLabel: string;
  status: PaymentStatus;
  createdAt: ISODateTime;
  refundedAt?: ISODateTime;
  refundAmount?: number;
  /** Always true: no money moves. */
  simulated: boolean;
}

export interface AdminPaymentPage extends Page<AdminPayment> {
  totals: { collected: number; refunded: number; platformFees: number };
  statuses: Partial<Record<PaymentStatus, number>>;
}

export type ReportGroup = 'day' | 'doctor' | 'spec';

export interface AdminReportRow {
  key: string;
  label: L10n;
  total: number;
  completed: number;
  cancelled: number;
  noShow: number;
  revenue: number;
}

export interface AdminReport {
  group: ReportGroup;
  from: ISODate;
  to: ISODate;
  days: number;
  rows: AdminReportRow[];
  totals: AdminReportRow;
  platformFees: number;
}

/** The fallback file name when the server's answer doesn't name one. */
const CSV_FALLBACK = 'mediease-export.csv';

/**
 * The admin pages' calls to `/api/admin` (with the server only; the browser-only demo keeps
 * using the local services). Lists are filtered and paged by the server; `page` counts from 0.
 */
@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly api = inject(ApiClient);
  private readonly doctorStatusChanges = signal(0);

  /**
   * Goes up after each doctor status change sent from this tab, refused or not, so the
   * pending-doctors badge can read its count again at once.
   */
  readonly doctorStatusChanged = this.doctorStatusChanges.asReadonly();

  stats(): Promise<AdminStats> {
    return this.api.get<AdminStats>('/api/admin/stats');
  }

  activity(query: AdminQuery, signal?: AbortSignal): Promise<AdminActivityPage> {
    return this.api.get<AdminActivityPage>('/api/admin/activity', { query, signal });
  }

  users(query: AdminQuery, signal?: AbortSignal): Promise<AdminUserPage> {
    return this.api.get<AdminUserPage>('/api/admin/users', { query, signal });
  }

  /** Suspends or reactivates an account, which signs it out everywhere (`409 self` for your own). */
  setUserStatus(id: ID, status: AdminUser['status']): Promise<AdminUser> {
    return this.api.patch<AdminUser>(`/api/admin/users/${encodeURIComponent(id)}/status`, { status });
  }

  /** Records a password reset link in the email outbox; no email is sent (`409 not-active` while suspended). */
  async sendPasswordReset(id: ID): Promise<void> {
    await this.api.post<void>(`/api/admin/users/${encodeURIComponent(id)}/password-reset`, {});
  }

  patients(query: AdminQuery, signal?: AbortSignal): Promise<AdminPatientPage> {
    return this.api.get<AdminPatientPage>('/api/admin/patients', { query, signal });
  }

  patient(id: ID): Promise<AdminPatientDetail> {
    return this.api.get<AdminPatientDetail>(`/api/admin/patients/${encodeURIComponent(id)}`);
  }

  /** Activates or deactivates a patient; deactivating suspends their account and signs them out. */
  setPatientStatus(id: ID, status: AdminPatient['status']): Promise<AdminPatientDetail> {
    return this.api.patch<AdminPatientDetail>(`/api/admin/patients/${encodeURIComponent(id)}/status`, { status });
  }

  doctors(query: AdminQuery, signal?: AbortSignal): Promise<AdminDoctorPage> {
    return this.api.get<AdminDoctorPage>('/api/admin/doctors', { query, signal });
  }

  doctor(id: ID): Promise<AdminDoctor> {
    return this.api.get<AdminDoctor>(`/api/admin/doctors/${encodeURIComponent(id)}`);
  }

  /**
   * Adds a doctor with a sign-in: pending unless `publish`, and with an invite link (valid for
   * 7 days) recorded in the email outbox instead of a password. `409 email-taken` when in use.
   */
  createDoctor(doctor: AdminDoctorForm, email: string, phone: string, publish: boolean): Promise<AdminDoctor> {
    return this.api.post<AdminDoctor>('/api/admin/doctors', { doctor, email, phone, publish });
  }

  /** Saves a doctor's profile; `409 conflict` when it was changed since `version` was read. */
  updateDoctor(id: ID, doctor: AdminDoctorForm, version: number): Promise<AdminDoctor> {
    return this.api.put<AdminDoctor>(`/api/admin/doctors/${encodeURIComponent(id)}`, { doctor, version });
  }

  /** Approves, deactivates or reactivates a doctor (`409 not-active` while their account is suspended). */
  async setDoctorStatus(id: ID, status: DoctorStatus): Promise<AdminDoctor> {
    try {
      return await this.api.patch<AdminDoctor>(`/api/admin/doctors/${encodeURIComponent(id)}/status`, { status });
    } finally {
      this.doctorStatusChanges.update((n) => n + 1);
    }
  }

  specializations(): Promise<AdminSpecialization[]> {
    return this.api.get<AdminSpecialization[]>('/api/admin/specializations');
  }

  createSpecialization(input: AdminSpecializationInput): Promise<AdminSpecialization> {
    return this.api.post<AdminSpecialization>('/api/admin/specializations', input);
  }

  updateSpecialization(id: SpecializationId, input: AdminSpecializationInput): Promise<AdminSpecialization> {
    return this.api.put<AdminSpecialization>(`/api/admin/specializations/${encodeURIComponent(id)}`, input);
  }

  appointments(query: AdminQuery, signal?: AbortSignal): Promise<AdminAppointmentPage> {
    return this.api.get<AdminAppointmentPage>('/api/admin/appointments', { query, signal });
  }

  /** One appointment, with its history. */
  appointment(id: ID): Promise<AppointmentView> {
    return this.api.get<AppointmentView>(`/api/admin/appointments/${encodeURIComponent(id)}`);
  }

  /**
   * Cancels an appointment: a paid one is refunded in full (simulated), and the patient and the
   * doctor see the reason. `409 not-active` once it has started or ended.
   */
  cancelAppointment(id: ID, reason: string): Promise<CancelResultView> {
    return this.api.post<CancelResultView>(`/api/admin/appointments/${encodeURIComponent(id)}/cancel`, { reason });
  }

  /**
   * Accepts (`confirmed`), declines (`rejected`), cancels, completes or marks a visit missed
   * (`no-show`), by the same rules as for the doctor: a change that doesn't fit the appointment
   * gets `409 not-active` with the reason. `reason` is for `cancelled` and `rejected`; without
   * one the server gives "Booking policy issue".
   */
  setAppointmentStatus(id: ID, status: Exclude<AppointmentStatus, 'pending'>, reason?: string): Promise<AppointmentView> {
    return this.api.patch<AppointmentView>(`/api/admin/appointments/${encodeURIComponent(id)}/status`, reason ? { status, reason } : { status });
  }

  /** Every doctor whatever their status, by name, read a page at a time (for a filter's choices). */
  async everyDoctor(signal?: AbortSignal): Promise<AdminDoctorItem[]> {
    const all: AdminDoctorItem[] = [];
    for (let page = 0; ; page++) {
      const p = await this.doctors({ sort: 'name', page, size: 100 }, signal);
      all.push(...p.items);
      if (!p.items.length || all.length >= p.total) return all;
    }
  }

  payments(query: AdminQuery, signal?: AbortSignal): Promise<AdminPaymentPage> {
    return this.api.get<AdminPaymentPage>('/api/admin/payments', { query, signal });
  }

  report(query: AdminQuery, signal?: AbortSignal): Promise<AdminReport> {
    return this.api.get<AdminReport>('/api/admin/reports', { query, signal });
  }

  /**
   * Downloads the server's CSV of a list with the same filters (`activity`, `appointments`,
   * `payments` or `reports`), and gives the file's name. The server logs the export.
   */
  async exportCsv(list: 'activity' | 'appointments' | 'payments' | 'reports', query: AdminQuery): Promise<string> {
    const res = await this.api.raw('GET', `/api/admin/${list}/export`, { query, headers: { Accept: 'text/csv, application/json' } });
    const file = fileName(res.headers.get('Content-Disposition')) ?? CSV_FALLBACK;
    save(await res.blob(), file);
    return file;
  }
}

/** Only the filters that are set, for the address. */
export function adminQuery(filters: Record<string, QueryValue>): AdminQuery {
  const out: AdminQuery = {};
  for (const [k, v] of Object.entries(filters)) if (v !== '' && v !== null && v !== undefined) out[k] = v;
  return out;
}

function fileName(disposition: string | null): string | null {
  const m = disposition?.match(/filename="?([^";]+)"?/i);
  return m ? m[1] : null;
}

function save(blob: Blob, file: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
