import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, model, output, signal, untracked, viewChild } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { BackendService } from '@core/api/backend.service';
import { showServerErrors } from '@core/api/form-errors';
import { ClockService } from '@core/clock.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { MedicalRecord, RecordFile, RecordType } from '@models';
import { isApiError } from '@services/db.service';
import { PatientService } from '@services/patient.service';
import { ACCEPTED_TYPES, MAX_PREVIEW_BYTES, MAX_UPLOAD_BYTES, RecordService } from '@services/record.service';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { formatBytes } from '@shared/utils/format';
import { RECORD_TYPES } from './records-docs';
import './patient-health.i18n';

/** The server checks each tag on its own (`tags[2]`); the form has one field for them all. */
const SERVER_FIELDS: Record<string, string> = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`tags[${i}]`, 'tags']));

/** Best guess of the category from a file name. */
function guessType(name: string): RecordType | null {
  const n = name.toLowerCase();
  if (/(^|[^a-z])(rx|prescription|presc)/.test(n)) return 'prescription';
  if (/x-?ray|scan|mri|(^|[^a-z])ct([^a-z]|$)|ultra|usg|echo|ecg|imaging/.test(n)) return 'imaging';
  if (/discharge/.test(n)) return 'discharge-summary';
  if (/vaccin|immuni|dose/.test(n)) return 'vaccination';
  if (/insur|policy|claim|cashless/.test(n)) return 'insurance';
  if (/lab|report|blood|cbc|test|lipid|thyroid|sugar|hba1c|urine|profile/.test(n)) return 'lab-report';
  return null;
}

function titleFromFile(name: string): string {
  const base = name.replace(/\.[a-z0-9]+$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return base ? base.charAt(0).toUpperCase() + base.slice(1) : '';
}

let nextId = 0;

/** Upload a new record, or edit one you uploaded. Files stay in this browser only. */
@Component({
  selector: 'me-records-upload',
  imports: [ReactiveFormsModule, TPipe, Icon, Modal, FieldError],
  template: `
    <me-modal
      [(open)]="open"
      [title]="(record() ? 'records.up.editTitle' : 'records.up.title') | t"
      [subtitle]="'records.up.subtitle' | t"
      [icon]="record() ? 'pencil' : 'upload'"
      size="lg"
      [dismissible]="!busy()"
    >
      <form [id]="formId" class="stack upload" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div
          class="drop"
          [class.over]="dragging()"
          [class.has-file]="!!file()"
          [class.invalid]="!!fileError()"
          (dragenter)="onDragOver($event)"
          (dragover)="onDragOver($event)"
          (dragleave)="onDragLeave($event)"
          (drop)="onDrop($event)"
        >
          @if (reading()) {
            <span class="spinner" aria-hidden="true"></span>
            <p class="strong" role="status">{{ 'records.up.reading' | t }}</p>
          } @else if (file(); as f) {
            <div class="file-row" animate.enter="anim-scale-in">
              <span class="icon-tile" [class]="f.mime.startsWith('image/') ? 'purple' : 'blue'">
                <me-icon [name]="f.mime.startsWith('image/') ? 'image' : 'file-text'" [size]="22" />
              </span>
              @if (f.dataUrl && f.mime.startsWith('image/')) {
                <img class="thumb" [src]="f.dataUrl" alt="" />
              }
              <div class="file-meta">
                <strong class="truncate">{{ f.name }}</strong>
                <span class="tiny muted">{{ size(f.size) }}</span>
                @if (onServer() && f.stored !== false) {
                  <span class="tiny ok"><me-icon name="circle-check" [size]="14" /> {{ 'records.up.serverKept' | t }}</span>
                } @else if (f.dataUrl) {
                  <span class="tiny ok"><me-icon name="circle-check" [size]="14" /> {{ 'records.up.previewKept' | t }}</span>
                } @else if (onServer()) {
                  <span class="tiny warn"><me-icon name="info" [size]="14" /> {{ 'records.detailsOnly' | t }}</span>
                } @else {
                  <span class="tiny warn"><me-icon name="info" [size]="14" /> {{ 'records.up.detailsKept' | t: { size: previewLimit } }}</span>
                }
              </div>
              <div class="file-actions">
                <button type="button" class="btn btn-ghost btn-sm" (click)="picker.click()">
                  <me-icon name="refresh-cw" [size]="16" /> {{ 'records.up.replace' | t }}
                </button>
                @if (!record()) {
                  <button type="button" class="icon-btn" (click)="clearFile()" [attr.aria-label]="'records.up.removeFile' | t">
                    <me-icon name="x" [size]="18" />
                  </button>
                }
              </div>
            </div>
          } @else {
            <span class="icon-tile lg drop-icon" [class.anim-float]="!dragging()"><me-icon name="upload" [size]="26" /></span>
            <p class="strong">{{ (dragging() ? 'records.up.dropActive' : 'records.up.drop') | t }}</p>
            <button type="button" class="btn btn-secondary btn-sm" (click)="picker.click()">
              <me-icon name="paperclip" [size]="16" /> {{ 'records.up.browse' | t }}
            </button>
          }
          <p class="tiny muted limits">{{ (onServer() ? 'records.up.limitsApi' : 'records.up.limits') | t: { max: uploadLimit, preview: previewLimit } }}</p>
          <input
            #picker
            type="file"
            class="sr-only"
            tabindex="-1"
            [accept]="accept"
            [attr.aria-label]="'records.up.browse' | t"
            (change)="onPick($event)"
          />
        </div>
        @if (fileError(); as err) {
          <p class="field-error file-err" role="alert" animate.enter="anim-shake">
            <me-icon name="circle-alert" [size]="15" /> {{ err }}
          </p>
        }
        @if (storageError(); as message) {
          <div class="alert danger" role="alert">
            <me-icon name="database" />
            <div>
              <strong>{{ 'records.up.storageFull' | t }}</strong>
              <p class="small">{{ message }}</p>
            </div>
          </div>
        }

        <div class="form-grid">
          <div class="field span-2">
            <label class="field-label req" [for]="formId + '-title'">{{ 'records.f.title' | t }}</label>
            <input
              class="input"
              [id]="formId + '-title'"
              formControlName="title"
              maxlength="120"
              [placeholder]="'records.f.titlePh' | t"
              [attr.aria-describedby]="formId + '-title-err'"
              data-autofocus
            />
            <me-field-error [id]="formId + '-title-err'" [control]="form.controls.title" [force]="submitted()" />
          </div>
          <div class="field">
            <label class="field-label" [for]="formId + '-type'">{{ 'records.f.category' | t }}</label>
            <select class="select" [id]="formId + '-type'" formControlName="type">
              @for (c of types; track c.id) {
                <option [value]="c.id">{{ 'records.type.' + c.id | t }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label class="field-label" [for]="formId + '-member'">{{ 'records.f.member' | t }}</label>
            <select class="select" [id]="formId + '-member'" formControlName="memberId">
              @for (p of people(); track p.memberId ?? 'self') {
                <option [value]="p.memberId ?? ''">{{ p.memberId ? p.name : ('records.selfName' | t: { name: p.name }) }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label class="field-label req" [for]="formId + '-date'">{{ 'records.f.date' | t }}</label>
            <input
              class="input"
              type="date"
              [id]="formId + '-date'"
              formControlName="date"
              [max]="today()"
              [attr.aria-describedby]="formId + '-date-err'"
            />
            <me-field-error [id]="formId + '-date-err'" [control]="form.controls.date" [force]="submitted()" />
          </div>
          <div class="field">
            <label class="field-label opt" [for]="formId + '-doctor'">{{ 'records.f.doctor' | t }}</label>
            <input class="input" [id]="formId + '-doctor'" formControlName="doctorName" maxlength="80" [placeholder]="'records.f.doctorPh' | t" />
          </div>
          <div class="field span-2">
            <label class="field-label opt" [for]="formId + '-facility'">{{ 'records.f.facility' | t }}</label>
            <input class="input" [id]="formId + '-facility'" formControlName="facility" maxlength="100" [placeholder]="'records.f.facilityPh' | t" />
          </div>
          <div class="field span-2">
            <label class="field-label opt" [for]="formId + '-tags'">{{ 'records.f.tags' | t }}</label>
            <input class="input" [id]="formId + '-tags'" formControlName="tags" maxlength="160" [attr.aria-describedby]="formId + '-tags-hint'" />
            <p class="field-hint" [id]="formId + '-tags-hint'">{{ 'records.f.tagsHint' | t }}</p>
          </div>
          <div class="field span-2">
            <label class="field-label opt" [for]="formId + '-notes'">{{ 'records.f.notes' | t }}</label>
            <textarea
              class="textarea"
              rows="3"
              [id]="formId + '-notes'"
              formControlName="notes"
              maxlength="500"
              [placeholder]="'records.f.notesPh' | t"
            ></textarea>
          </div>
        </div>
        <p class="tiny muted demo"><me-icon name="triangle-alert" [size]="14" /> {{ (onServer() ? 'records.demoBodyApi' : 'records.demoBody') | t }}</p>
      </form>

      <button modal-footer type="button" class="btn btn-ghost" [disabled]="busy()" (click)="open.set(false)">{{ 'common.cancel' | t }}</button>
      <button modal-footer type="submit" class="btn btn-primary" [attr.form]="formId" [disabled]="busy() || reading()">
        @if (busy()) {
          <span class="spinner" aria-hidden="true"></span> {{ 'records.up.saving' | t }}
        } @else {
          <me-icon name="check" [size]="18" /> {{ 'records.up.save' | t }}
        }
      </button>
    </me-modal>
  `,
  styles: `
    .upload {
      --gap: 1rem;
    }
    .drop {
      position: relative;
      display: grid;
      justify-items: center;
      gap: 0.6rem;
      padding: 1.5rem 1rem 1.1rem;
      border: 2px dashed var(--border-strong);
      border-radius: var(--radius-lg);
      background: var(--surface-2);
      text-align: center;
      transition:
        border-color var(--dur-2) var(--ease-out),
        background var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-out);
    }
    .drop p {
      margin: 0;
    }
    .drop.over {
      border-color: var(--primary);
      background: var(--primary-soft);
      transform: scale(1.01);
    }
    .drop.has-file {
      border-style: solid;
      justify-items: stretch;
      text-align: left;
      padding: 0.9rem 1rem;
    }
    .drop.invalid {
      border-color: var(--danger);
    }
    .drop-icon {
      border-radius: 50%;
    }
    .limits {
      max-width: 34rem;
    }
    .has-file .limits {
      text-align: left;
    }
    .file-row {
      display: flex;
      align-items: center;
      gap: 0.85rem;
      min-width: 0;
    }
    .thumb {
      width: 3rem;
      height: 3rem;
      object-fit: cover;
      border-radius: var(--radius-sm);
      border: 1px solid var(--border);
    }
    .file-meta {
      display: grid;
      gap: 0.1rem;
      min-width: 0;
      flex: 1;
    }
    .file-meta span {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
    }
    .ok {
      color: var(--success);
    }
    .warn {
      color: var(--warning);
    }
    .file-actions {
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }
    .file-err {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: -0.4rem 0 0;
    }
    .demo {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: 0;
    }
    @media (max-width: 479.98px) {
      .file-row {
        flex-wrap: wrap;
      }
      .thumb {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordsUpload {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly records = inject(RecordService);
  private readonly patients = inject(PatientService);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);

  /** Record to edit; null to upload a new one. */
  readonly record = input<MedicalRecord | null>(null);
  readonly open = model(false);
  readonly saved = output<MedicalRecord>();

  private readonly picker = viewChild<ElementRef<HTMLInputElement>>('picker');

  protected readonly formId = `rec-up-${nextId++}`;
  protected readonly types = RECORD_TYPES;
  protected readonly accept = ACCEPTED_TYPES.join(',');
  protected readonly uploadLimit = formatBytes(MAX_UPLOAD_BYTES);
  protected readonly previewLimit = formatBytes(MAX_PREVIEW_BYTES);
  protected readonly onServer = inject(BackendService).isApi;
  protected readonly today = this.clock.today;
  protected readonly people = this.patients.people;

  protected readonly file = signal<RecordFile | null>(null);
  protected readonly fileError = signal('');
  /** Why the file could not be kept: no room left in this browser or (with the server) on the account. */
  protected readonly storageError = signal('');
  protected readonly reading = signal(false);
  protected readonly dragging = signal(false);
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  private fileChanged = false;

  private readonly notFuture = (c: AbstractControl): ValidationErrors | null =>
    c.value && c.value > this.clock.today() ? { futureDate: true } : null;

  protected readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(120)]],
    type: this.fb.control<RecordType>('lab-report'),
    memberId: [''],
    date: ['', [Validators.required, this.notFuture]],
    doctorName: [''],
    facility: [''],
    tags: [''],
    notes: ['', Validators.maxLength(500)],
  });

  private readonly isOpen = computed(() => this.open());

  constructor() {
    effect(() => {
      if (!this.isOpen()) return;
      const r = this.record();
      untracked(() => this.reset(r));
    });
  }

  protected size(bytes: number): string {
    return formatBytes(bytes);
  }

  private reset(r: MedicalRecord | null): void {
    this.submitted.set(false);
    this.fileError.set('');
    this.storageError.set('');
    this.dragging.set(false);
    this.busy.set(false);
    this.fileChanged = false;
    this.file.set(r?.file ?? null);
    this.form.reset({
      title: r?.title ?? '',
      type: r?.type ?? 'lab-report',
      memberId: r?.memberId ?? '',
      date: r?.date ?? this.clock.today(),
      doctorName: r?.doctorName ?? '',
      facility: r?.facility ?? '',
      tags: r?.tags.join(', ') ?? '',
      notes: r?.notes ?? '',
    });
    const input = this.picker()?.nativeElement;
    if (input) input.value = '';
  }

  protected onDragOver(e: DragEvent): void {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    this.dragging.set(true);
  }

  protected onDragLeave(e: DragEvent): void {
    const to = e.relatedTarget as Node | null;
    if (to && (e.currentTarget as HTMLElement).contains(to)) return;
    this.dragging.set(false);
  }

  protected onDrop(e: DragEvent): void {
    e.preventDefault();
    this.dragging.set(false);
    const f = e.dataTransfer?.files?.[0];
    if (f) void this.take(f);
  }

  protected onPick(e: Event): void {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (f) void this.take(f);
    input.value = '';
  }

  protected clearFile(): void {
    this.file.set(null);
    this.fileChanged = true;
  }

  private async take(f: File): Promise<void> {
    this.fileError.set('');
    this.storageError.set('');
    this.reading.set(true);
    try {
      const read = await this.records.readFile(f);
      this.file.set(read);
      this.fileChanged = true;
      const title = this.form.controls.title;
      if (!title.value.trim()) title.setValue(titleFromFile(f.name));
      const type = this.form.controls.type;
      const guess = guessType(f.name);
      if (guess && !this.record() && type.pristine) type.setValue(guess);
    } catch (err) {
      this.fileError.set(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('validation.fileType'));
    } finally {
      this.reading.set(false);
    }
  }

  protected async save(): Promise<void> {
    this.submitted.set(true);
    this.form.markAllAsTouched();
    const r = this.record();
    if (!r && !this.file()) this.fileError.set(this.i18n.t('records.up.fileRequired'));
    if (this.form.invalid || (!r && !this.file()) || this.busy()) return;

    const v = this.form.getRawValue();
    const tags = [...new Set(v.tags.split(',').map((t) => t.trim()).filter(Boolean))].slice(0, 8);
    const input = {
      title: v.title.trim(),
      type: v.type,
      memberId: v.memberId || undefined,
      date: v.date,
      doctorName: v.doctorName.trim() || undefined,
      facility: v.facility.trim() || undefined,
      tags,
      notes: v.notes.trim() || undefined,
    };
    this.busy.set(true);
    this.storageError.set('');
    try {
      if (r) {
        await this.records.update(r.id, this.fileChanged ? { ...input, file: this.file() ?? undefined } : input);
        this.toast.success(this.i18n.t('records.toast.updated'));
        this.saved.emit(this.records.byId(r.id) ?? r);
      } else {
        const created = await this.records.add({ ...input, file: this.file() ?? undefined });
        this.toast.success(this.i18n.t('records.toast.added'), this.i18n.t('records.toast.addedBody', { title: created.title }));
        this.saved.emit(created);
      }
      this.open.set(false);
    } catch (err) {
      if (isApiError(err) && err.code === 'storage-full') {
        this.storageError.set(this.onServer() ? this.i18n.l(err.text) : this.i18n.t('error.storageFull'));
        this.toast.error(this.i18n.t('records.up.storageFull'), this.i18n.l(err.text));
      } else if (isApiError(err) && (err.code === 'too-large' || err.code === 'bad-type')) {
        this.fileError.set(this.i18n.l(err.text));
      } else {
        showServerErrors(this.form, err, SERVER_FIELDS);
        this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
      }
    } finally {
      this.busy.set(false);
    }
  }
}
