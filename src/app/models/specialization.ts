import { L10n, Tone } from './common';

export const SPECIALIZATION_IDS = [
  'general-physician',
  'cardiology',
  'dermatology',
  'pediatrics',
  'orthopedics',
  'gynecology',
  'neurology',
  'ent',
  'ophthalmology',
  'psychiatry',
  'dentistry',
  'gastroenterology',
] as const;

/** Built-in specializations; admins can add more, so stored ids are plain strings. */
export type SpecializationId = (typeof SPECIALIZATION_IDS)[number] | (string & {});

export interface Specialization {
  id: SpecializationId;
  /** Field name, e.g. "Cardiology". */
  name: L10n;
  /** The specialist, e.g. "Cardiologist". */
  specialist: L10n;
  description: L10n;
  /** Icon name from the shared icon registry. */
  icon: string;
  tone: Tone;
  /** Common reasons people visit (shown as chips; not a diagnosis tool). */
  commonConcerns: L10n[];
  active: boolean;
}
