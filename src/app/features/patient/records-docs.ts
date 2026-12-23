import { Injectable, inject } from '@angular/core';
import { BackendService } from '@core/api/backend.service';
import { I18nService } from '@core/i18n/i18n.service';
import type { Appointment, Doctor, Hospital, MedicalRecord, Prescription, RecordType, Tone } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { DoctorService } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { ageFrom } from '@shared/utils/dates';
import { formatBytes, formatDate } from '@shared/utils/format';
import './patient-health.i18n';

/** Icon and colour for each record category (model order). */
export const RECORD_TYPES: readonly { id: RecordType; icon: string; tone: Tone }[] = [
  { id: 'prescription', icon: 'pill', tone: 'teal' },
  { id: 'lab-report', icon: 'flask-conical', tone: 'blue' },
  { id: 'imaging', icon: 'scan-line', tone: 'purple' },
  { id: 'discharge-summary', icon: 'clipboard-list', tone: 'amber' },
  { id: 'vaccination', icon: 'syringe', tone: 'green' },
  { id: 'insurance', icon: 'shield-check', tone: 'navy' },
  { id: 'other', icon: 'file-text', tone: 'pink' },
];

export function recordTypeMeta(type: RecordType): { icon: string; tone: Tone } {
  return RECORD_TYPES.find((t) => t.id === type) ?? { icon: 'file-text', tone: 'teal' };
}

/** Everything needed to show, print or download one record. */
export interface RecordContext {
  record: MedicalRecord;
  personName: string;
  personAge?: number;
  personGender?: string;
  appointment?: Appointment;
  rx?: Prescription;
  doctor?: Doctor;
  specialty?: string;
  hospital?: Hospital;
  sharedWith: Doctor[];
}

const esc = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string);

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'record'
  );
}

/** Builds record contexts, generated documents, downloads and printing. */
@Injectable({ providedIn: 'root' })
export class RecordDocs {
  private readonly i18n = inject(I18nService);
  private readonly appointments = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly patients = inject(PatientService);
  private readonly backend = inject(BackendService);

  context(record: MedicalRecord): RecordContext {
    const appointment = this.appointments.byId(record.appointmentId);
    // With the server the visit may not be cached, while its prescription is.
    const rx =
      (appointment ? this.appointments.prescription(appointment.prescriptionId) : undefined) ??
      (record.appointmentId ? this.appointments.prescriptions().find((p) => p.appointmentId === record.appointmentId) : undefined);
    const doctor = this.doctors.byId(appointment?.doctorId ?? rx?.doctorId);
    const hospital = this.doctors.hospital(appointment?.hospitalId ?? doctor?.hospitalId);
    const spec = doctor ? this.doctors.specialization(doctor.specializationId) : undefined;
    const member = record.memberId ? this.patients.member(record.memberId) : undefined;
    const owner = this.patients.byId(record.patientId);
    const dob = member?.dob ?? owner?.dob;
    const gender = member?.gender ?? owner?.gender;
    return {
      record,
      personName: member?.name ?? owner?.name ?? '',
      personAge: dob ? ageFrom(dob) : undefined,
      personGender: gender ? this.i18n.t(`gender.${gender}`) : undefined,
      appointment,
      rx,
      doctor,
      specialty: spec ? this.i18n.l(spec.specialist) : undefined,
      hospital,
      sharedWith: record.sharedWithDoctorIds.map((id) => this.doctors.byId(id)).filter((d): d is Doctor => !!d),
    };
  }

  /** A prescription "record" for a visit that has a prescription but no stored record. */
  prescriptionRecord(a: Appointment): MedicalRecord | undefined {
    const rx = this.appointments.prescription(a.prescriptionId);
    if (!rx) return undefined;
    const doctor = this.doctors.byId(a.doctorId);
    return {
      id: `rx-${a.id}`,
      patientId: a.patientId,
      memberId: a.memberId,
      title: `${this.i18n.t('records.rx.title')} · ${doctor?.name ?? ''}`.trim(),
      type: 'prescription',
      date: rx.date,
      doctorName: doctor?.name,
      facility: this.doctors.hospital(a.hospitalId)?.name,
      tags: [],
      sharedWithDoctorIds: [a.doctorId],
      source: 'generated',
      appointmentId: a.id,
      createdAt: a.updatedAt,
    };
  }

  /** A self-contained HTML document (summary or formatted prescription). */
  document(ctx: RecordContext): string {
    const t = (k: string, p?: Record<string, string | number>) => esc(this.i18n.t(k, p));
    const lang = this.i18n.lang();
    const demo = t(this.backend.isApi() ? 'records.demoTitleApi' : 'records.demoTitle');
    const date = (d: string) => esc(formatDate(d, 'long', lang));
    const r = ctx.record;
    const rx = r.type === 'prescription' ? ctx.rx : undefined;
    const doctorName = ctx.doctor?.name ?? r.doctorName;
    const facility = ctx.hospital?.name ?? r.facility;
    const rows: [string, string][] = [];
    rows.push([t('records.viewer.category'), t(`records.type.${r.type}`)]);
    rows.push([t('records.viewer.date'), date(r.date)]);
    rows.push([t('records.viewer.person'), esc(ctx.personName)]);
    if (doctorName) rows.push([t('records.viewer.doctor'), esc(doctorName)]);
    if (facility) rows.push([t('records.viewer.facility'), esc(facility)]);
    if (r.file) rows.push([t('records.viewer.file'), `${esc(r.file.name)} · ${esc(formatBytes(r.file.size))}`]);
    if (r.tags.length) rows.push([t('records.viewer.tags'), esc(r.tags.join(', '))]);

    let body = '';
    if (rx) {
      const gender = [ctx.personAge != null ? t('records.rx.age', { n: ctx.personAge }) : '', esc(ctx.personGender ?? '')].filter(Boolean).join(' · ');
      body += `
        <header class="rx-head">
          <div>
            <h1>${esc(doctorName ?? '')}</h1>
            <p>${esc([ctx.doctor?.qualifications.join(', '), ctx.specialty].filter(Boolean).join(' · '))}</p>
            ${ctx.doctor ? `<p class="muted">${t('records.rx.reg')} ${esc(ctx.doctor.registrationNo)}</p>` : ''}
          </div>
          <div class="right">
            <strong>${esc(facility ?? '')}</strong>
            ${ctx.hospital ? `<p class="muted">${esc(ctx.hospital.address)}, ${esc(ctx.hospital.city)}</p>` : ''}
          </div>
        </header>
        <section class="patient">
          <div><span class="label">${t('records.rx.patient')}</span><strong>${esc(ctx.personName)}</strong> ${gender ? `<span class="muted">${gender}</span>` : ''}</div>
          <div><span class="label">${t('common.date')}</span><strong>${date(rx.date)}</strong></div>
          ${ctx.appointment ? `<div><span class="label">${t('records.rx.visit')}</span><strong>${esc(ctx.appointment.code)}</strong></div>` : ''}
        </section>
        <h2>${t('records.rx.diagnosis')}</h2>
        <p>${esc(rx.diagnosis)}</p>
        <h2 class="rx-symbol">℞</h2>
        <table>
          <thead><tr><th>${t('records.rx.medicine')}</th><th>${t('records.rx.dosage')}</th><th>${t('records.rx.frequency')}</th><th>${t('records.rx.timing')}</th><th>${t('records.rx.duration')}</th></tr></thead>
          <tbody>
            ${rx.medicines
              .map(
                (m) => `<tr>
                  <td><strong>${esc(m.name)}</strong>${m.instructions ? `<div class="muted small">${esc(m.instructions)}</div>` : ''}</td>
                  <td>${esc(m.dosage)}</td>
                  <td>${esc(m.frequency)}</td>
                  <td>${t(`rem.timing.${m.timing}`)}</td>
                  <td>${m.durationDays > 0 ? t('records.rx.days', { n: m.durationDays }) : t('records.rx.asNeeded')}</td>
                </tr>`,
              )
              .join('')}
          </tbody>
        </table>
        ${rx.advice.length ? `<h2>${t('records.rx.advice')}</h2><ul>${rx.advice.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
        ${rx.tests.length ? `<h2>${t('records.rx.tests')}</h2><ul>${rx.tests.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : ''}
        ${rx.followUpDate ? `<h2>${t('records.rx.followUp')}</h2><p>${date(rx.followUpDate)}</p>` : ''}
        <p class="notice">${t('records.rx.demo')}</p>`;
    } else {
      body += `
        <header class="doc-head">
          <p class="kicker">${t('records.viewer.summary')}</p>
          <h1>${esc(r.title)}</h1>
        </header>
        <table class="details"><tbody>${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join('')}</tbody></table>`;
      if (r.type === 'prescription') body += `<p class="notice">${t('records.rx.missing')}</p>`;
      if (r.values?.length) {
        body += `<h2>${t('records.viewer.values')}</h2>
          <table>
            <thead><tr><th>${t('records.viewer.test')}</th><th>${t('records.viewer.result')}</th><th>${t('records.viewer.range')}</th><th></th></tr></thead>
            <tbody>${r.values
              .map(
                (v) => `<tr><td>${esc(v.label)}</td><td><strong>${esc(v.value)}</strong> ${esc(v.unit ?? '')}</td><td>${esc(v.range ?? '')}</td><td>${
                  v.flag ? `<span class="flag ${esc(v.flag)}">${t(`records.flag.${v.flag}`)}</span>` : ''
                }</td></tr>`,
              )
              .join('')}</tbody>
          </table>`;
      }
      if (r.notes) body += `<h2>${t('records.viewer.notes')}</h2><p>${esc(r.notes)}</p>`;
      if (r.file?.dataUrl && r.file.mime.startsWith('image/')) {
        body += `<figure><img src="${esc(r.file.dataUrl)}" alt="${t('records.viewer.imgAlt', { name: r.file.name })}" /></figure>`;
      } else if (r.file && !r.file.dataUrl) {
        body += `<p class="notice">${t('records.viewer.noPreview')}</p>`;
      }
    }

    return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(r.title)}</title>
<style>
  * { box-sizing: border-box; }
  html { background: #fff; }
  body { margin: 0; padding: 28px 32px; font: 14px/1.55 'Inter', 'Noto Sans Devanagari', 'Segoe UI', system-ui, sans-serif; color: #10233f; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: #0d7d76; margin: 22px 0 6px; }
  p { margin: 0 0 6px; }
  .muted { color: #5b6f8c; }
  .small { font-size: 12px; }
  .brand { display: flex; justify-content: space-between; align-items: center; font-weight: 700; color: #0d7d76; border-bottom: 3px solid #14b8a6; padding-bottom: 10px; margin-bottom: 18px; }
  .brand span { font-weight: 600; font-size: 12px; color: #a15c07; border: 1px dashed #d97706; background: #fff7e6; padding: 2px 8px; border-radius: 999px; }
  .rx-head { display: flex; justify-content: space-between; gap: 24px; flex-wrap: wrap; }
  .rx-head .right { text-align: right; max-width: 50%; }
  @media (max-width: 720px) { .rx-head .right { text-align: left; max-width: none; } }
  .patient { display: flex; gap: 28px; flex-wrap: wrap; background: #f2f7f9; border-radius: 10px; padding: 10px 14px; margin: 16px 0 4px; }
  .label { display: block; font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: #5b6f8c; }
  .rx-symbol { font-size: 26px; text-transform: none; color: #10233f; margin: 18px 0 4px; }
  .kicker { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: #0d7d76; margin: 0; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0 4px; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #dfe7ee; vertical-align: top; }
  thead th { font-size: 11px; text-transform: uppercase; letter-spacing: .05em; color: #5b6f8c; background: #f2f7f9; }
  table.details th { width: 34%; color: #5b6f8c; font-weight: 600; }
  ul { margin: 0; padding-left: 20px; }
  .flag { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #e7f6ee; color: #166c43; }
  .flag.high { background: #fdecec; color: #b42318; }
  .flag.low { background: #fff4e0; color: #a15c07; }
  figure { margin: 18px 0 0; }
  figure img { max-width: 100%; border-radius: 8px; border: 1px solid #dfe7ee; }
  .notice { margin-top: 20px; padding: 10px 12px; border-radius: 8px; background: #fff7e6; border: 1px dashed #d97706; color: #7a4504; font-size: 12.5px; }
  footer { margin-top: 26px; padding-top: 10px; border-top: 1px solid #dfe7ee; font-size: 11.5px; color: #5b6f8c; display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  @media (max-width: 520px) { body { padding: 18px 16px; } .rx-head .right { text-align: left; max-width: none; } th, td { padding: 6px; } }
  @media print { body { padding: 0; } }
</style>
</head>
<body>
  <div class="brand">MediEase <span>${demo}</span></div>
  ${body}
  <footer><span>${t('records.viewer.generatedBy', { date: formatDate(new Date(), 'long', lang) })}</span><span>${demo}</span></footer>
</body>
</html>`;
  }

  /** Downloads the stored file, or a generated HTML document when only details are kept. */
  download(ctx: RecordContext): void {
    const file = ctx.record.file;
    if (file?.dataUrl) {
      this.save(file.dataUrl, file.name);
      return;
    }
    const blob = new Blob([this.document(ctx)], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    this.save(url, `${slugify(ctx.record.title)}.html`);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /** Prints a generated document through a hidden frame (no pop-up). */
  print(ctx: RecordContext): void {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
    frame.onload = () => {
      const win = frame.contentWindow;
      if (!win) return;
      win.focus();
      win.print();
      setTimeout(() => frame.remove(), 1500);
    };
    frame.srcdoc = this.document(ctx);
    document.body.appendChild(frame);
  }

  size(bytes: number): string {
    return formatBytes(bytes);
  }

  private save(href: string, name: string): void {
    const a = document.createElement('a');
    a.href = href;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}
