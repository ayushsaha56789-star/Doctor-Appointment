import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClockService } from '@core/clock.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import type { Prescription } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { ClinicalService } from '@services/clinical.service';
import { DateLabelPipe } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { Pagination } from '@shared/ui/pagination';
import { SearchInput } from '@shared/ui/search-input';
import { Skeleton } from '@shared/ui/skeleton';
import { StatCard } from '@shared/ui/stat-card';
import { addDays } from '@shared/utils/dates';
import { ClinicalData, RxDoc } from './clinical-data';
import { ClinicalRxPreview } from './clinical-rx-sheet';
import './portal-clinical.i18n';

type Period = 'all' | '7' | '30' | '90' | '365' | 'custom';
const PAGE_SIZE = 10;

/** /doctor/prescriptions — every prescription the signed-in doctor wrote. */
@Component({
  selector: 'me-doctor-prescriptions-page',
  imports: [RouterLink, TPipe, DateLabelPipe, EmptyState, Icon, PageHeader, Pagination, SearchInput, Skeleton, StatCard, ClinicalRxPreview],
  template: `
    <div class="container">
      <me-page-header [title]="'drc.rxList.title' | t" [description]="'drc.rxList.desc' | t" icon="pill" />

      <div class="stats grid-3">
        <me-stat-card [label]="'drc.rxList.statTotal' | t" [value]="all().length" icon="file-text" tone="teal" />
        <me-stat-card [label]="'drc.rxList.statMonth' | t" [value]="last30()" icon="calendar-days" tone="blue" [hint]="'drc.rxList.statMonthHint' | t" />
        <me-stat-card [label]="'drc.rxList.statPatients' | t" [value]="patientCount()" icon="users" tone="green" />
      </div>

      <section class="card toolbar" [attr.aria-label]="'common.filters' | t">
        <me-search-input
          class="search"
          [(value)]="query"
          [label]="'drc.rxList.search' | t"
          [placeholder]="'drc.rxList.searchPh' | t"
          controls="rx-results"
          (valueChange)="page.set(1)"
        />
        <div class="field">
          <label class="field-label sm" for="rx-period">{{ 'drc.rxList.period' | t }}</label>
          <select id="rx-period" class="select" [value]="period()" (change)="setPeriod($any($event.target).value)">
            <option value="all">{{ 'drc.rxList.pAll' | t }}</option>
            <option value="7">{{ 'drc.rxList.pDays' | t: { n: 7 } }}</option>
            <option value="30">{{ 'drc.rxList.pDays' | t: { n: 30 } }}</option>
            <option value="90">{{ 'drc.rxList.pDays' | t: { n: 90 } }}</option>
            <option value="365">{{ 'drc.rxList.pYear' | t }}</option>
            <option value="custom">{{ 'drc.rxList.pCustom' | t }}</option>
          </select>
        </div>
        @if (period() === 'custom') {
          <div class="range" animate.enter="anim-fade-in">
            <div class="field">
              <label class="field-label sm" for="rx-from">{{ 'drc.rxList.from' | t }}</label>
              <input id="rx-from" class="input" type="date" [value]="from()" [max]="to() || today()" (change)="setFrom($any($event.target).value)" />
            </div>
            <div class="field">
              <label class="field-label sm" for="rx-to">{{ 'drc.rxList.to' | t }}</label>
              <input id="rx-to" class="input" type="date" [value]="to()" [min]="from()" [max]="today()" (change)="setTo($any($event.target).value)" />
            </div>
          </div>
        }
      </section>

      <p class="muted small count" aria-live="polite">
        @if (read()) {
          {{ (filtered().length === 1 ? 'common.oneResult' : 'common.results') | t: { n: filtered().length } }}
        }
      </p>

      <div id="rx-results" [attr.aria-busy]="!read() && !readFailed()">
        @if (!read()) {
          @if (readFailed()) {
            <me-empty-state icon="circle-alert" [title]="'drc.rxList.loadFailed' | t" [message]="'drc.rxList.loadFailedMsg' | t">
              <button type="button" class="btn btn-soft" (click)="retry()">{{ 'common.retry' | t }}</button>
            </me-empty-state>
          } @else {
            <me-skeleton variant="list" [count]="4" />
          }
        } @else if (!filtered().length) {
          <me-empty-state
            [icon]="all().length ? 'search-x' : 'pill'"
            [title]="(all().length ? 'empty.noResults' : 'drc.rxList.emptyTitle') | t"
            [message]="(all().length ? 'empty.noResultsHint' : 'drc.rxList.emptyMsg') | t"
          >
            @if (all().length) {
              <button type="button" class="btn btn-soft" (click)="clear()">{{ 'common.clearAll' | t }}</button>
            } @else {
              <a class="btn btn-primary" routerLink="/doctor/appointments">{{ 'drc.rxList.toAppts' | t }}</a>
            }
          </me-empty-state>
        } @else {
          <ul class="list-plain list">
            @for (rx of pageItems(); track rx.id; let i = $index) {
              <li class="card hoverable rx" animate.enter="anim-fade-up" [style.--i]="i">
                <div class="date-tile" aria-hidden="true">
                  <span class="d">{{ rx.date | dateLabel: 'dayMonth' }}</span>
                  <span class="y">{{ rx.date.slice(0, 4) }}</span>
                </div>
                <div class="body">
                  <div class="top">
                    <h2 class="name">
                      <a [routerLink]="['/doctor/patients', rx.patientId]" [queryParams]="rx.memberId ? { member: rx.memberId } : {}">{{ rx.patientName }}</a>
                    </h2>
                    <span class="sr-only">{{ rx.date | dateLabel: 'medium' }}</span>
                    @if (code(rx); as c) {
                      <span class="tiny muted tabular">{{ c }}</span>
                    }
                  </div>
                  <p class="dx small">{{ rx.diagnosis }}</p>
                  <div class="meds">
                    @for (m of rx.medicines.slice(0, 4); track $index) {
                      <span class="chip sm" [class.hit]="matches(m.name)"><me-icon name="pill" [size]="12" />{{ m.name }}</span>
                    }
                    @if (rx.medicines.length > 4) {
                      <span class="chip sm muted">{{ 'drc.rxList.more' | t: { n: rx.medicines.length - 4 } }}</span>
                    }
                    @if (!rx.medicines.length) {
                      <span class="tiny muted">{{ 'drc.rxList.adviceOnly' | t }}</span>
                    }
                  </div>
                  @if (rx.followUpDate) {
                    <p class="tiny fu"><me-icon name="calendar-plus" [size]="13" />{{ 'drc.rx.followUpOn' | t: { date: (rx.followUpDate | dateLabel: 'medium') } }}</p>
                  }
                </div>
                <div class="actions">
                  <button type="button" class="btn btn-soft btn-sm" (click)="view(rx)" [attr.aria-label]="'drc.rxList.viewFor' | t: { name: rx.patientName }">
                    <me-icon name="eye" [size]="16" />{{ 'drc.rxList.viewPrint' | t }}
                  </button>
                  <a class="btn btn-ghost btn-sm" [routerLink]="['/doctor/consult', rx.appointmentId]" [attr.aria-label]="'drc.rxList.editFor' | t: { name: rx.patientName }">
                    <me-icon name="pencil" [size]="16" />{{ 'common.edit' | t }}
                  </a>
                </div>
              </li>
            }
          </ul>
          <me-pagination class="pager" [total]="filtered().length" [pageSize]="pageSize" [(page)]="page" />
        }
      </div>

      <me-clinical-rx-preview [(open)]="previewOpen" [rx]="doc()" [title]="'drc.rx.title' | t" [subtitle]="doc()?.patientName ?? ''" />
    </div>
  `,
  styles: `
    .stats {
      margin-bottom: 1.25rem;
    }
    .toolbar {
      display: grid;
      grid-template-columns: 1fr;
      gap: 0.9rem;
      align-items: end;
      padding: 1rem;
    }
    @media (min-width: 760px) {
      .toolbar {
        grid-template-columns: minmax(14rem, 1fr) 13rem;
      }
      .range {
        grid-column: 1 / -1;
      }
    }
    @media (min-width: 1100px) {
      .toolbar {
        grid-template-columns: minmax(14rem, 1fr) 13rem auto;
      }
      .range {
        grid-column: auto;
      }
    }
    .range {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.75rem;
    }
    .field {
      margin: 0;
    }
    .field-label.sm {
      font-size: 0.8rem;
    }
    .count {
      margin: 1rem 0 0.75rem;
    }
    .list {
      display: grid;
      gap: 0.85rem;
    }
    .rx {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 0.6rem 1rem;
      padding: 1rem 1.1rem;
      animation-delay: calc(var(--i, 0) * 40ms);
    }
    @media (min-width: 720px) {
      .rx {
        grid-template-columns: auto minmax(0, 1fr) auto;
        align-items: center;
      }
    }
    .date-tile {
      display: grid;
      place-items: center;
      align-content: center;
      width: 4rem;
      height: 4rem;
      border-radius: var(--radius);
      background: var(--primary-soft, var(--surface-2));
      color: var(--primary);
      text-align: center;
      line-height: 1.15;
    }
    .date-tile .d {
      font-weight: 800;
      font-size: 0.9rem;
    }
    .date-tile .y {
      font-size: 0.72rem;
      opacity: 0.8;
    }
    .body {
      min-width: 0;
      display: grid;
      gap: 0.35rem;
    }
    .top {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.25rem 0.75rem;
    }
    .name {
      font-size: 1rem;
      margin: 0;
      overflow-wrap: anywhere;
    }
    .name a {
      color: inherit;
      text-decoration: none;
    }
    .name a:hover {
      color: var(--primary);
      text-decoration: underline;
    }
    .dx {
      margin: 0;
      color: var(--text-muted);
      overflow-wrap: anywhere;
    }
    .meds {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    .chip.sm {
      min-height: 1.6rem;
      padding: 0.1rem 0.6rem;
      font-size: 0.78rem;
      gap: 0.25rem;
    }
    .chip.hit {
      border-color: var(--primary);
      color: var(--primary);
      font-weight: 700;
    }
    .fu {
      display: flex;
      align-items: center;
      gap: 0.3rem;
      margin: 0;
      color: var(--primary);
      font-weight: 600;
    }
    .actions {
      grid-column: 1 / -1;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    @media (min-width: 720px) {
      .actions {
        grid-column: auto;
        flex-direction: column;
        align-items: stretch;
      }
    }
    .pager {
      margin-top: 1.25rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorPrescriptionsPage {
  protected readonly data = inject(ClinicalData);
  private readonly appts = inject(AppointmentService);
  private readonly clinical = inject(ClinicalService);
  /** With the server: the list shows once the prescriptions have been read. */
  protected readonly read = this.clinical.prescriptionsRead;
  protected readonly readFailed = this.clinical.prescriptionsFailed;
  private readonly clock = inject(ClockService);

  protected readonly pageSize = PAGE_SIZE;
  protected readonly query = signal('');
  protected readonly period = signal<Period>('all');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly page = signal(1);
  protected readonly today = this.clock.today;

  protected readonly previewOpen = signal(false);
  protected readonly doc = signal<RxDoc | null>(null);

  protected readonly all = this.data.prescriptions;
  protected readonly last30 = computed(() => {
    const since = addDays(this.clock.today(), -30);
    return this.all().filter((r) => r.date >= since).length;
  });
  protected readonly patientCount = computed(() => new Set(this.all().map((r) => `${r.patientId}~${r.memberId ?? ''}`)).size);

  private readonly needle = computed(() => this.query().trim().toLowerCase());

  protected readonly filtered = computed(() => {
    const q = this.needle();
    const p = this.period();
    let min = '';
    let max = '';
    if (p === 'custom') {
      min = this.from();
      max = this.to();
    } else if (p !== 'all') {
      min = addDays(this.clock.today(), -Number(p));
    }
    return this.all().filter((rx) => {
      if (min && rx.date < min) return false;
      if (max && rx.date > max) return false;
      if (!q) return true;
      return (
        rx.patientName.toLowerCase().includes(q) ||
        rx.diagnosis.toLowerCase().includes(q) ||
        rx.medicines.some((m) => m.name.toLowerCase().includes(q)) ||
        (this.code(rx) ?? '').toLowerCase().includes(q)
      );
    });
  });

  protected readonly pageItems = computed(() => {
    const start = (this.page() - 1) * PAGE_SIZE;
    return this.filtered().slice(start, start + PAGE_SIZE);
  });

  protected code(rx: Prescription): string | undefined {
    return this.appts.byId(rx.appointmentId)?.code ?? rx.code;
  }

  protected retry(): void {
    void this.clinical.loadPrescriptions().catch(() => undefined);
  }

  protected matches(name: string): boolean {
    const q = this.needle();
    return q.length > 1 && name.toLowerCase().includes(q);
  }

  protected setPeriod(v: Period): void {
    this.period.set(v);
    if (v === 'custom' && !this.from()) {
      this.from.set(addDays(this.clock.today(), -30));
      this.to.set(this.clock.today());
    }
    this.page.set(1);
  }

  protected setFrom(v: string): void {
    this.from.set(v);
    this.page.set(1);
  }

  protected setTo(v: string): void {
    this.to.set(v);
    this.page.set(1);
  }

  protected clear(): void {
    this.query.set('');
    this.period.set('all');
    this.from.set('');
    this.to.set('');
    this.page.set(1);
  }

  protected view(rx: Prescription): void {
    this.doc.set(this.data.rxDoc(rx));
    this.previewOpen.set(true);
  }
}
