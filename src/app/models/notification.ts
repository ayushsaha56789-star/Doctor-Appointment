import { ID, ISODateTime, L10n } from './common';

export type NotificationType =
  | 'appointment'
  | 'request'
  | 'reminder'
  | 'medicine'
  | 'payment'
  | 'prescription'
  | 'record'
  | 'review'
  | 'account'
  | 'system';

/** In-app notification. Nothing is sent by SMS or email in this prototype. */
export interface AppNotification {
  id: ID;
  userId: ID;
  type: NotificationType;
  title: L10n;
  body: L10n;
  createdAt: ISODateTime;
  read: boolean;
  /** App route to open, e.g. "/patient/appointments/a1". */
  link?: string;
  priority: 'normal' | 'high';
}
