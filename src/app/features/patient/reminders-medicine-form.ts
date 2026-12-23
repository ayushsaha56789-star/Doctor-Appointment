import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { AbstractControl, FormArray, FormControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ClockService } from '@core/clock.service';
import { showServerErrors } from '@core/api/form-errors';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import { DAY_KEYS } from '@models';
import type { DayKey, MedicineSchedule, MedicineTiming } from '@models';
import { isApiError } from '@services/db.service';
import { PatientService } from '@services/patient.service';
import { ReminderService } from '@services/reminder.service';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import './patient-health.i18n';

export const TIMINGS: readonly MedicineTiming[] = ['before-food', 'after-food', 'with-food', 'bedtime', 'any'];

const DEFAULT_TIMES = ['08:00', '14:00', '21:00', '12:00', '18:00', '06:00'];

/** Fields with a message slot under them, where a server error can show. */
const INLINE_FIELDS = ['medicine', 'dosage', 'startDate'];

let nextId = 0;

/** Add or edit a medicine schedule. Medicines are entered as prescribed; nothing is suggested. */
@Component({
  selector: 'me-reminders-medicine-form',
  imports: [ReactiveFormsModule, TPipe, Icon, Modal, FieldError],
  template: `
    <me-modal
      [(open)]="open"
      [title]="(medicine() ? 'rem.mf.editTitle' : 'rem.mf.addTitle') | t"
      [subtitle]="'rem.inApp' | t"
      [icon]="medicine() ? 'pencil' : 'pill'"
      tone="purple"
      size="md"
      [dismissible]="!busy()"
    >
      <form [id]="formId" class="form-grid" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div class="field span-2">
          <label class="field-label req" [for]="formId + '-name'">{{ 'rem.mf.name' | t }}</label>
          <input
            class="input"
            [id]="formId + '-name'"
            formControlName="medicine"
            maxlength="80"
            [placeholder]="'rem.mf.namePh' | t"
            [attr.aria-describedby]="formId + '-name-err'"
            data-autofocus
          />
          <me-field-error [id]="formId + '-name-err'" [control]="form.controls.medicine" [force]="submitted()" />
        </div>
        <div class="field">
          <label class="field-label req" [for]="formId + '-dose'">{{ 'rem.mf.dosage' | t }}</label>
          <input
            class="input"
            [id]="formId + '-dose'"
            formControlName="dosage"
            maxlength="40"
            [placeholder]="'rem.mf.dosagePh' | t"
            [attr.aria-describedby]="formId + '-dose-err'"
          />
          <me-field-error [id]="formId + '-dose-err'" [control]="form.controls.dosage" [force]="submitted()" />
        </div>
        <div class="field">
          <label class="field-label" [for]="formId + '-timing'">{{ 'rem.mf.timing' | t }}</label>
          <select class="select" [id]="formId + '-timing'" formControlName="timing">
            @for (t of timings; track t) {
              <option [value]="t">{{ 'rem.timing.' + t | t }}</option>
            }
          </select>
        </div>

        <fieldset class="field span-2 plain">
          <legend class="field-label req">{{ 'rem.mf.times' | t }}</legend>
          <div class="times" formArrayName="times">
            @for (c of times.controls; track c; let i = $index) {
              <div class="time-row" animate.enter="anim-scale-in">
                <input
                  class="input"
                  type="time"
                  [formControlName]="i"
                  [attr.aria-label]="'rem.mf.timeN' | t: { n: i + 1 }"
                />
                @if (times.length > 1) {
                  <button type="button" class="icon-btn" (click)="removeTime(i)" [attr.aria-label]="'rem.mf.removeTime' | t: { n: i + 1 }">
                    <me-icon name="x" [size]="16" />
                  </button>
                }
              </div>
            }
            @if (times.length < 6) {
              <button type="button" class="btn btn-ghost btn-sm" (click)="addTime()">
                <me-icon name="plus" [size]="16" /> {{ 'rem.mf.addTime' | t }}
              </button>
            }
          </div>
          @if ((submitted() || times.touched) && times.errors?.['duplicate']) {
            <p class="field-error" role="alert"><me-icon name="circle-alert" [size]="15" /> {{ 'rem.mf.dupTime' | t }}</p>
          }
          @if ((submitted() || times.touched) && times.errors?.['empty']) {
            <p class="field-error" role="alert"><me-icon name="circle-alert" [size]="15" /> {{ 'validation.required' | t }}</p>
          }
        </fieldset>

        <fieldset class="field span-2 plain">
          <legend class="field-label">{{ 'rem.mf.days' | t }}</legend>
          <div class="days" role="group">
            @for (d of dayKeys; track d) {
              <button type="button" class="chip day" [attr.aria-pressed]="days().includes(d)" (click)="toggleDay(d)">
                {{ 'rem.day.' + d | t }}
              </button>
            }
          </div>
          <p class="field-hint">{{ days().length ? '' : ('rem.med.everyDay' | t) + ' · ' }}{{ 'rem.mf.daysHint' | t }}</p>
        </fieldset>

        <div class="field">
          <label class="field-label req" [for]="formId + '-start'">{{ 'rem.mf.start' | t }}</label>
          <input class="input" type="date" [id]="formId + '-start'" formControlName="startDate" [attr.aria-describedby]="formId + '-start-err'" />
          <me-field-error [id]="formId + '-start-err'" [control]="form.controls.startDate" [force]="submitted()" />
        </div>
        <div class="field">
          <label class="field-label opt" [for]="formId + '-end'">{{ 'rem.mf.end' | t }}</label>
          <input
            class="input"
            type="date"
            [id]="formId + '-end'"
            formControlName="endDate"
            [min]="form.controls.startDate.value"
            [attr.aria-describedby]="formId + '-end-hint ' + formId + '-end-err'"
          />
          <p class="field-hint" [id]="formId + '-end-hint'">{{ 'rem.mf.endHint' | t }}</p>
          @if ((submitted() || form.controls.endDate.touched) && form.errors?.['endBefore']) {
            <p class="field-error" [id]="formId + '-end-err'" role="alert"><me-icon name="circle-alert" [size]="15" /> {{ 'rem.mf.endBefore' | t }}</p>
          }
        </div>
        <div class="field">
          <label class="field-label" [for]="formId + '-member'">{{ 'rem.f.member' | t }}</label>
          <select class="select" [id]="formId + '-member'" formControlName="memberId">
            @for (p of people(); track p.memberId ?? 'self') {
              <option [value]="p.memberId ?? ''">{{ p.memberId ? p.name : ('records.selfName' | t: { name: p.name }) }}</option>
            }
          </select>
        </div>
        <div class="field span-2">
          <label class="field-label opt" [for]="formId + '-ins'">{{ 'rem.mf.instructions' | t }}</label>
          <textarea class="textarea" rows="2" [id]="formId + '-ins'" formControlName="instructions" maxlength="200" [placeholder]="'rem.mf.instructionsPh' | t"></textarea>
        </div>
        <p class="span-2 tiny muted disclaimer"><me-icon name="info" [size]="14" /> {{ 'rem.med.disclaimer' | t }}</p>
      </form>

      <button modal-footer type="button" class="btn btn-ghost" [disabled]="busy()" (click)="open.set(false)">{{ 'common.cancel' | t }}</button>
      <button modal-footer type="submit" class="btn btn-primary" [attr.form]="formId" [disabled]="busy()">
        @if (busy()) {
          <span class="spinner" aria-hidden="true"></span>
        } @else {
          <me-icon name="check" [size]="18" />
        }
        {{ 'rem.mf.save' | t }}
      </button>
    </me-modal>
  `,
  styles: `
    .plain {
      border: 0;
      padding: 0;
      margin: 0;
      min-width: 0;
    }
    .times {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    .time-row {
      display: flex;
      align-items: center;
      gap: 0.15rem;
    }
    .time-row .input {
      width: 8.5rem;
    }
    .days {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }
    .day {
      min-width: 3.1rem;
      justify-content: center;
    }
    .field-error {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: 0.35rem 0 0;
    }
    .disclaimer {
      display: flex;
      gap: 0.35rem;
      align-items: flex-start;
      margin: 0;
    }
    .disclaimer me-icon {
      margin-top: 0.1rem;
      flex-shrink: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemindersMedicineForm {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly reminders = inject(ReminderService);
  private readonly patients = inject(PatientService);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);

  readonly medicine = input<MedicineSchedule | null>(null);
  readonly open = model(false);

  protected readonly formId = `med-form-${nextId++}`;
  protected readonly timings = TIMINGS;
  protected readonly dayKeys = DAY_KEYS;
  protected readonly people = this.patients.people;
  protected readonly days = signal<DayKey[]>([]);
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);

  private readonly uniqueTimes = (c: AbstractControl): ValidationErrors | null => {
    const values = (c.value as string[]).filter(Boolean);
    if (!values.length) return { empty: true };
    return new Set(values).size !== values.length ? { duplicate: true } : null;
  };

  private readonly endAfterStart = (g: AbstractControl): ValidationErrors | null => {
    const start = g.get('startDate')?.value as string;
    const end = g.get('endDate')?.value as string;
    return start && end && end < start ? { endBefore: true } : null;
  };

  protected readonly form = this.fb.group(
    {
      medicine: ['', [Validators.required, Validators.maxLength(80)]],
      dosage: ['', [Validators.required, Validators.maxLength(40)]],
      timing: this.fb.control<MedicineTiming>('after-food'),
      times: this.fb.array<FormControl<string>>([], this.uniqueTimes),
      startDate: ['', Validators.required],
      endDate: [''],
      memberId: [''],
      instructions: ['', Validators.maxLength(200)],
    },
    { validators: this.endAfterStart },
  );

  protected get times(): FormArray<FormControl<string>> {
    return this.form.controls.times;
  }

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const m = this.medicine();
      untracked(() => this.reset(m));
    });
  }

  private reset(m: MedicineSchedule | null): void {
    this.submitted.set(false);
    this.busy.set(false);
    this.times.clear();
    for (const t of m?.times ?? ['08:00']) this.times.push(this.fb.control(t, Validators.required));
    this.days.set([...(m?.days ?? [])]);
    this.form.reset({
      medicine: m?.medicine ?? '',
      dosage: m?.dosage ?? '',
      timing: m?.timing ?? 'after-food',
      times: m?.times ?? ['08:00'],
      startDate: m?.startDate ?? this.clock.today(),
      endDate: m?.endDate ?? '',
      memberId: m?.memberId ?? '',
      instructions: m?.instructions ?? '',
    });
  }

  protected addTime(): void {
    const used = new Set(this.times.value);
    const next = DEFAULT_TIMES.find((t) => !used.has(t)) ?? '';
    this.times.push(this.fb.control(next, Validators.required));
  }

  protected removeTime(i: number): void {
    this.times.removeAt(i);
    this.times.markAsTouched();
  }

  protected toggleDay(d: DayKey): void {
    this.days.update((list) => (list.includes(d) ? list.filter((x) => x !== d) : DAY_KEYS.filter((k) => k === d || list.includes(k))));
  }

  protected async save(): Promise<void> {
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid || this.busy()) return;
    const v = this.form.getRawValue();
    const days = this.days().length === 7 ? [] : this.days();
    const input = {
      medicine: v.medicine.trim(),
      dosage: v.dosage.trim(),
      timing: v.timing,
      times: [...v.times].filter(Boolean).sort(),
      days,
      startDate: v.startDate,
      endDate: v.endDate || undefined,
      memberId: v.memberId || undefined,
      instructions: v.instructions.trim() || undefined,
    };
    this.busy.set(true);
    try {
      const m = this.medicine();
      if (m) {
        await this.reminders.updateMedicine(m.id, input);
        this.toast.success(this.i18n.t('rem.toast.medUpdated'), input.medicine);
      } else {
        await this.reminders.addMedicine({ ...input, active: true });
        this.toast.success(this.i18n.t('rem.toast.medAdded'), input.medicine);
      }
      this.open.set(false);
    } catch (err) {
      // A field the server refused shows its reason under it; anything else shows as a message.
      showServerErrors(this.form, err);
      const fields = isApiError(err) ? Object.entries(err.fields) : [];
      const other = fields.find(([f]) => !INLINE_FIELDS.includes(f))?.[1];
      if (fields.length && !other) return;
      this.toast.error(other ?? (isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic')));
    } finally {
      this.busy.set(false);
    }
  }
}
