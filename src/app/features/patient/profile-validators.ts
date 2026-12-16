import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';
import type { BloodGroup, Relation } from '@models';
import { toISODate } from '@shared/utils/dates';

export const BLOOD_GROUPS: readonly BloodGroup[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
export const RELATIONS: readonly Relation[] = ['spouse', 'child', 'parent', 'sibling', 'grandparent', 'other'];

/** Digits of an Indian mobile number without the +91 / 0 prefix. */
export function phoneDigits(value: string): string {
  let d = value.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}

/** Optional 10-digit mobile number (demo numbers like "+91 00000 12345" pass). */
export const phoneValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = String(c.value ?? '').trim();
  if (!v) return null;
  if (/[^\d\s+()-]/.test(v)) return { phone: true };
  return phoneDigits(v).length === 10 ? null : { phone: true };
};

/** A date of birth: not in the future and not absurdly old. */
export function dobValidator(errorOld: () => string): ValidatorFn {
  return (c: AbstractControl): ValidationErrors | null => {
    const v = String(c.value ?? '');
    if (!v) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { invalid: true };
    if (v > toISODate(new Date())) return { futureDate: true };
    if (Number(v.slice(0, 4)) < new Date().getFullYear() - 120) return { tooOld: { message: errorOld() } };
    return null;
  };
}

/** Normalises a valid number to "+91 XXXXX XXXXX"; anything else is kept as typed. */
export function formatPhone(value: string): string {
  const v = value.trim();
  if (!v) return '';
  const d = phoneDigits(v);
  return d.length === 10 ? `+91 ${d.slice(0, 5)} ${d.slice(5)}` : v;
}

/** Body-mass index from cm and kg (one decimal), or null when either is missing. */
export function bmiOf(heightCm: number | null | undefined, weightKg: number | null | undefined): number | null {
  if (!heightCm || !weightKg || heightCm < 50 || weightKg < 2) return null;
  const m = heightCm / 100;
  return Math.round((weightKg / (m * m)) * 10) / 10;
}

export type BmiBand = 'under' | 'normal' | 'over' | 'obese';
export function bmiBand(bmi: number): BmiBand {
  return bmi < 18.5 ? 'under' : bmi < 25 ? 'normal' : bmi < 30 ? 'over' : 'obese';
}

/**
 * Group rule: when any of `all` has a value, every key in `required` must too.
 * Error: { incomplete: { message } }.
 */
export function completeOrEmpty(required: readonly string[], all: readonly string[], message: () => string): ValidatorFn {
  return (g: AbstractControl): ValidationErrors | null => {
    const has = (k: string) => String(g.get(k)?.value ?? '').trim().length > 0;
    if (!all.some(has)) return null;
    return required.every(has) ? null : { incomplete: { message: message() } };
  };
}

/** At least 8 characters with a letter and a number (matches `validation.password`). */
export const passwordValidator: ValidatorFn = (c: AbstractControl): ValidationErrors | null => {
  const v = String(c.value ?? '');
  if (!v) return null;
  return v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v) ? null : { password: true };
};

/** The control must equal its sibling `key` (for "confirm password"). */
export function matchesSibling(key: string): ValidatorFn {
  return (c: AbstractControl): ValidationErrors | null => {
    const other = c.parent?.get(key)?.value;
    return c.value && other !== undefined && c.value !== other ? { passwordMismatch: true } : null;
  };
}

/** The control must differ from its sibling `key` (new password vs current). */
export function differsFromSibling(key: string, message: () => string): ValidatorFn {
  return (c: AbstractControl): ValidationErrors | null => {
    const other = c.parent?.get(key)?.value;
    return c.value && c.value === other ? { same: { message: message() } } : null;
  };
}

export type Strength = 'weak' | 'fair' | 'strong';
/** 0–4 score for a password meter. */
export function passwordScore(v: string): number {
  if (!v) return 0;
  let s = 0;
  if (v.length >= 8) s++;
  if (v.length >= 12) s++;
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s++;
  if (/\d/.test(v) && /[^A-Za-z0-9]/.test(v)) s++;
  return Math.max(1, s);
}
export function strengthOf(score: number): Strength {
  return score <= 1 ? 'weak' : score <= 2 ? 'fair' : 'strong';
}
