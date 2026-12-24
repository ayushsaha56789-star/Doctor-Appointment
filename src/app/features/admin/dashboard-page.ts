import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { ClockService } from '@core/clock.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import type { ActivityLog, Doctor, ID, ISODate, PortraitSeed } from '@models';
import { AdminService } from '@services/admin.service';
import { AppointmentService } from '@services/appointment.service';
import { AuthService } from '@services/auth.service';
import { DbService } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { UserService } from '@services/user.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { ChartView, type ChartSeries } from '@shared/ui/chart';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { StatCard } from '@shared/ui/stat-card';
import { formatDate, formatPercent } from '@shared/utils/format';
import { injectDoctorActions } from './admin-doctor-actions';
import { AdminLoadFailed } from './admin-load-failed';
import { serverList } from './admin-server';
import { actionLabel, localDate, recentDays, recentWeeks, weekStart } from './admin-utils';
import './admin-dashboard.i18n';

const LEVEL_ICON: Record<ActivityLog['level'], string> = { info: 'info', warning: 'triangle-alert', critical: 'shield-alert' };

/** A doctor waiting for approval, as the list shows them. */
interface PendingRow {
  id: ID;
  name: string;
  gender: Doctor['gender'];
  portrait: PortraitSeed;
  registrationNo: string;
  qualifications: string[];
  joinedAt: ISODate;
  spec: string;
  place: string;
}

/** The stat cards before the server's first answer. */
const EMPTY_TOTALS = { patients: 0, doctors: 0, pendingDoctors: 0, appointments: 0, pending: 0, completed: 0, cancelled: 0, revenue: 0, platformFees: 0 };

/** Admin home: headline numbers, four charts, pending approvals and recent activity. */
@Component({
  selector: 'me-admin-dashboard-page',
  imports: [RouterLink, TPipe, FORMAT_PIPES, AdminLoadFailed, ChartView, DoctorPortrait, EmptyState, Icon, PageHeader, StatCard],
  styleUrl: './admin.scss',
  template: `
    <div class="container">
      <me-page-header
        [title]="'adm.dash.title' | t"
        [description]="'adm.dash.desc' | t"
        [eyebrow]="greeting()"
        icon="layout-dashboard"
        tone="navy"
      >
        <a class="btn btn-secondary" routerLink="/admin/reports"><me-icon name="chart-column" />{{ 'adm.dash.reports' | t }}</a>
        @if (!api()) {
          <a class="btn btn-primary" routerLink="/admin/doctors/new"><me-icon name="user-plus" />{{ 'adm.doctors.add' | t }}</a>
        }
      </me-page-header>

      @if (server.failed() && !server.value()) {
        <me-admin-load-failed class="load-failed" (retry)="server.reload()" />
      }

      @if (pending().length) {
        <div class="alert warning pending-alert" role="status" animate.enter="anim-fade-down">
          <me-icon name="badge-check" />
          <p>{{ pending().length === 1 ? ('adm.dash.pendingAlertOne' | t) : ('adm.dash.pendingAlert' | t: { n: pending().length }) }}</p>
          <a class="btn btn-sm btn-secondary" href="#approvals" (click)="jump($event)">{{ 'adm.dash.reviewNow' | t }}</a>
        </div>
      }

      <section class="stats" [attr.aria-label]="'adm.dash.title' | t">
        @for (s of statCards(); track s.key; let i = $index) {
          <me-stat-card
            animate.enter="anim-fade-up"
            [style.--i]="i"
            [label]="s.label"
            [value]="s.value"
            [format]="s.format"
            [icon]="s.icon"
            [tone]="s.tone"
            [hint]="s.hint"
            [trend]="s.trend"
            [link]="s.link"
          />
        }
      </section>
      <p class="sim-line sim-note">
        <span class="sim-tag"><me-icon name="info" [size]="14" />{{ 'adm.simTag' | t }}</span>
        {{ 'adm.simNote' | t }}
      </p>

      <div class="charts">
        <section class="card chart-card wide" animate.enter="anim-fade-up" style="--i: 1">
          <div class="card-head">
            <div>
              <h2>{{ 'adm.dash.chart.trend' | t }}</h2>
              <p class="muted small">{{ 'adm.dash.chart.trendDesc' | t }}</p>
            </div>
          </div>
          <me-chart
            [title]="'adm.dash.chart.trend' | t"
            [labels]="trendLabels()"
            [series]="trendSeries()"
            [categoryLabel]="'adm.dash.chart.day' | t"
            [height]="280"
          />
        </section>

        <section class="card chart-card" animate.enter="anim-fade-up" style="--i: 2">
          <div class="card-head">
            <div>
              <h2>{{ 'adm.dash.chart.bySpec' | t }}</h2>
              <p class="muted small">{{ 'adm.dash.chart.bySpecDesc' | t }}</p>
            </div>
          </div>
          <me-chart
            type="hbar"
            [title]="'adm.dash.chart.bySpec' | t"
            [labels]="specChart().labels"
            [series]="specChart().series"
            [categoryLabel]="'adm.col.specialization' | t"
            [height]="380"
          />
        </section>

        <section class="card chart-card" animate.enter="anim-fade-up" style="--i: 3">
          <div class="card-head">
            <div>
              <h2>{{ 'adm.dash.chart.revenue' | t }}</h2>
              <p class="muted small">{{ 'adm.dash.chart.revenueDesc' | t }}</p>
            </div>
            <span class="sim-tag">{{ 'adm.simTag' | t }}</span>
          </div>
          <me-chart
            type="bar"
            format="inr"
            [title]="'adm.dash.chart.revenue' | t"
            [labels]="revenueLabels()"
            [series]="revenueSeries()"
            [categoryLabel]="'adm.dash.chart.week' | t"
            [height]="380"
          />
        </section>

        <section class="card chart-card wide" animate.enter="anim-fade-up" style="--i: 4">
          <div class="card-head">
            <div>
              <h2>{{ 'adm.dash.chart.users' | t }}</h2>
              <p class="muted small">{{ 'adm.dash.chart.usersDesc' | t }}</p>
            </div>
          </div>
          <me-chart
            type="bar"
            [title]="'adm.dash.chart.users' | t"
            [labels]="userLabels()"
            [series]="userSeries()"
            [categoryLabel]="'adm.dash.chart.week' | t"
            [height]="260"
          />
        </section>
      </div>

      <div class="split">
        <section id="approvals" class="card approvals" tabindex="-1" animate.enter="anim-fade-up">
          <div class="card-head">
            <div>
              <h2>
                {{ 'adm.dash.approvals' | t }}
                @if (pending().length) {
                  <span class="badge warning">{{ pending().length | num }}</span>
                }
              </h2>
              <p class="muted small">{{ 'adm.dash.approvalsDesc' | t }}</p>
            </div>
          </div>
          @if (pending().length) {
            <ul class="list-plain approval-list" aria-live="polite">
              @for (d of pending(); track d.id; let i = $index) {
                <li class="approval" animate.enter="anim-fade-up" animate.leave="anim-fade-out" [style.--i]="i">
                  <me-doctor-portrait [seed]="d.portrait" [gender]="d.gender" [size]="56" [name]="d.name" />
                  <div class="who">
                    <a class="name" [routerLink]="['/admin/doctors', d.id]">{{ d.name }}</a>
                    <span class="sub">{{ d.spec }} · {{ d.place }}</span>
                    <span class="sub mono">{{ d.registrationNo }}</span>
                    <span class="sub">{{ d.qualifications.join(', ') }} · {{ 'adm.doc.applied' | t: { date: (d.joinedAt | dateLabel: 'medium') } }}</span>
                  </div>
                  <div class="row-actions">
                    <a class="btn btn-ghost btn-sm" [routerLink]="['/admin/doctors', d.id]">{{ 'adm.doc.review' | t }}</a>
                    <button
                      type="button"
                      class="btn btn-danger-soft btn-sm"
                      [disabled]="actions.busy().has(d.id)"
                      (click)="act(d, 'reject')"
                    >
                      {{ 'adm.doc.reject' | t }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-success btn-sm"
                      [disabled]="actions.busy().has(d.id)"
                      [attr.aria-busy]="actions.busy().has(d.id)"
                      (click)="act(d, 'verify')"
                    >
                      @if (actions.busy().has(d.id)) {
                        <span class="spinner sm" aria-hidden="true"></span>
                      } @else {
                        <me-icon name="badge-check" [size]="16" />
                      }
                      {{ 'adm.doc.approve' | t }}
                    </button>
                  </div>
                </li>
              }
            </ul>
          } @else {
            <me-empty-state compact icon="badge-check" tone="green" [title]="'adm.dash.noApprovals' | t" [message]="'adm.dash.noApprovalsMsg' | t" />
          }
        </section>

        <section class="card activity" animate.enter="anim-fade-up" style="--i: 1">
          <div class="card-head">
            <h2>{{ 'adm.dash.activity' | t }}</h2>
            <a class="card-link" routerLink="/admin/activity">{{ 'common.viewAll' | t }}<me-icon name="arrow-right" [size]="16" /></a>
          </div>
          @if (recent().length) {
            <ol class="list-plain feed">
              @for (a of recent(); track a.id) {
                <li class="feed-item" [class]="a.level">
                  <span class="lvl" [attr.aria-label]="'adm.level.' + a.level | t"><me-icon [name]="levelIcon(a.level)" [size]="16" /></span>
                  <div class="feed-body">
                    <p class="feed-title">{{ label(a.action) }}@if (a.target) {<span class="muted"> · {{ a.target }}</span>}</p>
                    <p class="feed-meta">
                      {{ a.actorName }} · {{ a.actorRole === 'system' ? ('adm.role.system' | t) : ('role.' + a.actorRole | t) }} ·
                      <time [attr.datetime]="a.at">{{ a.at | timeAgo }}</time>
                    </p>
                  </div>
                </li>
              }
            </ol>
          } @else {
            <me-empty-state compact icon="history" [title]="'adm.dash.noActivity' | t" />
          }
        </section>
      </div>

      <nav class="manage" [attr.aria-label]="'adm.dash.manage' | t">
        @for (l of links; track l.link; let i = $index) {
          <a class="card manage-link" data-glow [routerLink]="l.link" animate.enter="anim-fade-up" [style.--i]="i">
            <span class="icon-tile sm" [class]="l.tone"><me-icon [name]="l.icon" [size]="18" /></span>
            <span>{{ l.label | t }}</span>
            <me-icon class="go" name="arrow-right" [size]="16" />
          </a>
        }
      </nav>
    </div>
  `,
  styles: `
    @use 'mixins' as *;
    .load-failed {
      display: block;
      margin-bottom: 1rem;
    }
    .pending-alert {
      align-items: center;
      margin-bottom: 1.25rem;
      p {
        flex: 1;
        margin: 0;
        font-weight: 600;
      }
    }
    .stats {
      display: grid;
      gap: 1rem;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      @include up(lg) {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
    }
    .sim-note {
      margin: 0.85rem 0 1.5rem;
    }
    .charts {
      display: grid;
      gap: 1.25rem;
      grid-template-columns: minmax(0, 1fr);
      margin-bottom: 1.5rem;
      @include up(lg) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        .wide {
          grid-column: span 2;
        }
      }
    }
    .chart-card {
      min-width: 0;
      transition: box-shadow var(--dur-2) var(--ease-out);
      &:hover {
        box-shadow: var(--shadow-md);
      }
      .card-head {
        align-items: flex-start;
      }
      h2 {
        margin: 0;
      }
      p {
        margin: 0.15rem 0 0;
      }
    }
    .split {
      display: grid;
      gap: 1.25rem;
      grid-template-columns: minmax(0, 1fr);
      margin-bottom: 1.5rem;
      @include up(lg) {
        grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
      }
    }
    .approvals {
      scroll-margin-top: calc(var(--header-h) + 1rem);
      h2 {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        margin: 0;
      }
      .card-head p {
        margin: 0.2rem 0 0;
      }
      &:focus {
        outline: none;
      }
      &:focus-visible {
        box-shadow: var(--focus-ring);
      }
    }
    .approval-list {
      display: grid;
      gap: 0.75rem;
      margin: 0;
      padding: 0;
      container-type: inline-size;
    }
    .approval {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 0.75rem 1rem;
      align-items: center;
      padding: 0.9rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface-2);
      transition:
        transform var(--dur-2) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out);
      &:hover {
        transform: translateY(-2px);
        box-shadow: var(--shadow-sm);
      }
      .row-actions {
        grid-column: 1 / -1;
        justify-content: flex-end;
        padding-top: 0.65rem;
        border-top: 1px solid var(--border);
      }
      @container (min-width: 40rem) {
        grid-template-columns: auto minmax(0, 1fr) auto;
        .row-actions {
          grid-column: auto;
          padding-top: 0;
          border-top: 0;
        }
      }
    }
    .who {
      display: grid;
      gap: 0.1rem;
      min-width: 0;
      .name {
        font-weight: 650;
        color: var(--text);
        text-decoration: none;
        &:hover {
          color: var(--primary);
          text-decoration: underline;
        }
      }
      .sub {
        color: var(--text-muted);
        font-size: 0.82rem;
        overflow-wrap: anywhere;
      }
    }
    .spinner.sm {
      width: 1rem;
      height: 1rem;
    }
    .activity .card-head h2 {
      margin: 0;
    }
    .feed {
      display: grid;
      gap: 0.2rem;
      margin: 0;
      padding: 0;
    }
    .feed-item {
      display: flex;
      gap: 0.75rem;
      padding: 0.6rem 0.4rem;
      border-radius: var(--radius-sm);
      transition: background-color var(--dur-2) var(--ease-out);
      &:hover {
        background: var(--surface-2);
      }
    }
    .lvl {
      display: inline-grid;
      place-items: center;
      flex-shrink: 0;
      width: 2rem;
      height: 2rem;
      border-radius: 50%;
      background: var(--info-soft);
      color: var(--info);
    }
    .warning .lvl {
      background: var(--warning-soft);
      color: var(--warning);
    }
    .critical .lvl {
      background: var(--danger-soft);
      color: var(--danger);
    }
    .feed-body {
      min-width: 0;
    }
    .feed-title {
      margin: 0;
      font-size: 0.92rem;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .feed-meta {
      margin: 0.1rem 0 0;
      color: var(--text-muted);
      font-size: 0.8rem;
    }
    .manage {
      display: grid;
      gap: 0.85rem;
      grid-template-columns: repeat(auto-fill, minmax(min(13rem, 100%), 1fr));
      @include up(lg) {
        grid-template-columns: repeat(3, 1fr);
      }
    }
    .manage-link {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.85rem 1rem;
      color: var(--text);
      font-weight: 600;
      text-decoration: none;
      transition:
        transform var(--dur-2) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out);
      .go {
        margin-left: auto;
        color: var(--text-muted);
        transition: transform var(--dur-2) var(--ease-out);
      }
      &:hover {
        transform: translateY(-3px);
        box-shadow: var(--shadow-md);
        border-color: color-mix(in srgb, var(--primary) 35%, var(--border));
        .go {
          transform: translateX(3px);
          color: var(--primary);
        }
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDashboardPage {
  private readonly users = inject(UserService);
  private readonly doctors = inject(DoctorService);
  private readonly appointments = inject(AppointmentService);
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  private readonly admin = inject(AdminService);
  protected readonly api = inject(BackendService).isApi;
  /** With the server: approving or rejecting reads the figures again. */
  protected readonly actions = injectDoctorActions(() => this.server.reload());

  /** With the server: the figures, worked out there. */
  protected readonly server = serverList(
    () => (this.api() ? {} : null),
    () => this.admin.stats(),
  );
  private readonly stats = computed(() => this.server.value());

  protected readonly links = [
    { link: '/admin/doctors', label: 'adm.dash.link.doctors', icon: 'stethoscope', tone: 'teal' },
    { link: '/admin/patients', label: 'adm.dash.link.patients', icon: 'users', tone: 'blue' },
    { link: '/admin/appointments', label: 'adm.dash.link.appointments', icon: 'calendar-check', tone: 'purple' },
    { link: '/admin/specializations', label: 'adm.dash.link.specializations', icon: 'layout-grid', tone: 'pink' },
    { link: '/admin/users', label: 'adm.dash.link.users', icon: 'user-cog', tone: 'navy' },
    { link: '/admin/activity', label: 'adm.dash.link.activity', icon: 'history', tone: 'amber' },
  ];

  protected readonly greeting = computed(() => {
    const name = this.auth.user()?.name?.split(' ')[0];
    return name ? this.i18n.t('adm.dash.greeting', { name }) : this.i18n.t('adm.eyebrow');
  });

  protected readonly pending = computed<PendingRow[]>(() => {
    if (this.api()) {
      return (this.stats()?.pendingDoctors ?? []).map((d) => ({
        ...d,
        spec: this.i18n.l(d.specialization),
        place: [d.hospitalName, d.hospitalCity].filter(Boolean).join(', '),
      }));
    }
    return this.doctors
      .all()
      .filter((d) => d.status === 'pending')
      .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))
      .map((d) => ({ ...d, spec: this.specName(d), place: this.hospitalLine(d) }));
  });

  protected readonly recent = computed(() => (this.api() ? (this.stats()?.recentActivity ?? []) : this.users.activity().slice(0, 7)));

  private readonly last30 = computed(() => (this.api() ? (this.stats()?.days.map((d) => d.date) ?? []) : recentDays(this.clock.today(), 30)));

  /** Appointments per visit date (all statuses) and completed ones. */
  private readonly perDay = computed(() => {
    const all = new Map<string, number>();
    const done = new Map<string, number>();
    if (this.api()) {
      for (const d of this.stats()?.days ?? []) {
        all.set(d.date, d.all);
        done.set(d.date, d.completed);
      }
      return { all, done };
    }
    for (const a of this.appointments.all()) {
      all.set(a.date, (all.get(a.date) ?? 0) + 1);
      if (a.status === 'completed') done.set(a.date, (done.get(a.date) ?? 0) + 1);
    }
    return { all, done };
  });

  protected readonly trendLabels = computed(() => {
    const lang = this.i18n.lang();
    return this.last30().map((d) => formatDate(d, 'dayMonth', lang));
  });

  protected readonly trendSeries = computed<ChartSeries[]>(() => {
    const { all, done } = this.perDay();
    const days = this.last30();
    return [
      { label: this.i18n.t('adm.dash.chart.all'), data: days.map((d) => all.get(d) ?? 0) },
      { label: this.i18n.t('adm.dash.chart.completed'), data: days.map((d) => done.get(d) ?? 0) },
    ];
  });

  protected readonly specChart = computed(() => {
    if (this.api()) {
      const rows = (this.stats()?.bySpecialization ?? []).filter((r) => r.appointments > 0);
      return {
        labels: rows.map((r) => this.i18n.l(r.name) || r.id),
        series: [{ label: this.i18n.t('adm.dash.chart.apptSeries'), data: rows.map((r) => r.appointments) }] as ChartSeries[],
      };
    }
    const counts = new Map<string, number>();
    for (const a of this.appointments.all()) {
      const spec = this.doctors.byId(a.doctorId)?.specializationId;
      if (spec) counts.set(spec, (counts.get(spec) ?? 0) + 1);
    }
    const rows = [...counts.entries()]
      .map(([id, n]) => ({ label: this.i18n.l(this.doctors.specialization(id)?.name) || id, n }))
      .sort((a, b) => b.n - a.n);
    return {
      labels: rows.map((r) => r.label),
      series: [{ label: this.i18n.t('adm.dash.chart.apptSeries'), data: rows.map((r) => r.n) }] as ChartSeries[],
    };
  });

  /** The week starts of a chart (with the server: its India weeks). */
  private weeks(count: number, server: { weekStart: ISODate }[] | undefined): ISODate[] {
    return this.api() ? (server ?? []).map((w) => w.weekStart) : recentWeeks(this.clock.today(), count);
  }

  protected readonly revenueLabels = computed(() => {
    const lang = this.i18n.lang();
    return this.weeks(8, this.stats()?.revenueByWeek).map((w) => formatDate(w, 'dayMonth', lang));
  });

  protected readonly userLabels = computed(() => {
    const lang = this.i18n.lang();
    return this.weeks(12, this.stats()?.signupsByWeek).map((w) => formatDate(w, 'dayMonth', lang));
  });

  /** Net simulated revenue per week, the same rule as UserService.stats. */
  private readonly revenueByWeek = computed(() => {
    const map = new Map<string, number>();
    for (const p of this.appointments.payments()) {
      const net = p.status === 'success' ? p.amount : p.status === 'refunded' ? p.amount - (p.refundAmount ?? p.amount) : 0;
      if (!net) continue;
      const w = weekStart(localDate(p.createdAt));
      map.set(w, (map.get(w) ?? 0) + net);
    }
    return map;
  });

  protected readonly revenueSeries = computed<ChartSeries[]>(() => {
    if (this.api()) {
      return [{ label: this.i18n.t('adm.dash.chart.revenueSeries'), data: (this.stats()?.revenueByWeek ?? []).map((w) => w.amount) }];
    }
    const map = this.revenueByWeek();
    return [{ label: this.i18n.t('adm.dash.chart.revenueSeries'), data: recentWeeks(this.clock.today(), 8).map((w) => map.get(w) ?? 0) }];
  });

  protected readonly userSeries = computed<ChartSeries[]>(() => {
    if (this.api()) {
      const weeks = this.stats()?.signupsByWeek ?? [];
      return [
        { label: this.i18n.t('adm.dash.chart.patients'), data: weeks.map((w) => w.patients) },
        { label: this.i18n.t('adm.dash.chart.doctors'), data: weeks.map((w) => w.doctors) },
      ];
    }
    const weeks = recentWeeks(this.clock.today(), 12);
    const patients = new Map<string, number>();
    const doctors = new Map<string, number>();
    for (const u of this.db.select('users')()) {
      if (u.role === 'admin') continue;
      const w = weekStart(localDate(u.createdAt));
      const m = u.role === 'doctor' ? doctors : patients;
      m.set(w, (m.get(w) ?? 0) + 1);
    }
    return [
      { label: this.i18n.t('adm.dash.chart.patients'), data: weeks.map((w) => patients.get(w) ?? 0) },
      { label: this.i18n.t('adm.dash.chart.doctors'), data: weeks.map((w) => doctors.get(w) ?? 0) },
    ];
  });

  protected readonly statCards = computed(() => {
    const s = this.api() ? (this.stats()?.totals ?? EMPTY_TOTALS) : this.users.stats();
    const lang = this.i18n.lang();
    const t = (k: string, p?: Record<string, string | number>) => this.i18n.t(k, p);
    const pct = (n: number) => formatPercent(s.appointments ? (n / s.appointments) * 100 : 0, lang, 1);
    const { all } = this.perDay();
    const last14 = this.last30().slice(-14).map((d) => all.get(d) ?? 0);
    const revenueTrend = this.revenueSeries()[0].data;
    return [
      { key: 'patients', label: t('adm.dash.stat.patients'), value: s.patients, format: 'number' as const, icon: 'users', tone: 'blue' as const, hint: t('adm.dash.hint.family'), trend: [] as number[], link: '/admin/patients' },
      { key: 'doctors', label: t('adm.dash.stat.doctors'), value: s.doctors, format: 'number' as const, icon: 'stethoscope', tone: 'teal' as const, hint: t('adm.dash.hint.doctors'), trend: [], link: '/admin/doctors' },
      { key: 'pendingDoctors', label: t('adm.dash.stat.pendingDoctors'), value: s.pendingDoctors, format: 'number' as const, icon: 'badge-check', tone: 'amber' as const, hint: s.pendingDoctors ? t('adm.dash.hint.pending') : t('adm.dash.hint.none'), trend: [], link: '/admin/doctors' },
      { key: 'appointments', label: t('adm.dash.stat.appointments'), value: s.appointments, format: 'number' as const, icon: 'calendar-check', tone: 'purple' as const, hint: t('adm.dash.hint.awaiting', { n: s.pending }), trend: last14, link: '/admin/appointments' },
      { key: 'completed', label: t('adm.dash.stat.completed'), value: s.completed, format: 'number' as const, icon: 'circle-check', tone: 'green' as const, hint: t('adm.dash.hint.completed', { p: pct(s.completed) }), trend: [], link: '/admin/reports' },
      { key: 'cancelled', label: t('adm.dash.stat.cancelled'), value: s.cancelled, format: 'number' as const, icon: 'calendar-x', tone: 'red' as const, hint: t('adm.dash.hint.cancelled', { p: pct(s.cancelled) }), trend: [], link: '/admin/appointments' },
      { key: 'revenue', label: t('adm.dash.stat.revenue'), value: s.revenue, format: 'inr' as const, icon: 'indian-rupee', tone: 'green' as const, hint: t('adm.dash.hint.revenue'), trend: revenueTrend, link: '/admin/reports' },
      { key: 'fees', label: t('adm.dash.stat.fees'), value: s.platformFees, format: 'inr' as const, icon: 'receipt', tone: 'navy' as const, hint: t('adm.dash.hint.fees', { fee: POLICIES.platformFee }), trend: [], link: '/admin/reports' },
    ];
  });

  private specName(d: Doctor): string {
    return this.i18n.l(this.doctors.specialization(d.specializationId)?.name);
  }

  private hospitalLine(d: Doctor): string {
    const h = this.doctors.hospital(d.hospitalId);
    return h ? `${h.name}, ${h.city}` : '';
  }

  protected label(action: string): string {
    return actionLabel(this.i18n, action);
  }

  protected levelIcon(level: ActivityLog['level']): string {
    return LEVEL_ICON[level];
  }

  protected act(d: PendingRow, action: 'verify' | 'reject'): void {
    void this.actions.run(d, action);
  }

  protected jump(e: Event): boolean {
    const el = document.getElementById('approvals');
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el?.focus({ preventScroll: true });
    e.preventDefault();
    return false;
  }
}
