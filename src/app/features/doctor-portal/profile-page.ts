import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { showServerErrors } from '@core/api/form-errors';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import { DoctorCard } from '@features/doctors/doctor-card';
import { ConsultMode, Doctor, ID } from '@models';
import { AuthService } from '@services/auth.service';
import { isApiError } from '@services/db.service';
import { DoctorService, ProfileChanges } from '@services/doctor.service';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { Skeleton } from '@shared/ui/skeleton';
import './portal-schedule.i18n';
import { ScheduleChipList } from './schedule-chip-list';

const BIO_MAX = 800;
const FEE_MIN = 100;
const FEE_MAX = 10000;
/** Server field names that `saveFailed` maps onto the form. */
const SERVER_FIELDS = new Set(['bio.en', 'bio.hi']);
const LANGUAGE_SUGGESTIONS = ['English', 'Hindi', 'Bengali', 'Marathi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Gujarati', 'Punjabi', 'Urdu', 'Odia'];

interface Lists {
  languages: string[];
  expertise: string[];
  services: string[];
  awards: string[];
}

/** The signed-in doctor edits their public profile, with a live card preview. */
@Component({
  selector: 'me-doctor-profile-edit-page',
  imports: [ReactiveFormsModule, RouterLink, TPipe, L10nPipe, DoctorCard, FieldError, Icon, PageHeader, Skeleton, ScheduleChipList],
  template: `
    <div class="container">
      <me-page-header [title]="'drs.pf.title' | t" [description]="'drs.pf.desc' | t" icon="user-round">
        @if (doctor(); as d) {
          <a class="btn btn-secondary" [routerLink]="['/doctors', d.id]">
            <me-icon name="external-link" [size]="18" />
            {{ 'drs.pf.viewPublic' | t }}
          </a>
        }
      </me-page-header>

      @if (doctor(); as d) {
        <form class="layout" [formGroup]="form" (ngSubmit)="save()" novalidate>
          <div class="col">
            <section class="card" aria-labelledby="pf-about" animate.enter="anim-fade-up">
              <h2 id="pf-about" class="h2"><me-icon name="message-square-text" [size]="20" />{{ 'drs.pf.about' | t }}</h2>
              <p class="small muted sub">{{ 'drs.pf.bioHint' | t }}</p>
              <div class="stack">
                <div class="field">
                  <label class="field-label" for="pf-bio-en">{{ 'drs.pf.bioEn' | t }}<span class="req" aria-hidden="true">*</span></label>
                  <textarea
                    id="pf-bio-en"
                    class="textarea"
                    rows="5"
                    lang="en"
                    formControlName="bioEn"
                    [attr.maxlength]="bioMax"
                    aria-describedby="pf-bio-en-count pf-bio-en-err"
                    [attr.aria-invalid]="showError('bioEn') ? 'true' : null"
                  ></textarea>
                  <div class="field-foot">
                    <me-field-error id="pf-bio-en-err" [control]="form.controls.bioEn" [force]="submitted()" />
                    <span id="pf-bio-en-count" class="tiny muted tabular count">{{ 'drs.pf.chars' | t: { n: values().bioEn.length, max: bioMax } }}</span>
                  </div>
                </div>
                <div class="field">
                  <label class="field-label" for="pf-bio-hi">{{ 'drs.pf.bioHi' | t }}<span class="req" aria-hidden="true">*</span></label>
                  <textarea
                    id="pf-bio-hi"
                    class="textarea"
                    rows="5"
                    lang="hi"
                    formControlName="bioHi"
                    [attr.maxlength]="bioMax"
                    aria-describedby="pf-bio-hi-count pf-bio-hi-err"
                    [attr.aria-invalid]="showError('bioHi') ? 'true' : null"
                  ></textarea>
                  <div class="field-foot">
                    <me-field-error id="pf-bio-hi-err" [control]="form.controls.bioHi" [force]="submitted()" />
                    <span id="pf-bio-hi-count" class="tiny muted tabular count">{{ 'drs.pf.chars' | t: { n: values().bioHi.length, max: bioMax } }}</span>
                  </div>
                </div>
              </div>
            </section>

            <section class="card" aria-labelledby="pf-fees" animate.enter="anim-fade-up" style="--i: 1">
              <h2 id="pf-fees" class="h2"><me-icon name="indian-rupee" [size]="20" />{{ 'drs.pf.fees' | t }}</h2>
              <fieldset class="modes" [attr.aria-describedby]="modesInvalid() ? 'pf-modes-err' : null">
                <legend class="field-label">{{ 'drs.pf.modes' | t }}</legend>
                <label class="mode" [class.on]="values().inPerson">
                  <input type="checkbox" formControlName="inPerson" />
                  <me-icon name="hospital" [size]="20" />
                  <span>{{ 'mode.in-person' | t }}</span>
                </label>
                <label class="mode" [class.on]="values().video">
                  <input type="checkbox" formControlName="video" />
                  <me-icon name="video" [size]="20" />
                  <span>{{ 'mode.video' | t }}</span>
                </label>
              </fieldset>
              @if (modesInvalid()) {
                <p id="pf-modes-err" class="err" role="alert"><me-icon name="circle-alert" [size]="15" />{{ 'drs.pf.modesErr' | t }}</p>
              }
              <div class="form-grid fees">
                <div class="field">
                  <label class="field-label" for="pf-fee">{{ 'drs.pf.fee' | t }}<span class="req" aria-hidden="true">*</span></label>
                  <input
                    id="pf-fee"
                    class="input tabular"
                    type="number"
                    inputmode="numeric"
                    [min]="feeMin"
                    [max]="feeMax"
                    step="50"
                    formControlName="fee"
                    aria-describedby="pf-fee-err pf-fee-hint"
                    [attr.aria-invalid]="showError('fee') ? 'true' : null"
                  />
                  <me-field-error id="pf-fee-err" [control]="form.controls.fee" [force]="submitted()" />
                </div>
                <div class="field" [class.disabled]="!values().video">
                  <label class="field-label" for="pf-vfee">{{ 'drs.pf.videoFee' | t }}</label>
                  <input
                    id="pf-vfee"
                    class="input tabular"
                    type="number"
                    inputmode="numeric"
                    [min]="feeMin"
                    [max]="feeMax"
                    step="50"
                    formControlName="videoFee"
                    aria-describedby="pf-vfee-err pf-fee-hint"
                    [attr.aria-invalid]="showError('videoFee') ? 'true' : null"
                  />
                  <me-field-error id="pf-vfee-err" [control]="form.controls.videoFee" [force]="submitted()" />
                </div>
              </div>
              <p id="pf-fee-hint" class="field-hint hint-row">
                <span class="sim-tag">{{ 'common.simulated' | t }}</span>
                {{ 'drs.pf.feeHint' | t: { n: platformFee } }}
              </p>
            </section>

            <section class="card" aria-labelledby="pf-lists" animate.enter="anim-fade-up" style="--i: 2">
              <h2 id="pf-lists" class="h2"><me-icon name="award" [size]="20" />{{ 'drs.pf.lists' | t }}</h2>
              <div class="stack lists">
                <me-schedule-chip-list
                  [label]="'drs.pf.languages' | t"
                  [items]="lists().languages"
                  (itemsChange)="setList('languages', $event)"
                  [suggestions]="languageSuggestions()"
                  [error]="lists().languages.length ? null : ('drs.pf.languageErr' | t)"
                />
                <me-schedule-chip-list [label]="'drs.pf.expertise' | t" [items]="lists().expertise" (itemsChange)="setList('expertise', $event)" />
                <me-schedule-chip-list [label]="'drs.pf.services' | t" [items]="lists().services" (itemsChange)="setList('services', $event)" />
                <me-schedule-chip-list [label]="'drs.pf.awards' | t" [items]="lists().awards" [itemLength]="120" (itemsChange)="setList('awards', $event)" />
              </div>
            </section>
          </div>

          <aside class="col">
            <section class="card" aria-labelledby="pf-preview" animate.enter="anim-fade-up" style="--i: 1">
              <h2 id="pf-preview" class="h2"><me-icon name="eye" [size]="20" />{{ 'drs.pf.preview' | t }}</h2>
              <p class="small muted sub">{{ 'drs.pf.previewHint' | t }}</p>
              <div class="preview" inert>
                <me-doctor-card [doctor]="previewDoctor()!" />
              </div>
              <a class="card-link" [routerLink]="['/doctors', d.id]">
                {{ 'drs.pf.viewPublic' | t }} <me-icon name="arrow-right" [size]="16" />
              </a>
            </section>

            <section class="card tinted" aria-labelledby="pf-verified" animate.enter="anim-fade-up" style="--i: 2">
              <h2 id="pf-verified" class="h2"><me-icon name="badge-check" [size]="20" />{{ 'drs.pf.verified' | t }}</h2>
              <p class="small muted sub">{{ 'drs.pf.verifiedHint' | t }}</p>
              <dl class="facts">
                <div>
                  <dt>{{ 'drs.pf.registration' | t }}</dt>
                  <dd class="tabular">{{ d.registrationNo }}</dd>
                </div>
                <div>
                  <dt>{{ 'drs.pf.specialization' | t }}</dt>
                  <dd>{{ specName() | l10n }}</dd>
                </div>
                <div>
                  <dt>{{ 'drs.pf.hospital' | t }}</dt>
                  <dd>
                    @if (hospital(); as h) {
                      {{ h.name }}<span class="muted"> · {{ h.area }}, {{ h.city }}</span>
                    }
                  </dd>
                </div>
                <div>
                  <dt>{{ 'drs.pf.experience' | t }}</dt>
                  <dd>{{ 'common.yearsExperience' | t: { n: d.experienceYears } }}</dd>
                </div>
                <div>
                  <dt>{{ 'drs.pf.qualifications' | t }}</dt>
                  <dd>{{ d.qualifications.join(', ') }}</dd>
                </div>
              </dl>
            </section>
          </aside>

          <div class="savebar" [class.dirty]="dirty()">
            <p class="save-state" aria-live="polite">
              @if (dirty()) {
                <span class="status-dot" aria-hidden="true"></span>
                {{ 'drs.av.unsaved' | t }}
              } @else {
                <me-icon name="circle-check" [size]="18" class="good" />
                {{ 'drs.av.allSaved' | t }}
              }
            </p>
            <div class="save-actions">
              <button type="button" class="btn btn-ghost" [disabled]="!dirty() || saving()" (click)="discard()">
                <me-icon name="undo" [size]="18" />
                <span class="discard-text">{{ 'drs.av.discard' | t }}</span>
              </button>
              <button type="submit" class="btn btn-primary" [disabled]="!dirty() || saving()">
                @if (saving()) {
                  <span class="spinner" aria-hidden="true"></span>
                } @else {
                  <me-icon name="check" [size]="18" />
                }
                {{ 'common.saveChanges' | t }}
              </button>
            </div>
          </div>
        </form>
      } @else {
        <div class="layout">
          <me-skeleton variant="card" [count]="3" />
          <me-skeleton variant="card" />
        </div>
      }
    </div>
  `,
  styles: `
    @use 'mixins' as *;
    .layout {
      display: grid;
      gap: 1.25rem;
      @include up(lg) {
        grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr);
        align-items: start;
      }
    }
    .col {
      display: grid;
      gap: 1.25rem;
      min-width: 0;
    }
    .h2 {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0;
      font-size: 1.075rem;
      me-icon {
        color: var(--primary);
      }
    }
    .sub {
      margin: 0.3rem 0 1rem;
    }
    .stack {
      display: grid;
      gap: 1.1rem;
    }
    .lists {
      margin-top: 1rem;
      gap: 1.5rem;
    }
    .field-foot {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.75rem;
      me-field-error {
        flex: 1;
      }
    }
    .count {
      margin-left: auto;
      padding-top: 0.35rem;
      white-space: nowrap;
    }
    .modes {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem;
      margin: 1rem 0 0;
      padding: 0;
      border: 0;
      legend {
        margin-bottom: 0.5rem;
        padding: 0;
      }
    }
    .mode {
      display: inline-flex;
      align-items: center;
      gap: 0.55rem;
      padding: 0.6rem 0.9rem;
      border: 1.5px solid var(--border-strong);
      border-radius: var(--radius);
      background: var(--surface);
      font-weight: 600;
      cursor: pointer;
      transition:
        border-color var(--dur-2) var(--ease-out),
        background-color var(--dur-2) var(--ease-out);
      input {
        width: 1.15rem;
        height: 1.15rem;
        margin: 0;
        accent-color: var(--primary);
      }
      me-icon {
        color: var(--text-muted);
      }
      &.on {
        border-color: var(--primary);
        background: var(--primary-soft);
        me-icon {
          color: var(--primary);
        }
      }
      &:has(input:focus-visible) {
        box-shadow: var(--focus-ring);
      }
    }
    .err {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: 0.5rem 0 0;
      color: var(--danger);
      font-size: 0.84rem;
      font-weight: 550;
    }
    .fees {
      margin-top: 1.1rem;
    }
    .disabled {
      opacity: 0.6;
    }
    .hint-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
      margin: 0.9rem 0 0;
    }
    .preview {
      max-width: 30rem;
    }
    .card-link {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      margin-top: 1rem;
    }
    .facts {
      display: grid;
      gap: 0.75rem;
      margin: 0;
      div {
        display: grid;
        gap: 0.15rem;
      }
      dt {
        font-size: 0.8rem;
        color: var(--text-muted);
        font-weight: 600;
      }
      dd {
        margin: 0;
        font-weight: 600;
        overflow-wrap: anywhere;
      }
    }
    .savebar {
      position: sticky;
      /* Sits above the phone bottom bar, and leaves room for the assistant button. */
      bottom: calc(var(--me-bottom-nav-h, 0px) + env(safe-area-inset-bottom, 0px) + 0.75rem);
      margin-inline-end: 4.5rem;
      z-index: 5;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.75rem 1rem;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface-raised);
      box-shadow: var(--shadow-md);
      transition: border-color var(--dur-2) var(--ease-out);
      @include up(lg) {
        grid-column: 1 / -1;
      }
      &.dirty {
        border-color: var(--primary);
        box-shadow: var(--shadow-lg);
      }
      @include down(sm) {
        gap: 0.4rem;
        padding: 0.6rem 0.75rem;
        .save-state {
          flex: 1 0 100%;
          font-size: 0.85rem;
        }
        .discard-text {
          @include visually-hidden;
        }
      }
    }
    .save-state {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      margin: 0;
      font-weight: 600;
      font-size: 0.92rem;
      .good {
        color: var(--success);
      }
      .status-dot {
        background: var(--warning);
      }
    }
    .save-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-left: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorProfileEditPage {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly doctors = inject(DoctorService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  protected readonly doctor = inject(AuthService).doctor;

  protected readonly bioMax = BIO_MAX;
  protected readonly feeMin = FEE_MIN;
  protected readonly feeMax = FEE_MAX;
  protected readonly platformFee = POLICIES.platformFee;

  protected readonly form = this.fb.group({
    bioEn: ['', [Validators.required, Validators.minLength(40), Validators.maxLength(BIO_MAX)]],
    bioHi: ['', [Validators.required, Validators.minLength(20), Validators.maxLength(BIO_MAX)]],
    fee: [500, [Validators.required, Validators.min(FEE_MIN), Validators.max(FEE_MAX)]],
    videoFee: [500, [Validators.required, Validators.min(FEE_MIN), Validators.max(FEE_MAX)]],
    inPerson: [true],
    video: [false],
  });

  private readonly tick = toSignal(this.form.valueChanges, { initialValue: null });
  /** Current raw form values, as a signal. */
  protected readonly values = computed(() => {
    this.tick();
    return this.form.getRawValue();
  });

  protected readonly lists = signal<Lists>({ languages: [], expertise: [], services: [], awards: [] });
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  private loadedId: ID | null = null;

  protected readonly specName = computed(() => this.doctors.specialization(this.doctor()?.specializationId)?.name ?? null);
  protected readonly hospital = computed(() => this.doctors.hospital(this.doctor()?.hospitalId));
  protected readonly languageSuggestions = computed(() => [...new Set([...LANGUAGE_SUGGESTIONS, ...this.doctors.languages()])]);
  protected readonly modesInvalid = computed(() => !this.values().inPerson && !this.values().video);

  constructor() {
    this.form.controls.video.valueChanges.pipe(takeUntilDestroyed(inject(DestroyRef))).subscribe((on) => this.syncVideoFee(on));
    effect(() => {
      const d = this.doctor();
      if (!d || d.id === this.loadedId) return;
      this.loadedId = d.id;
      untracked(() => this.load(d));
    });
  }

  /** What the doctor would save now, merged onto the stored profile. */
  private readonly changes = computed<ProfileChanges>(() => {
    const v = this.values();
    const l = this.lists();
    const modes: ConsultMode[] = [];
    if (v.inPerson) modes.push('in-person');
    if (v.video) modes.push('video');
    return {
      bio: { en: v.bioEn.trim(), hi: v.bioHi.trim() },
      fee: Number(v.fee) || 0,
      videoFee: v.video ? Number(v.videoFee) || 0 : undefined,
      modes,
      languages: l.languages,
      expertise: l.expertise,
      services: l.services,
      awards: l.awards,
    };
  });

  protected readonly previewDoctor = computed<Doctor | null>(() => {
    const d = this.doctor();
    return d ? { ...d, ...this.changes() } : null;
  });

  protected readonly dirty = computed(() => {
    const d = this.doctor();
    if (!d) return false;
    const c = this.changes();
    const saved: Partial<Doctor> = {
      bio: { en: d.bio.en.trim(), hi: d.bio.hi.trim() },
      fee: d.fee,
      videoFee: d.modes.includes('video') ? d.videoFee : undefined,
      modes: (['in-person', 'video'] as ConsultMode[]).filter((m) => d.modes.includes(m)),
      languages: d.languages,
      expertise: d.expertise,
      services: d.services,
      awards: d.awards,
    };
    return JSON.stringify(saved) !== JSON.stringify(c);
  });

  protected setList(key: keyof Lists, items: string[]): void {
    this.lists.update((l) => ({ ...l, [key]: items }));
  }

  protected showError(name: 'bioEn' | 'bioHi' | 'fee' | 'videoFee'): boolean {
    this.tick();
    const c = this.form.controls[name];
    return c.invalid && (c.touched || this.submitted());
  }

  protected discard(): void {
    const d = this.doctor();
    if (d) this.load(d);
  }

  protected async save(): Promise<void> {
    const d = this.doctor();
    if (!d || this.saving()) return;
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid || this.modesInvalid() || !this.lists().languages.length) {
      this.toast.error(this.i18n.t('drs.pf.fixErrors'));
      queueMicrotask(() => document.querySelector<HTMLElement>('me-doctor-profile-edit-page [aria-invalid="true"]')?.focus());
      return;
    }
    this.saving.set(true);
    try {
      const saved = await this.doctors.saveOwnProfile(this.changes());
      // Show what was saved: the server trims the text and drops repeated list entries.
      this.load(saved);
      this.form.markAsPristine();
      this.toast.success(this.i18n.t('drs.pf.saved'), this.i18n.t('drs.pf.savedMsg'));
    } catch (err) {
      this.saveFailed(err);
    } finally {
      this.saving.set(false);
    }
  }

  /** The server's reasons go on the fields they name; those on the lists, which have no control, are shown with the message. */
  private saveFailed(err: unknown): void {
    if (!isApiError(err)) {
      this.toast.error(this.i18n.t('error.generic'));
      return;
    }
    const first = showServerErrors(this.form, err, { 'bio.en': 'bioEn', 'bio.hi': 'bioHi' });
    const onLists = Object.entries(err.fields).find(([field]) => !SERVER_FIELDS.has(field) && !this.form.get(field));
    this.toast.error(this.i18n.l(err.text), onLists?.[1]);
    if (first) queueMicrotask(() => document.querySelector<HTMLElement>('me-doctor-profile-edit-page [aria-invalid="true"]')?.focus());
  }

  private load(d: Doctor): void {
    const video = d.modes.includes('video');
    this.form.reset({
      bioEn: d.bio.en,
      bioHi: d.bio.hi,
      fee: d.fee,
      videoFee: d.videoFee ?? d.fee,
      inPerson: d.modes.includes('in-person'),
      video,
    });
    this.syncVideoFee(video);
    this.lists.set({ languages: [...d.languages], expertise: [...d.expertise], services: [...d.services], awards: [...d.awards] });
    this.submitted.set(false);
  }

  private syncVideoFee(on: boolean): void {
    const c = this.form.controls.videoFee;
    if (on && c.disabled) c.enable();
    if (!on && c.enabled) c.disable();
  }
}
