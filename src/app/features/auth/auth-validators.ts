import type { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import type { Role } from '@models';

/** At least 8 characters with a letter and a number (matches `validation.password`). */
export const strongPassword: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = String(c.value ?? '');
  if (!v) return null;
  return v.length >= 8 && /[a-z]/i.test(v) && /\d/.test(v) ? null : { password: true };
};

/** The control must equal its sibling `otherName` (e.g. confirm password). */
export function matchOther(otherName: string): ValidatorFn {
  return (c: AbstractControl): ValidationErrors | null => {
    const other = c.parent?.get(otherName);
    if (!other || !c.value) return null;
    return c.value === other.value ? null : { passwordMismatch: true };
  };
}

/** Ten digits, spaces and dashes ignored. */
export const mobileNumber: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const digits = String(c.value ?? '').replace(/[\s-]/g, '');
  if (!digits) return null;
  return /^\d{10}$/.test(digits) ? null : { phone: true };
};

/** Formats ten digits as "+91 XXXXX XXXXX". */
export function formatMobile(value: string): string {
  const d = value.replace(/\D/g, '').slice(-10);
  return `+91 ${d.slice(0, 5)} ${d.slice(5)}`;
}

function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** Max value for `<input type="date">` today. */
export const TODAY_ISO = todayIso;

/** A YYYY-MM-DD date that is not after today (and not before 1900). */
export const pastDate: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = String(c.value ?? '');
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < '1900-01-01') return { invalid: true };
  return v > todayIso() ? { futureDate: true } : null;
};

export interface PasswordCheck {
  length: boolean;
  letter: boolean;
  number: boolean;
  extra: boolean;
}

export function passwordChecks(pw: string): PasswordCheck {
  return {
    length: pw.length >= 8,
    letter: /[a-z]/i.test(pw),
    number: /\d/.test(pw),
    extra: /[A-Z]/.test(pw) && /[a-z]/.test(pw) ? true : /[^a-z0-9]/i.test(pw),
  };
}

/** 0 (empty / too short) to 4 (strong). */
export function passwordStrength(pw: string): 0 | 1 | 2 | 3 | 4 {
  if (!pw) return 0;
  const c = passwordChecks(pw);
  if (!c.length) return pw.length >= 4 ? 1 : 0;
  let score = 1;
  if (c.letter && c.number) score++;
  if (c.extra) score++;
  if (pw.length >= 12 && c.letter && c.number) score++;
  return Math.min(score, 4) as 1 | 2 | 3 | 4;
}

/** Public pages that have an equivalent inside the patient area. */
const PATIENT_MIRRORS = ['/doctors', '/specializations', '/hospitals', '/help'];

/**
 * Where to go after signing in: `url` when it is an in-app path inside the
 * user's own area or a shared route, otherwise `fallback`. Rejects absolute
 * and protocol-relative URLs so the query param can't redirect off-site.
 */
export function safeReturnUrl(url: string | null | undefined, role: Role, fallback: string): string {
  if (!url || !url.startsWith('/') || url.startsWith('//') || url.includes('\\')) return fallback;
  const path = url.split(/[?#]/)[0];
  const within = (prefix: string) => path === prefix || path.startsWith(prefix + '/');
  if (within(`/${role}`) || within('/consultation')) return url;
  if (role === 'patient' && PATIENT_MIRRORS.some(within)) return `/patient${url}`;
  return fallback;
}
