import { Injectable, inject } from '@angular/core';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import type { Appointment, Payment, Prescription } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { DoctorService } from '@services/doctor.service';
import { buildIcs, downloadText, prescriptionHtml, printHtml, receiptHtml } from './appt-utils';
import '@features/booking/booking.i18n';
import './appointments.i18n';

/** Shared actions for appointment screens: calendar file, printable receipt and prescription. */
@Injectable({ providedIn: 'root' })
export class ApptActions {
  private readonly i18n = inject(I18nService);
  private readonly doctors = inject(DoctorService);
  private readonly appointments = inject(AppointmentService);
  private readonly toast = inject(ToastService);

  /** Where the visit happens, as one line. */
  location(a: Appointment): string {
    if (a.mode === 'video') return this.i18n.t('appt.detail.videoWhere');
    const h = this.doctors.hospital(a.hospitalId);
    if (!h) return '';
    const addr = h.address.includes(h.area) ? h.address : `${h.address}, ${h.area}`;
    return `${h.name}, ${addr}, ${h.city} ${h.pincode}`;
  }

  addToCalendar(a: Appointment): void {
    const t = (k: string, p?: Record<string, string | number>) => this.i18n.t(k, p);
    const doctor = this.doctors.byId(a.doctorId);
    const modeLabel = t(`mode.${a.mode}`);
    const summary = t('booking.ics.title', { mode: modeLabel, doctor: doctor?.name ?? '' });
    const description = [
      `${t('appt.code')}: ${a.code}`,
      `${t('appt.detail.patient')}: ${a.patientName}`,
      `${t('appt.detail.reason')}: ${a.reason}`,
      a.mode === 'video' ? t('appt.detail.videoNote', { n: POLICIES.videoJoinEarlyMinutes }) : '',
      'MediEase demo prototype',
    ]
      .filter(Boolean)
      .join('\n');
    const ics = buildIcs({ appt: a, summary, description, location: this.location(a) });
    downloadText(`mediease-${a.code}.ics`, ics, 'text/calendar;charset=utf-8');
    this.toast.success(t('appt.calendarDone'), t('appt.calendarHint'));
  }

  printReceipt(p: Payment): void {
    const t = (k: string) => this.i18n.t(k);
    const a = this.appointments.byId(p.appointmentId);
    const doctor = this.doctors.byId(p.doctorId);
    const status = p.status === 'success' ? 'paid' : p.status;
    const body = receiptHtml(
      p,
      a,
      doctor,
      {
        title: t('pay.r.title'),
        issuer: t('pay.r.issuer'),
        booking: t('pay.r.booking'),
        visit: t('pay.r.visit'),
        doctor: t('pay.col.doctor'),
        patient: t('appt.detail.patient'),
        fee: t('pay.r.fee'),
        platform: t('pay.r.platform'),
        discount: t('pay.r.discount'),
        total: t('pay.r.total'),
        paidVia: t('pay.r.paidVia'),
        txn: t('pay.r.txn'),
        paidOn: t('pay.r.paidOn'),
        status: t('common.status'),
        statusText: t(`status.${status}`),
        refund: t('pay.r.refund'),
        refundedOn: t('pay.r.refundedOn'),
        note: t('pay.r.note'),
      },
      this.i18n.lang(),
    );
    printHtml(`${t('pay.r.title')} ${p.txnRef}`, body, this.i18n.lang());
  }

  printPrescription(rx: Prescription): void {
    const t = (k: string, params?: Record<string, string | number>) => this.i18n.t(k, params);
    const doctor = this.doctors.byId(rx.doctorId);
    const hospital = doctor ? this.doctors.hospital(doctor.hospitalId) : undefined;
    const body = prescriptionHtml(
      rx,
      doctor,
      hospital,
      {
        title: t('appt.detail.prescription'),
        doctor: t('pay.col.doctor'),
        patient: t('appt.detail.patient'),
        date: t('common.date'),
        diagnosis: t('appt.detail.diagnosis'),
        medicines: t('appt.detail.medicines'),
        medicine: t('appt.detail.medicine'),
        dosage: t('appt.detail.dosage'),
        frequency: t('appt.detail.frequency'),
        duration: t('appt.detail.duration'),
        timing: (x) => t(`appt.timing.${x}`),
        days: (n) => t('appt.detail.days', { n }),
        advice: t('appt.detail.advice'),
        tests: t('appt.detail.tests'),
        followUp: t('appt.detail.followUp'),
        disclaimer: t('appt.detail.rxDisclaimer'),
      },
      this.i18n.lang(),
    );
    printHtml(`${t('appt.detail.prescription')} ${rx.patientName}`, body, this.i18n.lang());
  }
}
