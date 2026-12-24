import { Injectable, computed, inject } from '@angular/core';
import { ClockService } from '@core/clock.service';
import type {
  Appointment,
  BloodGroup,
  Doctor,
  Gender,
  Hospital,
  ID,
  ISODate,
  MedicalRecord,
  PrescribedMedicine,
  Prescription,
  Relation,
} from '@models';
import { AppointmentService } from '@services/appointment.service';
import { AuthService } from '@services/auth.service';
import { ClinicalService } from '@services/clinical.service';
import { DoctorService } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { RecordService } from '@services/record.service';
import { ageFrom } from '@shared/utils/dates';

/** A person the signed-in doctor has seen or will see: an account holder or one of their family members. */
export interface ClinicalPerson {
  /** `patientId` or `patientId~memberId`. */
  key: string;
  patientId: ID;
  memberId?: ID;
  name: string;
  gender: Gender;
  dob: ISODate;
  age: number;
  relation?: Relation;
  /** Account holder's name, for family members. */
  ownerName?: string;
  bloodGroup?: BloodGroup;
  allergies: string[];
  conditions: string[];
  medications: string[];
  city?: string;
  phone?: string;
  /** Every booking with this doctor, newest first. */
  bookings: Appointment[];
  /** Completed visits. */
  visits: number;
  lastVisit?: Appointment;
  nextVisit?: Appointment;
}

/** Everything a printed prescription needs. */
export interface RxDoc {
  code?: string;
  date: ISODate;
  patientName: string;
  age?: number;
  gender?: Gender;
  diagnosis: string;
  medicines: PrescribedMedicine[];
  advice: string[];
  tests: string[];
  followUpDate?: ISODate;
  notes?: string;
  doctor: Doctor;
  hospital?: Hospital;
}

/** Statuses that mean a person really is (or was) this doctor's patient. */
const COUNTED = new Set(['pending', 'confirmed', 'completed', 'no-show', 'cancelled']);

export const personKey = (patientId: ID, memberId?: ID | null): string => (memberId ? `${patientId}~${memberId}` : patientId);

/** Read-only views over the shared services for the doctor's clinical pages. */
@Injectable({ providedIn: 'root' })
export class ClinicalData {
  private readonly auth = inject(AuthService);
  private readonly appts = inject(AppointmentService);
  private readonly patients = inject(PatientService);
  private readonly records = inject(RecordService);
  private readonly doctors = inject(DoctorService);
  private readonly clinical = inject(ClinicalService);
  private readonly clock = inject(ClockService);

  readonly doctor = this.auth.doctor;
  readonly hospital = computed(() => this.doctors.hospital(this.doctor()?.hospitalId));

  /** Everyone with a booking (other than a declined request) with the signed-in doctor. */
  readonly persons = computed<ClinicalPerson[]>(() => {
    const groups = new Map<string, Appointment[]>();
    for (const a of this.appts.doctorMine()) {
      if (!COUNTED.has(a.status)) continue;
      const k = personKey(a.patientId, a.memberId);
      const list = groups.get(k);
      if (list) list.push(a);
      else groups.set(k, [a]);
    }
    const out: ClinicalPerson[] = [];
    for (const [key, bookings] of groups) {
      const p = this.build(key, bookings);
      if (p) out.push(p);
    }
    return out;
  });

  /** Prescriptions written by the signed-in doctor, newest first. */
  readonly prescriptions = computed(() => {
    const id = this.doctor()?.id;
    return id
      ? this.appts
          .prescriptions()
          .filter((p) => p.doctorId === id)
          .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
      : [];
  });

  person(patientId: ID | null | undefined, memberId?: ID | null): ClinicalPerson | undefined {
    if (!patientId) return undefined;
    const k = personKey(patientId, memberId);
    return this.persons().find((p) => p.key === k);
  }

  /** The account holder and any family members who booked this doctor. */
  household(patientId: ID): ClinicalPerson[] {
    return this.persons()
      .filter((p) => p.patientId === patientId)
      .sort((a, b) => (a.memberId ? 1 : 0) - (b.memberId ? 1 : 0) || a.name.localeCompare(b.name));
  }

  /** Records this person's account shared with the signed-in doctor. */
  sharedRecords(patientId: ID, memberId?: ID): MedicalRecord[] {
    const id = this.doctor()?.id;
    if (!id) return [];
    return this.records
      .sharedWith(id, patientId)
      .filter((r) => (r.memberId ?? null) === (memberId ?? null))
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  /** Builds the printable view of a saved prescription. */
  rxDoc(rx: Prescription): RxDoc | null {
    const doctor = this.doctors.byId(rx.doctorId);
    if (!doctor) return null;
    const a = this.appts.byId(rx.appointmentId);
    const who = this.basics(rx.patientId, rx.memberId);
    return {
      code: a?.code ?? rx.code,
      date: rx.date,
      patientName: rx.patientName,
      age: who?.age,
      gender: who?.gender,
      diagnosis: rx.diagnosis,
      medicines: rx.medicines,
      advice: rx.advice,
      tests: rx.tests,
      followUpDate: rx.followUpDate,
      notes: rx.notes,
      doctor,
      hospital: this.doctors.hospital(a?.hospitalId ?? doctor.hospitalId),
    };
  }

  /** Age and gender of an account holder or family member. */
  basics(patientId: ID, memberId?: ID): { age: number; gender: Gender } | undefined {
    const now = new Date(this.clock.now());
    const p = memberId ? this.patients.member(memberId) : this.patients.byId(patientId);
    // With the server the doctor's patients are not in the cache, but their summaries are.
    const who = p ?? this.clinical.summary(personKey(patientId, memberId));
    return who ? { age: ageFrom(who.dob, now), gender: who.gender } : undefined;
  }

  private build(key: string, bookings: Appointment[]): ClinicalPerson | null {
    const first = bookings[0];
    const now = new Date(this.clock.now());
    const completed = bookings.filter((a) => a.status === 'completed');
    const upcoming = bookings.filter((a) => this.appts.isUpcoming(a));
    const base = {
      key,
      patientId: first.patientId,
      bookings,
      visits: completed.length,
      lastVisit: completed[0],
      nextVisit: upcoming[upcoming.length - 1],
    };
    const owner = this.patients.byId(first.patientId);
    if (!owner) {
      // With the server: the person's details come from the doctor's patient summaries.
      const s = this.clinical.summary(key);
      if (!s) return null;
      return {
        ...base,
        memberId: s.memberId,
        name: s.name,
        gender: s.gender,
        dob: s.dob,
        age: ageFrom(s.dob, now),
        relation: s.relation,
        ownerName: s.ownerName,
        bloodGroup: s.bloodGroup,
        allergies: s.allergies ?? [],
        conditions: s.conditions ?? [],
        medications: s.medications ?? [],
        phone: s.phone,
        city: s.city,
      };
    }
    const member = first.memberId ? this.patients.member(first.memberId) : undefined;
    if (first.memberId) {
      return {
        ...base,
        memberId: first.memberId,
        name: member?.name ?? first.patientName,
        gender: member?.gender ?? owner.gender,
        dob: member?.dob ?? owner.dob,
        age: member ? ageFrom(member.dob, now) : 0,
        relation: member?.relation,
        ownerName: owner.name,
        bloodGroup: member?.bloodGroup,
        allergies: member?.allergies ?? [],
        conditions: member?.conditions ?? [],
        medications: [],
        phone: member?.phone ?? owner.phone,
        city: owner.city,
      };
    }
    return {
      ...base,
      name: owner.name,
      gender: owner.gender,
      dob: owner.dob,
      age: ageFrom(owner.dob, now),
      bloodGroup: owner.bloodGroup,
      allergies: owner.allergies,
      conditions: owner.conditions,
      medications: owner.currentMedications,
      phone: owner.phone,
      city: owner.city,
    };
  }
}
