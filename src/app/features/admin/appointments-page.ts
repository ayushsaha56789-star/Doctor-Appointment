import { ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { isApiError } from '@core/api/api-error';
import type { AppointmentView } from '@core/api/api-types';
import { BackendService } from '@core/api/backend.service';
import { ClockService } from '@core/clock.service';
import { ConfirmService } from '@core/confirm.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { Appointment, AppointmentStatus, ConsultMode, ID, L10n } from '@models';
import { type AdminAppointment, AdminService, adminQuery } from '@services/admin.service';
import { AppointmentService } from '@services/appointment.service';
import { ApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Menu } from '@shared/ui/menu';
import { Modal } from '@shared/ui/modal';
import { PageHeader } from '@shared/ui/page-header';
import { Pagination } from '@shared/ui/pagination';
import { SearchInput } from '@shared/ui/search-input';
import { Skeleton } from '@shared/ui/skeleton';
import { StatusBadge } from '@shared/ui/status-badge';
import { addDays } from '@shared/utils/dates';
import { formatINR } from '@shared/utils/format';
import { AdminLoadFailed } from './admin-load-failed';
import { injectServerExport, serverList } from './admin-server';
import { type CsvCell, injectCsvExport, matches } from './admin-utils';
import './admin-appointments.i18n';

const PAGE_SIZE = 12;
const STATUSES: readonly AppointmentStatus[] = ['pending', 'confirmed', 'completed', 'cancelled', 'rejected', 'no-show'];
const ACTIVE = new Set<AppointmentStatus>(['pending', 'confirmed']);
const MODES: readonly ConsultMode[] = ['in-person', 'video'];
const PRESETS = ['all', 'today', 'upcoming', 'past30'] as const;
type Preset = (typeof PRESETS)[number];
const REASONS = ['doctor', 'duplicate', 'patient', 'clinic', 'policy'];
/** A status the server can change an appointment to. */
type ApiStatus = Exclude<AppointmentStatus, 'pending'>;
/**
 * With the server: what each status can change to, by the same rules as for the doctor (the
 * server checks the timing and says why when a change doesn't fit). A closed visit stays closed.
 */
const NEXT: Partial<Record<AppointmentStatus, readonly ApiStatus[]>> = {
  pending: ['confirmed', 'cancelled', 'rejected'],
  confirmed: ['completed', 'cancelled', 'no-show'],
};
/** A row of the list: the app's appointment, or the server's with the names. */
type Row = Appointment | AdminAppointment;

/** Admin: every appointment with filters, status override, cancel with refund and CSV export. */
@Component({
  selector: 'me-admin-appointments-page',
  imports: [RouterLink, TPipe, L10nPipe, FORMAT_PIPES, AdminLoadFailed, Avatar, EmptyState, Icon, Menu, Modal, PageHeader, Pagination, SearchInput, Skeleton, StatusBadge],
  styleUrl: './admin.scss',
  template: `
    <div class="container">
      <me-page-header
        [title]="'adm.appts.title' | t"
        [description]="'adm.appts.desc' | t"
        [eyebrow]="'adm.eyebrow' | t"
        icon="calendar-check"
        tone="purple"
        [crumbs]="crumbs()"
      >
        <button type="button" class="btn btn-secondary" (click)="exportCsv()"><me-icon name="download" />{{ 'adm.exportCsv' | t }}</button>
      </me-page-header>

      <div class="chips" role="group" [attr.aria-label]="'adm.appts.presets' | t">
        @for (p of presets; track p; let i = $index) {
          <button type="button" class="chip" [attr.aria-pressed]="preset() === p" (click)="applyPreset(p)" animate.enter="anim-fade-up" [style.--i]="i">
            {{ 'adm.appts.preset.' + p | t }}
          </button>
        }
      </div>

      <div class="card filter-card">
        <div class="filters">
          <div class="field wide">
            <span class="field-label" aria-hidden="true">{{ 'adm.search' | t }}</span>
            <me-search-input [(value)]="q" [label]="'adm.appts.searchLabel' | t" [placeholder]="'adm.appts.searchPh' | t" />
          </div>
          <div class="field">
            <label class="field-label" for="aa-from">{{ 'adm.from' | t }}</label>
            <input id="aa-from" class="input" type="date" [value]="from()" [attr.max]="to() || null" (change)="setRange('from', $any($event.target).value)" />
          </div>
          <div class="field">
            <label class="field-label" for="aa-to">{{ 'adm.to' | t }}</label>
            <input id="aa-to" class="input" type="date" [value]="to()" [attr.min]="from() || null" [class.is-invalid]="rangeBad()" (change)="setRange('to', $any($event.target).value)" aria-describedby="aa-range-err" />
          </div>
          <div class="field">
            <label class="field-label" for="aa-status">{{ 'adm.col.status' | t }}</label>
            <select id="aa-status" class="select" (change)="status.set($any($event.target).value)">
              <option value="" [selected]="status() === ''">{{ 'adm.allStatuses' | t }}</option>
              @for (s of statuses; track s) {
                <option [value]="s" [selected]="status() === s">{{ 'status.' + s | t }}@if (!waiting()) { ({{ statusCount(s) | num }})}</option>
              }
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="aa-doctor">{{ 'adm.col.doctor' | t }}</label>
            <select id="aa-doctor" class="select" (change)="doctor.set($any($event.target).value)">
              <option value="" [selected]="doctor() === ''">{{ 'adm.allDoctors' | t }}</option>
              @for (d of doctorOptions(); track d.id) {
                <option [value]="d.id" [selected]="doctor() === d.id">{{ d.name }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="aa-spec">{{ 'adm.col.specialization' | t }}</label>
            <select id="aa-spec" class="select" (change)="spec.set($any($event.target).value)">
              <option value="" [selected]="spec() === ''">{{ 'adm.allSpecializations' | t }}</option>
              @for (s of specOptions(); track s.id) {
                <option [value]="s.id" [selected]="spec() === s.id">{{ s.name | l10n }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="aa-mode">{{ 'adm.col.mode' | t }}</label>
            <select id="aa-mode" class="select" (change)="mode.set($any($event.target).value)">
              <option value="" [selected]="mode() === ''">{{ 'adm.allModes' | t }}</option>
              @for (m of modes; track m) {
                <option [value]="m" [selected]="mode() === m">{{ 'mode.' + m | t }}</option>
              }
            </select>
          </div>
        </div>
        @if (rangeBad()) {
          <p id="aa-range-err" class="field-error" role="alert"><me-icon name="circle-alert" [size]="15" />{{ 'adm.appts.rangeError' | t }}</p>
        }
      </div>

      <div class="toolbar">
        <p class="result-line" aria-live="polite">
          @if (!waiting()) {
            {{ total() === 1 ? ('adm.resultOne' | t) : ('adm.resultCount' | t: { n: (total() | num) }) }}
            @if (total()) {
              · {{ 'adm.appts.summary' | t: { value: (totalValue() | inr) } }} <span class="sim-tag">{{ 'adm.simTag' | t }}</span>
            }
          }
        </p>
        @if (hasFilters()) {
          <button type="button" class="btn btn-ghost btn-sm" (click)="clearFilters()"><me-icon name="x" [size]="16" />{{ 'adm.clearFilters' | t }}</button>
        }
      </div>

      @if (list.failed() && !list.value()) {
        <me-admin-load-failed (retry)="retry()" />
      } @else if (waiting()) {
        <div class="card" aria-busy="true"><me-skeleton variant="list" [count]="6" /></div>
      } @else if (pageRows().length) {
        <div class="table-wrap rtable" [attr.aria-busy]="list.loading()">
          <table class="table">
            <caption class="sr-only">{{ 'adm.appts.title' | t }}</caption>
            <thead>
              <tr>
                <th scope="col">{{ 'adm.col.patient' | t }}</th>
                <th scope="col">{{ 'adm.col.doctor' | t }}</th>
                <th scope="col">{{ 'adm.col.when' | t }}</th>
                <th scope="col">{{ 'adm.col.mode' | t }}</th>
                <th scope="col" class="num">{{ 'adm.col.amount' | t }}</th>
                <th scope="col">{{ 'adm.col.status' | t }}</th>
                <th scope="col"><span class="sr-only">{{ 'adm.col.actions' | t }}</span></th>
              </tr>
            </thead>
            <tbody>
              @for (a of pageRows(); track a.id; let i = $index) {
                <tr [style.--i]="i">
                  <td class="lead-cell">
                    <div class="person">
                      <me-avatar [name]="a.patientName" [size]="38" />
                      <span class="min0">
                        <button type="button" class="name link-btn" (click)="openDetails(a)">{{ a.patientName }}</button>
                        <span class="sub mono">{{ a.code }}</span>
                      </span>
                    </div>
                  </td>
                  <td [attr.data-label]="'adm.col.doctor' | t">
                    <span class="cell-stack">
                      <span>{{ doctorName(a) }}</span>
                      <span class="sub">{{ specName(a) }}</span>
                    </span>
                  </td>
                  <td [attr.data-label]="'adm.col.when' | t">
                    <span class="cell-stack">
                      <span class="nowrap">{{ a.date | dateLabel: 'medium' }}</span>
                      <span class="sub nowrap">{{ a.time | time12 }}</span>
                    </span>
                  </td>
                  <td [attr.data-label]="'adm.col.mode' | t">
                    <span class="mode"><me-icon [name]="a.mode === 'video' ? 'video' : 'hospital'" [size]="16" />{{ 'mode.' + a.mode | t }}</span>
                  </td>
                  <td class="num" [attr.data-label]="'adm.col.amount' | t">
                    <span class="cell-stack end">
                      <span>{{ a.total | inr }}</span>
                      <span class="sub">{{ 'status.' + a.paymentStatus | t }}</span>
                    </span>
                  </td>
                  <td [attr.data-label]="'adm.col.status' | t"><me-status-badge [status]="a.status" /></td>
                  <td class="actions-cell">
                    <div class="row-actions">
                      <button type="button" class="icon-btn sm" [attr.aria-label]="'adm.appts.details' | t" [attr.title]="'adm.appts.details' | t" (click)="openDetails(a)">
                        <me-icon name="eye" [size]="17" />
                      </button>
                      <me-menu icon="more-vertical" align="end" [label]="'adm.appts.more' | t: { code: a.code }">
                        @if (canChange(a)) {
                          <button type="button" class="me-menu-item" (click)="openStatus(a)"><me-icon name="refresh-cw" [size]="16" />{{ 'adm.appts.change' | t }}</button>
                        }
                        @if (isActive(a)) {
                          <button type="button" class="me-menu-item danger" (click)="cancel(a)"><me-icon name="calendar-x" [size]="16" />{{ 'adm.appts.cancel' | t }}</button>
                        }
                        <button type="button" class="me-menu-item" (click)="openDetails(a)"><me-icon name="eye" [size]="16" />{{ 'adm.appts.details' | t }}</button>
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
        <me-empty-state icon="calendar-search" [title]="'adm.noMatch' | t" [message]="'adm.noMatchHint' | t">
          @if (hasFilters()) {
            <button type="button" class="btn btn-secondary" (click)="clearFilters()">{{ 'adm.clearFilters' | t }}</button>
          }
        </me-empty-state>
      }
    </div>

    <!-- Change status -->
    <me-modal
      [open]="!!statusFor()"
      (openChange)="$event || statusFor.set(null)"
      size="sm"
      icon="refresh-cw"
      tone="purple"
      [title]="statusFor() ? ('adm.appts.changeTitle' | t: { code: statusFor()!.code }) : ''"
      [subtitle]="statusFor()?.patientName ?? ''"
    >
      @if (statusFor(); as a) {
        <div class="stack status-form">
          <p class="muted small">{{ (api() ? 'adm.appts.changeHintApi' : 'adm.appts.changeHint') | t }}</p>
          <div class="row-between">
            <span class="field-label">{{ 'adm.appts.current' | t }}</span>
            <me-status-badge [status]="a.status" />
          </div>
          <div class="field">
            <label class="field-label" for="aa-new-status">{{ 'adm.appts.newStatus' | t }}</label>
            <select id="aa-new-status" class="select" data-autofocus (change)="nextStatus.set($any($event.target).value)">
              @for (s of statusChoices(); track s) {
                <option [value]="s" [selected]="nextStatus() === s" [disabled]="s === a.status">{{ 'status.' + s | t }}</option>
              }
            </select>
          </div>
          @if (nextStatus() === 'cancelled') {
            <p class="alert info small-alert">
              <me-icon name="info" [size]="18" />
              {{ isActive(a) && a.paymentStatus === 'paid' ? ('adm.appts.refundNote' | t: { amount: (a.total | inr) }) : ('adm.appts.noRefundNote' | t) }}
            </p>
          }
        </div>
      }
      <div modal-footer>
        <button type="button" class="btn btn-ghost" (click)="statusFor.set(null)">{{ 'common.cancel' | t }}</button>
        <button type="button" class="btn btn-primary" [disabled]="working() || !statusFor() || nextStatus() === statusFor()!.status" [attr.aria-busy]="working()" (click)="applyStatus()">
          @if (working()) {
            <span class="spinner sm" aria-hidden="true"></span>
          }
          {{ 'adm.appts.apply' | t }}
        </button>
      </div>
    </me-modal>

    <!-- Details drawer -->
    <me-modal
      [open]="!!detailRow()"
      (openChange)="$event || closeDetails()"
      variant="drawer"
      size="md"
      icon="calendar-check"
      tone="purple"
      [title]="detailRow() ? ('adm.appts.detailsOf' | t: { code: detailRow()!.code }) : ''"
      [subtitle]="detail()?.patientName ?? detailRow()?.patientName ?? ''"
    >
      @if (detailFailed()) {
        <me-admin-load-failed (retry)="loadDetail()" />
      } @else if (detail(); as a) {
        <div class="stack detail">
          <div class="row-between">
            <me-status-badge [status]="a.status" />
            <span class="mono muted">{{ a.code }}</span>
          </div>
          <section>
            <h3 class="dh">{{ 'adm.appts.sec.visit' | t }}</h3>
            <dl class="kv">
              <div><dt>{{ 'adm.col.patient' | t }}</dt><dd>{{ a.patientName }}@if (a.memberId) {<span class="sub">{{ memberLine(a) }}</span>}</dd></div>
              <div><dt>{{ 'adm.col.doctor' | t }}</dt><dd>{{ doctorName(a) }}<span class="sub">{{ detailSpec() }}</span></dd></div>
              <div><dt>{{ 'adm.appts.col.hospital' | t }}</dt><dd>{{ hospitalName(a) }}</dd></div>
              <div><dt>{{ 'adm.col.when' | t }}</dt><dd>{{ a.date | dateLabel: 'full' }}<span class="sub">{{ a.time | time12 }} · {{ a.durationMin }} min</span></dd></div>
              <div><dt>{{ 'adm.col.mode' | t }}</dt><dd>{{ 'mode.' + a.mode | t }}</dd></div>
              <div><dt>{{ 'adm.appts.col.reason' | t }}</dt><dd>{{ a.reason || '—' }}</dd></div>
              @if (a.symptoms.length) {
                <div><dt>{{ 'adm.appts.symptoms' | t }}</dt><dd>{{ a.symptoms.join(', ') }}</dd></div>
              }
              @if (a.notes) {
                <div><dt>{{ 'adm.appts.notes' | t }}</dt><dd>{{ a.notes }}</dd></div>
              }
            </dl>
            @if (a.cancelReason) {
              <p class="alert warning small-alert"><me-icon name="calendar-x" [size]="18" />{{ 'adm.appts.cancelledBy' | t: { role: ('role.' + (a.cancelledBy ?? 'admin') | t), reason: a.cancelReason } }}</p>
            }
            @if (a.rejectReason) {
              <p class="alert warning small-alert"><me-icon name="circle-x" [size]="18" />{{ 'adm.appts.rejectedReason' | t: { reason: a.rejectReason } }}</p>
            }
          </section>
          <section>
            <h3 class="dh">{{ 'adm.appts.sec.payment' | t }}</h3>
            <dl class="kv money">
              <div><dt>{{ 'adm.appts.col.fee' | t }}</dt><dd>{{ a.fee | inr }}</dd></div>
              <div><dt>{{ 'adm.appts.col.platformFee' | t }}</dt><dd>{{ a.platformFee | inr }}</dd></div>
              @if (a.discount) {
                <div><dt>{{ 'adm.appts.col.discount' | t }}</dt><dd>−{{ a.discount | inr }}</dd></div>
              }
              <div class="total"><dt>{{ 'adm.appts.col.total' | t }}</dt><dd>{{ a.total | inr }}</dd></div>
              <div><dt>{{ 'adm.col.payment' | t }}</dt><dd><me-status-badge [status]="a.paymentStatus" /></dd></div>
            </dl>
          </section>
          <section>
            <h3 class="dh">{{ 'adm.appts.sec.history' | t }}</h3>
            <ol class="list-plain timeline">
              @for (e of a.history; track $index) {
                <li>
                  <span class="tl-dot" aria-hidden="true"></span>
                  <div>
                    <p class="tl-title">{{ eventLabel(e.type) }} <span class="muted small">{{ 'adm.appts.byRole' | t: { role: (e.by === 'system' ? ('adm.role.system' | t) : ('role.' + e.by | t)) } }}</span></p>
                    <p class="muted small"><time [attr.datetime]="e.at">{{ e.at | dateTime }}</time>@if (e.note) { · {{ e.note }}}</p>
                  </div>
                </li>
              }
            </ol>
          </section>
          <p class="muted small">{{ 'adm.appts.col.booked' | t }}: {{ a.createdAt | dateTime }}</p>
        </div>
      } @else {
        <div class="stack detail" aria-busy="true"><me-skeleton variant="list" [count]="5" /></div>
      }
      <div modal-footer>
        @if (detail(); as a) {
          <a class="btn btn-ghost" [routerLink]="['/admin/doctors', a.doctorId]">{{ 'adm.col.doctor' | t }}<me-icon name="arrow-right" [size]="16" /></a>
          @if (canChange(a)) {
            <button type="button" class="btn btn-secondary" (click)="openStatus(a)">{{ 'adm.appts.change' | t }}</button>
          }
          @if (isActive(a)) {
            <button type="button" class="btn btn-danger-soft" (click)="cancel(a)">{{ 'adm.appts.cancel' | t }}</button>
          }
        }
      </div>
    </me-modal>
  `,
  styles: `
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-bottom: 1rem;
    }
    .filter-card .field-error {
      margin: -0.25rem 0 0;
    }
    .min0 {
      min-width: 0;
    }
    .link-btn {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-weight: 650;
      text-align: left;
      cursor: pointer;
      &:hover {
        color: var(--primary);
        text-decoration: underline;
      }
    }
    .cell-stack {
      display: grid;
      gap: 0.05rem;
      &.end {
        justify-items: end;
        white-space: nowrap;
      }
      .sub {
        color: var(--text-muted);
        font-size: 0.8rem;
      }
    }
    .mode {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      white-space: nowrap;
      me-icon {
        color: var(--text-muted);
      }
    }
    .icon-btn.sm {
      width: 2.1rem;
      height: 2.1rem;
    }
    .me-menu-item.danger {
      color: var(--danger);
    }
    me-pagination {
      display: block;
      margin-top: 1rem;
    }
    .status-form p {
      margin: 0;
    }
    .small-alert {
      margin: 0;
      align-items: center;
      font-size: 0.88rem;
    }
    .spinner.sm {
      width: 1rem;
      height: 1rem;
    }
    .detail {
      gap: 1.25rem;
      section {
        display: grid;
        gap: 0.6rem;
      }
      p {
        margin: 0;
      }
    }
    .dh {
      margin: 0;
      color: var(--text-muted);
      font-size: 0.78rem;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .kv {
      display: grid;
      gap: 0;
      margin: 0;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      div {
        display: grid;
        grid-template-columns: 9rem minmax(0, 1fr);
        gap: 0.75rem;
        padding: 0.55rem 0.8rem;
        border-bottom: 1px solid var(--border);
        &:last-child {
          border-bottom: 0;
        }
      }
      dt {
        color: var(--text-muted);
        font-size: 0.85rem;
      }
      dd {
        margin: 0;
        overflow-wrap: anywhere;
      }
      .sub {
        display: block;
        color: var(--text-muted);
        font-size: 0.8rem;
      }
      &.money dd {
        text-align: right;
        font-variant-numeric: tabular-nums;
      }
      .total {
        background: var(--surface-2);
        font-weight: 700;
      }
    }
    .timeline {
      display: grid;
      gap: 0;
      margin: 0;
      padding: 0;
      li {
        position: relative;
        display: flex;
        gap: 0.75rem;
        padding: 0 0 0.85rem;
        &:not(:last-child)::before {
          content: '';
          position: absolute;
          left: 0.34rem;
          top: 1rem;
          bottom: 0;
          width: 2px;
          background: var(--border);
        }
      }
    }
    .tl-dot {
      flex-shrink: 0;
      width: 0.7rem;
      height: 0.7rem;
      margin-top: 0.35rem;
      border-radius: 50%;
      background: var(--primary);
      box-shadow: 0 0 0 3px var(--primary-soft);
    }
    .tl-title {
      font-weight: 600;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminAppointmentsPage {
  private readonly appointments = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly patients = inject(PatientService);
  private readonly admin = inject(AdminService);
  private readonly clock = inject(ClockService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly csv = injectCsvExport();
  private readonly serverExport = injectServerExport();
  protected readonly api = inject(BackendService).isApi;

  protected readonly statuses = STATUSES;
  protected readonly modes = MODES;
  protected readonly presets = PRESETS;
  protected readonly pageSize = PAGE_SIZE;

  protected readonly q = signal('');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly status = signal<AppointmentStatus | ''>('');
  protected readonly doctor = signal<ID | ''>('');
  protected readonly spec = signal('');
  protected readonly mode = signal<ConsultMode | ''>('');

  private readonly filterKey = computed(() => [this.q(), this.from(), this.to(), this.status(), this.doctor(), this.spec(), this.mode()].join('|'));
  protected readonly page = linkedSignal({ source: this.filterKey, computation: () => 1 });

  protected readonly statusFor = signal<Row | null>(null);
  protected readonly nextStatus = signal<AppointmentStatus>('confirmed');
  protected readonly working = signal(false);

  protected readonly crumbs = computed(() => [{ label: this.i18n.t('adm.crumb.dashboard'), link: '/admin/dashboard' }, { label: this.i18n.t('adm.appts.title') }]);

  protected readonly rangeBad = computed(() => !!this.from() && !!this.to() && this.to() < this.from());

  /** The filters as the server takes them; a range that ends before it starts is left out, as without the server. */
  private readonly filters = computed(() => {
    const bad = this.rangeBad();
    return adminQuery({
      q: this.q().trim(),
      from: bad ? '' : this.from(),
      to: bad ? '' : this.to(),
      status: this.status(),
      doctor: this.doctor(),
      spec: this.spec(),
      mode: this.mode(),
    });
  });

  /** With the server: this page of appointments, the value of every match and the count of each status. */
  protected readonly list = serverList(
    () => (this.api() ? { ...this.filters(), page: this.page() - 1, size: PAGE_SIZE } : null),
    (q, signal) => this.admin.appointments(q, signal),
  );
  /** With the server, before its first answer. */
  protected readonly waiting = computed(() => this.api() && !this.list.value());

  /** With the server: every doctor whatever their status, and every specialization, for the filters and the names. */
  private readonly serverDoctors = serverList(
    () => (this.api() ? {} : null),
    (_q, signal) => this.admin.everyDoctor(signal),
  );
  private readonly serverSpecs = serverList(
    () => (this.api() ? {} : null),
    () => this.admin.specializations(),
  );

  protected readonly doctorOptions = computed<readonly { id: ID; name: string }[]>(() =>
    [...(this.api() ? (this.serverDoctors.value() ?? []) : this.doctors.all())].sort((a, b) => a.name.localeCompare(b.name)),
  );
  protected readonly specOptions = computed<readonly { id: string; name: L10n }[]>(() =>
    [...(this.api() ? (this.serverSpecs.value() ?? []) : this.doctors.allSpecializations())].sort((a, b) =>
      this.i18n.l(a.name).localeCompare(this.i18n.l(b.name)),
    ),
  );

  /** Which date shortcut matches the current range, if any. */
  protected readonly preset = computed<Preset | null>(() => {
    const today = this.clock.today();
    const [f, t] = [this.from(), this.to()];
    if (!f && !t) return 'all';
    if (f === today && t === today) return 'today';
    if (f === today && !t) return 'upcoming';
    if (f === addDays(today, -30) && t === today) return 'past30';
    return null;
  });

  /** How many appointments have each status, whatever the filters. */
  private readonly statusCounts = computed(() => {
    const m = new Map<AppointmentStatus, number>();
    if (this.api()) {
      const counts = this.list.value()?.statuses ?? {};
      for (const s of STATUSES) m.set(s, counts[s] ?? 0);
      return m;
    }
    for (const a of this.appointments.all()) m.set(a.status, (m.get(a.status) ?? 0) + 1);
    return m;
  });

  /** Without the server: the matches, newest visit date first. */
  protected readonly filtered = computed(() => {
    if (this.api()) return [];
    const q = this.q().trim();
    const [from, to, status, doctor, spec, mode] = [this.from(), this.to(), this.status(), this.doctor(), this.spec(), this.mode()];
    const bad = this.rangeBad();
    return [...this.appointments.all()]
      .filter((a) => {
        if (status && a.status !== status) return false;
        if (doctor && a.doctorId !== doctor) return false;
        if (mode && a.mode !== mode) return false;
        if (!bad && from && a.date < from) return false;
        if (!bad && to && a.date > to) return false;
        const d = this.doctors.byId(a.doctorId);
        if (spec && d?.specializationId !== spec) return false;
        return !q || matches(q, a.code, a.patientName, d?.name, a.reason);
      })
      .sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));
  });

  /** How many appointments match. */
  protected readonly total = computed(() => (this.api() ? (this.list.value()?.total ?? 0) : this.filtered().length));

  protected readonly pageRows = computed<readonly Row[]>(() => {
    if (this.api()) return this.list.value()?.items ?? [];
    const start = (this.page() - 1) * PAGE_SIZE;
    return this.filtered().slice(start, start + PAGE_SIZE);
  });

  /** The total of every match, not only this page. */
  protected readonly totalValue = computed(() =>
    this.api() ? (this.list.value()?.totalValue ?? 0) : this.filtered().reduce((sum, a) => sum + a.total, 0),
  );

  protected readonly hasFilters = computed(() => !!(this.q().trim() || this.from() || this.to() || this.status() || this.doctor() || this.spec() || this.mode()));

  /** What the status menu offers for the appointment it was opened for. */
  protected readonly statusChoices = computed<readonly AppointmentStatus[]>(() => {
    const a = this.statusFor();
    if (!a) return [];
    return this.api() ? (NEXT[a.status] ?? []) : STATUSES;
  });

  constructor() {
    // With the server: a change can empty the last page (cancelling its only match); show the one before.
    effect(() => {
      const v = this.list.value();
      if (v && !v.items.length && v.total > 0) this.page.set(Math.ceil(v.total / PAGE_SIZE));
    });
  }

  // ---- Details drawer ---------------------------------------------------------

  /** The row the drawer was opened from, so its title shows while the details load. */
  protected readonly detailRow = signal<Row | null>(null);
  /** With the server: the open appointment with its history, and whether reading it failed. */
  private readonly detailView = signal<AppointmentView | null>(null);
  protected readonly detailFailed = signal(false);
  private detailRead = 0;

  protected readonly detail = computed<Appointment | null>(() => {
    const row = this.detailRow();
    if (!row) return null;
    if (!this.api()) return this.appointments.byId(row.id) ?? null;
    const v = this.detailView();
    return v?.id === row.id ? v : null;
  });
  protected readonly detailSpec = computed(() => {
    const row = this.detailRow();
    return row ? this.specName(row) : '';
  });

  protected openDetails(a: Row): void {
    this.detailView.set(null);
    this.detailRow.set(a);
    void this.loadDetail();
  }

  /** With the server: reads the open appointment (a later read wins over an earlier one). */
  protected async loadDetail(): Promise<void> {
    const id = this.detailRow()?.id;
    if (!id || !this.api()) return;
    const read = ++this.detailRead;
    this.detailFailed.set(false);
    try {
      const v = await this.admin.appointment(id);
      if (read === this.detailRead) this.detailView.set(v);
    } catch {
      if (read === this.detailRead) this.detailFailed.set(true);
    }
  }

  protected closeDetails(): void {
    this.detailRow.set(null);
    this.detailRead++;
    this.detailFailed.set(false);
  }

  // ---- Names --------------------------------------------------------------------

  protected statusCount(s: AppointmentStatus): number {
    return this.statusCounts().get(s) ?? 0;
  }

  protected isActive(a: Row): boolean {
    return ACTIVE.has(a.status);
  }

  /** Whether the status menu has anything to offer; with the server, a closed visit can't change. */
  protected canChange(a: Row): boolean {
    return !this.api() || !!NEXT[a.status]?.length;
  }

  protected doctorName(a: Row): string {
    return 'doctorName' in a ? a.doctorName : (this.doctors.byId(a.doctorId)?.name ?? '—');
  }

  protected specName(a: Row): string {
    const id = 'specializationId' in a ? a.specializationId : this.doctors.byId(a.doctorId)?.specializationId;
    const server = this.api() ? this.serverSpecs.value()?.find((s) => s.id === id) : undefined;
    return this.i18n.l(server?.name ?? this.doctors.specialization(id)?.name);
  }

  protected hospitalName(a: Row): string {
    const h = this.doctors.hospital(a.hospitalId);
    if (h) return `${h.name}, ${h.city}`;
    return 'hospitalName' in a ? a.hospitalName : '—';
  }

  /** Who booked a family member's visit (with the server, the account holder isn't named here). */
  protected memberLine(a: Appointment): string {
    const holder = this.api() ? '' : (this.patients.byId(a.patientId)?.name ?? '');
    return holder ? this.i18n.t('adm.appts.forMember', { name: holder }) : this.i18n.t('adm.appts.forFamily');
  }

  protected eventLabel(type: string): string {
    const key = `adm.appts.event.${type}`;
    return this.i18n.has(key) ? this.i18n.t(key) : type;
  }

  // ---- Filters ------------------------------------------------------------------

  protected setRange(which: 'from' | 'to', value: string): void {
    (which === 'from' ? this.from : this.to).set(value || '');
  }

  protected applyPreset(p: Preset): void {
    const today = this.clock.today();
    const range: Record<Preset, [string, string]> = {
      all: ['', ''],
      today: [today, today],
      upcoming: [today, ''],
      past30: [addDays(today, -30), today],
    };
    this.from.set(range[p][0]);
    this.to.set(range[p][1]);
  }

  protected clearFilters(): void {
    this.q.set('');
    this.from.set('');
    this.to.set('');
    this.status.set('');
    this.doctor.set('');
    this.spec.set('');
    this.mode.set('');
  }

  /** Reads the list again, and the doctors and specializations for the filters if those failed. */
  protected retry(): void {
    this.list.reload();
    if (this.serverDoctors.failed()) this.serverDoctors.reload();
    if (this.serverSpecs.failed()) this.serverSpecs.reload();
  }

  // ---- Changes ------------------------------------------------------------------

  protected openStatus(a: Row): void {
    this.closeDetails();
    const choices = this.api() ? (NEXT[a.status] ?? []) : STATUSES;
    this.nextStatus.set(choices.find((s) => s !== a.status) ?? 'confirmed');
    this.statusFor.set(a);
  }

  protected async applyStatus(): Promise<void> {
    const a = this.statusFor();
    const next = this.nextStatus();
    if (!a || next === a.status || this.working()) return;
    const api = this.api();
    this.working.set(true);
    try {
      if (next === 'cancelled' && ACTIVE.has(a.status)) {
        const reason = this.i18n.t('adm.appts.reason.policy');
        const refund = api ? (await this.admin.cancelAppointment(a.id, reason)).refund : await this.appointments.cancel(a.id, reason, 'admin');
        this.toastCancelled(a, refund);
      } else {
        // With the server the menu never offers pending (NEXT), so the cast holds.
        if (api) await this.admin.setAppointmentStatus(a.id, next as ApiStatus);
        else await this.appointments.adminSetStatus(a.id, next);
        this.toast.success(this.i18n.t('adm.appts.changed'), this.i18n.t('adm.appts.changedMsg', { code: a.code, status: this.i18n.t('status.' + next) }));
      }
      this.statusFor.set(null);
    } catch (err) {
      this.toast.error(err instanceof ApiError || isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.working.set(false);
      if (api) this.list.reload();
    }
  }

  protected async cancel(a: Row): Promise<void> {
    if (!ACTIVE.has(a.status)) {
      this.toast.info(this.i18n.t('adm.appts.notActive'));
      return;
    }
    const doctor = this.doctorName(a);
    const paid = a.paymentStatus === 'paid';
    const reason = await this.confirm.prompt({
      title: this.i18n.t('adm.appts.cancelTitle', { code: a.code }),
      message: paid
        ? this.i18n.t('adm.appts.cancelPaid', { patient: a.patientName, doctor, amount: formatINR(a.total, this.i18n.lang()) })
        : this.i18n.t('adm.appts.cancelUnpaid', { patient: a.patientName, doctor }),
      label: this.i18n.t('adm.appts.reason'),
      placeholder: this.i18n.t('adm.appts.reasonPh'),
      choices: REASONS.map((r) => this.i18n.t('adm.appts.reason.' + r)),
      required: true,
      confirmText: this.i18n.t('adm.appts.cancel'),
      cancelText: this.i18n.t('adm.appts.keep'),
      tone: 'danger',
      icon: 'calendar-x',
    });
    if (reason == null) return;
    const api = this.api();
    try {
      if (api) {
        const result = await this.admin.cancelAppointment(a.id, reason.trim());
        if (this.detailRow()?.id === a.id) this.detailView.set(result.appointment);
        this.toastCancelled(a, result.refund);
      } else {
        this.toastCancelled(a, await this.appointments.cancel(a.id, reason.trim(), 'admin'));
      }
    } catch (err) {
      this.toast.error(err instanceof ApiError || isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
      // It may have changed meanwhile (started, or cancelled by someone else): show it as it is now.
      if (api && this.detailRow()?.id === a.id) void this.loadDetail();
    } finally {
      if (api) this.list.reload();
    }
  }

  private toastCancelled(a: Row, refund: number): void {
    this.toast.success(
      this.i18n.t('adm.appts.cancelled', { code: a.code }),
      refund > 0 ? this.i18n.t('adm.appts.refunded', { amount: formatINR(refund, this.i18n.lang()) }) : this.i18n.t('adm.appts.noRefund'),
    );
  }

  protected exportCsv(): void {
    if (this.api()) {
      void this.serverExport('appointments', this.filters(), this.total());
      return;
    }
    const t = (k: string) => this.i18n.t(k);
    const header = [
      t('adm.col.code'),
      t('adm.col.date'),
      t('adm.appts.col.time'),
      t('adm.col.patient'),
      t('adm.col.doctor'),
      t('adm.col.specialization'),
      t('adm.appts.col.hospital'),
      t('adm.col.mode'),
      t('adm.col.status'),
      t('adm.col.payment'),
      t('adm.appts.col.fee'),
      t('adm.appts.col.platformFee'),
      t('adm.appts.col.discount'),
      t('adm.appts.col.total'),
      t('adm.appts.col.reason'),
      t('adm.appts.col.cancelReason'),
      t('adm.appts.col.booked'),
    ];
    const rows: CsvCell[][] = this.filtered().map((a) => [
      a.code,
      a.date,
      a.time,
      a.patientName,
      this.doctorName(a),
      this.specName(a),
      this.hospitalName(a),
      t('mode.' + a.mode),
      t('status.' + a.status),
      t('status.' + a.paymentStatus),
      a.fee,
      a.platformFee,
      a.discount,
      a.total,
      a.reason,
      a.cancelReason ?? a.rejectReason ?? '',
      a.createdAt,
    ]);
    this.csv('appointments', header, rows, this.i18n.t('adm.appts.title'));
  }
}
