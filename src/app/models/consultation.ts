import { ID, ISODateTime } from './common';

export interface Vitals {
  /** e.g. "120/80". */
  bp?: string;
  pulse?: number;
  tempF?: number;
  spo2?: number;
  weightKg?: number;
}

/** The doctor's notes for one visit. */
export interface ConsultationNote {
  id: ID;
  appointmentId: ID;
  doctorId: ID;
  patientId: ID;
  chiefComplaint: string;
  observations: string;
  vitals?: Vitals;
  plan: string;
  /** Visible to the doctor only. */
  privateNote?: string;
  createdAt: ISODateTime;
}
