import type { Appointment, Doctor, Hospital, Lang, Payment, Prescription } from '@models';
import { combine } from '@shared/utils/dates';
import { formatDate, formatDateTime, formatINR, formatTime12 } from '@shared/utils/format';

/** Which list tab an appointment belongs to. */
export type ApptTab = 'upcoming' | 'past' | 'cancelled';

/** i18n key for a relation (self, spouse, child…). */
export function relationKey(relation: string | undefined): string {
  return `appt.rel.${relation ?? 'self'}`;
}

/** Days / hours / minutes until something, as i18n key + params ("2 d 3 h", "45 min"). */
export function countdownParts(minutes: number): { key: string; params: Record<string, number> } {
  const m = Math.max(0, Math.ceil(minutes));
  if (m >= 3 * 24 * 60) return { key: 'appt.dur.d', params: { d: Math.round(m / 1440) } };
  if (m >= 24 * 60) return { key: 'appt.dur.dh', params: { d: Math.floor(m / 1440), h: Math.floor((m % 1440) / 60) } };
  if (m >= 60) return { key: 'appt.dur.hm', params: { h: Math.floor(m / 60), m: m % 60 } };
  return { key: 'appt.dur.m', params: { m: Math.max(1, m) } };
}

/** "Wed, 18 Dec · 10:30 AM" in the chosen language. */
export function whenText(a: Pick<Appointment, 'date' | 'time'>, lang: Lang): string {
  return `${formatDate(a.date, 'medium', lang)} · ${formatTime12(a.time, lang)}`;
}

// ---- Calendar (.ics) -----------------------------------------------------------

function icsDate(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

function icsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

/** Folds long lines at 74 octets-ish as RFC 5545 asks (characters are close enough here). */
function fold(line: string): string {
  if (line.length <= 74) return line;
  const parts: string[] = [];
  for (let i = 0; i < line.length; i += 73) parts.push((i ? ' ' : '') + line.slice(i, i + 73));
  return parts.join('\r\n');
}

export interface IcsInput {
  appt: Appointment;
  summary: string;
  description: string;
  location: string;
}

/** Builds a single-event calendar file with an alarm matching the in-app reminder. */
export function buildIcs({ appt, summary, description, location }: IcsInput): string {
  const start = combine(appt.date, appt.time);
  const end = new Date(start.getTime() + appt.durationMin * 60_000);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//MediEase//Demo prototype//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${appt.id}@mediease.demo`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(summary)}`,
    `DESCRIPTION:${icsText(description)}`,
    `LOCATION:${icsText(location)}`,
    'STATUS:' + (appt.status === 'confirmed' ? 'CONFIRMED' : 'TENTATIVE'),
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `DESCRIPTION:${icsText(summary)}`,
    `TRIGGER:-PT${appt.reminderMinutesBefore ?? 60}M`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  return lines.map(fold).join('\r\n') + '\r\n';
}

/** Saves text as a file through a temporary object URL. */
export function downloadText(filename: string, text: string, mime: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---- Printing --------------------------------------------------------------------

export function esc(value: string | number | null | undefined): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PRINT_CSS = `
  * { box-sizing: border-box; }
  body { font: 14px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #102a33; margin: 32px; }
  .head { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f766e; padding-bottom: 12px; margin-bottom: 18px; }
  .brand { font-weight: 800; font-size: 20px; color: #0f766e; }
  .muted { color: #5b6b73; font-size: 12px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  h2 { font-size: 14px; margin: 20px 0 8px; text-transform: uppercase; letter-spacing: .04em; color: #0f766e; }
  table { width: 100%; border-collapse: collapse; }
  td, th { padding: 7px 8px; border-bottom: 1px solid #dde5e8; text-align: left; vertical-align: top; }
  th { background: #f1f6f7; font-size: 12px; }
  td.num, th.num { text-align: right; white-space: nowrap; }
  tr.total td { font-weight: 800; border-top: 2px solid #102a33; border-bottom: 0; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px 24px; }
  .grid div span { display: block; color: #5b6b73; font-size: 12px; }
  .sim { margin-top: 22px; padding: 10px 12px; border: 1px dashed #b45309; background: #fff7ed; color: #7c2d12; border-radius: 8px; font-size: 12px; }
  ul { margin: 4px 0; padding-left: 20px; }
`;

/** Prints a standalone document through a hidden iframe, so the app chrome never shows up. */
export function printHtml(title: string, body: string, lang: Lang): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(frame);
  const doc = frame.contentDocument;
  const win = frame.contentWindow;
  if (!doc || !win) {
    frame.remove();
    return;
  }
  doc.open();
  doc.write(`<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PRINT_CSS}</style></head><body>${body}</body></html>`);
  doc.close();
  const cleanup = () => setTimeout(() => frame.remove(), 500);
  win.addEventListener('afterprint', cleanup, { once: true });
  setTimeout(() => {
    win.focus();
    win.print();
    // Some browsers never fire afterprint for iframes.
    setTimeout(() => frame.isConnected && frame.remove(), 60_000);
  }, 50);
}

/** Translated labels a printable receipt needs (so this helper stays free of services). */
export interface ReceiptLabels {
  title: string;
  issuer: string;
  booking: string;
  visit: string;
  doctor: string;
  patient: string;
  fee: string;
  platform: string;
  discount: string;
  total: string;
  paidVia: string;
  txn: string;
  paidOn: string;
  status: string;
  statusText: string;
  refund: string;
  refundedOn: string;
  note: string;
}

export function receiptHtml(p: Payment, a: Appointment | undefined, doctor: Doctor | undefined, L: ReceiptLabels, lang: Lang): string {
  const money = (n: number) => esc(formatINR(n, lang));
  const refund = p.refundAmount
    ? `<tr><td>${esc(L.refund)}${p.refundedAt ? ` · ${esc(formatDateTime(p.refundedAt, lang))}` : ''}</td><td class="num">− ${money(p.refundAmount)}</td></tr>`
    : '';
  return `
    <div class="head">
      <div><div class="brand">MediEase</div><div class="muted">${esc(L.issuer)}</div></div>
      <div style="text-align:right"><h1>${esc(L.title)}</h1><div class="muted">${esc(p.txnRef)}</div></div>
    </div>
    <div class="grid">
      <div><span>${esc(L.booking)}</span>${esc(a?.code ?? '—')}</div>
      <div><span>${esc(L.paidOn)}</span>${esc(formatDateTime(p.createdAt, lang))}</div>
      <div><span>${esc(L.doctor)}</span>${esc(doctor?.name ?? '—')}</div>
      <div><span>${esc(L.patient)}</span>${esc(a?.patientName ?? '—')}</div>
      <div><span>${esc(L.visit)}</span>${a ? esc(whenText(a, lang)) : '—'}</div>
      <div><span>${esc(L.status)}</span>${esc(L.statusText)}</div>
      <div><span>${esc(L.paidVia)}</span>${esc(p.methodLabel)}</div>
      <div><span>${esc(L.txn)}</span>${esc(p.txnRef)}</div>
    </div>
    <h2>${esc(L.total)}</h2>
    <table>
      <tr><td>${esc(L.fee)}</td><td class="num">${money(p.fee)}</td></tr>
      <tr><td>${esc(L.platform)}</td><td class="num">${money(p.platformFee)}</td></tr>
      ${p.discount ? `<tr><td>${esc(L.discount)}</td><td class="num">− ${money(p.discount)}</td></tr>` : ''}
      <tr class="total"><td>${esc(L.total)}</td><td class="num">${money(p.amount)}</td></tr>
      ${refund}
    </table>
    <div class="sim">${esc(L.note)}</div>`;
}

export interface RxLabels {
  title: string;
  doctor: string;
  patient: string;
  date: string;
  diagnosis: string;
  medicines: string;
  medicine: string;
  dosage: string;
  frequency: string;
  duration: string;
  timing: (t: string) => string;
  days: (n: number) => string;
  advice: string;
  tests: string;
  followUp: string;
  disclaimer: string;
}

export function prescriptionHtml(rx: Prescription, doctor: Doctor | undefined, hospital: Hospital | undefined, L: RxLabels, lang: Lang): string {
  const meds = rx.medicines
    .map(
      (m) =>
        `<tr><td><strong>${esc(m.name)}</strong>${m.instructions ? `<div class="muted">${esc(m.instructions)}</div>` : ''}</td><td>${esc(m.dosage)}</td><td>${esc(m.frequency)} · ${esc(L.timing(m.timing))}</td><td class="num">${esc(L.days(m.durationDays))}</td></tr>`,
    )
    .join('');
  const list = (items: string[]) => (items.length ? `<ul>${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : '<p class="muted">—</p>');
  return `
    <div class="head">
      <div><div class="brand">MediEase</div><div class="muted">${esc(hospital ? `${hospital.name}, ${hospital.area}, ${hospital.city}` : '')}</div></div>
      <div style="text-align:right"><h1>${esc(L.title)}</h1><div class="muted">${esc(formatDate(rx.date, 'long', lang))}</div></div>
    </div>
    <div class="grid">
      <div><span>${esc(L.doctor)}</span>${esc(doctor?.name ?? '—')}${doctor ? `<div class="muted">${esc(doctor.qualifications.join(', '))}</div>` : ''}</div>
      <div><span>${esc(L.patient)}</span>${esc(rx.patientName)}</div>
    </div>
    <h2>${esc(L.diagnosis)}</h2>
    <p>${esc(rx.diagnosis)}</p>
    <h2>${esc(L.medicines)}</h2>
    <table>
      <tr><th>${esc(L.medicine)}</th><th>${esc(L.dosage)}</th><th>${esc(L.frequency)}</th><th class="num">${esc(L.duration)}</th></tr>
      ${meds}
    </table>
    <h2>${esc(L.advice)}</h2>${list(rx.advice)}
    <h2>${esc(L.tests)}</h2>${list(rx.tests)}
    ${rx.followUpDate ? `<h2>${esc(L.followUp)}</h2><p>${esc(formatDate(rx.followUpDate, 'long', lang))}</p>` : ''}
    <div class="sim">${esc(L.disclaimer)}</div>`;
}
