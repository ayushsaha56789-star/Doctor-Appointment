import { ChangeDetectionStrategy, Component, effect, inject, input, model, signal, untracked } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ClockService } from '@core/clock.service';
import { showServerErrors } from '@core/api/form-errors';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { Reminder, ReminderType } from '@models';
import { isApiError } from '@services/db.service';
import { PatientService } from '@services/patient.service';
import { ReminderService } from '@services/reminder.service';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import './patient-health.i18n';

export const REMINDER_TYPES: readonly { id: ReminderType; icon: string }[] = [
  { id: 'checkup', icon: 'stethoscope' },
  { id: 'test', icon: 'test-tube' },
  { id: 'vaccination', icon: 'syringe' },
  { id: 'follow-up', icon: 'calendar-clock' },
  { id: 'appointment', icon: 'calendar-check' },
  { id: 'custom', icon: 'bell' },
];

const REPEATS: Reminder['repeat'][] = ['none', 'weekly', 'monthly', 'yearly'];

/** Fields with a message slot under them, where a server error can show. */
const INLINE_FIELDS = ['title', 'date'];

let nextId = 0;

/** Add or edit a health reminder (check-up, test, follow-up …). In-app only. */
@Component({
  selector: 'me-reminders-form',
  imports: [ReactiveFormsModule, TPipe, Icon, Modal, FieldError],
  template: `
    <me-modal
      [(open)]="open"
      [title]="(reminder() ? 'rem.form.editTitle' : 'rem.form.addTitle') | t"
      [subtitle]="'rem.inApp' | t"
      [icon]="reminder() ? 'pencil' : 'alarm-clock'"
      tone="amber"
      size="md"
      [dismissible]="!busy()"
    >
      <form [id]="formId" class="form-grid" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div class="field span-2">
          <label class="field-label req" [for]="formId + '-title'">{{ 'rem.f.title' | t }}</label>
          <input
            class="input"
            [id]="formId + '-title'"
            formControlName="title"
            maxlength="100"
            [placeholder]="'rem.f.titlePh' | t"
            [attr.aria-describedby]="formId + '-title-err'"
            data-autofocus
          />
          <me-field-error [id]="formId + '-title-err'" [control]="form.controls.title" [force]="submitted()" />
        </div>

        <fieldset class="field span-2 types">
          <legend class="field-label">{{ 'rem.f.type' | t }}</legend>
          <div class="chips">
            @for (t of types; track t.id) {
              <label class="chip" [class.is-active]="form.controls.type.value === t.id">
                <input type="radio" class="sr-only" formControlName="type" [value]="t.id" />
                <me-icon [name]="t.icon" [size]="15" /> {{ 'rem.type.' + t.id | t }}
              </label>
            }
          </div>
        </fieldset>

        <div class="field">
          <label class="field-label req" [for]="formId + '-date'">{{ 'common.date' | t }}</label>
          <input
            class="input"
            type="date"
            [id]="formId + '-date'"
            formControlName="date"
            [min]="reminder() ? null : today()"
            [attr.aria-describedby]="formId + '-date-err'"
          />
          <me-field-error [id]="formId + '-date-err'" [control]="form.controls.date" [force]="submitted()" />
        </div>
        <div class="field">
          <label class="field-label opt" [for]="formId + '-time'">{{ 'common.time' | t }}</label>
          <input class="input" type="time" [id]="formId + '-time'" formControlName="time" />
        </div>
        <div class="field">
          <label class="field-label" [for]="formId + '-member'">{{ 'rem.f.member' | t }}</label>
          <select class="select" [id]="formId + '-member'" formControlName="memberId">
            @for (p of people(); track p.memberId ?? 'self') {
              <option [value]="p.memberId ?? ''">{{ p.memberId ? p.name : ('records.selfName' | t: { name: p.name }) }}</option>
            }
          </select>
        </div>
        <div class="field">
          <label class="field-label" [for]="formId + '-repeat'">{{ 'rem.f.repeat' | t }}</label>
          <select class="select" [id]="formId + '-repeat'" formControlName="repeat" [attr.aria-describedby]="formId + '-repeat-hint'">
            @for (r of repeats; track r) {
              <option [value]="r">{{ 'rem.repeat.' + r | t }}</option>
            }
          </select>
        </div>
        @if (form.controls.repeat.value !== 'none') {
          <p class="field-hint span-2 hint" [id]="formId + '-repeat-hint'" animate.enter="anim-fade-in">
            <me-icon name="repeat" [size]="14" /> {{ 'rem.f.repeatHint' | t }}
          </p>
        }
        <div class="field span-2">
          <label class="field-label opt" [for]="formId + '-notes'">{{ 'rem.f.notes' | t }}</label>
          <textarea class="textarea" rows="2" [id]="formId + '-notes'" formControlName="notes" maxlength="300" [placeholder]="'rem.f.notesPh' | t"></textarea>
        </div>
      </form>

      <button modal-footer type="button" class="btn btn-ghost" [disabled]="busy()" (click)="open.set(false)">{{ 'common.cancel' | t }}</button>
      <button modal-footer type="submit" class="btn btn-primary" [attr.form]="formId" [disabled]="busy()">
        @if (busy()) {
          <span class="spinner" aria-hidden="true"></span>
        } @else {
          <me-icon name="check" [size]="18" />
        }
        {{ 'rem.f.save' | t }}
      </button>
    </me-modal>
  `,
  styles: `
    .types {
      border: 0;
      padding: 0;
      margin: 0;
      min-width: 0;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
    }
    .chip {
      cursor: pointer;
    }
    .chip:focus-within {
      box-shadow: var(--focus-ring);
    }
    .hint {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: -0.4rem 0 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemindersForm {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly reminders = inject(ReminderService);
  private readonly patients = inject(PatientService);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);

  readonly reminder = input<Reminder | null>(null);
  readonly open = model(false);

  protected readonly formId = `rem-form-${nextId++}`;
  protected readonly types = REMINDER_TYPES.filter((t) => t.id !== 'appointment');
  protected readonly repeats = REPEATS;
  protected readonly people = this.patients.people;
  protected readonly today = this.clock.today;
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);

  /** New reminders start today or later; existing ones may keep their date. */
  private readonly notPast = (c: AbstractControl): ValidationErrors | null =>
    !this.reminder() && c.value && c.value < this.clock.today() ? { pastDate: true } : null;

  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(100)]],
    type: this.fb.control<ReminderType>('checkup'),
    date: ['', [Validators.required, this.notPast]],
    time: [''],
    memberId: [''],
    repeat: this.fb.control<Reminder['repeat']>('none'),
    notes: ['', Validators.maxLength(300)],
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const r = this.reminder();
      untracked(() => {
        this.submitted.set(false);
        this.busy.set(false);
        this.form.reset({
          title: r?.title ?? '',
          type: r?.type ?? 'checkup',
          date: r?.date ?? this.clock.today(),
          time: r?.time ?? '',
          memberId: r?.memberId ?? '',
          repeat: r?.repeat ?? 'none',
          notes: r?.notes ?? '',
        });
      });
    });
  }

  protected async save(): Promise<void> {
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid || this.busy()) return;
    const v = this.form.getRawValue();
    const input = {
      title: v.title.trim(),
      type: v.type,
      date: v.date,
      time: v.time || undefined,
      memberId: v.memberId || undefined,
      repeat: v.repeat,
      notes: v.notes.trim() || undefined,
    };
    this.busy.set(true);
    try {
      const r = this.reminder();
      if (r) {
        await this.reminders.update(r.id, input);
        this.toast.success(this.i18n.t('rem.toast.updated'), input.title);
      } else {
        await this.reminders.add(input);
        this.toast.success(this.i18n.t('rem.toast.added'), input.title);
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
