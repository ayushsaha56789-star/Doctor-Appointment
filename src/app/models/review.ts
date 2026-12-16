import { ID, ISODate } from './common';

export type ReviewStatus = 'published' | 'pending' | 'hidden' | 'flagged';

export interface Review {
  id: ID;
  doctorId: ID;
  patientId: ID;
  /** Shortened display name, e.g. "Rohan M." */
  patientName: string;
  appointmentId?: ID;
  rating: 1 | 2 | 3 | 4 | 5;
  title?: string;
  comment: string;
  /** Quick tags, e.g. ["Explains clearly", "On time"]. */
  tags: string[];
  date: ISODate;
  status: ReviewStatus;
  doctorReply?: { text: string; date: ISODate };
  helpfulCount: number;
  /** Linked to a completed appointment. */
  verified: boolean;
}
