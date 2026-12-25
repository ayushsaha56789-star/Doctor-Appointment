import { ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import type { ConsultMode, Doctor, DoctorStatus, ID, L10n, PortraitSeed } from '@models';
import { AdminService, adminQuery } from '@services/admin.service';
import { AppointmentService } from '@services/appointment.service';
import { DoctorService } from '@services/doctor.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Menu } from '@shared/ui/menu';
import { PageHeader } from '@shared/ui/page-header';
import { Pagination } from '@shared/ui/pagination';
import { SearchInput } from '@shared/ui/search-input';
import { Skeleton } from '@shared/ui/skeleton';
import { StatusBadge } from '@shared/ui/status-badge';
import { type DoctorAction, injectDoctorActions } from './admin-doctor-actions';
import { AdminLoadFailed } from './admin-load-failed';
import { serverList } from './admin-server';
import { matches } from './admin-utils';
import './admin-doctors.i18n';

const PAGE_SIZE = 10;
const STATUSES: readonly DoctorStatus[] = ['active', 'pending', 'inactive'];
const SORTS = ['newest', 'name', 'rating', 'experience', 'fee', 'appointments'] as const;
type Sort = (typeof SORTS)[number];
const STATUS_ICON: Record<DoctorStatus | '', string> = { '': 'list', active: 'badge-check', pending: 'hourglass', inactive: 'ban' };

/** A doctor as the table shows them (from the server's page, or worked out in the browser). */
interface DoctorRow {
  id: ID;
  name: string;
  gender: Doctor['gender'];
  portrait: PortraitSeed;
  spec: string;
  subSpecialty?: string;
  registrationNo: string;
  hospitalName: string;
  city: string;
  experienceYears: number;
  fee: number;
  videoFee?: number;
  modes: ConsultMode[];
  rating: number;
  reviewCount: number;
  appointments: number;
  status: DoctorStatus;
}

/** Admin: every doctor (any status) with search, filters, sort and verify / deactivate actions. */
@Component({
  selector: 'me-admin-doctors-page',
  imports: [RouterLink, TPipe, L10nPipe, FORMAT_PIPES, AdminLoadFailed, DoctorPortrait, EmptyState, Icon, Menu, PageHeader, Pagination, SearchInput, Skeleton, StatusBadge],
  styleUrl: './admin.scss',
  template: `
    <div class="container">
      <me-page-header
        [title]="'adm.doctors.title' | t"
        [description]="'adm.doctors.desc' | t"
        [eyebrow]="'adm.eyebrow' | t"
        icon="stethoscope"
        tone="teal"
        [crumbs]="crumbs()"
      >
        @if (!api()) {
          <a class="btn btn-primary" routerLink="/admin/doctors/new"><me-icon name="user-plus" />{{ 'adm.doctors.add' | t }}</a>
        }
      </me-page-header>

      @if (pendingCount() && status() !== 'pending') {
        <div class="alert warning pending" role="status" animate.enter="anim-fade-down">
          <me-icon name="hourglass" />
          <p>{{ pendingCount() === 1 ? ('adm.doctors.pendingBannerOne' | t) : ('adm.doctors.pendingBanner' | t: { n: pendingCount() }) }}</p>
          <button type="button" class="btn btn-sm btn-secondary" (click)="status.set('pending')">{{ 'adm.doctors.showPending' | t }}</button>
        </div>
      }

      <div class="chips" role="group" [attr.aria-label]="'adm.col.status' | t">
        @for (c of statusChips(); track c.value; let i = $index) {
          <button type="button" class="chip" [attr.aria-pressed]="status() === c.value" (click)="status.set(c.value)" animate.enter="anim-fade-up" [style.--i]="i">
            <me-icon [name]="c.icon" [size]="16" />
            {{ c.label }}
            @if (!waiting()) {
              <span class="chip-count">{{ c.count | num }}</span>
            }
          </button>
        }
      </div>

      <div class="card filter-card">
        <div class="filters">
          <div class="field wide">
            <span class="field-label" aria-hidden="true">{{ 'adm.search' | t }}</span>
            <me-search-input [(value)]="q" [label]="'adm.doctors.searchLabel' | t" [placeholder]="'adm.doctors.searchPh' | t" />
          </div>
          <div class="field">
            <label class="field-label" for="ad-spec">{{ 'adm.col.specialization' | t }}</label>
            <select id="ad-spec" class="select" (change)="spec.set($any($event.target).value)">
              <option value="" [selected]="spec() === ''">{{ 'adm.allSpecializations' | t }}</option>
              @for (s of specOptions(); track s.id) {
                <option [value]="s.id" [selected]="spec() === s.id">{{ s.name | l10n }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="ad-status">{{ 'adm.col.status' | t }}</label>
            <select id="ad-status" class="select" (change)="status.set($any($event.target).value)">
              <option value="" [selected]="status() === ''">{{ 'adm.allStatuses' | t }}</option>
              @for (s of statuses; track s) {
                <option [value]="s" [selected]="status() === s">{{ 'status.' + s | t }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="ad-sort">{{ 'adm.doctors.sort' | t }}</label>
            <select id="ad-sort" class="select" (change)="sort.set($any($event.target).value)">
              @for (s of sorts; track s) {
                <option [value]="s" [selected]="sort() === s">{{ 'adm.doctors.sort.' + s | t }}</option>
              }
            </select>
          </div>
        </div>
      </div>

      <div class="toolbar">
        <p class="result-line" aria-live="polite">
          @if (!waiting()) {
            {{ total() === 1 ? ('adm.resultOne' | t) : ('adm.resultCount' | t: { n: (total() | num) }) }}
          }
          <span class="hint-inline"><me-icon name="info" [size]="14" />{{ 'adm.doctors.visibleHint' | t }}</span>
        </p>
        @if (hasFilters()) {
          <button type="button" class="btn btn-ghost btn-sm" (click)="clearFilters()"><me-icon name="x" [size]="16" />{{ 'adm.clearFilters' | t }}</button>
        }
      </div>

      @if (list.failed() && !list.value()) {
        <me-admin-load-failed (retry)="list.reload()" />
      } @else if (waiting()) {
        <div class="card"><me-skeleton variant="list" [count]="6" /></div>
      } @else if (pageRows().length) {
        <div class="table-wrap rtable" [attr.aria-busy]="list.loading()">
          <table class="table">
            <caption class="sr-only">{{ 'adm.doctors.title' | t }}</caption>
            <thead>
              <tr>
                <th scope="col">{{ 'adm.col.doctor' | t }}</th>
                <th scope="col">{{ 'adm.col.hospital' | t }}</th>
                <th scope="col" class="num">{{ 'adm.col.experience' | t }}</th>
                <th scope="col" class="num">{{ 'adm.col.fee' | t }}</th>
                <th scope="col" class="num">{{ 'adm.col.rating' | t }}</th>
                <th scope="col" class="num">{{ 'adm.col.appointments' | t }}</th>
                <th scope="col">{{ 'adm.col.status' | t }}</th>
                <th scope="col"><span class="sr-only">{{ 'adm.col.actions' | t }}</span></th>
              </tr>
            </thead>
            <tbody>
              @for (d of pageRows(); track d.id; let i = $index) {
                <tr [style.--i]="i" [class.is-pending]="d.status === 'pending'">
                  <td class="lead-cell">
                    <div class="person">
                      <me-doctor-portrait [seed]="d.portrait" [gender]="d.gender" [size]="44" [name]="d.name" />
                      <span class="min0">
                        <a class="name" [routerLink]="['/admin/doctors', d.id]">{{ d.name }}</a>
                        <span class="sub">{{ d.spec }}@if (d.subSpecialty) { · {{ d.subSpecialty }}}</span>
                        <span class="sub mono">{{ d.registrationNo }}</span>
                      </span>
                    </div>
                  </td>
                  <td class="hosp" [attr.data-label]="'adm.col.hospital' | t">
                    <span class="cell-stack">
                      <span>{{ d.hospitalName }}</span>
                      <span class="sub">{{ d.city }}</span>
                    </span>
                  </td>
                  <td class="num" [attr.data-label]="'adm.col.experience' | t">{{ 'adm.doctors.years' | t: { n: d.experienceYears } }}</td>
                  <td class="num" [attr.data-label]="'adm.col.fee' | t">
                    <span class="cell-stack end">
                      <span>{{ d.fee | inr }}</span>
                      @if (d.modes.includes('video')) {
                        <span class="sub">{{ 'adm.doctors.video' | t: { fee: (d.videoFee ?? d.fee | inr) } }}</span>
                      }
                    </span>
                  </td>
                  <td class="num" [attr.data-label]="'adm.col.rating' | t">
                    @if (d.reviewCount) {
                      <span class="rating"><me-icon name="star" fill [size]="14" />{{ d.rating.toFixed(1) }}</span>
                      <span class="sub">({{ d.reviewCount | num }})</span>
                    } @else {
                      <span class="badge info">{{ 'adm.doctors.new' | t }}</span>
                    }
                  </td>
                  <td class="num" [attr.data-label]="'adm.col.appointments' | t">{{ d.appointments | num }}</td>
                  <td [attr.data-label]="'adm.col.status' | t"><me-status-badge [status]="d.status" /></td>
                  <td class="actions-cell">
                    <div class="row-actions">
                      @if (d.status === 'pending') {
                        <button type="button" class="btn btn-success btn-sm" [disabled]="busy(d)" [attr.aria-busy]="busy(d)" (click)="act(d, 'verify')">
                          <me-icon name="badge-check" [size]="16" />{{ 'adm.doc.verify' | t }}
                        </button>
                      } @else if (d.status !== 'active') {
                        <button type="button" class="btn btn-secondary btn-sm" [disabled]="busy(d)" [attr.aria-busy]="busy(d)" (click)="act(d, 'reactivate')">
                          {{ 'adm.doc.reactivate' | t }}
                        </button>
                      }
                      <a class="icon-btn sm" [routerLink]="['/admin/doctors', d.id]" [attr.aria-label]="'adm.doctors.edit' | t: { name: d.name }" [attr.title]="'common.edit' | t">
                        <me-icon name="pencil" [size]="17" />
                      </a>
                      <me-menu icon="more-vertical" align="end" [label]="'adm.doctors.more' | t: { name: d.name }">
                        <a class="me-menu-item" [routerLink]="['/admin/doctors', d.id]"><me-icon name="pencil" [size]="16" />{{ 'common.edit' | t }}</a>
                        @if (d.status === 'active') {
                          <a class="me-menu-item" [routerLink]="['/doctors', d.id]"><me-icon name="external-link" [size]="16" />{{ 'adm.viewPublic' | t }}</a>
                        }
                        @if (d.status === 'pending') {
                          <button type="button" class="me-menu-item danger" (click)="act(d, 'reject')"><me-icon name="user-x" [size]="16" />{{ 'adm.doc.reject' | t }}</button>
                        }
                        @if (d.status === 'active') {
                          <button type="button" class="me-menu-item danger" [disabled]="busy(d)" (click)="act(d, 'deactivate')"><me-icon name="ban" [size]="16" />{{ 'adm.doc.deactivate' | t }}</button>
                        }
                      </me-menu>
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <me-pagination [total]="total()" [pageSize]="pageSize" [(page)]="page" />
      } @else {
        <me-empty-state icon="search-x" [title]="'adm.noMatch' | t" [message]="'adm.noMatchHint' | t">
          @if (hasFilters()) {
            <button type="button" class="btn btn-secondary" (click)="clearFilters()">{{ 'adm.clearFilters' | t }}</button>
          }
        </me-empty-state>
      }
    </div>
  `,
  styles: `
    @use 'mixins' as *;
    .pending {
      align-items: center;
      margin-bottom: 1rem;
      p {
        flex: 1;
        margin: 0;
        font-weight: 600;
      }
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-bottom: 1rem;
    }
    .chip-count {
      min-width: 1.6rem;
      padding: 0 0.4rem;
      border-radius: var(--radius-full);
      background: var(--surface-2);
      color: var(--text-muted);
      font-size: 0.78rem;
      font-weight: 700;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .chip[aria-pressed='true'] .chip-count {
      background: color-mix(in srgb, currentColor 16%, transparent);
      color: inherit;
    }
    .hint-inline {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      margin-left: 0.5rem;
      color: var(--text-faint);
    }
    .min0 {
      min-width: 0;
    }
    .cell-stack {
      display: grid;
      gap: 0.05rem;
      &.end {
        justify-items: end;
      }
      .sub {
        color: var(--text-muted);
        font-size: 0.8rem;
      }
    }
    .rating {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      font-weight: 650;
      me-icon {
        color: var(--warning);
      }
    }
    td > .sub {
      display: block;
      color: var(--text-muted);
      font-size: 0.78rem;
    }
    tr.is-pending {
      background: color-mix(in srgb, var(--warning) 6%, transparent);
    }
    .icon-btn.sm {
      width: 2.1rem;
      height: 2.1rem;
    }
    @include up(md) {
      td.hosp {
        min-width: 10.5rem;
      }
    }
    .me-menu-item.danger {
      color: var(--danger);
    }
    me-pagination {
      display: block;
      margin-top: 1rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDoctorsPage {
  private readonly doctors = inject(DoctorService);
  private readonly appointments = inject(AppointmentService);
  private readonly admin = inject(AdminService);
  private readonly i18n = inject(I18nService);
  protected readonly api = inject(BackendService).isApi;
  /** With the server: approving or deactivating reads the page again. */
  private readonly actions = injectDoctorActions(() => this.list.reload());

  protected readonly statuses = STATUSES;
  protected readonly sorts = SORTS;
  protected readonly pageSize = PAGE_SIZE;

  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  protected readonly q = signal(this.query.get('q') ?? '');
  protected readonly status = signal<DoctorStatus | ''>(STATUSES.find((s) => s === this.query.get('status')) ?? '');
  protected readonly spec = signal(this.query.get('spec') ?? '');
  protected readonly sort = signal<Sort>('newest');

  private readonly filterKey = computed(() => [this.q(), this.status(), this.spec(), this.sort()].join('|'));
  protected readonly page = linkedSignal({ source: this.filterKey, computation: () => 1 });

  private readonly filters = computed(() => adminQuery({ status: this.status(), spec: this.spec(), q: this.q().trim(), sort: this.sort() }));

  /** With the server: this page of doctors, and every doctor by status. */
  protected readonly list = serverList(
    () => (this.api() ? { ...this.filters(), page: this.page() - 1, size: PAGE_SIZE } : null),
    (q, signal) => this.admin.doctors(q, signal),
  );

  /** With the server: every specialization, inactive ones too, for the filter. */
  private readonly serverSpecs = serverList(
    () => (this.api() ? {} : null),
    () => this.admin.specializations(),
  );

  protected readonly waiting = computed(() => this.api() && !this.list.value());

  protected readonly crumbs = computed(() => [{ label: this.i18n.t('adm.crumb.dashboard'), link: '/admin/dashboard' }, { label: this.i18n.t('adm.doctors.title') }]);

  protected readonly specOptions = computed(() => {
    const specs: readonly { id: string; name: L10n }[] = this.api() ? (this.serverSpecs.value() ?? []) : this.doctors.allSpecializations();
    return [...specs].sort((a, b) => this.i18n.l(a.name).localeCompare(this.i18n.l(b.name)));
  });

  private readonly apptCounts = computed(() => {
    const m = new Map<string, number>();
    if (this.api()) return m;
    for (const a of this.appointments.all()) m.set(a.doctorId, (m.get(a.doctorId) ?? 0) + 1);
    return m;
  });

  /** Every doctor by status (not only those the filters show). */
  private readonly statusCounts = computed(() => {
    if (this.api()) return this.list.value()?.statuses ?? { all: 0, active: 0, pending: 0, inactive: 0 };
    const all = this.doctors.all();
    const count = (status: DoctorStatus) => all.filter((d) => d.status === status).length;
    return { all: all.length, active: count('active'), pending: count('pending'), inactive: count('inactive') };
  });

  protected readonly pendingCount = computed(() => this.statusCounts().pending);

  protected readonly statusChips = computed(() => {
    const counts = this.statusCounts();
    return (['', ...STATUSES] as const).map((value) => ({
      value,
      label: value ? this.i18n.t('status.' + value) : this.i18n.t('adm.allStatuses'),
      icon: STATUS_ICON[value],
      count: value ? counts[value] : counts.all,
    }));
  });

  /** Browser-only: every match, sorted. */
  private readonly filtered = computed(() => {
    if (this.api()) return [];
    const q = this.q().trim();
    const status = this.status();
    const spec = this.spec();
    const counts = this.apptCounts();
    const rows = this.doctors.all().filter((d) => {
      if (status && d.status !== status) return false;
      if (spec && d.specializationId !== spec) return false;
      if (!q) return true;
      const h = this.doctors.hospital(d.hospitalId);
      const s = this.doctors.specialization(d.specializationId);
      return matches(q, d.name, d.registrationNo, d.subSpecialty, h?.name, h?.city, s?.name.en, s?.name.hi);
    });
    const by: Record<Sort, (a: Doctor, b: Doctor) => number> = {
      newest: (a, b) => b.joinedAt.localeCompare(a.joinedAt) || a.name.localeCompare(b.name),
      name: (a, b) => plainName(a).localeCompare(plainName(b)),
      rating: (a, b) => b.rating - a.rating || b.reviewCount - a.reviewCount,
      experience: (a, b) => b.experienceYears - a.experienceYears,
      fee: (a, b) => a.fee - b.fee,
      appointments: (a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0),
    };
    return rows.sort(by[this.sort()]);
  });

  protected readonly total = computed(() => (this.api() ? (this.list.value()?.total ?? 0) : this.filtered().length));

  protected readonly pageRows = computed<DoctorRow[]>(() => {
    if (this.api()) return (this.list.value()?.items ?? []).map((d) => ({ ...d, spec: this.i18n.l(d.specialization) }));
    const start = (this.page() - 1) * PAGE_SIZE;
    return this.filtered()
      .slice(start, start + PAGE_SIZE)
      .map((d) => this.row(d));
  });

  protected readonly hasFilters = computed(() => !!(this.q().trim() || this.status() || this.spec()));

  constructor() {
    // With the server: a change can empty the last page (approving its only doctor); show the one before.
    effect(() => {
      const v = this.list.value();
      if (v && !v.items.length && v.total > 0) this.page.set(Math.ceil(v.total / PAGE_SIZE));
    });
  }

  protected clearFilters(): void {
    this.q.set('');
    this.status.set('');
    this.spec.set('');
  }

  protected busy(d: DoctorRow): boolean {
    return this.actions.busy().has(d.id);
  }

  protected act(d: DoctorRow, action: DoctorAction): void {
    void this.actions.run(d, action);
  }

  private row(d: Doctor): DoctorRow {
    const h = this.doctors.hospital(d.hospitalId);
    return {
      id: d.id,
      name: d.name,
      gender: d.gender,
      portrait: d.portrait,
      spec: this.i18n.l(this.doctors.specialization(d.specializationId)?.name),
      subSpecialty: d.subSpecialty,
      registrationNo: d.registrationNo,
      hospitalName: h?.name ?? '',
      city: h?.city ?? '',
      experienceYears: d.experienceYears,
      fee: d.fee,
      videoFee: d.videoFee,
      modes: d.modes,
      rating: d.rating,
      reviewCount: d.reviewCount,
      appointments: this.apptCounts().get(d.id) ?? 0,
      status: d.status,
    };
  }
}

function plainName(d: Doctor): string {
  return d.name.replace(/^Dr\.?\s*/i, '');
}
