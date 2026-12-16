import { Injectable, computed, inject } from '@angular/core';
import type { AppNotification, ID, L10n, NotificationType } from '@models';
import { uid } from '@shared/utils/ids';
import { AuthService } from './auth.service';
import { DbService } from './db.service';

export interface NotifyInput {
  type: NotificationType;
  title: L10n;
  body: L10n;
  link?: string;
  priority?: 'normal' | 'high';
}

/** In-app notifications only. Nothing is sent by SMS or email in this prototype. */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);

  /** The signed-in user's notifications, newest first. */
  readonly mine = computed<AppNotification[]>(() => {
    const userId = this.auth.user()?.id;
    if (!userId) return [];
    return this.db
      .select('notifications')()
      .filter((n) => n.userId === userId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  });
  readonly unreadCount = computed(() => this.mine().filter((n) => !n.read).length);

  /** Creates a notification for any user (used by the other services). */
  push(userId: ID | undefined | null, input: NotifyInput): void {
    if (!userId) return;
    this.db.insert('notifications', {
      id: uid('n'),
      userId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link,
      priority: input.priority ?? 'normal',
      read: false,
      createdAt: new Date().toISOString(),
    });
  }

  /** Notifies the login that belongs to a patient or doctor record. */
  pushToPatient(patientId: ID, input: NotifyInput): void {
    this.push(this.auth.userIdFor({ patientId }), input);
  }

  pushToDoctor(doctorId: ID, input: NotifyInput): void {
    this.push(this.auth.userIdFor({ doctorId }), input);
  }

  /** Notifies every admin account. */
  pushToAdmins(input: NotifyInput): void {
    for (const u of this.db.snapshot('users')) if (u.role === 'admin') this.push(u.id, input);
  }

  markRead(id: ID, read = true): void {
    this.db.patch('notifications', id, { read });
  }

  markAllRead(): void {
    const userId = this.auth.user()?.id;
    this.db.update('notifications', (items) => items.map((n) => (n.userId === userId && !n.read ? { ...n, read: true } : n)));
  }

  remove(id: ID): void {
    this.db.remove('notifications', id);
  }

  clearAll(): void {
    const userId = this.auth.user()?.id;
    this.db.update('notifications', (items) => items.filter((n) => n.userId !== userId));
  }
}
