import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ClockService } from '@core/clock.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import type { ConsultMode, Doctor, Slot } from '@models';
import { AuthService } from '@services/auth.service';
import { DoctorService } from '@services/doctor.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { Icon } from '@shared/ui/icon';
import { Rating } from '@shared/ui/rating';
import { Tooltip } from '@shared/ui/tooltip';
import { formatDate, formatTime12 } from '@shared/utils/format';
import { CityNamePipe, LangNamePipe, defaultMode, lowestFee } from './doctor-pipes';
import './doctors.i18n';

/**
 * Doctor card used by search results, the homepage and dashboards.
 * CONTRACT (keep stable): selector me-doctor-card; inputs `doctor` (required)
 * and `variant` ('full' | 'compact'). Links are role-aware.
 * Optional `mode` makes the slot chips and fee highlight follow a chosen consultation type.
 */
@Component({
  selector: 'me-doctor-card',
  imports: [NgTemplateOutlet, RouterLink, DoctorPortrait, Icon, Rating, Tooltip, TPipe, L10nPipe, LangNamePipe, CityNamePipe, ...FORMAT_PIPES],
  template: `
    @let d = doctor();
    @if (variant() === 'compact') {
      <article class="dc compact" data-glow data-tour="doctor-card">
        <div class="c-portrait">
          <ng-container *ngTemplateOutlet="portrait; context: { size: 76 }" />
          @if (d.status === 'active') {
            <span class="c-verified" [meTooltip]="'doctors.verifiedHint' | t">
              <me-icon name="badge-check" [size]="18" />
              <span class="sr-only">{{ 'doctors.verified' | t }}</span>
            </span>
          }
        </div>
        <h3 class="c-name"><a class="stretched" [routerLink]="profileLink()">{{ d.name }}</a></h3>
        <p class="c-spec">{{ spec()?.specialist | l10n }}</p>
        <div class="c-rating">
          @if (d.reviewCount === 0) {
            <span class="badge info" [meTooltip]="'doctors.newHint' | t">{{ 'doctors.new' | t }}</span>
          } @else {
            <me-rating [value]="d.rating" [size]="14" showValue [count]="d.reviewCount" />
          }
        </div>
        <p class="c-meta">
          <span class="c-fee">{{ 'doctors.from' | t: { fee: (fromFee() | inr) } }}</span>
          <span aria-hidden="true">·</span>
          <span>{{ 'doctors.expShort' | t: { n: d.experienceYears } }}</span>
        </p>
        <a
          class="btn btn-primary btn-sm btn-block c-book"
          data-tour="book"
          [routerLink]="bookLink()"
          [queryParams]="bookParams()"
          [attr.aria-label]="'doctors.bookWith' | t: { name: d.name }"
        >
          <me-icon name="calendar-plus" [size]="16" />
          {{ 'doctors.bookShort' | t }}
        </a>
      </article>
    } @else {
      <article class="dc full" data-glow data-tour="doctor-card">
        <div class="f-media">
          <a class="f-portrait" [routerLink]="profileLink()" tabindex="-1" aria-hidden="true">
            <ng-container *ngTemplateOutlet="portrait; context: { size: 104 }" />
          </a>
          <div class="f-rating">
            @if (d.reviewCount === 0) {
              <span class="badge info" [meTooltip]="'doctors.newHint' | t">
                <me-icon name="sparkles" [size]="13" />{{ 'doctors.new' | t }}
              </span>
            } @else {
              <me-rating [value]="d.rating" [size]="14" showValue />
              <span class="tiny muted">{{ (d.reviewCount === 1 ? 'rating.oneReview' : 'rating.reviews') | t: { n: (d.reviewCount | num) } }}</span>
            }
          </div>
        </div>

        <div class="f-info">
          <div class="f-name-row">
            <h3 class="f-name"><a [routerLink]="profileLink()">{{ d.name }}</a></h3>
            @if (d.status === 'active') {
              <span class="verified" [meTooltip]="'doctors.verifiedHint' | t">
                <me-icon name="badge-check" [size]="18" />
                <span class="sr-only">{{ 'doctors.verified' | t }}</span>
              </span>
            }
          </div>
          <p class="f-spec">
            <strong>{{ spec()?.specialist | l10n }}</strong>
            @if (d.subSpecialty) {
              <span class="muted"> · {{ d.subSpecialty }}</span>
            }
          </p>
          <p class="f-quals">{{ d.qualifications.join(', ') }}</p>
          <ul class="f-facts list-plain">
            <li>
              <me-icon name="briefcase-medical" [size]="15" />
              {{ 'common.yearsExperience' | t: { n: d.experienceYears } }}
            </li>
            @if (hospital(); as h) {
              <li>
                <me-icon name="map-pin" [size]="15" />
                <span class="truncate">{{ h.name }}, {{ h.city | cityName }}</span>
              </li>
            }
            <li>
              <me-icon name="languages" [size]="15" />
              <span>{{ d.languages | langName }}</span>
            </li>
          </ul>
          <div class="f-badges">
            @if (offersVideo()) {
              <span class="badge primary"><me-icon name="video" [size]="13" />{{ 'doctors.videoAvailable' | t }}</span>
            }
            @if (d.instantBooking) {
              <span class="badge success" [meTooltip]="'doctors.instantHint' | t">
                <me-icon name="zap" [size]="13" />{{ 'doctors.instantBooking' | t }}
              </span>
            }
            @if (!d.acceptingNewPatients) {
              <span class="badge warning">{{ 'doctors.notAccepting' | t }}</span>
            }
          </div>
        </div>

        <div class="f-aside">
          <dl class="f-fees">
            @if (offersInPerson()) {
              <div class="fee" [class.on]="mode() !== 'video'">
                <dt><me-icon name="building-2" [size]="14" />{{ 'doctors.inClinic' | t }}</dt>
                <dd>{{ d.fee | inr }}</dd>
              </div>
            }
            @if (offersVideo()) {
              <div class="fee" [class.on]="mode() === 'video' || !offersInPerson()">
                <dt><me-icon name="video" [size]="14" />{{ 'doctors.video' | t }}</dt>
                <dd>{{ (d.videoFee ?? d.fee) | inr }}</dd>
              </div>
            }
          </dl>

          <div class="f-slots">
            <p class="f-slots-label">
              <me-icon name="calendar-clock" [size]="14" />{{ 'doctors.nextSlots' | t }}
            </p>
            @if (slots().length) {
              <ul class="slot-list list-plain">
                @for (s of slots(); track s.date + s.time; let i = $index) {
                  <li>
                    <a
                      class="slot-chip"
                      [routerLink]="bookLink()"
                      [queryParams]="slotParams(s)"
                      [attr.aria-label]="slotAria(s)"
                      [style.--i]="i"
                    >
                      <span class="slot-day">{{ s.date | dateLabel: 'relative' }}</span>
                      <span class="slot-time">{{ s.time | time12 }}</span>
                    </a>
                  </li>
                }
              </ul>
            } @else {
              <p class="tiny muted no-slots">{{ 'doctors.noSlots' | t: { n: windowDays } }}</p>
            }
          </div>

          <div class="f-actions">
            <a class="btn btn-secondary btn-sm" [routerLink]="profileLink()">{{ 'doctors.viewProfile' | t }}</a>
            <a
              class="btn btn-primary btn-sm"
              data-tour="book"
              [routerLink]="bookLink()"
              [queryParams]="bookParams()"
              [attr.aria-label]="'doctors.bookWith' | t: { name: d.name }"
            >
              <me-icon name="calendar-plus" [size]="16" />
              {{ 'doctors.book' | t }}
            </a>
          </div>
        </div>
      </article>
    }

    <ng-template #portrait let-size="size">
      @if (d.photoUrl) {
        <img class="photo" [src]="d.photoUrl" alt="" [width]="size" [height]="size" loading="lazy" decoding="async" />
      } @else {
        <me-doctor-portrait [seed]="d.portrait" [gender]="d.gender" [size]="size" shape="rounded" />
      }
    </ng-template>
  `,
  host: { class: 'me-doctor-card', '[class.is-compact]': "variant() === 'compact'" },
  styles: `
    @use 'mixins' as *;

    :host {
      display: block;
      container: dcard / inline-size;
      min-width: 0;
    }
    .sr-only {
      @include visually-hidden;
    }
    .dc {
      @include card-surface;
      @include lift(-4px);
      position: relative;
      height: 100%;
    }
    .photo,
    me-doctor-portrait {
      display: block;
      border-radius: 24%;
      object-fit: cover;
      overflow: hidden;
    }
    .verified,
    .c-verified {
      display: inline-flex;
      color: var(--primary);
    }

    /* ---- Compact ---- */
    .compact {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.3rem;
      padding: 1.25rem 1rem 1rem;
      text-align: center;
    }
    .c-portrait {
      position: relative;
      margin-bottom: 0.35rem;
      transition: transform var(--dur-3) var(--ease-spring);
    }
    .compact:hover .c-portrait {
      transform: scale(1.05) rotate(-2deg);
    }
    .c-verified {
      position: absolute;
      right: -6px;
      bottom: -4px;
      z-index: 2;
      padding: 2px;
      border-radius: 50%;
      background: var(--surface);
      box-shadow: var(--shadow-xs);
    }
    .c-name {
      margin: 0;
      font-size: 1rem;
      line-height: 1.3;
    }
    .c-name a {
      color: var(--text);
      text-decoration: none;
    }
    .c-name a:hover {
      color: var(--primary-strong);
    }
    .stretched::after {
      content: '';
      position: absolute;
      inset: 0;
      z-index: 1;
      border-radius: inherit;
    }
    .stretched:focus-visible {
      outline: none;
    }
    .stretched:focus-visible::after {
      box-shadow: var(--focus-ring);
    }
    .c-spec {
      margin: 0;
      color: var(--primary-strong);
      font-size: 0.85rem;
      font-weight: 600;
    }
    .c-rating {
      min-height: 1.6rem;
      display: flex;
      align-items: center;
    }
    .c-meta {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.35rem;
      margin: 0 0 0.6rem;
      color: var(--text-muted);
      font-size: 0.82rem;
    }
    .c-fee {
      color: var(--text);
      font-weight: 650;
    }
    .c-book {
      position: relative;
      z-index: 2;
      margin-top: auto;
    }

    /* ---- Full ---- */
    .full {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 1rem 1.1rem;
      padding: 1.1rem;
    }
    .f-media {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
    }
    .f-portrait {
      display: block;
      border-radius: 24%;
      transition: transform var(--dur-3) var(--ease-spring);
    }
    .full:hover .f-portrait {
      transform: scale(1.04);
    }
    .f-rating {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.2rem;
      text-align: center;
    }
    .f-info {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 0.3rem;
    }
    .f-name-row {
      display: flex;
      align-items: center;
      gap: 0.35rem;
    }
    .f-name {
      margin: 0;
      font-size: 1.12rem;
      line-height: 1.3;
      min-width: 0;
    }
    .f-name a {
      color: var(--text);
      text-decoration: none;
    }
    .f-name a:hover {
      color: var(--primary-strong);
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .f-spec,
    .f-quals {
      margin: 0;
      font-size: 0.9rem;
    }
    .f-spec strong {
      color: var(--primary-strong);
      font-weight: 650;
    }
    .f-quals {
      color: var(--text-muted);
      font-size: 0.84rem;
    }
    .f-facts {
      display: grid;
      gap: 0.25rem;
      margin-top: 0.25rem;
      font-size: 0.86rem;
      color: var(--text-2);
      li {
        display: flex;
        align-items: center;
        gap: 0.45rem;
        min-width: 0;
      }
      me-icon {
        flex-shrink: 0;
        color: var(--text-faint);
      }
    }
    .f-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin-top: 0.35rem;
      &:empty {
        display: none;
      }
    }
    .f-aside {
      grid-column: 1 / -1;
      display: grid;
      gap: 0.85rem;
      padding-top: 0.9rem;
      border-top: 1px dashed var(--border);
    }
    .f-fees {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin: 0;
    }
    .fee {
      flex: 1 1 7rem;
      display: flex;
      flex-direction: column;
      gap: 0.1rem;
      padding: 0.5rem 0.7rem;
      border-radius: var(--radius-sm);
      background: var(--surface-2);
      border: 1px solid transparent;
      transition:
        border-color var(--dur-2) var(--ease-out),
        background-color var(--dur-2) var(--ease-out);
      &.on {
        border-color: var(--primary-soft-2);
        background: var(--primary-soft);
      }
      dt {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
        font-size: 0.75rem;
        font-weight: 600;
        color: var(--text-muted);
      }
      dd {
        margin: 0;
        font-family: var(--font-display);
        font-size: 1.05rem;
        font-weight: 700;
        color: var(--text);
        font-variant-numeric: tabular-nums;
      }
    }
    .f-slots-label {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: 0 0 0.4rem;
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--text-muted);
    }
    .slot-list {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.4rem;
    }
    .slot-chip {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.05rem;
      min-height: 2.9rem;
      padding: 0.3rem 0.25rem;
      border-radius: var(--radius-sm);
      border: 1.5px solid var(--primary-soft-2);
      background: var(--surface);
      color: var(--primary-strong);
      text-decoration: none;
      text-align: center;
      animation: me-fade-up var(--dur-3) var(--ease-out) both;
      animation-delay: calc(var(--i, 0) * 60ms);
      transition:
        background-color var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out),
        color var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-spring);
      &:hover {
        background: var(--primary);
        border-color: var(--primary);
        color: var(--on-primary);
        transform: translateY(-2px);
      }
      &:active {
        transform: scale(0.95);
      }
    }
    .slot-day {
      font-size: 0.7rem;
      font-weight: 600;
      opacity: 0.85;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 100%;
    }
    .slot-time {
      font-size: 0.85rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .no-slots {
      margin: 0;
    }
    .f-actions {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
      // Sized to their labels, so a longer label wraps to its own row
      // instead of spilling out of the button.
      .btn {
        flex: 1 1 auto;
        padding-inline: 0.6rem;
      }
      .btn-primary {
        flex-grow: 1.4;
      }
    }

    @container dcard (min-width: 560px) {
      .full {
        padding: 1.25rem;
        gap: 1rem 1.35rem;
      }
    }
    @container dcard (min-width: 780px) {
      .full {
        grid-template-columns: auto minmax(0, 1fr) 17.5rem;
      }
      .f-aside {
        grid-column: auto;
        padding-top: 0;
        padding-left: 1.25rem;
        border-top: 0;
        border-left: 1px dashed var(--border);
        align-content: start;
      }
    }
    // Room for both buttons on one row once the card is wide enough.
    @container dcard (min-width: 840px) {
      .full {
        grid-template-columns: auto minmax(0, 1fr) 19rem;
      }
    }
    @container dcard (max-width: 400px) {
      .full {
        grid-template-columns: auto minmax(0, 1fr);
        padding: 1rem;
        gap: 0.85rem;
      }
      .f-portrait me-doctor-portrait,
      .f-portrait .photo {
        width: 72px;
        height: 72px;
      }
      .f-name {
        font-size: 1.02rem;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorCard {
  private readonly auth = inject(AuthService);
  private readonly doctors = inject(DoctorService);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);

  readonly doctor = input.required<Doctor>();
  readonly variant = input<'full' | 'compact'>('full');
  /** Optional: the consultation type the user filtered by. */
  readonly mode = input<ConsultMode | '' | null>('');
  /** Optional: the family member being booked for (passed on to booking). */
  readonly memberId = input<string | null | undefined>(null);

  protected readonly windowDays = POLICIES.bookingWindowDays;

  protected readonly base = computed(() => (this.auth.role() === 'patient' ? '/patient/doctors' : '/doctors'));
  protected readonly profileLink = computed(() => `${this.base()}/${this.doctor().id}`);
  protected readonly bookLink = computed(() => `/patient/book/${this.doctor().id}`);

  protected readonly spec = computed(() => this.doctors.specialization(this.doctor().specializationId));
  protected readonly hospital = computed(() => this.doctors.hospital(this.doctor().hospitalId));
  protected readonly offersVideo = computed(() => this.doctor().modes.includes('video'));
  protected readonly offersInPerson = computed(() => this.doctor().modes.includes('in-person'));
  protected readonly fromFee = computed(() => lowestFee(this.doctor()));
  protected readonly bookMode = computed<ConsultMode>(() => {
    const m = this.mode();
    return m && this.doctor().modes.includes(m) ? m : defaultMode(this.doctor());
  });

  protected readonly bookParams = computed(() => {
    const params: Record<string, string> = { mode: this.bookMode() };
    const id = this.memberId();
    if (id) params['memberId'] = id;
    return params;
  });

  protected slotParams(s: Slot): Record<string, string> {
    return { ...this.bookParams(), date: s.date, time: s.time };
  }

  /** Next three free slots; re-checked as the shared clock ticks. */
  protected readonly slots = computed<Slot[]>(() => {
    if (this.variant() === 'compact') return [];
    this.clock.now();
    return this.doctors.nextSlots(this.doctor().id, 3);
  });

  protected slotAria(s: Slot): string {
    const lang = this.i18n.lang();
    return this.i18n.t('doctors.slotAria', { date: formatDate(s.date, 'full', lang), time: formatTime12(s.time, lang) });
  }
}
