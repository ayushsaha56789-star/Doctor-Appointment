import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import type { Specialization } from '@models';
import { AuthService } from '@services/auth.service';
import { DoctorService } from '@services/doctor.service';
import { Reveal } from '@shared/directives/reveal';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Crumb, PageHeader } from '@shared/ui/page-header';
import { SearchInput } from '@shared/ui/search-input';
import { formatNumber } from '@shared/utils/format';
import './doctors.i18n';

interface SpecRow {
  spec: Specialization;
  count: number;
  countLabel: string;
}

/** Every active specialization with its doctors, linking into the search. */
@Component({
  selector: 'me-specializations-page',
  imports: [RouterLink, Reveal, EmptyState, Icon, PageHeader, SearchInput, TPipe, L10nPipe],
  template: `
    <div class="container">
      <me-page-header
        [title]="'nav.specializations' | t"
        [eyebrow]="'doctors.specs.eyebrow' | t"
        [description]="'doctors.specs.desc' | t"
        icon="layout-grid"
        [crumbs]="crumbs()"
      >
        <span header-meta class="badge primary total">
          {{ 'doctors.specs.total' | t: { n: rows().length, d: totalDoctors() } }}
        </span>
      </me-page-header>

      <div class="toolbar">
        <me-search-input
          [(value)]="query"
          [debounce]="150"
          [label]="'doctors.specs.filter' | t"
          [placeholder]="'doctors.specs.filterPlaceholder' | t"
          controls="spec-grid"
        />
        <p class="small muted note">
          <me-icon name="info" [size]="16" />
          {{ 'doctors.specs.notDiagnosis' | t }}
        </p>
      </div>

      <p class="sr-only" aria-live="polite">
        @if (query().trim()) {
          {{ shown().length === 1 ? ('common.oneResult' | t) : ('common.results' | t: { n: shown().length }) }}
        }
      </p>

      @if (shown().length) {
        <ul class="spec-grid list-plain" id="spec-grid">
          @for (r of shown(); track r.spec.id; let i = $index) {
            <li meReveal="up" [revealIndex]="i % 6">
              <article class="spec card">
                <div class="spec-top">
                  <span class="icon-tile lg" [class]="r.spec.tone" aria-hidden="true">
                    <me-icon [name]="r.spec.icon" [size]="26" />
                  </span>
                  <span class="count badge" [class.primary]="r.count > 0">{{ r.countLabel }}</span>
                </div>
                <h2 class="spec-name">
                  <a class="stretched" [routerLink]="searchLink()" [queryParams]="{ specialization: r.spec.id }">
                    {{ r.spec.name | l10n }}
                  </a>
                </h2>
                <p class="specialist small">{{ r.spec.specialist | l10n }}</p>
                <p class="desc">{{ r.spec.description | l10n }}</p>
                @if (r.spec.commonConcerns.length) {
                  <div class="concerns">
                    <p class="tiny concerns-title">{{ 'doctors.specs.common' | t }}</p>
                    <ul class="tags list-plain">
                      @for (c of r.spec.commonConcerns.slice(0, 5); track $index) {
                        <li class="tag">{{ c | l10n }}</li>
                      }
                    </ul>
                  </div>
                }
                <span class="see" aria-hidden="true">
                  {{ 'doctors.specs.see' | t }}
                  <me-icon name="arrow-right" [size]="16" />
                </span>
              </article>
            </li>
          }
        </ul>
      } @else {
        <div class="card empty">
          <me-empty-state icon="search-x" [title]="'doctors.specs.none' | t: { q: query().trim() }" [message]="'doctors.specs.noneHint' | t">
            <a class="btn btn-primary" [routerLink]="searchLink()" [queryParams]="{ q: query().trim() }">
              <me-icon name="search" [size]="16" />
              {{ 'doctors.specs.searchAll' | t }}
            </a>
            <button type="button" class="btn btn-ghost" (click)="query.set('')">{{ 'search.clear' | t }}</button>
          </me-empty-state>
        </div>
      }

      <section class="unsure card tinted" meReveal="up" aria-labelledby="spec-unsure">
        <span class="icon-tile lg solid" aria-hidden="true"><me-icon name="stethoscope" [size]="26" /></span>
        <div class="unsure-text">
          <h2 id="spec-unsure">{{ 'doctors.specs.unsureTitle' | t }}</h2>
          <p class="muted">{{ 'doctors.specs.unsureText' | t }}</p>
        </div>
        <a class="btn btn-primary" [routerLink]="searchLink()" [queryParams]="{ specialization: 'general-physician' }">
          {{ 'doctors.specs.unsureCta' | t }}
          <me-icon name="arrow-right" [size]="16" />
        </a>
      </section>
    </div>
  `,
  styles: `
    @use 'mixins' as *;

    :host {
      display: block;
      padding-bottom: 3rem;
    }
    .total {
      font-variant-numeric: tabular-nums;
    }
    .toolbar {
      display: grid;
      gap: 0.75rem;
      margin-bottom: 1.5rem;
      @include up(md) {
        grid-template-columns: minmax(0, 26rem) 1fr;
        align-items: center;
        gap: 1.25rem;
      }
    }
    .note {
      display: flex;
      align-items: flex-start;
      gap: 0.45rem;
      margin: 0;
      me-icon {
        flex: none;
        margin-top: 0.1rem;
        color: var(--info);
      }
    }
    .spec-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 17.5rem), 1fr));
      gap: 1rem;
      margin: 0 0 2rem;
      padding: 0;
      > li {
        display: flex;
      }
    }
    .spec {
      position: relative;
      display: flex;
      flex-direction: column;
      width: 100%;
      padding: 1.25rem;
      transition:
        transform var(--dur-3) var(--ease-out),
        box-shadow var(--dur-3) var(--ease-out),
        border-color var(--dur-3) var(--ease-out);
      &:hover {
        @include lift(-4px);
        box-shadow: var(--shadow-md);
        border-color: var(--primary);
      }
      &:focus-within {
        box-shadow: var(--focus-ring);
      }
    }
    .spec-top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.75rem;
      margin-bottom: 0.9rem;
    }
    .count {
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .spec-name {
      margin: 0;
      font-size: 1.15rem;
      font-weight: 700;
      font-family: var(--font-display);
      a {
        color: var(--text);
        text-decoration: none;
        outline: none;
      }
      .stretched::after {
        content: '';
        position: absolute;
        inset: 0;
        border-radius: inherit;
        z-index: 1;
      }
    }
    .specialist {
      margin: 0.15rem 0 0.6rem;
      color: var(--primary-strong);
      font-weight: 600;
    }
    .desc {
      margin: 0 0 1rem;
      color: var(--text-2);
      font-size: 0.92rem;
      line-height: 1.55;
      @include line-clamp(3);
    }
    .concerns {
      margin-bottom: 1rem;
    }
    .concerns-title {
      margin: 0 0 0.4rem;
      font-weight: 650;
      color: var(--text-muted);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin: 0;
      padding: 0;
    }
    .tag {
      padding: 0.2rem 0.6rem;
      border-radius: var(--radius-full);
      background: var(--surface-2);
      border: 1px solid var(--border);
      color: var(--text-2);
      font-size: 0.78rem;
      line-height: 1.4;
    }
    .see {
      margin-top: auto;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      font-weight: 650;
      font-size: 0.92rem;
      color: var(--primary-strong);
      me-icon {
        transition: transform var(--dur-2) var(--ease-out);
      }
    }
    .spec:hover .see me-icon {
      transform: translateX(3px);
    }
    .empty {
      margin-bottom: 2rem;
    }
    .unsure {
      display: grid;
      gap: 1rem;
      align-items: center;
      @include up(md) {
        grid-template-columns: auto 1fr auto;
        gap: 1.25rem;
      }
      h2 {
        margin: 0 0 0.25rem;
        font-size: 1.15rem;
        font-family: var(--font-display);
      }
      p {
        margin: 0;
      }
      .btn {
        justify-self: start;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpecializationsPage {
  private readonly doctors = inject(DoctorService);
  private readonly i18n = inject(I18nService);
  private readonly auth = inject(AuthService);
  private readonly inPatientArea = inject(Router).url.startsWith('/patient');

  protected readonly query = signal('');

  protected readonly searchLink = computed(() => (this.auth.role() === 'patient' ? '/patient/doctors' : '/doctors'));
  protected readonly totalDoctors = computed(() => this.doctors.doctors().length);

  protected readonly crumbs = computed<Crumb[]>(() => [
    this.inPatientArea
      ? { label: this.i18n.t('nav.dashboard'), link: '/patient/dashboard' }
      : { label: this.i18n.t('nav.home'), link: '/' },
    { label: this.i18n.t('nav.specializations') },
  ]);

  protected readonly rows = computed<SpecRow[]>(() => {
    const lang = this.i18n.lang();
    return this.doctors.specializations().map((spec) => {
      const count = this.doctors.countFor(spec.id);
      const countLabel =
        count === 0
          ? this.i18n.t('doctors.specs.countNone')
          : count === 1
            ? this.i18n.t('doctors.specs.countOne')
            : this.i18n.t('doctors.specs.count', { n: formatNumber(count, lang) });
      return { spec, count, countLabel };
    });
  });

  protected readonly shown = computed<SpecRow[]>(() => {
    const words = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return this.rows();
    return this.rows().filter(({ spec }) => {
      const hay = [spec.name, spec.specialist, spec.description, ...spec.commonConcerns]
        .flatMap((l) => [l.en, l.hi])
        .join(' ')
        .toLowerCase();
      return words.every((w) => hay.includes(w));
    });
  });
}
