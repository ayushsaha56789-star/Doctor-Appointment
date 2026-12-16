import { inject } from '@angular/core';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { ISODate } from '@models';
import { AuthService } from '@services/auth.service';
import { DbService } from '@services/db.service';
import { addDays, parseISODate, toISODate } from '@shared/utils/dates';
import './admin.i18n';

export type CsvCell = string | number | boolean | null | undefined;

/** RFC 4180 CSV. Text that could run as a spreadsheet formula is prefixed with an apostrophe. */
export function toCsv(rows: readonly (readonly CsvCell[])[]): string {
  const cell = (v: CsvCell): string => {
    if (v == null) return '';
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
    let s = v;
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

/** Saves a CSV through a Blob download (UTF-8 with BOM so Excel reads Hindi correctly). */
export function downloadCsv(filename: string, rows: readonly (readonly CsvCell[])[]): void {
  const blob = new Blob(['﻿' + toCsv(rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/**
 * Export helper for admin pages (call in an injection context): downloads the CSV,
 * shows a toast and writes a `report.exported` entry to the activity log.
 * `rows` excludes the header row.
 */
export function injectCsvExport(): (name: string, header: readonly string[], rows: readonly (readonly CsvCell[])[], what: string) => void {
  const toast = inject(ToastService);
  const i18n = inject(I18nService);
  const db = inject(DbService);
  const auth = inject(AuthService);
  return (name, header, rows, what) => {
    if (!rows.length) {
      toast.info(i18n.t('adm.nothingToExport'), i18n.t('adm.nothingToExportMsg'));
      return;
    }
    const file = `mediease-${name}-${toISODate(new Date())}.csv`;
    downloadCsv(file, [header, ...rows]);
    db.log({ actor: auth.actor(), action: 'report.exported', target: what, details: `CSV · ${rows.length} rows` });
    toast.success(i18n.t('adm.exported'), i18n.t('adm.exportedMsg', { n: rows.length, file }));
  };
}

/** Human label for an activity action id such as "doctor.approved". */
export function actionLabel(i18n: I18nService, action: string): string {
  const key = `adm.action.${action}`;
  if (i18n.has(key)) return i18n.t(key);
  const [area, verb] = action.split('.');
  const words = (s = '') => s.replace(/[-_]/g, ' ');
  const text = verb ? `${words(area)} · ${words(verb)}` : words(area);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Monday of the week containing `iso` (local dates). */
export function weekStart(iso: ISODate): ISODate {
  const d = parseISODate(iso);
  const shift = (d.getDay() + 6) % 7;
  return addDays(iso, -shift);
}

/** The last `count` week starts, oldest first, ending with the current week. */
export function recentWeeks(today: ISODate, count: number): ISODate[] {
  const current = weekStart(today);
  return Array.from({ length: count }, (_, i) => addDays(current, -7 * (count - 1 - i)));
}

/** `count` consecutive dates ending today, oldest first. */
export function recentDays(today: ISODate, count: number): ISODate[] {
  return Array.from({ length: count }, (_, i) => addDays(today, -(count - 1 - i)));
}

/** Local date of an ISO timestamp. */
export function localDate(at: string): ISODate {
  return at.length <= 10 ? at : toISODate(new Date(at));
}

/** Lower-case haystack match: every word of `q` must appear. */
export function matches(q: string, ...fields: (string | null | undefined)[]): boolean {
  const query = q.trim().toLowerCase();
  if (!query) return true;
  const hay = fields.filter(Boolean).join(' ').toLowerCase();
  return query.split(/\s+/).every((w) => hay.includes(w));
}
