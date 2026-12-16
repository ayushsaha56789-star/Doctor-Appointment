import { DayKey, ID, ISODate, ISODateTime, TimeHM } from './common';
import { MedicineTiming } from './prescription';

export type ReminderType = 'checkup' | 'test' | 'vaccination' | 'follow-up' | 'appointment' | 'custom';

/** A one-off or repeating health reminder (shown in-app only). */
export interface Reminder {
  id: ID;
  patientId: ID;
  memberId?: ID;
  type: ReminderType;
  title: string;
  date: ISODate;
  time?: TimeHM;
  notes?: string;
  repeat: 'none' | 'weekly' | 'monthly' | 'yearly';
  done: boolean;
  /** Set for reminders created by a booking (moved or removed with it). */
  appointmentId?: ID;
  createdAt: ISODateTime;
}

export interface DoseLog {
  date: ISODate;
  time: TimeHM;
  status: 'taken' | 'skipped';
  at: ISODateTime;
}

/** Medicine reminder schedule. The app never suggests or changes medicines. */
export interface MedicineSchedule {
  id: ID;
  patientId: ID;
  memberId?: ID;
  /** As written on the prescription. */
  medicine: string;
  dosage: string;
  timing: MedicineTiming;
  times: TimeHM[];
  /** Empty = every day. */
  days: DayKey[];
  startDate: ISODate;
  endDate?: ISODate;
  instructions?: string;
  active: boolean;
  prescriptionId?: ID;
  log: DoseLog[];
  createdAt: ISODateTime;
}
