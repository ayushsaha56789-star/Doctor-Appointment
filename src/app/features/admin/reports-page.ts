import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { BackendService } from '@core/api/backend.service';
import { ClockService } from '@core/clock.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import type { Appointment, ISODate } from '@models';
import { type AdminReportRow, AdminService, adminQuery } from '@services/admin.service';
import { AppointmentService } from '@services/appointment.service';
import { DoctorService } from '@services/doctor.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { ChartView, type ChartKind, type ChartSeries } from '@shared/ui/chart';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader, type Crumb } from '@shared/ui/page-header';
import { Pagination } from '@shared/ui/pagination';
import { Segmented, type SegmentOption } from '@shared/ui/segmented';
import { Skeleton } from '@shared/ui/skeleton';
import { StatCard } from '@shared/ui/stat-card';
import { addDays, daysBetween, parseISODate, toISODate } from '@shared/utils/dates';
import { formatDate, formatNumber } from '@shared/utils/format';
import { AdminLoadFailed } from './admin-load-failed';
import { injectServerExport, serverList } from './admin-server';
import { injectCsvExport } from './admin-utils';
import './admin.i18n';
import './admin-reports.i18n';

type Preset = '7' | '30' | '90' | 'month' | 'custom';
type Group = 'day' | 'doctor' | 'spec';

interface ReportRow {
  key: string;
  label: string;
  total: number;
  completed: number;
  cancelled: number;
  noShow: number;
  revenue: number;
}

interface Range {
  from: ISODate;
  to: ISODate;
  error: string | null;
}

const MAX_DAYS = 366;
const PAGE_SIZE = 15;
const CHART_TOP = 12;

function emptyRow(key: string, label: string): ReportRow {
  return { key, label, total: 0, completed: 0, cancelled: 0, noShow: 0, revenue: 0 };
}

function addTo(row: ReportRow, a: Appointment): void {
  row.total++;
  if (a.status === 'completed') row.completed++;
  else if (a.status === 'cancelled' || a.status === 'rejected') row.cancelled++;
  else if (a.status === 'no-show') row.noShow++;
  if (a.paymentStatus === 'paid') row.revenue += a.total;
}

@Component({
  selector: 'me-reports-page',
  imports: [TPipe, FORMAT_PIPES, AdminLoadFailed, PageHeader, Icon, Segmented, Skeleton, StatCard, ChartView, EmptyState, Pagination],
  template: `
    <div class="container">
      <me-page-header
        [title]="'adm.reports.title' | t"
        [description]="'adm.reports.desc' | t"
        [eyebrow]="'adm.eyebrow' | t"
        icon="chart-column"
        tone="blue"
        [crumbs]="crumbs()"
      >
        <button type="button" class="btn btn-secondary" (click)="exportCsv()" [disabled]="!!range().error || waiting()">
          <me-icon name="download" />{{ 'adm.exportCsv' | t }}
        </button>
      </me-page-header>

      <section class="card filter-card controls" [attr.aria-label]="'common.filters' | t">
        <!-- Segmented buttons from sm up; a native select on phones, where five options don't fit. -->
        <div class="control">
          <span class="field-label seg-only" id="rep-range-label">{{ 'adm.reports.range' | t }}</span>
          <label class="field-label select-only" for="rep-range-select">{{ 'adm.reports.range' | t }}</label>
          <me-segmented class="seg-only" [options]="presetOptions()" [value]="preset()" (valueChange)="setPreset($event)" labelledBy="rep-range-label" />
          <select id="rep-range-select" class="select select-only" [value]="preset()" (change)="setPreset($any($event.target).value)">
            @for (o of presetOptions(); track o.value) {
              <option [value]="o.value" [selected]="o.value === preset()">{{ o.label }}</option>
            }
          </select>
          @if (preset() === 'custom') {
            <div class="custom" animate.enter="anim-fade-down">
              <div class="field">
                <label class="field-label" for="rep-from">{{ 'adm.reports.fromDate' | t }}</label>
                <input
                  id="rep-from"
                  class="input"
                  type="date"
                  [value]="customFrom()"
                  [attr.max]="customTo() || null"
                  (input)="customFrom.set($any($event.target).value)"
                  [attr.aria-invalid]="!!range().error"
                  aria-describedby="rep-range-error"
                />
              </div>
              <div class="field">
                <label class="field-label" for="rep-to">{{ 'adm.reports.toDate' | t }}</label>
                <input
                  id="rep-to"
                  class="input"
                  type="date"
                  [value]="customTo()"
                  [attr.min]="customFrom() || null"
                  (input)="customTo.set($any($event.target).value)"
                  [attr.aria-invalid]="!!range().error"
                  aria-describedby="rep-range-error"
                />
              </div>
            </div>
          }
        </div>
        <div class="control">
          <span class="field-label seg-only" id="rep-group-label">{{ 'adm.reports.groupBy' | t }}</span>
          <label class="field-label select-only" for="rep-group-select">{{ 'adm.reports.groupBy' | t }}</label>
          <me-segmented class="seg-only" [options]="groupOptions()" [value]="group()" (valueChange)="setGroup($event)" labelledBy="rep-group-label" />
          <select id="rep-group-select" class="select select-only" [value]="group()" (change)="setGroup($any($event.target).value)">
            @for (o of groupOptions(); track o.value) {
              <option [value]="o.value" [selected]="o.value === group()">{{ o.label }}</option>
            }
          </select>
        </div>

        <div class="range-line" id="rep-range-error" aria-live="polite">
          @if (range().error; as err) {
            <span class="field-error"><me-icon name="circle-alert" [size]="15" />{{ err }}</span>
          } @else {
            <me-icon name="calendar-range" [size]="16" />
            <span>{{ rangeText() }}</span>
          }
        </div>
      </section>

      @if (range().error) {
        <div class="card">
          <me-empty-state icon="calendar-x" tone="amber" [title]="'adm.reports.invalidTitle' | t" [message]="range().error!" />
        </div>
      } @else if (list.failed() && !list.value()) {
        <me-admin-load-failed (retry)="list.reload()" />
      } @else if (waiting()) {
        <me-skeleton variant="stat" [count]="6" />
        <div class="card chart-card"><me-skeleton variant="text" [count]="6" /></div>
      } @else {
        <div class="stats" [attr.aria-busy]="list.loading()">
          @for (s of stats(); track s.key; let i = $index) {
            <me-stat-card
              animate.enter="anim-fade-up"
              [style.--i]="i"
              [label]="s.label"
              [value]="s.value"
              [format]="s.format"
              [icon]="s.icon"
              [tone]="s.tone"
              [hint]="s.hint"
            />
          }
        </div>
        <p class="sim-line rev-note"><span class="sim-tag">{{ 'adm.simTag' | t }}</span>{{ 'adm.reports.revenueNote' | t }}</p>

        @if (!totals().total) {
          <div class="card">
            <me-empty-state icon="calendar-search" [title]="'adm.reports.empty' | t" [message]="'adm.reports.emptyHint' | t" />
          </div>
        } @else {
          <section class="card chart-card" animate.enter="anim-fade-up" style="--i: 2">
            <div class="card-head">
              <h2>{{ chartTitle() }}</h2>
            </div>
            <me-chart
              [type]="chartKind()"
              [title]="chartTitle()"
              [labels]="chartLabels()"
              [series]="chartSeries()"
              [categoryLabel]="groupLabel()"
              [height]="chartHeight()"
            />
          </section>

          <section class="card table-card" animate.enter="anim-fade-up" style="--i: 3">
            <div class="card-head">
              <div>
                <h2>{{ 'adm.reports.tableTitle' | t }}</h2>
                @if (shownGroup() === 'day') {
                  <p class="muted small note">{{ 'adm.reports.dayNote' | t }}</p>
                }
              </div>
              <button type="button" class="btn btn-soft btn-sm" (click)="exportCsv()">
                <me-icon name="download" [size]="16" />{{ 'adm.exportCsv' | t }}
              </button>
            </div>
            <div class="table-wrap rtable" [attr.aria-busy]="list.loading()">
              <table class="table">
                <caption class="sr-only">{{ 'adm.reports.tableTitle' | t }} · {{ rangeText() }}</caption>
                <thead>
                  <tr>
                    <th scope="col">{{ groupLabel() }}</th>
                    <th scope="col" class="num">{{ 'adm.col.appointments' | t }}</th>
                    <th scope="col" class="num">{{ 'adm.col.completed' | t }}</th>
                    <th scope="col" class="num">{{ 'adm.col.cancelled' | t }}</th>
                    <th scope="col" class="num">{{ 'adm.col.noShow' | t }}</th>
                    <th scope="col" class="num">{{ 'adm.col.revenue' | t }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (r of pageRows(); track r.key) {
                    <tr>
                      <th scope="row" class="lead-cell row-label">{{ r.label }}</th>
                      <td class="num" [attr.data-label]="'adm.col.appointments' | t">
                        <span class="bar-cell">
                          <span class="mini-bar" aria-hidden="true"><span [style.width.%]="(r.total / maxTotal()) * 100"></span></span>
                          <strong>{{ r.total | num }}</strong>
                        </span>
                      </td>
                      <td class="num" [attr.data-label]="'adm.col.completed' | t">{{ r.completed | num }}</td>
                      <td class="num" [attr.data-label]="'adm.col.cancelled' | t">{{ r.cancelled | num }}</td>
                      <td class="num" [attr.data-label]="'adm.col.noShow' | t">{{ r.noShow | num }}</td>
                      <td class="num" [attr.data-label]="'adm.col.revenue' | t">{{ r.revenue | inr }}</td>
                    </tr>
                  }
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" class="lead-cell">{{ 'adm.reports.total' | t }}</th>
                    <td class="num" [attr.data-label]="'adm.col.appointments' | t">{{ totals().total | num }}</td>
                    <td class="num" [attr.data-label]="'adm.col.completed' | t">{{ totals().completed | num }}</td>
                    <td class="num" [attr.data-label]="'adm.col.cancelled' | t">{{ totals().cancelled | num }}</td>
                    <td class="num" [attr.data-label]="'adm.col.noShow' | t">{{ totals().noShow | num }}</td>
                    <td class="num" [attr.data-label]="'adm.col.revenue' | t">{{ totals().revenue | inr }}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            @if (tableRows().length > pageSize) {
              <me-pagination [total]="tableRows().length" [pageSize]="pageSize" [(page)]="page" />
            }
          </section>
        }
      }
    </div>
  `,
  styleUrl: './admin.scss',
  styles: `
    @use 'mixins' as *;

    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      gap: 1rem 1.75rem;
    }
    .control {
      display: grid;
      gap: 0.4rem;
      flex: 0 1 auto;
      min-width: 0;
      max-width: 100%;
    }
    .select-only {
      @include up(sm) {
        display: none;
      }
    }
    .seg-only {
      @include down(sm) {
        display: none;
      }
    }
    .control .select {
      width: 100%;
    }
    .custom {
      display: grid;
      gap: 0.85rem;
      grid-template-columns: repeat(2, minmax(0, 13rem));
      margin-top: 0.5rem;
    }
    .range-line {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      color: var(--text-muted);
      font-size: 0.9rem;
      flex: 1 1 100%;
    }
    .range-line .field-error {
      animation: none;
    }
    .stats {
      display: grid;
      gap: 1rem;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      @include up(lg) {
        grid-template-columns: repeat(3, minmax(0, 1fr));
      }
    }
    .rev-note {
      margin: 0.85rem 0 1.25rem;
    }
    .chart-card,
    .table-card {
      margin-bottom: 1.25rem;
    }
    .card-head {
      align-items: flex-start;
      flex-wrap: wrap;
    }
    .card-head h2 {
      margin: 0;
    }
    .note {
      margin: 0.2rem 0 0;
    }
    .row-label {
      color: var(--text);
      font-weight: 650;
      text-transform: none;
      letter-spacing: 0;
      font-size: 0.92rem;
      background: none;
    }
    .bar-cell {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      gap: 0.6rem;
    }
    .mini-bar {
      display: block;
      width: 4.5rem;
      height: 6px;
      border-radius: 3px;
      background: var(--surface-3);
      overflow: hidden;
    }
    .mini-bar span {
      display: block;
      height: 100%;
      border-radius: 3px;
      background: var(--series-1);
      transform-origin: left;
      animation: me-grow-x var(--dur-5) var(--ease-out) both;
    }
    tfoot th,
    tfoot td {
      padding: 0.85rem 1rem;
      border-top: 2px solid var(--border-strong);
      background: var(--surface-2);
      color: var(--text);
      font-weight: 700;
      text-transform: none;
      letter-spacing: 0;
      font-size: 0.92rem;
    }
    tfoot th {
      text-align: left;
    }
    me-pagination {
      margin-top: 1rem;
    }

    @include down(sm) {
      .control {
        flex: 1 1 100%;
      }
    }

    // Phones: each row is a card with a two-column grid of labelled values.
    @include down(md) {
      .rtable tbody tr,
      .rtable tfoot tr {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        padding: 0 0 0.35rem;
      }
      .rtable tfoot {
        display: block;
      }
      .rtable tfoot tr {
        border: 1.5px solid var(--border-strong);
        border-radius: var(--radius);
        background: var(--surface-2);
        overflow: hidden;
      }
      .rtable tbody th.row-label,
      .rtable tfoot th {
        display: block;
        grid-column: 1 / -1;
        padding: 0.7rem 0.9rem 0.55rem;
        margin-bottom: 0.2rem;
        border-top: 0;
        border-bottom: 1px dashed var(--border);
        background: none;
        text-align: left;
      }
      .rtable tbody td,
      .rtable tfoot td {
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        justify-content: flex-start;
        gap: 0.1rem;
        padding: 0.4rem 0.6rem 0.4rem 0.9rem;
        min-width: 0;
        border: 0;
        background: none;
        text-align: left;
      }
      .rtable tbody td:last-child,
      .rtable tfoot td:last-child {
        grid-column: span 2;
      }
      @media (max-width: 379.98px) {
        .rtable tbody tr,
        .rtable tfoot tr {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
        .rtable tbody td:last-child,
        .rtable tfoot td:last-child {
          grid-column: 1 / -1;
        }
      }
      .rtable td[data-label]::before {
        content: attr(data-label);
        color: var(--text-muted);
        font-size: 0.7rem;
        font-weight: 700;
        letter-spacing: 0.04em;
        text-transform: uppercase;
      }
      .bar-cell {
        flex-direction: row-reverse;
      }
      .mini-bar {
        width: 3rem;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReportsPage {
  private readonly appointments = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly i18n = inject(I18nService);
  private readonly clock = inject(ClockService);
  private readonly admin = inject(AdminService);
  private readonly exportRows = injectCsvExport();
  private readonly exportFromServer = injectServerExport();
  protected readonly api = inject(BackendService).isApi;

  protected readonly pageSize = PAGE_SIZE;
  protected readonly preset = signal<Preset>('30');
  protected readonly group = signal<Group>('day');
  protected readonly customFrom = signal<ISODate>(addDays(this.clock.today(), -29));
  protected readonly customTo = signal<ISODate>(this.clock.today());
  protected readonly page = signal(1);

  protected readonly crumbs = computed<Crumb[]>(() => [
    { label: this.i18n.t('adm.crumb.dashboard'), link: '/admin/dashboard' },
    { label: this.i18n.t('adm.reports.title') },
  ]);

  protected readonly presetOptions = computed<SegmentOption[]>(() => [
    { value: '7', label: this.i18n.t('adm.reports.r7') },
    { value: '30', label: this.i18n.t('adm.reports.r30') },
    { value: '90', label: this.i18n.t('adm.reports.r90') },
    { value: 'month', label: this.i18n.t('adm.reports.rMonth') },
    { value: 'custom', label: this.i18n.t('adm.reports.rCustom') },
  ]);

  protected readonly groupOptions = computed<SegmentOption[]>(() => [
    { value: 'day', label: this.i18n.t('adm.reports.gDay'), icon: 'calendar-days' },
    { value: 'doctor', label: this.i18n.t('adm.reports.gDoctor'), icon: 'stethoscope' },
    { value: 'spec', label: this.i18n.t('adm.reports.gSpec'), icon: 'layout-grid' },
  ]);

  protected readonly range = computed<Range>(() => {
    const today = this.clock.today();
    switch (this.preset()) {
      case '7':
      case '30':
      case '90':
        return { from: addDays(today, -(Number(this.preset()) - 1)), to: today, error: null };
      case 'month': {
        const d = parseISODate(today);
        return { from: toISODate(new Date(d.getFullYear(), d.getMonth(), 1)), to: toISODate(new Date(d.getFullYear(), d.getMonth() + 1, 0)), error: null };
      }
      default: {
        const from = this.customFrom();
        const to = this.customTo();
        if (!from || !to) return { from, to, error: this.i18n.t('adm.reports.errMissing') };
        if (from > to) return { from, to, error: this.i18n.t('adm.reports.errOrder') };
        if (daysBetween(from, to) + 1 > MAX_DAYS) return { from, to, error: this.i18n.t('adm.reports.errLong', { n: MAX_DAYS }) };
        return { from, to, error: null };
      }
    }
  });

  protected readonly rangeText = computed(() => {
    const { from, to } = this.range();
    const lang = this.i18n.lang();
    const f = formatDate(from, 'medium', lang);
    if (from === to) return this.i18n.t('adm.reports.rangeLineOne', { from: f });
    return this.i18n.t('adm.reports.rangeLine', { from: f, to: formatDate(to, 'medium', lang), n: daysBetween(from, to) + 1 });
  });

  /** With the server: the chosen range and grouping, once the range is valid. */
  private readonly query = computed(() => {
    const { from, to, error } = this.range();
    return this.api() && !error ? adminQuery({ group: this.group(), from, to }) : null;
  });
  /** With the server: the report, worked out there (the one before stays while the next loads). */
  protected readonly list = serverList(
    () => this.query(),
    (q, signal) => this.admin.report(q, signal),
  );
  /** With the server: the first read is under way. */
  protected readonly waiting = computed(() => this.api() && !this.list.value());

  /** How the rows on show are grouped: with the server, as in the report last read. */
  protected readonly shownGroup = computed<Group>(() => (this.api() ? (this.list.value()?.group ?? this.group()) : this.group()));

  /** Without the server: the appointments in the range. */
  private readonly filtered = computed(() => {
    const { from, to, error } = this.range();
    if (error || this.api()) return [];
    return this.appointments.all().filter((a) => a.date >= from && a.date <= to);
  });

  protected readonly totals = computed(() => {
    const report = this.api() ? this.list.value() : undefined;
    if (report) return this.fromServer(report.totals, this.i18n.t('adm.reports.total'));
    const row = emptyRow('total', this.i18n.t('adm.reports.total'));
    for (const a of this.filtered()) addTo(row, a);
    return row;
  });

  protected readonly stats = computed(() => {
    const t = this.totals();
    const report = this.api() ? this.list.value() : undefined;
    const fees = report ? report.platformFees : this.filtered().reduce((sum, a) => sum + (a.paymentStatus === 'paid' ? a.platformFee : 0), 0);
    const pct = (n: number) => (t.total ? Math.round((n / t.total) * 100) : 0);
    const rate = (n: number) => this.i18n.t('adm.reports.rate', { n: pct(n) });
    const { from, to } = this.range();
    const days = report ? report.days : daysBetween(from, to) + 1;
    const avg = formatNumber(t.total / Math.max(1, days), this.i18n.lang(), 1);
    return [
      { key: 'total', label: this.i18n.t('adm.reports.sAppointments'), value: t.total, format: 'number' as const, icon: 'calendar-check', tone: 'blue' as const, hint: this.i18n.t('adm.reports.perDay', { n: avg }) },
      { key: 'done', label: this.i18n.t('adm.reports.sCompleted'), value: t.completed, format: 'number' as const, icon: 'circle-check', tone: 'green' as const, hint: rate(t.completed) },
      { key: 'cancel', label: this.i18n.t('adm.reports.sCancelled'), value: t.cancelled, format: 'number' as const, icon: 'calendar-x', tone: 'red' as const, hint: rate(t.cancelled) },
      { key: 'noshow', label: this.i18n.t('adm.reports.sNoShow'), value: t.noShow, format: 'number' as const, icon: 'user-x', tone: 'amber' as const, hint: rate(t.noShow) },
      { key: 'rev', label: this.i18n.t('adm.reports.sRevenue'), value: t.revenue, format: 'inr' as const, icon: 'indian-rupee', tone: 'teal' as const, hint: this.i18n.t('adm.simTag') },
      { key: 'fees', label: this.i18n.t('adm.reports.sFees'), value: fees, format: 'inr' as const, icon: 'receipt', tone: 'purple' as const, hint: this.i18n.t('adm.simTag') },
    ];
  });

  /** Every group, in display order (days chronological; others by volume). */
  protected readonly rows = computed<ReportRow[]>(() => {
    const lang = this.i18n.lang();
    const report = this.api() ? this.list.value() : undefined;
    if (report) {
      // Days come as dates, every day of the range; doctors and specializations by volume.
      return report.rows.map((r) => this.fromServer(r, report.group === 'day' ? formatDate(r.key, 'dayMonth', lang) : this.i18n.l(r.label)));
    }
    const list = this.filtered();
    const group = this.group();
    if (group === 'day') {
      const { from, to } = this.range();
      const byDay = new Map<string, ReportRow>();
      for (let d = from; d <= to; d = addDays(d, 1)) byDay.set(d, emptyRow(d, formatDate(d, 'dayMonth', lang)));
      for (const a of list) {
        const row = byDay.get(a.date);
        if (row) addTo(row, a);
      }
      return [...byDay.values()];
    }
    const map = new Map<string, ReportRow>();
    for (const a of list) {
      let key: string;
      let label: string;
      if (group === 'doctor') {
        key = a.doctorId;
        label = this.doctors.byId(a.doctorId)?.name ?? this.i18n.t('adm.reports.unknown');
      } else {
        const specId = this.doctors.byId(a.doctorId)?.specializationId ?? '';
        key = specId || 'unknown';
        const spec = this.doctors.specialization(specId);
        label = spec ? this.i18n.l(spec.name) : this.i18n.t('adm.reports.unknown');
      }
      let row = map.get(key);
      if (!row) map.set(key, (row = emptyRow(key, label)));
      addTo(row, a);
    }
    return [...map.values()].sort((a, b) => b.total - a.total || b.revenue - a.revenue || a.label.localeCompare(b.label));
  });

  /** Table rows: empty days are left out. */
  protected readonly tableRows = computed(() => (this.shownGroup() === 'day' ? this.rows().filter((r) => r.total > 0) : this.rows()));
  protected readonly pageRows = computed(() => {
    const start = (this.page() - 1) * PAGE_SIZE;
    return this.tableRows().slice(start, start + PAGE_SIZE);
  });
  protected readonly maxTotal = computed(() => Math.max(1, ...this.tableRows().map((r) => r.total)));

  protected readonly chartKind = computed<ChartKind>(() => (this.shownGroup() === 'day' ? 'line' : 'hbar'));
  private readonly chartRows = computed(() => (this.shownGroup() === 'day' ? this.rows() : this.rows().slice(0, CHART_TOP)));
  protected readonly chartLabels = computed(() => this.chartRows().map((r) => r.label));
  protected readonly chartSeries = computed<ChartSeries[]>(() => [
    { label: this.i18n.t('adm.reports.series'), data: this.chartRows().map((r) => r.total) },
  ]);
  protected readonly chartHeight = computed(() => (this.shownGroup() === 'day' ? 280 : Math.max(220, this.chartRows().length * 34 + 48)));
  protected readonly chartTitle = computed(() => {
    switch (this.shownGroup()) {
      case 'doctor':
        return this.i18n.t('adm.reports.chartDoctor', { n: Math.min(CHART_TOP, this.rows().length) });
      case 'spec':
        return this.i18n.t('adm.reports.chartSpec');
      default:
        return this.i18n.t('adm.reports.chartDay');
    }
  });
  protected readonly groupLabel = computed(() => {
    const group = this.shownGroup();
    return this.i18n.t(group === 'doctor' ? 'adm.col.doctor' : group === 'spec' ? 'adm.col.specialization' : 'adm.col.date');
  });

  constructor() {
    // Back to the first page whenever the report changes.
    effect(() => {
      this.tableRows();
      untracked(() => this.page.set(1));
    });
  }

  protected setPreset(value: string | null): void {
    if (!value) return;
    if (value === 'custom' && this.preset() !== 'custom') {
      // Start the custom range from whatever was showing.
      const { from, to, error } = this.range();
      if (!error) {
        this.customFrom.set(from);
        this.customTo.set(to);
      }
    }
    this.preset.set(value as Preset);
  }

  protected setGroup(value: string | null): void {
    if (value) this.group.set(value as Group);
  }

  protected exportCsv(): void {
    if (this.range().error) return;
    const query = this.query();
    if (query) {
      // The server writes the same file (days without appointments left out, then a total) and logs it.
      void this.exportFromServer('reports', query, this.tableRows().length);
      return;
    }
    const { from, to } = this.range();
    const group = this.group();
    const header = [
      this.groupLabel(),
      this.i18n.t('adm.col.appointments'),
      this.i18n.t('adm.col.completed'),
      this.i18n.t('adm.col.cancelled'),
      this.i18n.t('adm.col.noShow'),
      this.i18n.t('adm.reports.csvRevenue'),
    ];
    const rows = this.tableRows().map((r) => [group === 'day' ? r.key : r.label, r.total, r.completed, r.cancelled, r.noShow, r.revenue]);
    if (rows.length) {
      const t = this.totals();
      rows.push([this.i18n.t('adm.reports.total'), t.total, t.completed, t.cancelled, t.noShow, t.revenue]);
    }
    this.exportRows(`report-by-${group}-${from}-to-${to}-exported`, header, rows, `Appointments report by ${group} (${from} to ${to})`);
  }

  private fromServer(r: AdminReportRow, label: string): ReportRow {
    return { key: r.key, label, total: r.total, completed: r.completed, cancelled: r.cancelled, noShow: r.noShow, revenue: r.revenue };
  }
}
