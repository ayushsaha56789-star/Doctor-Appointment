import { ConsultMode, ID, ISODate, ISODateTime, Role, TimeHM } from './common';

export type AppointmentStatus = 'pending' | 'confirmed' | 'completed' | 'cancelled' | 'rejected' | 'no-show';

export type AppointmentPaymentStatus = 'paid' | 'pending' | 'refunded' | 'pay-later';

export type AppointmentEventType =
  | 'booked'
  | 'confirmed'
  | 'rescheduled'
  | 'cancelled'
  | 'rejected'
  | 'completed'
  | 'no-show'
  | 'payment'
  | 'refund'
  | 'reminder'
  | 'prescription';

export interface AppointmentEvent {
  at: ISODateTime;
  type: AppointmentEventType;
  by: Role | 'system';
  note?: string;
}

export interface Appointment {
  id: ID;
  /** Booking reference shown to people, e.g. "ME-7K2Q9". */
  code: string;
  /** The account holder who booked. */
  patientId: ID;
  /** Set when the visit is for a family member. */
  memberId?: ID;
  /** Name of the person being seen (snapshot). */
  patientName: string;
  doctorId: ID;
  hospitalId: ID;
  date: ISODate;
  time: TimeHM;
  durationMin: number;
  mode: ConsultMode;
  status: AppointmentStatus;
  /** Reason for visit, in the patient's words. */
  reason: string;
  symptoms: string[];
  /** Extra notes from the patient for the doctor. */
  notes?: string;
  /** Records the patient chose to share with the doctor. */
  sharedRecordIds: ID[];
  fee: number;
  platformFee: number;
  discount: number;
  /** Demo coupon code applied at booking, if any. */
  coupon?: string;
  /** fee + platformFee − discount. */
  total: number;
  paymentStatus: AppointmentPaymentStatus;
  paymentId?: ID;
  rescheduleCount: number;
  history: AppointmentEvent[];
  cancelReason?: string;
  cancelledBy?: Role;
  rejectReason?: string;
  /** This visit is a follow-up of another appointment. */
  followUpOf?: ID;
  /** Follow-up date suggested by the doctor after the visit. */
  followUpDate?: ISODate;
  prescriptionId?: ID;
  consultationNoteId?: ID;
  reviewId?: ID;
  /** Simulated reminder preference (nothing is actually sent). */
  reminderMinutesBefore?: number;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}
