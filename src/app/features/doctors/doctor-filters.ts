import { ChangeDetectionStrategy, Component, computed, inject, input, model, output, signal } from '@angular/core';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { DoctorService } from '@services/doctor.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon';
import { Segmented, SegmentOption } from '@shared/ui/segmented';
import { formatINR } from '@shared/utils/format';
import { CityNamePipe, LangNamePipe } from './doctor-pipes';
import {
  AVAILABILITY,
  EXPERIENCE_STEPS,
  FEE_STEP,
  RATING_STEPS,
  SearchState,
  activeKeys,
  feeCeiling,
  feeFloor,
} from './search-state';
import './doctors.i18n';

let nextId = 0;

/**
 * The filter controls of the doctor search. Used live in the desktop sidebar
 * and on a draft copy inside the mobile filter sheet.
 */
@Component({
  selector: 'me-doctor-filters',
  imports: [Icon, Segmented, TPipe, L10nPipe, CityNamePipe, LangNamePipe, ...FORMAT_PIPES],
  template: `
    @let v = value();
    <div class="filters">
      <div class="field">
        <label class="field-label" [for]="id + '-spec'">{{ 'doctors.filter.specialization' | t }}</label>
        <select class="select" [id]="id + '-spec'" (change)="set('specialization', read($event))">
          <option value="" [selected]="!v.specialization">{{ 'doctors.filter.anySpecialization' | t }}</option>
          @for (s of specs(); track s.id) {
            <option [value]="s.id" [selected]="s.id === v.specialization">{{ s.name | l10n }}</option>
          }
        </select>
      </div>

      <div class="field">
        <label class="field-label" [for]="id + '-city'">{{ 'doctors.filter.city' | t }}</label>
        <select class="select" [id]="id + '-city'" (change)="setCity(read($event))">
          <option value="" [selected]="!v.city">{{ 'doctors.filter.anyCity' | t }}</option>
          @for (c of cities(); track c) {
            <option [value]="c" [selected]="c === v.city">{{ c | cityName }}</option>
          }
        </select>
      </div>

      <div class="field">
        <label class="field-label" [for]="id + '-hosp'">{{ 'doctors.filter.hospital' | t }}</label>
        <select class="select" [id]="id + '-hosp'" (change)="set('hospital', read($event))">
          <option value="" [selected]="!v.hospital">{{ 'doctors.filter.anyHospital' | t }}</option>
          @for (h of hospitals(); track h.id) {
            <option [value]="h.id" [selected]="h.id === v.hospital">{{ h.name }}</option>
          }
        </select>
      </div>

      <div class="field">
        <span class="field-label" [id]="id + '-mode'">{{ 'doctors.filter.mode' | t }}</span>
        <me-segmented
          [options]="modeOptions()"
          [value]="v.mode"
          (valueChange)="set('mode', $event === 'in-person' || $event === 'video' ? $event : '')"
          [labelledBy]="id + '-mode'"
          size="sm"
          block
        />
      </div>

      <div class="field">
        <span class="field-label" [id]="id + '-avail'">{{ 'doctors.filter.availability' | t }}</span>
        <div class="chips" role="group" [attr.aria-labelledby]="id + '-avail'">
          @for (a of availability; track a) {
            <button type="button" class="chip" [attr.aria-pressed]="v.avail === a" (click)="set('avail', a)">
              {{ 'doctors.avail.' + a | t }}
            </button>
          }
        </div>
      </div>

      <div class="field">
        <div class="label-row">
          <label class="field-label" [for]="id + '-fee'">{{ 'doctors.filter.maxFee' | t }}</label>
          <span class="fee-val tabular" aria-hidden="true">{{ feeLabel() }}</span>
        </div>
        <input
          type="range"
          class="range"
          [id]="id + '-fee'"
          [min]="floor()"
          [max]="ceiling()"
          [step]="step"
          [value]="feeShown()"
          [attr.aria-valuetext]="feeLabel()"
          [attr.aria-describedby]="id + '-fee-hint'"
          (input)="feePreview.set(readNumber($event))"
          (change)="commitFee(readNumber($event))"
        />
        <div class="range-ends tiny muted tabular" aria-hidden="true">
          <span>{{ floor() | inr }}</span>
          <span>{{ ceiling() | inr }}</span>
        </div>
        <p class="field-hint" [id]="id + '-fee-hint'">{{ 'doctors.filter.feeHint' | t }}</p>
      </div>

      <div class="field">
        <span class="field-label" [id]="id + '-exp'">{{ 'doctors.filter.experience' | t }}</span>
        <div class="chips" role="group" [attr.aria-labelledby]="id + '-exp'">
          @for (n of experience; track n) {
            <button type="button" class="chip" [attr.aria-pressed]="v.exp === n" (click)="set('exp', n)">
              {{ n ? ('doctors.filter.expPlus' | t: { n }) : ('doctors.filter.any' | t) }}
            </button>
          }
        </div>
      </div>

      <div class="field">
        <span class="field-label" [id]="id + '-rating'">{{ 'doctors.filter.rating' | t }}</span>
        <div class="chips" role="group" [attr.aria-labelledby]="id + '-rating'">
          @for (r of ratings; track r) {
            <button type="button" class="chip" [attr.aria-pressed]="v.rating === r" (click)="set('rating', r)">
              @if (r) {
                <me-icon name="star" [size]="13" class="star" />
                {{ 'doctors.filter.ratingPlus' | t: { n: (r | num: 'plain' : 1) } }}
              } @else {
                {{ 'doctors.filter.any' | t }}
              }
            </button>
          }
        </div>
      </div>

      <div class="field">
        <span class="field-label" [id]="id + '-gender'">{{ 'doctors.filter.gender' | t }}</span>
        <me-segmented
          [options]="genderOptions()"
          [value]="v.gender"
          (valueChange)="set('gender', $event === 'male' || $event === 'female' ? $event : '')"
          [labelledBy]="id + '-gender'"
          size="sm"
          block
        />
      </div>

      <div class="field">
        <label class="field-label" [for]="id + '-lang'">{{ 'doctors.filter.language' | t }}</label>
        <select class="select" [id]="id + '-lang'" (change)="set('lang', read($event))">
          <option value="" [selected]="!v.lang">{{ 'doctors.filter.anyLanguage' | t }}</option>
          @for (l of languages(); track l) {
            <option [value]="l" [selected]="l === v.lang">{{ l | langName }}</option>
          }
        </select>
      </div>

      @if (showClear() && hasFilters()) {
        <button type="button" class="btn btn-ghost btn-sm clear" (click)="clear.emit()">
          <me-icon name="rotate-ccw" [size]="16" />
          {{ 'doctors.filter.clear' | t }}
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .filters {
      display: grid;
      gap: 1.15rem;
    }
    .field {
      margin: 0;
    }
    .field-label {
      display: block;
    }
    .label-row {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .fee-val {
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--primary-strong);
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }
    .chip {
      min-height: 2.25rem;
    }
    .star {
      color: var(--warning-solid, #f59e0b);
    }
    .chip[aria-pressed='true'] .star {
      color: inherit;
    }
    .range {
      width: 100%;
      margin: 0.35rem 0 0.15rem;
      accent-color: var(--primary);
      cursor: pointer;
      height: 1.5rem;
    }
    .range:focus-visible {
      outline: none;
      box-shadow: var(--focus-ring);
      border-radius: var(--radius-full);
    }
    .range-ends {
      display: flex;
      justify-content: space-between;
    }
    .field-hint {
      margin: 0.35rem 0 0;
    }
    .clear {
      justify-self: start;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorFilters {
  private readonly doctors = inject(DoctorService);
  private readonly i18n = inject(I18nService);

  readonly value = model.required<SearchState>();
  /** Show the "Clear filters" button at the bottom (the sidebar does, the sheet has its own). */
  readonly showClear = input(true);
  readonly clear = output<void>();

  protected readonly id = `df-${++nextId}`;
  protected readonly availability = AVAILABILITY;
  protected readonly experience = EXPERIENCE_STEPS;
  protected readonly ratings = RATING_STEPS;
  protected readonly step = FEE_STEP;

  protected readonly specs = computed(() =>
    [...this.doctors.specializations()].sort((a, b) => this.i18n.l(a.name).localeCompare(this.i18n.l(b.name))),
  );
  protected readonly cities = this.doctors.cities;
  protected readonly languages = this.doctors.languages;
  protected readonly hospitals = computed(() => {
    const city = this.value().city;
    const withDoctors = new Set(this.doctors.doctors().map((d) => d.hospitalId));
    return this.doctors
      .hospitals()
      .filter((h) => withDoctors.has(h.id) && (!city || h.city === city))
      .sort((a, b) => a.name.localeCompare(b.name));
  });

  protected readonly floor = computed(() => feeFloor(this.doctors));
  protected readonly ceiling = computed(() => feeCeiling(this.doctors));
  protected readonly feePreview = signal<number | null>(null);
  protected readonly feeShown = computed(() => this.feePreview() ?? (this.value().fee || this.ceiling()));
  protected readonly feeLabel = computed(() => {
    const fee = this.feeShown();
    if (fee >= this.ceiling()) return this.i18n.t('doctors.filter.anyFee');
    return this.i18n.t('doctors.filter.upTo', { fee: formatINR(fee, this.i18n.lang()) });
  });

  protected readonly hasFilters = computed(() => activeKeys(this.value()).some((k) => k !== 'q'));

  protected readonly modeOptions = computed<SegmentOption[]>(() => [
    { value: '', label: this.i18n.t('doctors.filter.any') },
    { value: 'in-person', label: this.i18n.t('doctors.inClinic') },
    { value: 'video', label: this.i18n.t('doctors.video') },
  ]);
  protected readonly genderOptions = computed<SegmentOption[]>(() => [
    { value: '', label: this.i18n.t('doctors.filter.any') },
    { value: 'female', label: this.i18n.t('gender.female') },
    { value: 'male', label: this.i18n.t('gender.male') },
  ]);

  protected set<K extends keyof SearchState>(key: K, val: SearchState[K]): void {
    const current = this.value();
    if (current[key] === val) return;
    this.value.set({ ...current, [key]: val, page: 1 });
  }

  protected setCity(city: string): void {
    const current = this.value();
    const hospital = current.hospital && this.doctors.hospital(current.hospital)?.city !== city && city ? '' : current.hospital;
    this.value.set({ ...current, city, hospital, page: 1 });
  }

  protected commitFee(fee: number): void {
    this.feePreview.set(null);
    this.set('fee', fee >= this.ceiling() ? 0 : fee);
  }

  protected read(e: Event): string {
    return (e.target as HTMLSelectElement).value;
  }

  protected readNumber(e: Event): number {
    return Number((e.target as HTMLInputElement).value);
  }
}
