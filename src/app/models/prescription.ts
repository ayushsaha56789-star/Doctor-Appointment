import { ID, ISODate } from './common';

export type MedicineTiming = 'before-food' | 'after-food' | 'with-food' | 'bedtime' | 'any';

export interface PrescribedMedicine {
  /** e.g. "Paracetamol 500 mg". */
  name: string;
  /** e.g. "1 tablet". */
  dosage: string;
  /** Morning-afternoon-night pattern, e.g. "1-0-1". */
  frequency: string;
  timing: MedicineTiming;
  durationDays: number;
  instructions?: string;
}

/** Written by a doctor inside the app. Sample data only. */
export interface Prescription {
  id: ID;
  appointmentId: ID;
  doctorId: ID;
  patientId: ID;
  memberId?: ID;
  patientName: string;
  date: ISODate;
  /** The doctor's own clinical note / provisional diagnosis. */
  diagnosis: string;
  medicines: PrescribedMedicine[];
  advice: string[];
  tests: string[];
  followUpDate?: ISODate;
  notes?: string;
  /** With the server: the booking code of the visit it was written at. */
  code?: string;
}
