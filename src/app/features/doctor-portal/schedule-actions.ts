import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ConfirmService } from '@core/confirm.service';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastAction, ToastService } from '@core/toast.service';
import { Appointment, ID } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { isApiError } from '@services/db.service';
import { formatDate, formatTime12 } from '@shared/utils/format';
import './portal-schedule.i18n';

/**
 * Doctor-side appointment actions (accept, reject, complete, no-show, cancel),
 * shared by the dashboard, calendar and requests pages. Every write goes through
 * AppointmentService, so the patient side sees the change at once.
 */
@Injectable({ providedIn: 'root' })
export class ScheduleActions {
  private readonly appts = inject(AppointmentService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);

  /** Appointments with a write in flight. */
  readonly busy = signal<ReadonlySet<ID>>(new Set());

  isBusy(id: ID): boolean {
    return this.busy().has(id);
  }

  // ---- Rules -------------------------------------------------------------------

  /** A confirmed visit can be closed once it is about to start or has started. */
  canComplete(a: Appointment): boolean {
    return a.status === 'confirmed' && this.appts.minutesUntil(a) <= 15;
  }

  canNoShow(a: Appointment): boolean {
    return a.status === 'confirmed' && this.appts.minutesUntil(a) < 0;
  }

  /** Pending requests are rejected instead of cancelled. */
  canCancel(a: Appointment): boolean {
    return a.status === 'confirmed' && this.appts.canCancel(a);
  }

  canConsult(a: Appointment): boolean {
    return a.status === 'confirmed' || a.status === 'completed';
  }

  canJoin(a: Appointment): boolean {
    return this.appts.canJoin(a);
  }

  /** "16 Dec 2026, 10:30 AM" in the current language. */
  when(a: Appointment): string {
    const lang = this.i18n.lang();
    return `${formatDate(a.date, 'medium', lang)}, ${formatTime12(a.time, lang)}`;
  }

  // ---- Writes ------------------------------------------------------------------

  async accept(a: Appointment): Promise<boolean> {
    const t = this.i18n;
    return this.run(a.id, () => this.appts.accept(a.id), t.t('drs.accepted'), t.t('drs.acceptedMsg', { name: a.patientName, when: this.when(a) }));
  }

  async reject(a: Appointment): Promise<boolean> {
    const t = this.i18n;
    const reason = await this.confirm.prompt({
      title: t.t('drs.rejectTitle'),
      message: `${t.t('drs.rejectMsg', { name: a.patientName, when: this.when(a) })} ${t.t('drs.inAppOnly')}`,
      label: t.t('drs.reasonLabel'),
      placeholder: t.t('drs.reasonPh'),
      choices: ['drs.r.time', 'drs.r.specialist', 'drs.r.inPerson', 'drs.r.leave', 'drs.r.rebook'].map((k) => t.t(k)),
      required: true,
      confirmText: t.t('drs.rejectConfirm'),
      cancelText: t.t('common.cancel'),
      tone: 'danger',
      icon: 'circle-x',
    });
    if (reason === null || !reason.trim()) return false;
    return this.run(a.id, () => this.appts.reject(a.id, reason.trim()), t.t('drs.rejected'), t.t('drs.rejectedMsg'));
  }

  async complete(a: Appointment): Promise<boolean> {
    const t = this.i18n;
    const open: ToastAction = { label: t.t('drs.consult'), run: () => void this.router.navigate(['/doctor/consult', a.id]) };
    return this.run(a.id, () => this.appts.complete(a.id), t.t('drs.completed'), t.t('drs.completedMsg'), open);
  }

  async noShow(a: Appointment): Promise<boolean> {
    const t = this.i18n;
    const ok = await this.confirm.confirm({
      title: t.t('drs.noShowTitle'),
      message: `${t.t('drs.noShowMsg', { name: a.patientName, when: this.when(a) })} ${t.t('drs.inAppOnly')}`,
      confirmText: t.t('drs.noShow'),
      cancelText: t.t('common.cancel'),
      tone: 'danger',
      icon: 'user-x',
    });
    if (!ok) return false;
    return this.run(a.id, () => this.appts.markNoShow(a.id), t.t('drs.noShowDone'));
  }

  async cancel(a: Appointment): Promise<boolean> {
    const t = this.i18n;
    const reason = await this.confirm.prompt({
      title: t.t('drs.cancelTitle'),
      message: `${t.t('drs.cancelMsg', { name: a.patientName, when: this.when(a) })} ${t.t('drs.inAppOnly')}`,
      label: t.t('drs.reasonLabel'),
      placeholder: t.t('drs.reasonPh'),
      choices: ['drs.r.emergency', 'drs.r.leave', 'drs.r.rebook'].map((k) => t.t(k)),
      required: true,
      confirmText: t.t('drs.cancel'),
      cancelText: t.t('drs.keep'),
      tone: 'danger',
      icon: 'ban',
    });
    if (reason === null || !reason.trim()) return false;
    return this.run(a.id, () => this.appts.cancel(a.id, reason.trim(), 'doctor'), t.t('drs.cancelled'), t.t('drs.cancelledMsg'));
  }

  private async run(id: ID, op: () => Promise<unknown>, title: string, message?: string, action?: ToastAction): Promise<boolean> {
    if (this.isBusy(id)) return false;
    this.mark(id, true);
    try {
      await op();
      this.toast.success(title, message, action);
      return true;
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
      return false;
    } finally {
      this.mark(id, false);
    }
  }

  private mark(id: ID, on: boolean): void {
    this.busy.update((set) => {
      const next = new Set(set);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }
}
