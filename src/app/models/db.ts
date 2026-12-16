import { ActivityLog } from './activity';
import { Appointment } from './appointment';
import { ConsultationNote } from './consultation';
import { Doctor } from './doctor';
import { Hospital } from './hospital';
import { AppNotification } from './notification';
import { FamilyMember, Patient } from './patient';
import { Payment } from './payment';
import { Prescription } from './prescription';
import { MedicalRecord } from './record';
import { MedicineSchedule, Reminder } from './reminder';
import { Review } from './review';
import { Specialization } from './specialization';
import { SupportTicket } from './support';
import { User } from './user';

/** Everything the mock database persists to localStorage. */
export interface DbCollections {
  users: User[];
  patients: Patient[];
  family: FamilyMember[];
  doctors: Doctor[];
  specializations: Specialization[];
  hospitals: Hospital[];
  appointments: Appointment[];
  prescriptions: Prescription[];
  consultationNotes: ConsultationNote[];
  records: MedicalRecord[];
  reviews: Review[];
  notifications: AppNotification[];
  reminders: Reminder[];
  medicines: MedicineSchedule[];
  payments: Payment[];
  activity: ActivityLog[];
  tickets: SupportTicket[];
}

export type CollectionName = keyof DbCollections;
