import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { I18nService } from '@core/i18n/i18n.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import type { Doctor } from '@models';
import { DoctorService } from '@services/doctor.service';
import { Tilt } from '@shared/directives/tilt';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { Icon } from '@shared/ui/icon';
import { formatCompact, formatDate, formatNumber, formatTime12 } from '@shared/utils/format';
import './home.i18n';

/**
 * Decorative hero illustration: two real seed doctors with floating "app" chips.
 * Hidden from assistive tech (the same facts are on the page as real content).
 */
@Component({
  selector: 'me-hero-visual',
  imports: [TPipe, L10nPipe, Icon, DoctorPortrait, Tilt],
  host: { 'aria-hidden': 'true' },
  template: `
    <div class="stage" meTilt="7" tiltArea=".hero">
      <div class="blob b1 decor"></div>
      <div class="blob b2 decor"></div>
      <div class="ring r1 decor"></div>
      <div class="ring r2 decor"></div>

      @if (main(); as d) {
        <div class="main-card">
          <div class="portrait">
            <me-doctor-portrait [seed]="d.portrait" [gender]="d.gender" size="100%" shape="rounded" />
            <span class="verified"><me-icon name="badge-check" [size]="16" /></span>
          </div>
          <div class="info">
            <div class="name-row">
              <strong class="name">{{ d.name }}</strong>
              <span class="rate"><me-icon name="star" [size]="14" fill />{{ rating(d) }}</span>
            </div>
            <span class="spec">{{ specName(d) | l10n }}</span>
            <div class="facts">
              <span><me-icon name="award" [size]="14" />{{ 'home.visual.experience' | t: { n: d.experienceYears } }}</span>
              <span><me-icon name="users" [size]="14" />{{ 'home.visual.patients' | t: { n: patients(d) } }}</span>
            </div>
          </div>
          <svg class="ecg" viewBox="0 0 300 40" preserveAspectRatio="none">
            <path d="M0 22 H92 L104 22 L112 8 L122 36 L132 4 L142 30 L150 22 H300" pathLength="1000" />
          </svg>
        </div>
      }

      @if (second(); as d) {
        <div class="mini-card">
          <me-doctor-portrait [seed]="d.portrait" [gender]="d.gender" [size]="48" />
          <div class="mini-text">
            <strong>{{ d.name }}</strong>
            <span>{{ specName(d) | l10n }}</span>
          </div>
          <span class="video-pill"><me-icon name="video" [size]="14" />{{ 'home.visual.video' | t }}</span>
        </div>
      }

      <div class="float-chip slot">
        <span class="fc-icon"><me-icon name="calendar-clock" [size]="18" /></span>
        <span class="fc-text">
          <small>{{ 'home.visual.nextSlot' | t }}</small>
          <strong>{{ nextSlot() || ('home.visual.noSlot' | t) }}</strong>
        </span>
      </div>

      <div class="float-chip confirmed">
        <span class="fc-icon green"><me-icon name="circle-check" [size]="18" /></span>
        <span class="fc-text">
          <strong>{{ 'home.visual.confirmed' | t }}</strong>
          <small>{{ 'home.visual.reminder' | t }}</small>
        </span>
      </div>

      <div class="float-chip heart">
        <span class="fc-icon red"><me-icon name="heart-pulse" [size]="18" /></span>
      </div>
    </div>
  `,
  styles: `
    @use 'mixins' as *;

    :host {
      display: block;
      width: 100%;
      max-width: 33rem;
      margin-inline: auto;
      pointer-events: none;
      user-select: none;
    }
    .stage {
      position: relative;
      aspect-ratio: 1 / 1.08;
      display: grid;
      place-items: start center;
    }
    .blob {
      position: absolute;
      border-radius: 42% 58% 62% 38% / 45% 40% 60% 55%;
      filter: blur(2px);
      animation: me-blob 16s var(--ease-in-out) infinite;
    }
    .b1 {
      inset: 10% 8% 12% 10%;
      background: linear-gradient(135deg, color-mix(in srgb, var(--primary) 30%, transparent), color-mix(in srgb, var(--accent) 26%, transparent));
    }
    .b2 {
      width: 38%;
      height: 38%;
      right: 0;
      top: 4%;
      background: color-mix(in srgb, var(--info) 20%, transparent);
      animation-duration: 20s;
      animation-direction: reverse;
    }
    .ring {
      position: absolute;
      border-radius: 50%;
      border: 1.5px dashed color-mix(in srgb, var(--primary) 30%, transparent);
    }
    .r1 {
      inset: 3%;
      animation: me-spin 80s linear infinite;
    }
    .r2 {
      inset: 20%;
      border-style: solid;
      border-color: color-mix(in srgb, var(--accent) 22%, transparent);
    }

    .main-card {
      position: relative;
      z-index: 1;
      width: 62%;
      margin-top: 5%;
      padding: 0.75rem 0.75rem 0.9rem;
      border-radius: calc(var(--radius-xl) + 0.25rem);
      background: var(--surface);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-xl);
      transform: rotate(-2deg);
      animation: me-float-slow 9s var(--ease-in-out) infinite;
    }
    .portrait {
      position: relative;
      overflow: hidden;
      border-radius: var(--radius-lg);
      aspect-ratio: 1;
      ::ng-deep svg {
        display: block;
      }
    }
    .verified {
      position: absolute;
      right: 0.5rem;
      bottom: 0.5rem;
      display: grid;
      place-items: center;
      width: 1.9rem;
      height: 1.9rem;
      border-radius: 50%;
      background: var(--surface);
      color: var(--primary);
      box-shadow: var(--shadow-md);
    }
    .info {
      display: grid;
      gap: 0.2rem;
      padding: 0.7rem 0.3rem 0;
    }
    .name-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .name {
      @include truncate;
      font-size: clamp(0.9rem, 0.75rem + 0.5vw, 1.05rem);
    }
    .rate {
      display: inline-flex;
      align-items: center;
      gap: 0.2rem;
      flex-shrink: 0;
      padding: 0.1rem 0.45rem;
      border-radius: var(--radius-full);
      background: var(--warning-soft);
      color: var(--warning);
      font-size: 0.78rem;
      font-weight: 700;
    }
    .spec {
      @include truncate;
      font-size: 0.82rem;
      color: var(--primary-strong);
      font-weight: 600;
    }
    .facts {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 0.75rem;
      margin-top: 0.2rem;
      font-size: 0.74rem;
      color: var(--text-muted);
      span {
        display: inline-flex;
        align-items: center;
        gap: 0.25rem;
      }
    }
    .ecg {
      display: block;
      width: 100%;
      height: 1.6rem;
      margin-top: 0.35rem;
      path {
        fill: none;
        stroke: var(--primary);
        stroke-width: 2.25;
        stroke-linecap: round;
        stroke-linejoin: round;
        stroke-dasharray: 1000;
        --len: 1000;
        animation: me-ecg 3.2s var(--ease-in-out) infinite;
      }
    }

    .mini-card {
      position: absolute;
      z-index: 2;
      left: -3%;
      bottom: 0;
      display: flex;
      align-items: center;
      gap: 0.6rem;
      max-width: 62%;
      padding: 0.55rem 0.8rem 0.55rem 0.55rem;
      border-radius: var(--radius-lg);
      background: var(--surface);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-lg);
      animation: me-float 6s var(--ease-in-out) infinite;
      animation-delay: -2s;
      me-doctor-portrait {
        flex-shrink: 0;
        border-radius: 50%;
        overflow: hidden;
      }
    }
    .mini-text {
      display: grid;
      min-width: 0;
      line-height: 1.25;
      strong {
        @include truncate;
        font-size: 0.82rem;
      }
      span {
        @include truncate;
        font-size: 0.72rem;
        color: var(--text-muted);
      }
    }
    .video-pill {
      display: none;
      align-items: center;
      gap: 0.25rem;
      flex-shrink: 0;
      padding: 0.2rem 0.5rem;
      border-radius: var(--radius-full);
      background: var(--accent-soft);
      color: var(--accent-strong);
      font-size: 0.7rem;
      font-weight: 700;
      @include up(sm) {
        display: inline-flex;
      }
    }

    .float-chip {
      position: absolute;
      z-index: 2;
      display: flex;
      align-items: center;
      gap: 0.55rem;
      padding: 0.5rem 0.8rem 0.5rem 0.5rem;
      border-radius: var(--radius-full);
      background: color-mix(in srgb, var(--surface) 88%, transparent);
      -webkit-backdrop-filter: blur(10px);
      backdrop-filter: blur(10px);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-lg);
    }
    .fc-icon {
      display: grid;
      place-items: center;
      width: 2.1rem;
      height: 2.1rem;
      border-radius: 50%;
      background: var(--primary-soft);
      color: var(--primary-strong);
      &.green {
        background: var(--accent-soft);
        color: var(--accent-strong);
      }
      &.red {
        background: var(--danger-soft);
        color: var(--danger);
        animation: me-heartbeat 2.2s var(--ease-in-out) infinite;
      }
    }
    .fc-text {
      display: grid;
      line-height: 1.2;
      small {
        font-size: 0.68rem;
        color: var(--text-muted);
        font-weight: 600;
      }
      strong {
        font-size: 0.8rem;
        white-space: nowrap;
      }
    }
    .slot {
      top: 9%;
      left: 0;
      animation: me-float 5.5s var(--ease-in-out) infinite;
    }
    .confirmed {
      right: -1%;
      top: 46%;
      animation: me-float-slow 7s var(--ease-in-out) infinite;
      animation-delay: -1.5s;
    }
    .heart {
      top: 4%;
      right: 14%;
      padding: 0.35rem;
      animation: me-float 6.5s var(--ease-in-out) infinite;
      animation-delay: -3s;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroVisual {
  private readonly doctors = inject(DoctorService);
  private readonly i18n = inject(I18nService);

  /** A female GP and a male specialist from the seed, so the hero shows real data. */
  protected readonly main = computed(() => this.pick('general-physician', 'female') ?? this.doctors.featured()[0]);
  protected readonly second = computed(() => {
    const main = this.main();
    return this.pick('cardiology', 'male') ?? this.doctors.featured().find((d) => d.id !== main?.id);
  });

  protected readonly nextSlot = computed(() => {
    const d = this.main();
    const slot = d ? this.doctors.nextSlot(d.id) : undefined;
    if (!slot) return '';
    const lang = this.i18n.lang();
    return `${formatDate(slot.date, 'relative', lang)}, ${formatTime12(slot.time, lang)}`;
  });

  protected specName(d: Doctor) {
    return this.doctors.specialization(d.specializationId)?.name ?? { en: '', hi: '' };
  }

  protected rating(d: Doctor): string {
    return formatNumber(d.rating, this.i18n.lang(), 1);
  }

  protected patients(d: Doctor): string {
    return formatCompact(d.patientsServed, this.i18n.lang());
  }

  private pick(specId: string, gender: Doctor['gender']): Doctor | undefined {
    return this.doctors.featured().find((d) => d.specializationId === specId && d.gender === gender);
  }
}
