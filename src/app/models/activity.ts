import { ID, ISODateTime, Role } from './common';

export interface ActivityLog {
  id: ID;
  at: ISODateTime;
  actorId: ID;
  actorName: string;
  actorRole: Role | 'system';
  /** Dotted action id, e.g. "appointment.booked", "doctor.approved", "user.suspended". */
  action: string;
  /** What it happened to, e.g. "Appointment ME-7K2Q9". */
  target?: string;
  details?: string;
  level: 'info' | 'warning' | 'critical';
}
