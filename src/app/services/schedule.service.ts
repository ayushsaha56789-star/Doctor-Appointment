import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import { BackendService } from '@core/api/backend.service';
import type { Doctor, ID, ISODate, WeeklySchedule } from '@models';
import { AuthService } from './auth.service';
import { ApiError, DbService, isApiError } from './db.service';
import { DoctorService } from './doctor.service';

/** Consecutive days off, with the requested or confirmed bookings still on them. */
export interface LeaveRunView {
  from: ISODate;
  to: ISODate;
  days: number;
  held: number;
}

/** The hours and booking settings the availability page saves, all replaced at once. */
export interface ScheduleDraft {
  schedule: WeeklySchedule;
  slotMinutes: Doctor['slotMinutes'];
  blockedDates: ISODate[];
  instantBooking: boolean;
  acceptingNewPatients: boolean;
}

interface ScheduleView extends ScheduleDraft {
  leave: LeaveRunView[];
  version: number;
}

const SIGNED_OUT = { en: 'Please log in again.', hi: 'कृपया फिर से लॉग इन करें।' };

/**
 * The signed-in doctor's weekly hours, slot length, days off and booking settings with the
 * server (?api=1). Without the server the availability page saves them on the doctor record.
 */
@Injectable({ providedIn: 'root' })
export class ScheduleService {
  private readonly db = inject(DbService);
  private readonly api = inject(ApiClient);
  private readonly backend = inject(BackendService);
  private readonly auth = inject(AuthService);
  private readonly doctors = inject(DoctorService);

  private readonly doctorId = computed(() => this.auth.user()?.doctorId);
  /** What was last read or saved: the version to send back, and the saved days off with their bookings. */
  private readonly saved = signal<{ doctorId: ID; leave: LeaveRunView[]; version: number } | null>(null);

  /** True once the signed-in doctor's schedule has been read (always, without the server). */
  readonly read = computed(() => !this.backend.isApi() || (!!this.doctorId() && this.saved()?.doctorId === this.doctorId()));

  /** With the server: the saved days off as runs, with the bookings still on them; null until read. */
  readonly leave = computed(() => {
    const s = this.saved();
    return s && s.doctorId === this.doctorId() ? s.leave : null;
  });

  /** With the server: reads the signed-in doctor's schedule onto their cached record. */
  async load(): Promise<void> {
    const doctorId = this.doctorId();
    if (!this.backend.isApi() || !doctorId) return;
    const view = await this.api.get<ScheduleView>('/api/doctor/schedule');
    if (this.doctorId() === doctorId) this.keep(doctorId, view);
  }

  /** With the server: replaces the hours and settings, refusing a save over a newer one (another tab). */
  async save(draft: ScheduleDraft): Promise<void> {
    const doctorId = this.doctorId();
    if (!doctorId) throw new ApiError('signed-out', SIGNED_OUT);
    const s = this.saved();
    const body = { ...draft, version: s?.doctorId === doctorId ? s.version : undefined };
    try {
      this.keep(doctorId, await this.api.put<ScheduleView>('/api/doctor/schedule', body));
      // New hours or days off change the free slots: pages showing them read them again.
      this.doctors.forgetTimes(doctorId);
    } catch (err) {
      // Saved elsewhere in the meantime: the next save is based on the schedule as it is now.
      if (isApiError(err) && err.code === 'conflict') await this.load().catch(() => undefined);
      throw err;
    }
  }

  private keep(doctorId: ID, view: ScheduleView): void {
    this.db.patch('doctors', doctorId, {
      schedule: view.schedule,
      slotMinutes: view.slotMinutes,
      blockedDates: view.blockedDates,
      instantBooking: view.instantBooking,
      acceptingNewPatients: view.acceptingNewPatients,
    });
    this.saved.set({ doctorId, leave: view.leave, version: view.version });
  }
}
