import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { type AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, type ValidationErrors, type ValidatorFn, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { isApiError } from '@core/api/api-error';
import { BackendService } from '@core/api/backend.service';
import { ConfirmService } from '@core/confirm.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { L10n, Specialization, SpecializationId, Tone } from '@models';
import { type AdminSpecialization, type AdminSpecializationInput, AdminService } from '@services/admin.service';
import { DoctorService } from '@services/doctor.service';
import { EmptyState } from '@shared/ui/empty-state';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { PageHeader, type Crumb } from '@shared/ui/page-header';
import { SearchInput } from '@shared/ui/search-input';
import { Segmented, type SegmentOption } from '@shared/ui/segmented';
import { Skeleton } from '@shared/ui/skeleton';
import { StatusBadge } from '@shared/ui/status-badge';
import { AdminLoadFailed } from './admin-load-failed';
import { serverList } from './admin-server';
import { matches } from './admin-utils';
import './admin.i18n';
import './admin-specializations.i18n';

/** Registered medical icons an admin may pick for a specialization. */
const MEDICAL_ICONS = [
  'stethoscope',
  'heart-pulse',
  'scan-face',
  'baby',
  'bone',
  'venus',
  'brain',
  'ear',
  'eye',
  'heart-handshake',
  'tooth',
  'salad',
  'activity',
  'ambulance',
  'bandage',
  'bed',
  'briefcase-medical',
  'cross',
  'dna',
  'droplet',
  'droplets',
  'flask-conical',
  'footprints',
  'glasses',
  'hand-heart',
  'heart',
  'hospital',
  'microscope',
  'pill',
  'scale',
  'scan-line',
  'syringe',
  'test-tube',
  'thermometer',
  'smile',
  'person-standing',
  'accessibility',
] as const;

const TONES: readonly Tone[] = ['teal', 'green', 'blue', 'amber', 'red', 'purple', 'pink', 'navy'];

type Show = 'all' | 'active' | 'hidden';

/** A card on the page: a specialization and how many doctors it has. */
interface SpecRow {
  id: SpecializationId;
  name: L10n;
  specialist: L10n;
  description: L10n;
  icon: string;
  tone: Tone;
  active: boolean;
  activeDoctors: number;
  /** Every doctor, pending and inactive included. */
  doctors: number;
  /** With the server: the version an edit sends back. */
  version?: number;
}

/** What the editor holds. */
interface SpecForm {
  nameEn: string;
  nameHi: string;
  specialistEn: string;
  specialistHi: string;
  descEn: string;
  descHi: string;
  icon: string;
  tone: Tone;
  active: boolean;
}

function fromServer(s: AdminSpecialization): SpecRow {
  const { id, name, specialist, description, icon, tone, active, activeDoctors, doctors, version } = s;
  return { id, name, specialist, description, icon, tone, active, activeDoctors, doctors, version };
}

function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'specialization'
  );
}

/** Required, and more than spaces: the server refuses a blank text, so it is caught before sending. */
const filled: ValidatorFn = (c: AbstractControl): ValidationErrors | null =>
  typeof c.value === 'string' && c.value.trim() ? null : { required: true };

/** The server's field error for an English name another specialization already has. */
const TAKEN_NAME = 'Another specialization already has this name.';

@Component({
  selector: 'me-admin-specializations-page',
  imports: [ReactiveFormsModule, RouterLink, TPipe, L10nPipe, AdminLoadFailed, PageHeader, Icon, SearchInput, Segmented, Skeleton, StatusBadge, EmptyState, Modal, FieldError],
  template: `
    <div class="container">
      <me-page-header
        [title]="'adm.specs.title' | t"
        [description]="'adm.specs.desc' | t"
        [eyebrow]="'adm.eyebrow' | t"
        icon="stethoscope"
        tone="teal"
        [crumbs]="crumbs()"
      >
        <button type="button" class="btn btn-primary" (click)="openEditor(null)">
          <me-icon name="plus" />{{ 'adm.specs.add' | t }}
        </button>
      </me-page-header>

      @if (list.failed() && !list.value()) {
        <me-admin-load-failed (retry)="list.reload()" />
      } @else if (waiting()) {
        <me-skeleton variant="card" [count]="6" />
      } @else {
        <div class="toolbar">
          <div class="search">
            <me-search-input [(value)]="query" [label]="'adm.specs.searchLabel' | t" [placeholder]="'adm.specs.searchPh' | t" />
          </div>
          <me-segmented size="sm" [label]="'adm.specs.show' | t" [options]="showOptions()" [value]="show()" (valueChange)="setShow($event)" />
        </div>
        <p class="result-line" aria-live="polite">
          {{ visible().length === 1 ? ('adm.resultOne' | t) : ('adm.resultCount' | t: { n: visible().length }) }}
        </p>

        @if (visible().length) {
          <ul class="spec-grid" role="list" [attr.aria-busy]="list.loading()">
            @for (s of visible(); track s.id; let i = $index) {
              <li class="card spec" [class.is-hidden]="!s.active" animate.enter="anim-fade-up" [style.--i]="i">
                <div class="spec-top">
                  <span class="icon-tile" [class]="s.tone"><me-icon [name]="s.icon" [size]="24" /></span>
                  <me-status-badge [status]="s.active ? 'active' : 'hidden'" />
                </div>
                <h2 class="spec-name">{{ s.name | l10n }}</h2>
                <p class="spec-who">{{ s.specialist | l10n }}</p>
                <p class="spec-desc">{{ s.description | l10n }}</p>
                <div class="spec-counts">
                  <p class="strong">
                    <me-icon name="user-check" [size]="16" />
                    {{ s.activeDoctors === 1 ? ('adm.specs.activeDoctorOne' | t) : ('adm.specs.activeDoctors' | t: { n: s.activeDoctors }) }}
                  </p>
                  <p class="muted tiny">
                    {{ s.doctors > s.activeDoctors ? ('adm.specs.totalDoctors' | t: { n: s.doctors }) : ('adm.specs.noOthers' | t) }}
                  </p>
                </div>
                <div class="spec-foot">
                  <button type="button" class="btn btn-secondary btn-sm" (click)="openEditor(s)" [attr.aria-label]="'adm.specs.editAria' | t: { name: (s.name | l10n) }">
                    <me-icon name="pencil" [size]="16" />{{ 'adm.specs.edit' | t }}
                  </button>
                  @if (s.active) {
                    <a class="card-link" routerLink="/doctors" [queryParams]="{ specialization: s.id }">
                      {{ 'adm.specs.viewSearch' | t }}<me-icon name="arrow-up-right" [size]="15" />
                    </a>
                  } @else {
                    <span class="muted tiny hidden-note"><me-icon name="eye-off" [size]="15" />{{ 'adm.specs.hiddenNote' | t }}</span>
                  }
                </div>
              </li>
            }
          </ul>
        } @else {
          <div class="card">
            <me-empty-state icon="search-x" [title]="'adm.noMatch' | t" [message]="'adm.noMatchHint' | t">
              <button type="button" class="btn btn-secondary btn-sm" (click)="clearFilters()">{{ 'adm.clearFilters' | t }}</button>
            </me-empty-state>
          </div>
        }
      }
    </div>

    <me-modal
      [(open)]="editorOpen"
      [title]="editing() ? ('adm.specs.editTitle' | t: { name: (editing()!.name | l10n) }) : ('adm.specs.addTitle' | t)"
      [subtitle]="'adm.specs.formSub' | t"
      icon="stethoscope"
      size="lg"
    >
      @if (conflict()) {
        <div class="alert warning conflict" role="alert">
          <me-icon name="triangle-alert" [size]="18" />
          <div>
            <strong>{{ 'adm.specs.conflict' | t }}</strong>
            <p>{{ 'adm.specs.conflictMsg' | t }}</p>
          </div>
          <button type="button" class="btn btn-secondary btn-sm alert-action" [disabled]="loadingLatest()" [attr.aria-busy]="loadingLatest()" (click)="loadLatest()">
            <me-icon name="refresh-cw" [size]="15" />{{ 'adm.specs.loadLatest' | t }}
          </button>
        </div>
      }
      <form id="spec-form" class="form-grid" [formGroup]="form" (ngSubmit)="save()" novalidate>
        <div class="preview span-2" aria-hidden="true">
          <span class="icon-tile lg" [class]="value().tone"><me-icon [name]="value().icon" [size]="28" /></span>
          <div>
            <p class="tiny muted strong">{{ 'adm.specs.preview' | t }}</p>
            <p class="preview-name">{{ previewName() }}</p>
            <p class="muted small">{{ previewSpecialist() }}</p>
          </div>
          <me-status-badge [status]="value().active ? 'active' : 'hidden'" />
        </div>

        <div class="field">
          <label class="field-label" for="spec-name-en">{{ 'adm.specs.nameEn' | t }} <span class="req" aria-hidden="true">*</span></label>
          <input id="spec-name-en" class="input" formControlName="nameEn" aria-required="true" maxlength="60" data-autofocus />
          <me-field-error [control]="form.controls.nameEn" [messages]="{ duplicate: 'adm.specs.duplicate' | t }" />
        </div>
        <div class="field">
          <label class="field-label" for="spec-name-hi">{{ 'adm.specs.nameHi' | t }} <span class="req" aria-hidden="true">*</span></label>
          <input id="spec-name-hi" class="input" formControlName="nameHi" lang="hi" aria-required="true" maxlength="60" />
          <me-field-error [control]="form.controls.nameHi" />
        </div>
        <div class="field">
          <label class="field-label" for="spec-who-en">{{ 'adm.specs.specEn' | t }} <span class="opt">({{ 'common.optional' | t }})</span></label>
          <input id="spec-who-en" class="input" formControlName="specialistEn" maxlength="60" aria-describedby="spec-who-hint" />
          <span class="field-hint" id="spec-who-hint">{{ 'adm.specs.specHint' | t }}</span>
          <me-field-error [control]="form.controls.specialistEn" />
        </div>
        <div class="field">
          <label class="field-label" for="spec-who-hi">{{ 'adm.specs.specHi' | t }} <span class="opt">({{ 'common.optional' | t }})</span></label>
          <input id="spec-who-hi" class="input" formControlName="specialistHi" lang="hi" maxlength="60" />
          <me-field-error [control]="form.controls.specialistHi" />
        </div>
        <div class="field">
          <label class="field-label" for="spec-desc-en">{{ 'adm.specs.descEn' | t }} <span class="req" aria-hidden="true">*</span></label>
          <textarea id="spec-desc-en" class="textarea" rows="3" formControlName="descEn" aria-required="true" maxlength="280"></textarea>
          <me-field-error [control]="form.controls.descEn" />
        </div>
        <div class="field">
          <label class="field-label" for="spec-desc-hi">{{ 'adm.specs.descHi' | t }} <span class="req" aria-hidden="true">*</span></label>
          <textarea id="spec-desc-hi" class="textarea" rows="3" formControlName="descHi" lang="hi" aria-required="true" maxlength="280"></textarea>
          <me-field-error [control]="form.controls.descHi" />
        </div>

        <fieldset class="field span-2 picker">
          <legend class="field-label">{{ 'adm.specs.icon' | t }}</legend>
          <span class="field-hint">{{ 'adm.specs.iconHint' | t }}</span>
          <div class="icon-grid">
            @for (ic of icons; track ic) {
              <label class="icon-opt" [title]="ic">
                <input type="radio" name="icon" formControlName="icon" [value]="ic" />
                <span class="face"><me-icon [name]="ic" [size]="22" /></span>
                <span class="sr-only">{{ ic }}</span>
              </label>
            }
          </div>
        </fieldset>

        <fieldset class="field span-2 picker">
          <legend class="field-label">{{ 'adm.specs.tone' | t }}</legend>
          <div class="tone-row">
            @for (tone of tones; track tone) {
              <label class="tone-opt">
                <input type="radio" name="tone" formControlName="tone" [value]="tone" />
                <span class="swatch icon-tile sm" [class]="tone"><me-icon name="check" [size]="16" [stroke]="2.6" /></span>
                <span class="tone-name">{{ 'adm.specs.tone.' + tone | t }}</span>
              </label>
            }
          </div>
        </fieldset>

        <div class="field span-2">
          <label class="switch">
            <input type="checkbox" formControlName="active" aria-describedby="spec-active-hint" />
            <span class="track"></span>
            <span class="strong">{{ 'adm.specs.activeLabel' | t }}</span>
          </label>
          <span class="field-hint" id="spec-active-hint">{{ 'adm.specs.activeHint' | t }}</span>
        </div>
      </form>

      <div modal-footer class="foot-row">
        <button type="button" class="btn btn-ghost" (click)="editorOpen.set(false)">{{ 'common.cancel' | t }}</button>
        <button type="submit" form="spec-form" class="btn btn-primary" [disabled]="saving() || conflict()" [attr.aria-busy]="saving()">
          @if (saving()) {
            <span class="spinner" aria-hidden="true"></span>{{ 'adm.saving' | t }}
          } @else {
            <me-icon name="check" />{{ 'adm.specs.save' | t }}
          }
        </button>
      </div>
    </me-modal>
  `,
  styleUrl: './admin.scss',
  styles: `
    .toolbar .search {
      flex: 1 1 18rem;
      max-width: 28rem;
    }
    .result-line {
      margin-bottom: 1rem;
    }
    .spec-grid {
      display: grid;
      gap: 1.1rem;
      grid-template-columns: repeat(auto-fill, minmax(min(17rem, 100%), 1fr));
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .spec {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      transition:
        transform var(--dur-2) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out);
    }
    .spec:hover {
      transform: translateY(-3px);
      box-shadow: var(--shadow-lg);
      border-color: color-mix(in srgb, var(--primary) 30%, var(--border));
    }
    .spec:hover .icon-tile {
      transform: scale(1.08) rotate(-4deg);
    }
    .spec .icon-tile {
      transition: transform var(--dur-3) var(--ease-spring);
    }
    .spec.is-hidden {
      background: var(--surface-2);
    }
    .spec.is-hidden .icon-tile {
      filter: grayscale(0.7);
      opacity: 0.75;
    }
    .spec-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.4rem;
    }
    .spec-name {
      margin: 0;
      font-size: 1.1rem;
    }
    .spec-who {
      margin: 0;
      color: var(--primary-strong);
      font-size: 0.86rem;
      font-weight: 600;
    }
    .spec-desc {
      margin: 0.2rem 0 0;
      color: var(--text-muted);
      font-size: 0.9rem;
      display: -webkit-box;
      -webkit-line-clamp: 3;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .spec-counts {
      margin-top: auto;
      padding-top: 0.75rem;
    }
    .spec-counts p {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      margin: 0;
    }
    .spec-counts me-icon {
      color: var(--success);
    }
    .spec-foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-top: 0.75rem;
      padding-top: 0.75rem;
      border-top: 1px solid var(--border);
    }
    .hidden-note {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
    }

    .preview {
      display: flex;
      align-items: center;
      gap: 1rem;
      padding: 0.9rem 1rem;
      border-radius: var(--radius);
      background: var(--surface-2);
      border: 1px dashed var(--border-strong);
    }
    .preview > div {
      flex: 1;
      min-width: 0;
    }
    .preview p {
      margin: 0;
    }
    .preview .icon-tile {
      transition: background-color var(--dur-3) var(--ease-out), color var(--dur-3) var(--ease-out);
      animation: me-pop var(--dur-4) var(--ease-spring);
    }
    .preview-name {
      font-size: 1.05rem;
      font-weight: 700;
      overflow-wrap: anywhere;
    }
    .picker {
      margin: 0;
      padding: 0;
      border: 0;
      min-width: 0;
    }
    .picker legend {
      padding: 0;
      margin-bottom: 0.15rem;
    }
    .icon-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(2.9rem, 1fr));
      gap: 0.45rem;
      margin-top: 0.4rem;
    }
    .icon-opt,
    .tone-opt {
      position: relative;
      cursor: pointer;
    }
    .icon-opt input,
    .tone-opt input {
      position: absolute;
      opacity: 0;
      width: 1px;
      height: 1px;
      pointer-events: none;
    }
    .icon-opt .face {
      display: grid;
      place-items: center;
      height: 2.9rem;
      border-radius: var(--radius-sm);
      border: 1.5px solid var(--border);
      background: var(--surface);
      color: var(--text-2);
      transition:
        border-color var(--dur-2) var(--ease-out),
        background-color var(--dur-2) var(--ease-out),
        color var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-spring);
    }
    .icon-opt:hover .face {
      border-color: var(--border-strong);
      transform: translateY(-2px);
    }
    .icon-opt input:checked + .face {
      border-color: var(--primary);
      background: var(--primary-soft);
      color: var(--primary-strong);
      box-shadow: 0 0 0 1px var(--primary) inset;
    }
    .icon-opt input:focus-visible + .face,
    .tone-opt input:focus-visible + .swatch {
      box-shadow: var(--focus-ring);
    }
    .tone-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem 0.9rem;
      margin-top: 0.4rem;
    }
    .tone-opt {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.86rem;
    }
    .tone-opt .swatch {
      border: 2px solid transparent;
      transition: transform var(--dur-2) var(--ease-spring), border-color var(--dur-2) var(--ease-out);
    }
    .tone-opt .swatch me-icon {
      opacity: 0;
      transform: scale(0.5);
      transition: opacity var(--dur-2) var(--ease-out), transform var(--dur-2) var(--ease-spring);
    }
    .tone-opt input:checked + .swatch {
      border-color: currentColor;
      transform: scale(1.06);
    }
    .tone-opt input:checked + .swatch me-icon {
      opacity: 1;
      transform: none;
    }
    .tone-opt:hover .swatch {
      transform: translateY(-2px);
    }
    .conflict {
      margin-bottom: 1rem;
      align-items: center;
    }
    .conflict p {
      margin: 0.15rem 0 0;
    }
    .foot-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0.6rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSpecializationsPage {
  private readonly doctors = inject(DoctorService);
  private readonly admin = inject(AdminService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly icons = MEDICAL_ICONS;
  protected readonly tones = TONES;

  protected readonly query = signal('');
  protected readonly show = signal<Show>('all');
  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<SpecRow | null>(null);
  protected readonly saving = signal(false);

  protected readonly api = inject(BackendService).isApi;
  /** With the server: every specialization, hidden ones too, with its doctor counts. */
  protected readonly list = serverList(
    () => (this.api() ? {} : null),
    () => this.admin.specializations(),
  );
  /** With the server: the first read is under way. */
  protected readonly waiting = computed(() => this.api() && !this.list.value());
  /** With the server: a save was refused because the specialization changed since the editor opened. */
  protected readonly conflict = signal(false);
  protected readonly loadingLatest = signal(false);

  protected readonly crumbs = computed<Crumb[]>(() => [
    { label: this.i18n.t('adm.crumb.dashboard'), link: '/admin/dashboard' },
    { label: this.i18n.t('adm.specs.title') },
  ]);

  protected readonly form = this.fb.group({
    nameEn: ['', [filled, Validators.maxLength(60)]],
    nameHi: ['', [filled, Validators.maxLength(60)]],
    specialistEn: [''],
    specialistHi: [''],
    descEn: ['', [filled, Validators.maxLength(280)]],
    descHi: ['', [filled, Validators.maxLength(280)]],
    icon: ['stethoscope' as string],
    tone: ['teal' as Tone],
    active: [true],
  });

  /** Live form value for the preview. */
  protected readonly value = toSignal(this.form.valueChanges.pipe(map(() => this.form.getRawValue())), {
    initialValue: this.form.getRawValue(),
  });

  protected readonly previewName = computed(() => {
    const v = this.value();
    const name = (this.i18n.lang() === 'hi' ? v.nameHi || v.nameEn : v.nameEn || v.nameHi)?.trim();
    return name || this.i18n.t('adm.specs.previewName');
  });
  protected readonly previewSpecialist = computed(() => {
    const v = this.value();
    const hi = this.i18n.lang() === 'hi';
    return ((hi ? v.specialistHi || v.specialistEn : v.specialistEn || v.specialistHi) ?? '').trim() || this.previewName();
  });

  /** Without the server: id → active doctors and all doctors (pending and inactive included). */
  private readonly counts = computed(() => {
    const map = new Map<string, { active: number; total: number }>();
    for (const d of this.doctors.all()) {
      const c = map.get(d.specializationId) ?? { active: 0, total: 0 };
      c.total++;
      if (d.status === 'active') c.active++;
      map.set(d.specializationId, c);
    }
    return map;
  });

  private readonly all = computed<SpecRow[]>(() => {
    if (this.api()) return (this.list.value() ?? []).map(fromServer);
    const counts = this.counts();
    return this.doctors.allSpecializations().map(({ id, name, specialist, description, icon, tone, active }) => {
      const c = counts.get(id);
      return { id, name, specialist, description, icon, tone, active, activeDoctors: c?.active ?? 0, doctors: c?.total ?? 0 };
    });
  });

  protected readonly showOptions = computed<SegmentOption[]>(() => {
    const list = this.all();
    const active = list.filter((s) => s.active).length;
    return [
      { value: 'all', label: this.i18n.t('adm.specs.filterAll', { n: list.length }) },
      { value: 'active', label: this.i18n.t('adm.specs.filterActive', { n: active }) },
      { value: 'hidden', label: this.i18n.t('adm.specs.filterHidden', { n: list.length - active }) },
    ];
  });

  protected readonly visible = computed(() => {
    const q = this.query();
    const show = this.show();
    return this.all().filter((s) => {
      if (show === 'active' && !s.active) return false;
      if (show === 'hidden' && s.active) return false;
      return matches(q, s.id, s.name.en, s.name.hi, s.specialist.en, s.specialist.hi, s.description.en, s.description.hi);
    });
  });

  protected setShow(value: string | null): void {
    this.show.set((value as Show) ?? 'all');
  }

  protected clearFilters(): void {
    this.query.set('');
    this.show.set('all');
  }

  protected openEditor(spec: SpecRow | null): void {
    this.editing.set(spec);
    this.conflict.set(false);
    this.form.reset({
      nameEn: spec?.name.en ?? '',
      nameHi: spec?.name.hi ?? '',
      specialistEn: spec && spec.specialist.en !== spec.name.en ? spec.specialist.en : '',
      specialistHi: spec && spec.specialist.hi !== spec.name.hi ? spec.specialist.hi : '',
      descEn: spec?.description.en ?? '',
      descHi: spec?.description.hi ?? '',
      icon: spec?.icon && (MEDICAL_ICONS as readonly string[]).includes(spec.icon) ? spec.icon : 'stethoscope',
      tone: spec?.tone ?? 'teal',
      active: spec?.active ?? true,
    });
    this.editorOpen.set(true);
  }

  protected async save(): Promise<void> {
    if (this.saving()) return;
    const v = this.form.getRawValue();
    const editing = this.editing();
    const nameEn = v.nameEn.trim();
    const duplicate = this.all().some((s) => s.id !== editing?.id && s.name.en.trim().toLowerCase() === nameEn.toLowerCase());
    const nameCtrl = this.form.controls.nameEn;
    if (duplicate) nameCtrl.setErrors({ ...(nameCtrl.errors ?? {}), duplicate: true });
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const name = { en: nameEn, hi: v.nameHi.trim() };
    const active = v.active;
    if (editing?.active && !active) {
      const ok = await this.confirm.confirm({
        title: this.i18n.t('adm.specs.hideTitle', { name: this.i18n.l(name) }),
        message: this.i18n.t('adm.specs.hideMsg', { n: editing.activeDoctors }),
        confirmText: this.i18n.t('adm.specs.hideConfirm'),
        cancelText: this.i18n.t('common.cancel'),
        tone: 'danger',
        icon: 'eye-off',
      });
      if (!ok) return;
    }

    this.saving.set(true);
    try {
      const label = this.i18n.l(this.api() ? (await this.saveToServer(editing, v)).name : await this.saveHere(editing, v));
      this.toast.success(
        this.i18n.t(editing ? 'adm.specs.updated' : 'adm.specs.added'),
        this.i18n.t(!active ? 'adm.specs.hiddenMsg' : editing ? 'adm.specs.updatedMsg' : 'adm.specs.addedMsg', { name: label }),
      );
      this.editorOpen.set(false);
      if (!editing) {
        // Make sure the new card is visible.
        if ((this.show() === 'active' && !active) || (this.show() === 'hidden' && active)) this.show.set('all');
        this.query.set('');
      }
    } catch (err) {
      if (isApiError(err) && err.code === 'conflict') {
        // The notice at the top of the editor says what happened and offers the latest version.
        this.conflict.set(true);
        this.list.reload();
        return;
      }
      if (isApiError(err) && err.code === 'validation-failed') this.showServerErrors(err.fields);
      this.toast.error(this.i18n.t('adm.specs.saveFailed'), isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.saving.set(false);
    }
  }

  /** With the server: the specialization as last read, in the editor, without the changes that were refused. */
  protected async loadLatest(): Promise<void> {
    const id = this.editing()?.id;
    if (!id || this.loadingLatest()) return;
    this.loadingLatest.set(true);
    try {
      const latest = (await this.admin.specializations()).find((s) => s.id === id);
      this.list.reload();
      if (latest) this.openEditor(fromServer(latest));
      else this.editorOpen.set(false);
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.loadingLatest.set(false);
    }
  }

  /** With the server: adds or edits it there, then reads the list (and the public one) again. */
  private async saveToServer(editing: SpecRow | null, v: SpecForm): Promise<AdminSpecialization> {
    const input: AdminSpecializationInput = {
      nameEn: v.nameEn.trim(),
      nameHi: v.nameHi.trim(),
      specialistEn: v.specialistEn.trim(),
      specialistHi: v.specialistHi.trim(),
      descEn: v.descEn.trim(),
      descHi: v.descHi.trim(),
      icon: v.icon,
      tone: v.tone,
      active: v.active,
    };
    const saved = editing
      ? await this.admin.updateSpecialization(editing.id, { ...input, version: editing.version })
      : await this.admin.createSpecialization(input);
    this.list.reload();
    // Search and its filters list the shown specializations.
    void this.doctors.loadCatalogue().catch(() => undefined);
    return saved;
  }

  /** Without the server: saves it in this browser, with an id made from the English name. */
  private async saveHere(editing: SpecRow | null, v: SpecForm): Promise<L10n> {
    const name = { en: v.nameEn.trim(), hi: v.nameHi.trim() };
    const before = editing ? this.doctors.allSpecializations().find((s) => s.id === editing.id) : undefined;
    const spec: Specialization = {
      id: editing?.id ?? this.uniqueId(slugify(name.en)),
      name,
      specialist: { en: v.specialistEn.trim() || name.en, hi: v.specialistHi.trim() || name.hi },
      description: { en: v.descEn.trim(), hi: v.descHi.trim() },
      icon: v.icon,
      tone: v.tone,
      commonConcerns: before?.commonConcerns ?? [],
      active: v.active,
    };
    await this.doctors.saveSpecialization(spec);
    return spec.name;
  }

  /**
   * Puts the server's message for each field on its control. The form checks every rule but
   * one before sending, so an error on a filled-in English name means it is taken.
   */
  private showServerErrors(fields: Record<string, string>): void {
    const controls = this.form.controls as Record<string, AbstractControl>;
    for (const [field, message] of Object.entries(fields)) {
      const control = controls[field];
      if (!control) continue;
      if (field === 'nameEn' && message === TAKEN_NAME) {
        // Added by someone else since the list was read: read it again so the card shows.
        control.setErrors({ ...(control.errors ?? {}), duplicate: true });
        this.list.reload();
      } else {
        control.setErrors({ ...(control.errors ?? {}), server: { message } });
      }
    }
    this.form.markAllAsTouched();
  }

  private uniqueId(base: string): string {
    const taken = new Set(this.all().map((s) => s.id));
    if (!taken.has(base)) return base;
    let n = 2;
    while (taken.has(`${base}-${n}`)) n++;
    return `${base}-${n}`;
  }
}
