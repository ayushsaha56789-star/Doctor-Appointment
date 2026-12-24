import { ID, ISODateTime, L10n, Role, Tone } from './common';
import { SpecializationId } from './specialization';

export type TicketCategory = 'booking' | 'payment' | 'account' | 'technical' | 'feedback' | 'other';

export interface SupportTicket {
  id: ID;
  /** e.g. "TKT-1042". */
  reference: string;
  userId?: ID;
  name: string;
  email: string;
  category: TicketCategory;
  subject: string;
  message: string;
  status: 'open' | 'in-progress' | 'resolved';
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type FaqCategory =
  | 'getting-started'
  | 'booking'
  | 'payments'
  | 'consultation'
  | 'records'
  | 'account'
  | 'privacy'
  | 'doctors';

export interface FaqItem {
  id: ID;
  category: FaqCategory;
  q: L10n;
  a: L10n;
  /** The answer with the server, where it differs (where data is kept, the video call). */
  aServer?: L10n;
  /** The answer with the server when it has a relay for video calls, where it differs. */
  aRelay?: L10n;
  /** Omit to show to everyone. */
  roles?: Role[];
}

export interface HealthTip {
  id: ID;
  title: L10n;
  body: L10n;
  icon: string;
  tone: Tone;
  specializationId?: SpecializationId;
}

export interface Testimonial {
  id: ID;
  name: string;
  city: string;
  role: 'patient' | 'doctor';
  text: L10n;
  rating: 1 | 2 | 3 | 4 | 5;
}
