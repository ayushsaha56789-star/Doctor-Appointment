import { ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { isApiError } from '@core/api/api-error';
import { BackendService } from '@core/api/backend.service';
import { ConfirmService } from '@core/confirm.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { Appointment, Patient } from '@models';
import { type AdminAppointment, type AdminPatient, type AdminPatientDetail, AdminService, adminQuery } from '@services/admin.service';
import { AppointmentService } from '@services/appointment.service';
import { ApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { PageHeader } from '@shared/ui/page-header';
import { Pagination } from '@shared/ui/pagination';
import { SearchInput } from '@shared/ui/search-input';
import { Skeleton } from '@shared/ui/skeleton';
import { StatusBadge } from '@shared/ui/status-badge';
import { Tooltip } from '@shared/ui/tooltip';
import { ageFrom } from '@shared/utils/dates';
import { AdminLoadFailed } from './admin-load-failed';
import { serverList } from './admin-server';
import { matches } from './admin-utils';
import './admin-patients.i18n';

const PAGE_SIZE = 10;
type StatusFilter = '' | Patient['status'];

/** A patient as the table shows it (from the server's page, or the browser's list). */
type PatientRow = Pick<AdminPatient, 'id' | 'name' | 'email' | 'phone' | 'gender' | 'dob' | 'city' | 'status' | 'createdAt' | 'visits'>;

interface Counts {
  total: number;
  upcoming: number;
  completed: number;
  cancelled: number;
  noShow: number;
}

/**
 * Admin: patient accounts with search, status filter, a detail drawer and activate / deactivate.
 * With the server, the list is filtered and paged by `/api/admin/patients`, the drawer reads the
 * patient's details, and deactivating suspends their account and signs them out.
 */
@Component({
  selector: 'me-admin-patients-page',
  imports: [TPipe, FORMAT_PIPES, AdminLoadFailed, Avatar, EmptyState, Icon, Modal, PageHeader, Pagination, SearchInput, Skeleton, StatusBadge, Tooltip],
  template: `
    <div class="container">
      <me-page-header
        [title]="'adm.patients.title' | t"
        [description]="'adm.patients.desc' | t"
        [eyebrow]="'adm.eyebrow' | t"
        icon="users"
        tone="teal"
        [crumbs]="crumbs()"
      />

      <div class="chips" role="group" [attr.aria-label]="'adm.col.status' | t">
        @for (c of statusChips(); track c.value; let i = $index) {
          <button
            type="button"
            class="chip"
            [attr.aria-pressed]="status() === c.value"
            (click)="status.set(c.value)"
            animate.enter="anim-fade-up"
            [style.--i]="i"
          >
            @if (c.value) {
              <span class="status-dot" [class]="c.tone" aria-hidden="true"></span>
            } @else {
              <me-icon name="users" [size]="16" />
            }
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
            <me-search-input
              [(value)]="q"
              [label]="'adm.patients.searchLabel' | t"
              [placeholder]="'adm.patients.searchPh' | t"
            />
          </div>
          <div class="field">
            <label class="field-label" for="pt-status">{{ 'adm.col.status' | t }}</label>
            <select id="pt-status" class="select" (change)="status.set($any($event.target).value)">
              <option value="" [selected]="status() === ''">{{ 'adm.allStatuses' | t }}</option>
              <option value="active" [selected]="status() === 'active'">{{ 'status.active' | t }}</option>
              <option value="inactive" [selected]="status() === 'inactive'">{{ 'status.inactive' | t }}</option>
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="pt-city">{{ 'adm.col.city' | t }}</label>
            <select id="pt-city" class="select" (change)="city.set($any($event.target).value)">
              <option value="" [selected]="city() === ''">{{ 'adm.patients.allCities' | t }}</option>
              @for (c of cities(); track c) {
                <option [value]="c" [selected]="city() === c">{{ c }}</option>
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
        </p>
        @if (hasFilters()) {
          <button type="button" class="btn btn-ghost btn-sm" (click)="clearFilters()">
            <me-icon name="x" [size]="16" />{{ 'adm.clearFilters' | t }}
          </button>
        }
      </div>

      @if (list.failed() && !list.value()) {
        <me-admin-load-failed (retry)="list.reload()" />
      } @else if (waiting()) {
        <div class="card" aria-busy="true"><me-skeleton variant="list" [count]="6" /></div>
      } @else if (pageRows().length) {
        <div class="table-wrap rtable" [attr.aria-busy]="list.loading()">
          <table class="table">
            <caption class="sr-only">{{ 'adm.patients.title' | t }}</caption>
            <thead>
              <tr>
                <th scope="col">{{ 'adm.col.patient' | t }}</th>
                <th scope="col">{{ 'adm.col.contact' | t }}</th>
                <th scope="col">{{ 'adm.col.age' | t }}</th>
                <th scope="col" class="num">{{ 'adm.patients.visitsCol' | t }}</th>
                <th scope="col">{{ 'adm.col.joined' | t }}</th>
                <th scope="col">{{ 'adm.col.status' | t }}</th>
                <th scope="col"><span class="sr-only">{{ 'adm.col.actions' | t }}</span></th>
              </tr>
            </thead>
            <tbody>
              @for (p of pageRows(); track p.id; let i = $index) {
                <tr [style.--i]="i" [class.is-off]="p.status !== 'active'">
                  <td class="lead-cell">
                    <div class="person">
                      <me-avatar [name]="p.name" [size]="38" />
                      <span>
                        <button type="button" class="name link-btn" (click)="open(p)" [attr.aria-label]="'adm.patients.viewFor' | t: { name: p.name }">
                          {{ p.name }}
                        </button>
                        <span class="sub">{{ p.email }}</span>
                      </span>
                    </div>
                  </td>
                  <td [attr.data-label]="'adm.col.contact' | t">
                    <span class="contact">
                      <span class="nowrap tabular">{{ p.phone }}</span>
                      <span class="muted small">{{ p.city }}</span>
                    </span>
                  </td>
                  <td [attr.data-label]="'adm.col.age' | t">
                    <span class="contact">
                      @if (p.dob) {
                        <span class="nowrap">{{ 'adm.patients.yrs' | t: { n: age(p) } }}</span>
                      } @else {
                        <span class="muted">{{ 'adm.patients.notSet' | t }}</span>
                      }
                      @if (p.gender) {
                        <span class="muted small">{{ 'gender.' + p.gender | t }}</span>
                      }
                    </span>
                  </td>
                  <td class="num" [attr.data-label]="'adm.patients.visitsCol' | t">{{ p.visits | num }}</td>
                  <td [attr.data-label]="'adm.col.joined' | t"><span class="nowrap">{{ p.createdAt | dateLabel: 'medium' }}</span></td>
                  <td [attr.data-label]="'adm.col.status' | t"><me-status-badge [status]="p.status" /></td>
                  <td class="actions-cell">
                    <div class="row-actions">
                      <button
                        type="button"
                        class="btn btn-ghost btn-sm compact-btn"
                        (click)="open(p)"
                        [attr.aria-label]="'adm.patients.viewFor' | t: { name: p.name }"
                        [meTooltip]="'adm.patients.view' | t"
                      >
                        <me-icon name="eye" [size]="18" />
                        <span class="m-only">{{ 'adm.patients.view' | t }}</span>
                      </button>
                      <button
                        type="button"
                        class="btn btn-sm"
                        [class.btn-danger-soft]="p.status === 'active'"
                        [class.btn-soft]="p.status !== 'active'"
                        [disabled]="busy().has(p.id)"
                        [attr.aria-busy]="busy().has(p.id)"
                        [attr.aria-label]="(p.status === 'active' ? 'adm.patients.deactivateFor' : 'adm.patients.activateFor') | t: { name: p.name }"
                        (click)="toggle(p)"
                      >
                        @if (busy().has(p.id)) {
                          <span class="spinner" aria-hidden="true"></span>
                        } @else {
                          <me-icon [name]="p.status === 'active' ? 'user-x' : 'user-check'" [size]="16" />
                        }
                        {{ (p.status === 'active' ? 'adm.patients.deactivate' : 'adm.patients.activate') | t }}
                      </button>
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <me-pagination class="pager" [total]="total()" [pageSize]="pageSize" [(page)]="page" />
      } @else {
        <div class="card">
          <me-empty-state
            icon="search-x"
            [title]="(anyPatients() ? 'adm.noMatch' : 'adm.patients.empty') | t"
            [message]="'adm.noMatchHint' | t"
          >
            @if (hasFilters()) {
              <button type="button" class="btn btn-secondary btn-sm" (click)="clearFilters()">{{ 'adm.clearFilters' | t }}</button>
            }
          </me-empty-state>
        </div>
      }
    </div>

    <me-modal
      [open]="!!selectedRow()"
      (openChange)="onDrawer($event)"
      variant="drawer"
      size="lg"
      [sheet]="false"
      [title]="selected()?.name ?? selectedRow()?.name ?? ''"
      [subtitle]="selected()?.email ?? selectedRow()?.email ?? ''"
      icon="user-round"
      tone="teal"
    >
      @if (detailFailed()) {
        <me-admin-load-failed (retry)="loadDetail()" />
      } @else if (selected(); as p) {
        <div class="drawer">
          <section class="d-section" animate.enter="anim-fade-up" style="--i: 0">
            <div class="d-head">
              <h3>{{ 'adm.patients.profile' | t }}</h3>
              <me-status-badge [status]="p.status" />
            </div>
            <dl class="facts">
              <div>
                <dt>{{ 'adm.col.age' | t }}</dt>
                <dd>
                  @if (p.dob) {
                    {{ 'adm.patients.yrs' | t: { n: age(p) } }}
                  } @else {
                    {{ 'adm.patients.notSet' | t }}
                  }
                  @if (p.gender) {
                    · {{ 'gender.' + p.gender | t }}
                  }
                </dd>
              </div>
              <div><dt>{{ 'adm.patients.dob' | t }}</dt><dd>{{ p.dob ? (p.dob | dateLabel: 'medium') : ('adm.patients.notSet' | t) }}</dd></div>
              <div><dt>{{ 'adm.patients.blood' | t }}</dt><dd>{{ p.bloodGroup || ('adm.patients.notSet' | t) }}</dd></div>
              <div><dt>{{ 'adm.col.city' | t }}</dt><dd>{{ p.city || ('adm.patients.notSet' | t) }}</dd></div>
              <div><dt>{{ 'adm.patients.phone' | t }}</dt><dd class="tabular">{{ p.phone || ('adm.patients.notSet' | t) }}</dd></div>
              <div><dt>{{ 'adm.patients.memberSince' | t }}</dt><dd>{{ p.createdAt | dateLabel: 'medium' }}</dd></div>
              <div class="span-2"><dt>{{ 'adm.col.email' | t }}</dt><dd class="break">{{ p.email }}</dd></div>
            </dl>
            <div class="tags-row">
              <div>
                <p class="tags-label">{{ 'adm.patients.allergies' | t }} <span class="muted tiny">({{ 'adm.patients.selfReported' | t }})</span></p>
                @if (p.allergies.length) {
                  <ul class="tags" role="list">
                    @for (a of p.allergies; track a) {
                      <li class="badge danger">{{ a }}</li>
                    }
                  </ul>
                } @else {
                  <p class="muted small">{{ 'adm.patients.noneReported' | t }}</p>
                }
              </div>
              <div>
                <p class="tags-label">{{ 'adm.patients.conditions' | t }}</p>
                @if (p.conditions.length) {
                  <ul class="tags" role="list">
                    @for (c of p.conditions; track c) {
                      <li class="badge warning">{{ c }}</li>
                    }
                  </ul>
                } @else {
                  <p class="muted small">{{ 'adm.patients.noneReported' | t }}</p>
                }
              </div>
            </div>
          </section>

          <section class="d-section" animate.enter="anim-fade-up" style="--i: 1">
            <div class="d-head">
              <h3>{{ 'adm.patients.counts' | t }}</h3>
            </div>
            <ul class="counts" role="list">
              @for (c of countTiles(); track c.key) {
                <li [class]="c.tone">
                  <span class="c-num">{{ c.value | num }}</span>
                  <span class="c-label">{{ c.label }}</span>
                </li>
              }
            </ul>
          </section>

          <section class="d-section" animate.enter="anim-fade-up" style="--i: 2">
            <div class="d-head">
              <h3>{{ 'adm.patients.family' | t }}</h3>
              <span class="badge">{{ family().length | num }}</span>
            </div>
            @if (family().length) {
              <ul class="list" role="list">
                @for (f of family(); track f.id) {
                  <li>
                    <me-avatar [name]="f.name" [size]="34" />
                    <span class="grow">
                      <span class="strong">{{ f.name }}</span>
                      <span class="muted small block">
                        {{ 'adm.patients.rel.' + f.relation | t }} · {{ 'adm.patients.yrs' | t: { n: ageOf(f.dob) } }} · {{ 'gender.' + f.gender | t }}
                      </span>
                    </span>
                    @if (f.bloodGroup) {
                      <span class="badge outline">{{ f.bloodGroup }}</span>
                    }
                  </li>
                }
              </ul>
            } @else {
              <p class="muted small">{{ 'adm.patients.noFamily' | t }}</p>
            }
          </section>

          <section class="d-section" animate.enter="anim-fade-up" style="--i: 3">
            <div class="d-head">
              <h3>{{ 'adm.patients.recent' | t }}</h3>
            </div>
            @if (recent().length) {
              <ul class="list" role="list">
                @for (a of recent(); track a.id) {
                  <li>
                    <span class="icon-tile sm" [class]="a.mode === 'video' ? 'blue' : 'teal'" aria-hidden="true">
                      <me-icon [name]="a.mode === 'video' ? 'video' : 'stethoscope'" [size]="16" />
                    </span>
                    <span class="grow">
                      <span class="strong">{{ doctorName(a) }}</span>
                      <span class="muted small block">
                        {{ a.date | dateLabel: 'medium' }} · {{ a.time | time12 }} · <span class="mono">{{ a.code }}</span>
                        @if (a.memberId) {
                          · {{ 'adm.patients.forMember' | t: { name: a.patientName } }}
                        }
                      </span>
                    </span>
                    <me-status-badge [status]="a.status" />
                  </li>
                }
              </ul>
            } @else {
              <p class="muted small">{{ 'adm.patients.noAppts' | t }}</p>
            }
          </section>
          <p class="muted tiny">{{ 'adm.patients.loginFollows' | t: { name: p.name } }}</p>
        </div>
      } @else {
        <div class="drawer" aria-busy="true"><me-skeleton variant="list" [count]="5" /></div>
      }
      <div modal-footer class="foot-row">
        <button type="button" class="btn btn-ghost" (click)="close()">{{ 'common.close' | t }}</button>
        @if (selected(); as p) {
          <button
            type="button"
            class="btn"
            [class.btn-danger-soft]="p.status === 'active'"
            [class.btn-primary]="p.status !== 'active'"
            [disabled]="busy().has(p.id)"
            [attr.aria-busy]="busy().has(p.id)"
            (click)="toggle(p)"
          >
            @if (busy().has(p.id)) {
              <span class="spinner" aria-hidden="true"></span>
            } @else {
              <me-icon [name]="p.status === 'active' ? 'user-x' : 'user-check'" [size]="18" />
            }
            {{ (p.status === 'active' ? 'adm.patients.deactivate' : 'adm.patients.activate') | t }}
          </button>
        }
      </div>
    </me-modal>
  `,
  styleUrl: './admin.scss',
  styles: `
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
    .status-dot.all {
      background: var(--primary);
    }
    .status-dot.on {
      background: var(--success);
    }
    .status-dot.off {
      background: var(--text-faint);
    }
    .link-btn {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-weight: 650;
      color: var(--text);
      text-align: left;
      cursor: pointer;
      border-radius: var(--radius-xs);
    }
    .link-btn:hover {
      color: var(--primary);
      text-decoration: underline;
    }
    .contact {
      display: grid;
      justify-items: inherit;
    }
    .compact-btn {
      width: 2.25rem;
      padding-inline: 0;
      justify-content: center;
    }
    @media (max-width: 47.99rem) {
      .compact-btn {
        width: auto;
        padding-inline: 0.75rem;
      }
    }
    @media (min-width: 48rem) {
      .m-only {
        display: none;
      }
    }
    @media (min-width: 64rem) {
      .rtable td.lead-cell {
        min-width: 19.5rem;
      }
      .row-actions {
        flex-wrap: nowrap;
      }
    }
    tr.is-off .person {
      opacity: 0.72;
    }
    .pager {
      margin-top: 1rem;
    }
    .drawer {
      display: grid;
      gap: 1.1rem;
    }
    .d-section {
      padding: 1rem 1.1rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    .d-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      margin-bottom: 0.8rem;
    }
    .d-head h3 {
      margin: 0;
      font-size: 1rem;
    }
    .facts {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.75rem 1rem;
      margin: 0;
    }
    .facts dt {
      color: var(--text-muted);
      font-size: 0.78rem;
      font-weight: 600;
    }
    .facts dd {
      margin: 0.1rem 0 0;
      font-weight: 600;
    }
    .facts .span-2 {
      grid-column: span 2;
    }
    .break {
      overflow-wrap: anywhere;
    }
    .tags-row {
      display: grid;
      gap: 0.9rem;
      margin-top: 1rem;
      padding-top: 0.9rem;
      border-top: 1px dashed var(--border);
    }
    .tags-label {
      margin: 0 0 0.4rem;
      font-size: 0.85rem;
      font-weight: 650;
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .counts {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(5.5rem, 1fr));
      gap: 0.6rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .counts li {
      --c: var(--primary);
      display: grid;
      gap: 0.1rem;
      padding: 0.65rem 0.75rem;
      border-radius: var(--radius-sm);
      background: color-mix(in srgb, var(--c) 9%, var(--surface));
      border: 1px solid color-mix(in srgb, var(--c) 22%, var(--border));
      transition: transform var(--dur-2) var(--ease-out);
    }
    .counts li:hover {
      transform: translateY(-2px);
    }
    .counts li.info {
      --c: var(--info);
    }
    .counts li.success {
      --c: var(--success);
    }
    .counts li.danger {
      --c: var(--danger);
    }
    .counts li.muted-tone {
      --c: var(--text-muted);
    }
    .c-num {
      font-size: 1.35rem;
      font-weight: 700;
      line-height: 1.1;
      font-variant-numeric: tabular-nums;
    }
    .c-label {
      color: var(--text-muted);
      font-size: 0.78rem;
      font-weight: 600;
    }
    .list {
      display: grid;
      gap: 0.5rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .list li {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.55rem 0.65rem;
      border-radius: var(--radius-sm);
      background: var(--surface-2);
    }
    .grow {
      flex: 1;
      min-width: 0;
    }
    .block {
      display: block;
    }
    .foot-row {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0.6rem;
      width: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminPatientsPage {
  private readonly patients = inject(PatientService);
  private readonly appts = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly admin = inject(AdminService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  protected readonly api = inject(BackendService).isApi;

  protected readonly pageSize = PAGE_SIZE;
  protected readonly q = signal('');
  protected readonly status = signal<StatusFilter>('');
  protected readonly city = signal('');
  protected readonly page = linkedSignal({ source: () => `${this.q()}|${this.status()}|${this.city()}`, computation: () => 1 });
  protected readonly busy = signal<ReadonlySet<string>>(new Set());

  /** With the server: this page of patients, the count of each status and every city. */
  protected readonly list = serverList(
    () =>
      this.api()
        ? { ...adminQuery({ status: this.status(), city: this.city(), q: this.q().trim() }), page: this.page() - 1, size: PAGE_SIZE }
        : null,
    (q, signal) => this.admin.patients(q, signal),
  );
  protected readonly waiting = computed(() => this.api() && !this.list.value());

  protected readonly crumbs = computed(() => [
    { label: this.i18n.t('adm.crumb.dashboard'), link: '/admin/dashboard' },
    { label: this.i18n.t('adm.patients.title') },
  ]);

  private readonly sorted = computed(() => [...this.patients.all()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
  protected readonly cities = computed(() =>
    this.api() ? (this.list.value()?.cities ?? []) : [...new Set(this.patients.all().map((p) => p.city))].sort(),
  );

  private readonly visitCounts = computed(() => {
    const map = new Map<string, number>();
    if (this.api()) return map;
    for (const a of this.appts.all()) map.set(a.patientId, (map.get(a.patientId) ?? 0) + 1);
    return map;
  });

  private readonly statusCounts = computed(() => {
    if (this.api()) return this.list.value()?.statuses ?? { all: 0, active: 0, inactive: 0 };
    const all = this.patients.all();
    const active = all.filter((p) => p.status === 'active').length;
    return { all: all.length, active, inactive: all.length - active };
  });

  protected readonly statusChips = computed(() => {
    const n = this.statusCounts();
    return [
      { value: '' as StatusFilter, label: this.i18n.t('adm.patients.total'), count: n.all, tone: 'all' },
      { value: 'active' as StatusFilter, label: this.i18n.t('status.active'), count: n.active, tone: 'on' },
      { value: 'inactive' as StatusFilter, label: this.i18n.t('status.inactive'), count: n.inactive, tone: 'off' },
    ];
  });

  private readonly filtered = computed(() => {
    if (this.api()) return [];
    const q = this.q();
    const status = this.status();
    const city = this.city();
    return this.sorted().filter(
      (p) => (!status || p.status === status) && (!city || p.city === city) && matches(q, p.name, p.email, p.phone, p.city),
    );
  });

  protected readonly total = computed(() => (this.api() ? (this.list.value()?.total ?? 0) : this.filtered().length));

  protected readonly pageRows = computed<readonly PatientRow[]>(() => {
    if (this.api()) return this.list.value()?.items ?? [];
    const rows = this.filtered();
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    const page = Math.min(this.page(), pages);
    return rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((p) => ({ ...p, visits: this.visitCount(p.id) }));
  });

  protected readonly hasFilters = computed(() => !!(this.q() || this.status() || this.city()));

  /** Whether there are patients at all (for the empty state's title). */
  protected readonly anyPatients = computed(() => (this.api() ? this.statusCounts().all > 0 || this.hasFilters() : this.patients.all().length > 0));

  constructor() {
    // With the server: a change can empty the last page (deactivating its only match); show the one before.
    effect(() => {
      const v = this.list.value();
      if (v && !v.items.length && v.total > 0) this.page.set(Math.ceil(v.total / PAGE_SIZE));
    });
  }

  // ---- Drawer -----------------------------------------------------------------

  /** The row the drawer was opened from, so its title shows while the details load. */
  protected readonly selectedRow = signal<Pick<PatientRow, 'id' | 'name' | 'email'> | null>(null);
  private readonly selectedId = computed(() => this.selectedRow()?.id ?? null);
  /** With the server: the open patient's details, and whether reading them failed. */
  private readonly detail = signal<AdminPatientDetail | null>(null);
  protected readonly detailFailed = signal(false);
  private detailRead = 0;

  private readonly openDetail = computed(() => {
    const d = this.detail();
    return d && d.profile.id === this.selectedId() ? d : null;
  });

  protected readonly selected = computed<Patient | null>(() => {
    const id = this.selectedId();
    if (!id) return null;
    return this.api() ? (this.openDetail()?.profile ?? null) : (this.patients.byId(id) ?? null);
  });

  protected readonly family = computed(() => {
    const id = this.selectedId();
    if (!id) return [];
    return this.api() ? (this.openDetail()?.family ?? []) : this.patients.familyOf(id);
  });
  private readonly selectedAppts = computed(() => {
    const id = this.selectedId();
    return id && !this.api() ? this.appts.forPatient(id) : [];
  });
  protected readonly recent = computed<readonly (Appointment | AdminAppointment)[]>(() =>
    (this.api() ? (this.openDetail()?.recent ?? []) : this.selectedAppts()).slice(0, 5),
  );
  protected readonly countTiles = computed(() => {
    const v = this.openDetail()?.visits;
    const c = v
      ? { total: v.all, upcoming: v.upcoming, completed: v.completed, cancelled: v.cancelled, noShow: v.noShow }
      : this.selectedAppts().reduce<Counts>(
      (acc, a) => {
        acc.total++;
        if (a.status === 'pending' || a.status === 'confirmed') acc.upcoming++;
        else if (a.status === 'completed') acc.completed++;
        else if (a.status === 'cancelled' || a.status === 'rejected') acc.cancelled++;
        else if (a.status === 'no-show') acc.noShow++;
        return acc;
      },
      { total: 0, upcoming: 0, completed: 0, cancelled: 0, noShow: 0 },
    );
    return [
      { key: 'total', label: this.i18n.t('adm.patients.total'), value: c.total, tone: '' },
      { key: 'upcoming', label: this.i18n.t('adm.patients.upcoming'), value: c.upcoming, tone: 'info' },
      { key: 'completed', label: this.i18n.t('adm.col.completed'), value: c.completed, tone: 'success' },
      { key: 'cancelled', label: this.i18n.t('adm.col.cancelled'), value: c.cancelled, tone: 'danger' },
      { key: 'noShow', label: this.i18n.t('adm.col.noShow'), value: c.noShow, tone: 'muted-tone' },
    ];
  });

  protected age(p: { dob?: string }): number {
    return p.dob ? ageFrom(p.dob) : 0;
  }

  protected ageOf(dob: string): number {
    return ageFrom(dob);
  }

  private visitCount(id: string): number {
    return this.visitCounts().get(id) ?? 0;
  }

  protected doctorName(a: Appointment | AdminAppointment): string {
    return 'doctorName' in a ? a.doctorName : (this.doctors.byId(a.doctorId)?.name ?? '');
  }

  protected open(p: PatientRow): void {
    this.selectedRow.set({ id: p.id, name: p.name, email: p.email });
    void this.loadDetail();
  }

  /** With the server: reads the open patient's details (a later read wins over an earlier one). */
  protected async loadDetail(): Promise<void> {
    const id = this.selectedId();
    if (!id || !this.api()) return;
    const read = ++this.detailRead;
    this.detailFailed.set(false);
    try {
      const d = await this.admin.patient(id);
      if (read === this.detailRead) this.detail.set(d);
    } catch {
      if (read === this.detailRead) this.detailFailed.set(true);
    }
  }

  protected close(): void {
    this.selectedRow.set(null);
    this.detailRead++;
    this.detailFailed.set(false);
  }

  protected onDrawer(open: boolean): void {
    if (!open) this.close();
  }

  protected clearFilters(): void {
    this.q.set('');
    this.status.set('');
    this.city.set('');
  }

  protected async toggle(p: Pick<PatientRow, 'id' | 'name' | 'status'>): Promise<void> {
    const off = p.status === 'active';
    const api = this.api();
    const ok = await this.confirm.confirm({
      title: this.i18n.t(off ? 'adm.patients.confirmOffTitle' : 'adm.patients.confirmOnTitle', { name: p.name }),
      message: this.i18n.t(off ? (api ? 'adm.patients.confirmOffMsgApi' : 'adm.patients.confirmOffMsg') : 'adm.patients.confirmOnMsg'),
      confirmText: this.i18n.t(off ? 'adm.patients.deactivate' : 'adm.patients.activate'),
      cancelText: this.i18n.t('common.cancel'),
      tone: off ? 'danger' : 'primary',
      icon: off ? 'user-x' : 'user-check',
    });
    if (!ok) return;
    this.setBusy(p.id, true);
    try {
      if (api) {
        const d = await this.admin.setPatientStatus(p.id, off ? 'inactive' : 'active');
        if (this.selectedId() === p.id) this.detail.set(d);
      } else {
        await this.patients.setStatus(p.id, off ? 'inactive' : 'active');
      }
      this.toast.success(this.i18n.t(off ? 'adm.patients.deactivated' : 'adm.patients.activated'), this.i18n.t('adm.patients.loginFollows', { name: p.name }));
    } catch (err) {
      this.toast.error(err instanceof ApiError || isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.setBusy(p.id, false);
      if (api) this.list.reload();
    }
  }

  private setBusy(id: string, on: boolean): void {
    this.busy.update((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }
}
