import { AbstractControl, FormControl, FormGroup, NonNullableFormBuilder, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import type { MedicineTiming, PrescribedMedicine } from '@models';
import { daysBetween } from '@shared/utils/dates';

/** Plain-text suggestions for the medicine name field. The doctor always decides. */
export const COMMON_MEDICINES = [
  'Paracetamol 500 mg',
  'Paracetamol 650 mg',
  'Ibuprofen 400 mg',
  'Cetirizine 10 mg',
  'Levocetirizine 5 mg',
  'Montelukast 10 mg',
  'Azithromycin 500 mg',
  'Amoxicillin 500 mg',
  'Pantoprazole 40 mg',
  'Omeprazole 20 mg',
  'Domperidone 10 mg',
  'Ondansetron 4 mg',
  'ORS sachet',
  'Salbutamol inhaler 100 mcg',
  'Metformin 500 mg',
  'Amlodipine 5 mg',
  'Telmisartan 40 mg',
  'Vitamin D3 60,000 IU',
  'Calcium + Vitamin D3',
  'Multivitamin',
  'Cough syrup (dextromethorphan)',
];

export const DOSAGE_HINTS = ['1 tablet', '½ tablet', '2 tablets', '1 capsule', '5 ml', '10 ml', '2 puffs', '1 sachet', '1 drop'];
export const FREQUENCY_HINTS = ['1-0-1', '1-0-0', '0-0-1', '1-1-1', '0-1-0', '1-1-1-1', 'As needed', 'Once a week'];
export const TIMINGS: MedicineTiming[] = ['after-food', 'before-food', 'with-food', 'bedtime', 'any'];
/** Advice chips: i18n keys under drc.adv.* */
export const ADVICE_KEYS = ['fluids', 'rest', 'diet', 'steam', 'worse', 'complete'];

export type MedRow = FormGroup<{
  name: FormControl<string>;
  dosage: FormControl<string>;
  frequency: FormControl<string>;
  durationDays: FormControl<number | null>;
  timing: FormControl<MedicineTiming>;
  instructions: FormControl<string>;
}>;

export function medRow(fb: NonNullableFormBuilder, m?: Partial<PrescribedMedicine>): MedRow {
  return fb.group({
    name: fb.control(m?.name ?? '', [Validators.required, Validators.maxLength(120)]),
    dosage: fb.control(m?.dosage ?? '', [Validators.required, Validators.maxLength(60)]),
    frequency: fb.control(m?.frequency ?? '', [Validators.required, Validators.maxLength(40)]),
    durationDays: new FormControl<number | null>(m?.durationDays ?? null, [Validators.required, Validators.min(1), Validators.max(365)]),
    timing: fb.control<MedicineTiming>(m?.timing ?? 'after-food'),
    instructions: fb.control(m?.instructions ?? '', [Validators.maxLength(200)]),
  });
}

export function isBlankRow(row: MedRow): boolean {
  const v = row.getRawValue();
  return !v.name.trim() && !v.dosage.trim() && !v.frequency.trim() && v.durationDays == null && !v.instructions.trim();
}

/** A follow-up date must be after `today` and within a year. */
export function followUpValidator(today: () => string): ValidatorFn {
  return (c: AbstractControl): ValidationErrors | null => {
    const v = c.value as string;
    if (!v) return null;
    const d = daysBetween(today(), v);
    if (Number.isNaN(d) || d < 1) return { followUpPast: true };
    if (d > 365) return { followUpFar: true };
    return null;
  };
}

/** One entry per non-empty line. */
export function lines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.replace(/^[-•*]\s*/, '').trim())
    .filter(Boolean);
}

export function rowsToMedicines(rows: MedRow[]): PrescribedMedicine[] {
  return rows.map((r) => {
    const v = r.getRawValue();
    return {
      name: v.name.trim(),
      dosage: v.dosage.trim(),
      frequency: v.frequency.trim(),
      durationDays: Number(v.durationDays) || 0,
      timing: v.timing,
      instructions: v.instructions.trim() || undefined,
    };
  });
}
