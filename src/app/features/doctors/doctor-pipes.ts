import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18nService } from '@core/i18n/i18n.service';
import type { ConsultMode, Doctor } from '@models';
import './doctors.i18n';

/** Display name of a language stored in English ("Hindi" → "हिंदी" in Hindi). */
export function langName(i18n: I18nService, name: string): string {
  const key = `doctors.lang.${name}`;
  return i18n.has(key) ? i18n.t(key) : name;
}

/** Display name of a city stored in English. */
export function cityName(i18n: I18nService, city: string | null | undefined): string {
  if (!city) return '';
  const key = `doctors.city.${city}`;
  return i18n.has(key) ? i18n.t(key) : city;
}

/** The mode a booking starts in when the user hasn't picked one. */
export function defaultMode(doctor: Doctor): ConsultMode {
  return doctor.modes.includes('in-person') ? 'in-person' : (doctor.modes[0] ?? 'in-person');
}

/** Lowest fee across the modes the doctor offers. */
export function lowestFee(doctor: Doctor): number {
  const fees = doctor.modes.map((m) => (m === 'video' ? (doctor.videoFee ?? doctor.fee) : doctor.fee));
  return fees.length ? Math.min(...fees) : doctor.fee;
}

/** {{ 'Kannada' | langName }} */
@Pipe({ name: 'langName', pure: false })
export class LangNamePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(value: string | readonly string[] | null | undefined): string {
    if (!value) return '';
    if (typeof value === 'string') return langName(this.i18n, value);
    return value.map((v) => langName(this.i18n, v)).join(', ');
  }
}

/** {{ hospital.city | cityName }} */
@Pipe({ name: 'cityName', pure: false })
export class CityNamePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(value: string | null | undefined): string {
    return cityName(this.i18n, value);
  }
}
