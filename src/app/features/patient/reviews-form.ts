import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, model, output, signal, untracked, viewChild } from '@angular/core';
import { AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { ConfettiService } from '@core/confetti.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import { showServerErrors } from '@core/api/form-errors';
import type { Review } from '@models';
import { AuthService } from '@services/auth.service';
import { isApiError } from '@services/db.service';
import { REVIEW_TAGS, ReviewInput, ReviewService, type ReviewTarget } from '@services/review.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { RatingInput } from '@shared/ui/rating';
import { reviewTagLabel } from './patient-health.i18n';

export const REVIEW_MIN = 20;
export const REVIEW_MAX = 1000;

let nextId = 0;

/** Minimum length that ignores leading and trailing spaces. */
function minTrimmed(n: number) {
  return (c: AbstractControl): ValidationErrors | null => {
    const len = String(c.value ?? '').trim().length;
    return len > 0 && len < n ? { minlength: { requiredLength: n, actualLength: len } } : null;
  };
}

/** Write a review for a completed visit, or edit one you wrote. */
@Component({
  selector: 'me-reviews-form',
  imports: [ReactiveFormsModule, TPipe, ...FORMAT_PIPES, DoctorPortrait, FieldError, Icon, Modal, RatingInput],
  template: `
    <me-modal
      [(open)]="open"
      [title]="(review() ? 'myrev.form.editTitle' : 'myrev.form.title') | t"
      icon="star"
      tone="amber"
      size="md"
      [dismissible]="!busy()"
    >
      @if (ctx(); as c) {
        <div class="doc">
          <me-doctor-portrait [seed]="c.doctor.portrait" [gender]="c.doctor.gender" [size]="52" />
          <div class="doc-text">
            <strong>{{ c.doctor.name }}</strong>
            <span class="small muted">{{ c.specialty }}</span>
            @if (c.date) {
              <span class="tiny muted">
                <me-icon name="calendar-check" [size]="13" /> {{ 'myrev.forVisit' | t: { date: (c.date | dateLabel) } }}
                @if (c.member) {
                  · {{ 'myrev.forMember' | t: { name: c.member } }}
                }
              </span>
            }
          </div>
        </div>

        <form [id]="formId" class="stack" [formGroup]="form" (ngSubmit)="save()" novalidate>
          <div class="field rating-field">
            <span class="field-label req" [id]="formId + '-rating-label'">{{ 'myrev.f.rating' | t }}</span>
            <me-rating-input
              formControlName="rating"
              [ariaLabel]="'myrev.f.rating' | t"
              [describedBy]="formId + '-rating-err'"
              [class.anim-shake]="shake()"
            />
            <me-field-error
              [id]="formId + '-rating-err'"
              [control]="form.controls.rating"
              [force]="submitted()"
              [messages]="{ min: ('myrev.f.ratingRequired' | t), required: ('myrev.f.ratingRequired' | t) }"
            />
          </div>

          <fieldset class="field tags">
            <legend class="field-label">{{ 'myrev.f.tags' | t }}</legend>
            <p class="field-hint">{{ 'myrev.f.tagsHint' | t }}</p>
            <div class="chips">
              @for (tag of allTags(); track tag) {
                <button type="button" class="chip" [attr.aria-pressed]="tags().includes(tag)" (click)="toggleTag(tag)">
                  @if (tags().includes(tag)) {
                    <me-icon name="check" [size]="14" />
                  }
                  {{ tagLabel(tag) }}
                </button>
              }
            </div>
          </fieldset>

          <div class="field">
            <label class="field-label opt" [for]="formId + '-title'">{{ 'myrev.f.title' | t }}</label>
            <input class="input" [id]="formId + '-title'" formControlName="title" maxlength="80" [placeholder]="'myrev.f.titlePh' | t" />
          </div>

          <div class="field">
            <label class="field-label req" [for]="formId + '-comment'">{{ 'myrev.f.comment' | t }}</label>
            <textarea
              class="textarea"
              rows="5"
              [id]="formId + '-comment'"
              formControlName="comment"
              [attr.maxlength]="max"
              [placeholder]="'myrev.f.commentPh' | t"
              [attr.aria-describedby]="formId + '-comment-hint ' + formId + '-comment-err'"
            ></textarea>
            <div class="count-row">
              <span class="field-hint" [id]="formId + '-comment-hint'">{{ 'myrev.f.minHint' | t: { n: min } }}</span>
              <span class="tiny tabular" [class.ok]="commentLength() >= min" aria-live="polite">
                {{ 'myrev.f.count' | t: { n: commentLength(), max: max } }}
              </span>
            </div>
            <me-field-error [id]="formId + '-comment-err'" [control]="form.controls.comment" [force]="submitted()" />
          </div>

          <p class="small muted public"><me-icon name="info" [size]="15" /> {{ 'myrev.f.publicAs' | t: { name: publicName() } }}</p>
        </form>
      }

      <button modal-footer type="button" class="btn btn-ghost" [disabled]="busy()" (click)="open.set(false)">{{ 'common.cancel' | t }}</button>
      <button modal-footer #submitBtn type="submit" class="btn btn-primary" [attr.form]="formId" [disabled]="busy() || !ctx()">
        @if (busy()) {
          <span class="spinner" aria-hidden="true"></span> {{ 'myrev.f.posting' | t }}
        } @else {
          <me-icon [name]="review() ? 'check' : 'send'" [size]="18" />
          {{ (review() ? 'common.saveChanges' : 'myrev.f.submit') | t }}
        }
      </button>
    </me-modal>
  `,
  styles: `
    .doc {
      display: flex;
      align-items: center;
      gap: 0.8rem;
      padding: 0.75rem 0.9rem;
      margin-bottom: 1.1rem;
      border-radius: var(--radius);
      background: var(--surface-2);
    }
    .doc-text {
      display: grid;
      gap: 0.05rem;
      min-width: 0;
      .tiny {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
        flex-wrap: wrap;
      }
    }
    .stack {
      --gap: 1.1rem;
    }
    .rating-field me-rating-input {
      display: block;
    }
    .tags {
      border: 0;
      padding: 0;
      margin: 0;
      min-width: 0;
      .field-hint {
        margin: -0.2rem 0 0.5rem;
      }
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
    }
    .count-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 0.75rem;
      margin-top: 0.35rem;
      .field-hint {
        margin: 0;
      }
      .tiny {
        color: var(--text-muted);
        white-space: nowrap;
        &.ok {
          color: var(--success);
        }
      }
    }
    .public {
      display: flex;
      align-items: flex-start;
      gap: 0.4rem;
      margin: 0;
      me-icon {
        margin-top: 0.15rem;
        flex-shrink: 0;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReviewsForm {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly reviews = inject(ReviewService);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly confetti = inject(ConfettiService);

  /** The visit to review (new review). */
  readonly target = input<ReviewTarget | null>(null);
  /** The review to edit. */
  readonly review = input<Review | null>(null);
  readonly open = model(false);
  readonly saved = output<Review | null>();

  private readonly submitBtn = viewChild<ElementRef<HTMLButtonElement>>('submitBtn');

  protected readonly formId = `rev-form-${nextId++}`;
  /** The standard tags, plus any older tags already on the review being edited. */
  protected readonly allTags = computed(() => [...REVIEW_TAGS, ...(this.review()?.tags ?? []).filter((t) => !REVIEW_TAGS.includes(t))]);
  protected readonly min = REVIEW_MIN;
  protected readonly max = REVIEW_MAX;
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly shake = signal(false);
  protected readonly tags = signal<string[]>([]);
  protected readonly commentLength = signal(0);

  protected readonly form = this.fb.group({
    rating: [0, [Validators.required, Validators.min(1)]],
    title: ['', Validators.maxLength(80)],
    comment: ['', [Validators.required, minTrimmed(REVIEW_MIN), Validators.maxLength(REVIEW_MAX)]],
  });

  protected readonly ctx = computed(() => {
    const r = this.review();
    const about = r ? this.reviews.myReviews().find((m) => m.review.id === r.id) : this.target();
    const doctor = about?.doctor;
    if (!doctor) return null;
    const visit = about.visit;
    return {
      doctor,
      specialty: doctor.specialist ? this.i18n.l(doctor.specialist) : '',
      date: visit?.date ?? null,
      member: visit?.forMember ? visit.patientName : '',
    };
  });

  protected readonly publicName = computed(() => {
    const r = this.review();
    if (r) return r.patientName;
    const parts = (this.auth.patient()?.name ?? '').trim().split(/\s+/).filter(Boolean);
    return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : (parts[0] ?? '');
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const r = this.review();
      untracked(() => this.fill(r));
    });
    this.form.controls.comment.valueChanges.subscribe((v) => this.commentLength.set(v.trim().length));
  }

  /** Fills the form with a review, or empties it for a new one. */
  private fill(r: Review | null): void {
    this.submitted.set(false);
    this.busy.set(false);
    this.shake.set(false);
    this.tags.set(r ? [...r.tags] : []);
    this.form.reset({ rating: r?.rating ?? 0, title: r?.title ?? '', comment: r?.comment ?? '' });
    this.commentLength.set((r?.comment ?? '').trim().length);
  }

  protected tagLabel(tag: string): string {
    return reviewTagLabel(this.i18n, tag);
  }

  protected toggleTag(tag: string): void {
    this.tags.update((list) => (list.includes(tag) ? list.filter((t) => t !== tag) : [...list, tag]));
  }

  protected async save(): Promise<void> {
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.controls.rating.invalid) {
      this.shake.set(false);
      queueMicrotask(() => this.shake.set(true));
    }
    if (this.form.invalid || this.busy()) return;
    const v = this.form.getRawValue();
    const input: ReviewInput = {
      rating: Math.min(5, Math.max(1, Math.round(v.rating))) as Review['rating'],
      title: v.title.trim() || undefined,
      comment: v.comment.trim(),
      tags: this.allTags().filter((t) => this.tags().includes(t)),
    };
    this.busy.set(true);
    try {
      const existing = this.review();
      if (existing) {
        await this.reviews.update(existing.id, input);
        this.toast.success(this.i18n.t('myrev.toast.updated'));
        this.saved.emit(this.reviews.byId(existing.id) ?? null);
      } else {
        const t = this.target();
        if (!t) return;
        const created = await this.reviews.add(t.visit.appointmentId, input);
        const name = this.ctx()?.doctor.name;
        const rating = this.reviews.ratingOf(created.doctorId);
        this.confetti.fromElement(this.submitBtn()?.nativeElement, 70);
        this.toast.success(
          this.i18n.t('myrev.toast.added'),
          name && rating !== undefined ? this.i18n.t('myrev.toast.addedBody', { doctor: name, rating: rating.toFixed(1) }) : undefined,
        );
        this.saved.emit(created);
      }
      this.open.set(false);
    } catch (err) {
      // Changed in another tab or device: the review was read again, so the form shows what was saved.
      const existing = this.review();
      const saved = existing && isApiError(err) && err.code === 'conflict' ? this.reviews.byId(existing.id) : undefined;
      if (saved) {
        this.fill(saved);
        this.toast.warning(this.i18n.t('myrev.conflict'), this.i18n.t('myrev.conflictBody'));
        return;
      }
      showServerErrors(this.form, err);
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.busy.set(false);
    }
  }
}
