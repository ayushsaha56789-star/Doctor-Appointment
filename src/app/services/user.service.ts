import { Injectable, computed, inject } from '@angular/core';
import type { ID, User } from '@models';
import { AuthService, DEMO_PASSWORD } from './auth.service';
import { ApiError, DbService, latency } from './db.service';

/** Admin: accounts, the activity log and platform-wide counts. */
@Injectable({ providedIn: 'root' })
export class UserService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);

  readonly users = computed(() => [...this.db.select('users')()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  readonly activity = computed(() => [...this.db.select('activity')()].sort((a, b) => b.at.localeCompare(a.at)));

  /** Headline numbers for the admin dashboard. */
  readonly stats = computed(() => {
    const appts = this.db.select('appointments')();
    const payments = this.db.select('payments')();
    const doctors = this.db.select('doctors')();
    return {
      patients: this.db.select('patients')().length,
      doctors: doctors.filter((d) => d.status === 'active').length,
      pendingDoctors: doctors.filter((d) => d.status === 'pending').length,
      appointments: appts.length,
      completed: appts.filter((a) => a.status === 'completed').length,
      cancelled: appts.filter((a) => a.status === 'cancelled').length,
      pending: appts.filter((a) => a.status === 'pending').length,
      /** Simulated revenue: successful payments minus refunds. */
      revenue: payments.reduce((sum, p) => sum + (p.status === 'success' ? p.amount : p.status === 'refunded' ? p.amount - (p.refundAmount ?? p.amount) : 0), 0),
      platformFees: payments.filter((p) => p.status === 'success').reduce((sum, p) => sum + p.platformFee, 0),
    };
  });

  byId(id: ID | null | undefined): User | undefined {
    return id ? this.users().find((u) => u.id === id) : undefined;
  }

  async setStatus(id: ID, status: User['status']): Promise<void> {
    await latency();
    if (id === this.auth.user()?.id) {
      throw new ApiError('self', { en: 'You can’t suspend your own account.', hi: 'आप अपना खाता निलंबित नहीं कर सकते।' });
    }
    const u = this.db.patch('users', id, { status });
    if (!u) return;
    if (u.patientId) this.db.patch('patients', u.patientId, { status: status === 'active' ? 'active' : 'inactive' });
    // A suspended doctor must not stay bookable, and reactivating brings back only a doctor the
    // suspension took off: one an admin deactivated stays inactive, and one awaiting
    // verification (pending) stays pending. As on the server.
    if (u.doctorId) {
      const doctor = this.db.find('doctors', u.doctorId);
      if (doctor && status !== 'active' && doctor.status === 'active') this.db.patch('doctors', u.doctorId, { status: 'inactive', activeBeforeSuspension: true });
      if (doctor && status === 'active' && doctor.activeBeforeSuspension) {
        this.db.patch('doctors', u.doctorId, { status: doctor.status === 'inactive' ? 'active' : doctor.status, activeBeforeSuspension: false });
      }
    }
    this.db.log({ actor: this.auth.actor(), action: status === 'active' ? 'user.reactivated' : 'user.suspended', target: u.name, level: status === 'active' ? 'info' : 'warning' });
  }

  /** Demo only: resets to the shared demo password. */
  async resetPassword(id: ID): Promise<string> {
    await latency();
    const u = this.db.patch('users', id, { password: DEMO_PASSWORD });
    if (u) this.db.log({ actor: this.auth.actor(), action: 'user.password-reset', target: u.name, level: 'warning' });
    return DEMO_PASSWORD;
  }

  clearActivity(): void {
    this.db.update('activity', () => []);
    this.db.log({ actor: this.auth.actor(), action: 'activity.cleared' });
  }
}
