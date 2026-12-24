import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ClockService } from '@core/clock.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { Appointment, AppointmentStatus, ID, ISODate } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { AuthService } from '@services/auth.service';
import { DateLabelPipe, DateTimePipe, InrPipe, Time12Pipe } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { PageHeader } from '@shared/ui/page-header';
import { Pagination, pageSlice } from '@shared/ui/pagination';
import { SearchInput } from '@shared/ui/search-input';
import { Segmented, SegmentOption } from '@shared/ui/segmented';
import { StatusBadge } from '@shared/ui/status-badge';
import { addDays, addMonths, dayKeyOf, monthMatrix, parseISODate, toISODate, toMinutes } from '@shared/utils/dates';
import { formatDate, formatTime12 } from '@shared/utils/format';
import { ScheduleActionsBar } from './schedule-actions-bar';
import { ScheduleApptCard } from './schedule-appt-card';
import './portal-schedule.i18n';

type View = 'list' | 'day' | 'week' | 'month';
type Scope = 'upcoming' | 'past' | 'all';

const VIEWS: readonly View[] = ['list', 'day', 'week', 'month'];
const STATUSES: readonly AppointmentStatus[] = ['pending', 'confirmed', 'completed', 'cancelled', 'rejected', 'no-show'];
const PAGE_SIZE = 10;
const MONTH_CHIPS = 3;

interface HourRow {
  hour: number;
  label: string;
  working: boolean;
  appts: Appointment[];
}

interface DayCell {
  date: ISODate;
  inMonth: boolean;
  isToday: boolean;
  state: 'open' | 'off' | 'leave';
  appts: Appointment[];
}

/** The doctor's calendar (day, week, month) and a filterable list. */
@Component({
  selector: 'me-doctor-appointments-page',
  imports: [
    NgTemplateOutlet,
    RouterLink,
    TPipe,
    DateLabelPipe,
    DateTimePipe,
    InrPipe,
    Time12Pipe,
    Avatar,
    EmptyState,
    Icon,
    Modal,
    PageHeader,
    Pagination,
    SearchInput,
    Segmented,
    StatusBadge,
    ScheduleActionsBar,
    ScheduleApptCard,
  ],
  template: `
    <div class="container">
      <me-page-header [title]="'drs.appt.title' | t" [description]="'drs.appt.desc' | t" icon="calendar-days">
        <a class="btn btn-secondary" routerLink="/doctor/availability">
          <me-icon name="clock" [size]="18" />
          {{ 'drs.dash.editHours' | t }}
        </a>
      </me-page-header>

      @if (requestCount()) {
        <p class="alert warning banner" animate.enter="anim-fade-up">
          <me-icon name="inbox" [size]="18" />
          <span>{{ (requestCount() === 1 ? 'drs.appt.request1' : 'drs.appt.requestsBanner') | t: { n: requestCount() } }}</span>
          <a class="btn btn-sm btn-secondary banner-btn" routerLink="/doctor/requests">{{ 'drs.appt.review' | t }}</a>
        </p>
      }

      <section class="card toolbar" [attr.aria-label]="'common.filters' | t">
        <div class="tool-row">
          <me-segmented [options]="viewOptions()" [(value)]="viewValue" [label]="'drs.appt.view' | t" />
          @if (view() !== 'list') {
            <div class="nav" role="group" [attr.aria-label]="rangeLabel()">
              <button type="button" class="icon-btn bordered sm" [attr.aria-label]="'drs.appt.prev' | t" (click)="shift(-1)">
                <me-icon name="chevron-left" [size]="18" />
              </button>
              <button type="button" class="btn btn-sm btn-secondary" (click)="goToday()">{{ 'common.today' | t }}</button>
              <button type="button" class="icon-btn bordered sm" [attr.aria-label]="'drs.appt.next' | t" (click)="shift(1)">
                <me-icon name="chevron-right" [size]="18" />
              </button>
              <h2 class="range" aria-live="polite">{{ rangeLabel() }}</h2>
            </div>
          } @else {
            <me-segmented size="sm" [options]="scopeOptions()" [(value)]="scopeValue" [label]="'drs.appt.scope' | t" />
          }
        </div>
        <div class="tool-row filters">
          <me-search-input class="search" [(value)]="query" [label]="'drs.appt.search' | t" [placeholder]="'drs.appt.searchPh' | t" />
          <label class="field status-field">
            <span class="sr-only">{{ 'drs.appt.status' | t }}</span>
            <select class="select" [value]="status()" (change)="onStatus($event)" [attr.aria-label]="'drs.appt.status' | t">
              <option value="">{{ 'drs.appt.allStatuses' | t }}</option>
              @for (s of statuses; track s) {
                <option [value]="s">{{ 'status.' + s | t }}</option>
              }
            </select>
          </label>
          <me-segmented size="sm" [options]="modeOptions()" [(value)]="mode" [label]="'drs.appt.mode' | t" />
          @if (hasFilters()) {
            <button type="button" class="btn btn-sm btn-ghost" (click)="clearFilters()">
              <me-icon name="x" [size]="16" />
              {{ 'drs.appt.clearFilters' | t }}
            </button>
          }
        </div>
      </section>

      <p class="count muted small" aria-live="polite">
        {{ (visibleCount() === 1 ? 'drs.appt.count1' : 'drs.appt.countN') | t: { n: visibleCount() } }}
      </p>

      <ng-template #chip let-a>
        <button type="button" class="appt-chip" [attr.data-status]="a.status" [attr.aria-label]="chipLabel(a)" (click)="openDetails(a)">
          <span class="c-time tabular">{{ a.time | time12 }}</span>
          <span class="c-name">{{ a.patientName }}</span>
          <me-icon class="c-mode" [name]="a.mode === 'video' ? 'video' : 'building-2'" [size]="13" />
        </button>
      </ng-template>

      @switch (view()) {
        @case ('list') {
          @if (listItems().length) {
            <ul class="list-plain rows">
              @for (a of pageItems(); track a.id; let i = $index) {
                <li animate.enter="anim-fade-up" [style.--i]="i">
                  <me-schedule-appt [appt]="a" showDate layout="row" detailsEnabled (details)="openDetails($event)" />
                </li>
              }
            </ul>
            <me-pagination [total]="listItems().length" [pageSize]="pageSize" [(page)]="page" />
          } @else {
            <ng-container *ngTemplateOutlet="empty" />
          }
        }
        @case ('day') {
          <section class="card day" [attr.aria-label]="'drs.appt.gridLabel' | t: { range: rangeLabel() }" animate.enter="anim-fade-in">
            <p class="day-hours small muted">
              <me-icon [name]="dayState() === 'open' ? 'clock' : 'coffee'" [size]="16" />
              @if (dayState() === 'leave') {
                {{ 'drs.dash.onLeave' | t }}
              } @else if (dayState() === 'off') {
                {{ 'drs.appt.offDay' | t }}
              } @else {
                {{ 'drs.appt.hours' | t: { hours: dayHoursText() } }}
              }
            </p>
            @if (dayAppts().length) {
              <ol class="list-plain hours">
                @for (h of dayRows(); track h.hour) {
                  <li class="hour" [class.working]="h.working" [class.has]="h.appts.length > 0">
                    <span class="h-label tabular">{{ h.label }}</span>
                    <div class="h-body">
                      @for (a of h.appts; track a.id; let i = $index) {
                        <me-schedule-appt [appt]="a" layout="row" detailsEnabled (details)="openDetails($event)" animate.enter="anim-fade-up" [style.--i]="i" />
                      }
                    </div>
                  </li>
                }
              </ol>
            } @else {
              <me-empty-state compact icon="calendar" [title]="'drs.appt.dayEmpty' | t" [message]="hasFilters() ? ('drs.appt.emptyMsg' | t) : ''" />
            }
          </section>
        }
        @case ('week') {
          <div class="week" [attr.aria-label]="'drs.appt.gridLabel' | t: { range: rangeLabel() }" role="group" animate.enter="anim-fade-in">
            @for (c of weekCells(); track c.date; let i = $index) {
              <section class="wcol" [class.today]="c.isToday" [class.closed]="c.state !== 'open'" animate.enter="anim-fade-up" [style.--i]="i">
                <header class="wcol-head">
                  <button type="button" class="day-btn" [attr.aria-label]="'drs.appt.openDay' | t: { date: (c.date | dateLabel: 'full') }" (click)="openDay(c.date)">
                    <span class="wd">{{ c.date | dateLabel: 'weekdayShort' }}</span>
                    <span class="dn tabular">{{ dayNum(c.date) }}</span>
                  </button>
                  @if (c.state === 'leave') {
                    <span class="badge warning tiny-badge">{{ 'drs.dash.onLeave' | t }}</span>
                  } @else if (c.state === 'off') {
                    <span class="badge tiny-badge">{{ 'drs.dash.dayOff' | t }}</span>
                  }
                </header>
                <div class="wcol-body">
                  @for (a of c.appts; track a.id) {
                    <ng-container *ngTemplateOutlet="chip; context: { $implicit: a }" />
                  } @empty {
                    <span class="none" aria-hidden="true">–</span>
                  }
                </div>
              </section>
            }
          </div>
        }
        @case ('month') {
          <section class="card month" [attr.aria-label]="'drs.appt.gridLabel' | t: { range: rangeLabel() }" animate.enter="anim-fade-in">
            <div class="m-head" aria-hidden="true">
              @for (d of weekdayNames(); track $index) {
                <span>{{ d }}</span>
              }
            </div>
            <div class="m-grid">
              @for (c of monthCells(); track c.date) {
                <div class="m-cell" [class.out]="!c.inMonth" [class.today]="c.isToday" [class.closed]="c.state !== 'open'">
                  <button type="button" class="m-day" [attr.aria-label]="'drs.appt.openDay' | t: { date: (c.date | dateLabel: 'full') }" (click)="openDay(c.date)">
                    <span class="tabular">{{ dayNum(c.date) }}</span>
                    @if (c.appts.length) {
                      <span class="m-count">{{ c.appts.length }}</span>
                    }
                  </button>
                  <div class="m-chips">
                    @for (a of c.appts.slice(0, monthChips); track a.id) {
                      <ng-container *ngTemplateOutlet="chip; context: { $implicit: a }" />
                    }
                    @if (c.appts.length > monthChips) {
                      <button type="button" class="more" (click)="openDay(c.date)">{{ 'drs.appt.moreN' | t: { n: c.appts.length - monthChips } }}</button>
                    }
                  </div>
                </div>
              }
            </div>
          </section>
        }
      }

      @if (view() !== 'list') {
        <ul class="list-plain legend" [attr.aria-label]="'drs.appt.legend' | t">
          @for (s of legend; track s) {
            <li><span class="swatch" [attr.data-status]="s"></span>{{ 'status.' + s | t }}</li>
          }
        </ul>
      }

      <ng-template #empty>
        <div class="card">
          <me-empty-state icon="calendar-search" [title]="'drs.appt.empty' | t" [message]="'drs.appt.emptyMsg' | t">
            @if (hasFilters()) {
              <button type="button" class="btn btn-secondary" (click)="clearFilters()">{{ 'drs.appt.clearFilters' | t }}</button>
            }
          </me-empty-state>
        </div>
      </ng-template>
    </div>

    <me-modal [(open)]="modalOpen" [title]="'drs.appt.detailTitle' | t" [subtitle]="selected() ? ('drs.code' | t: { code: selected()!.code }) : ''" icon="calendar" size="md" (closed)="selectedId.set(null)">
      @if (selected(); as a) {
        <div class="detail">
          <div class="d-who">
            <me-avatar [name]="a.patientName" [size]="48" />
            <div class="d-who-text">
              <span class="strong d-name">{{ a.patientName }}</span>
              <div class="tags">
                <me-status-badge [status]="a.status" live />
                @if (a.memberId) {
                  <span class="badge purple">{{ 'drs.family' | t }}</span>
                }
                @if (a.followUpOf) {
                  <span class="badge primary">{{ 'drs.followUp' | t }}</span>
                }
              </div>
            </div>
          </div>
          <dl class="d-facts">
            <div>
              <dt>{{ 'drs.when' | t }}</dt>
              <dd>{{ a.date | dateLabel: 'full' }}, {{ a.time | time12 }}</dd>
            </div>
            <div>
              <dt>{{ 'drs.type' | t }}</dt>
              <dd>
                <me-icon [name]="a.mode === 'video' ? 'video' : 'building-2'" [size]="16" />
                {{ 'mode.' + a.mode | t }} · {{ 'drs.mins' | t: { n: a.durationMin } }}
              </dd>
            </div>
            <div class="wide">
              <dt>{{ 'drs.reason' | t }}</dt>
              <dd>{{ a.reason || ('drs.noReason' | t) }}</dd>
            </div>
            @if (a.symptoms.length) {
              <div class="wide">
                <dt>{{ 'drs.symptoms' | t }}</dt>
                <dd class="chips">
                  @for (s of a.symptoms; track s) {
                    <span class="badge outline">{{ s }}</span>
                  }
                </dd>
              </div>
            }
            @if (a.notes) {
              <div class="wide">
                <dt>{{ 'drs.notes' | t }}</dt>
                <dd class="note">“{{ a.notes }}”</dd>
              </div>
            }
            <div>
              <dt>{{ 'drs.recordsLabel' | t }}</dt>
              <dd>{{ recordsKey(a) | t: { n: a.sharedRecordIds.length } }}</dd>
            </div>
            <div>
              <dt>{{ 'drs.payment' | t }}</dt>
              <dd>
                <me-status-badge [status]="a.paymentStatus" />
                <span class="tabular strong">{{ a.total | inr }}</span>
                <span class="sim-tag">{{ 'common.simulated' | t }}</span>
              </dd>
            </div>
            @if (a.rejectReason) {
              <div class="wide">
                <dt>{{ 'drs.rejectReason' | t }}</dt>
                <dd>{{ a.rejectReason }}</dd>
              </div>
            }
            @if (a.cancelReason) {
              <div class="wide">
                <dt>{{ 'drs.cancelReason' | t }}</dt>
                <dd>
                  {{ a.cancelReason }}
                  @if (a.cancelledBy) {
                    <span class="muted small">({{ 'drs.by' | t: { who: ('drs.role.' + a.cancelledBy | t) } }})</span>
                  }
                </dd>
              </div>
            }
          </dl>
          @if (a.history.length) {
            <h3 class="d-sub">{{ 'drs.history' | t }}</h3>
            <ol class="list-plain hist">
              @for (e of a.history; track $index) {
                <li>
                  <span class="dot" aria-hidden="true"></span>
                  <span class="strong">{{ 'drs.ev.' + e.type | t }}</span>
                  <span class="muted small">{{ 'drs.by' | t: { who: ('drs.role.' + e.by | t) } }} · {{ e.at | dateTime }}</span>
                  @if (e.note) {
                    <span class="small h-note">{{ e.note }}</span>
                  }
                </li>
              }
            </ol>
          }
          <p class="tiny muted inapp">{{ 'drs.inAppOnly' | t }}</p>
        </div>
      }
      <div modal-footer class="d-footer">
        @if (selected(); as a) {
          <me-schedule-actions [appt]="a" layout="full" />
        }
      </div>
    </me-modal>
  `,
  styles: `
    @use 'mixins' as *;
    .banner {
      align-items: center;
      flex-wrap: wrap;
      margin: 0 0 1rem;
      .banner-btn {
        margin-left: auto;
      }
    }
    .toolbar {
      display: grid;
      gap: 0.85rem;
      margin-bottom: 0.75rem;
      padding: 1rem;
    }
    .tool-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.75rem;
      min-width: 0;
    }
    .nav {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
      min-width: 0;
    }
    .range {
      margin: 0 0 0 0.35rem;
      font-size: 1.05rem;
    }
    .filters {
      .search {
        flex: 1 1 16rem;
        min-width: 0;
      }
    }
    .status-field {
      margin: 0;
      flex: 0 1 12rem;
      min-width: 9rem;
    }
    .count {
      margin: 0 0 0.75rem;
    }
    .rows {
      display: grid;
      gap: 0.75rem;
      margin-bottom: 1rem;
    }

    /* Chips */
    .appt-chip {
      --st: var(--border-strong);
      --st-bg: var(--surface-2);
      display: flex;
      align-items: center;
      gap: 0.35rem;
      width: 100%;
      min-width: 0;
      padding: 0.3rem 0.45rem;
      border: 0;
      border-left: 3px solid var(--st);
      border-radius: var(--radius-xs);
      background: var(--st-bg);
      color: var(--text);
      font: inherit;
      font-size: 0.78rem;
      text-align: start;
      cursor: pointer;
      transition:
        transform var(--dur-1) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out);
      &:hover {
        transform: translateY(-1px);
        box-shadow: var(--shadow-sm);
      }
      &:focus-visible {
        outline: none;
        box-shadow: var(--focus-ring);
      }
      .c-time {
        font-weight: 700;
        white-space: nowrap;
      }
      .c-name {
        flex: 1;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .c-mode {
        color: var(--text-muted);
        flex-shrink: 0;
      }
    }
    [data-status='pending'] {
      --st: var(--warning);
      --st-bg: var(--warning-soft);
    }
    [data-status='confirmed'] {
      --st: var(--info);
      --st-bg: var(--info-soft);
    }
    [data-status='completed'] {
      --st: var(--success);
      --st-bg: var(--success-soft);
    }
    [data-status='cancelled'],
    [data-status='rejected'] {
      --st: var(--danger);
      --st-bg: var(--danger-soft);
    }
    [data-status='cancelled'] .c-name,
    [data-status='rejected'] .c-name {
      text-decoration: line-through;
    }
    [data-status='no-show'] {
      --st: var(--text-faint);
      --st-bg: var(--surface-3);
    }

    /* Day */
    .day-hours {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      margin: 0 0 0.75rem;
    }
    .hours {
      display: grid;
    }
    .hour {
      display: grid;
      grid-template-columns: 4.25rem minmax(0, 1fr);
      gap: 0.75rem;
      min-height: 2.75rem;
      padding: 0.4rem 0;
      border-top: 1px solid var(--border);
      &.working {
        background: linear-gradient(90deg, var(--primary-soft), transparent 12rem);
      }
    }
    .h-label {
      padding: 0.2rem 0 0 0.4rem;
      font-size: 0.8rem;
      font-weight: 650;
      color: var(--text-muted);
      white-space: nowrap;
    }
    .h-body {
      display: grid;
      gap: 0.5rem;
      min-width: 0;
    }

    /* Week */
    .week {
      display: grid;
      gap: 0.6rem;
      margin-bottom: 1rem;
      @include up(md) {
        grid-template-columns: repeat(7, minmax(0, 1fr));
      }
    }
    .wcol {
      display: flex;
      flex-direction: column;
      min-width: 0;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      overflow: hidden;
      @include up(md) {
        min-height: 16rem;
      }
      &.closed {
        background: var(--surface-2);
      }
      &.today {
        border-color: var(--primary);
        box-shadow: 0 0 0 1px var(--primary);
      }
    }
    .wcol-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.3rem;
      padding: 0.5rem 0.6rem;
      border-bottom: 1px solid var(--border);
    }
    .day-btn {
      display: inline-flex;
      align-items: baseline;
      gap: 0.35rem;
      padding: 0.15rem 0.3rem;
      border: 0;
      border-radius: var(--radius-xs);
      background: none;
      color: var(--text);
      font: inherit;
      cursor: pointer;
      .wd {
        font-size: 0.78rem;
        font-weight: 650;
        color: var(--text-muted);
        text-transform: uppercase;
      }
      .dn {
        font-size: 1.1rem;
        font-weight: 750;
      }
      &:hover {
        background: var(--surface-3);
      }
      &:focus-visible {
        outline: none;
        box-shadow: var(--focus-ring);
      }
    }
    .today .day-btn .dn {
      color: var(--primary-strong);
    }
    .tiny-badge {
      min-height: 1.3rem;
      font-size: 0.68rem;
      padding: 0.05rem 0.45rem;
    }
    .wcol-body .appt-chip {
      @include up(md) {
        flex-wrap: wrap;
        row-gap: 0.1rem;
        .c-time {
          flex: 1;
        }
        .c-name {
          flex: 1 0 100%;
          order: 3;
        }
      }
    }
    .wcol-body {
      display: grid;
      align-content: start;
      gap: 0.35rem;
      padding: 0.5rem;
    }
    .none {
      color: var(--text-faint);
      font-size: 0.85rem;
      padding: 0.2rem;
    }

    /* Month */
    .month {
      padding: 0.75rem;
      margin-bottom: 1rem;
      @include up(md) {
        padding: 1rem;
      }
    }
    .m-head,
    .m-grid {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 0.3rem;
    }
    .m-head span {
      padding: 0.25rem;
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      color: var(--text-muted);
      text-align: center;
    }
    .m-cell {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      min-width: 0;
      min-height: 3.25rem;
      padding: 0.25rem;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      @include up(md) {
        min-height: 7rem;
        padding: 0.35rem;
      }
      &.closed {
        background: var(--surface-2);
      }
      &.out {
        opacity: 0.5;
      }
      &.today {
        border-color: var(--primary);
        box-shadow: inset 0 0 0 1px var(--primary);
      }
    }
    .m-day {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.2rem;
      padding: 0.1rem 0.25rem;
      border: 0;
      border-radius: var(--radius-xs);
      background: none;
      color: var(--text);
      font: inherit;
      font-size: 0.85rem;
      font-weight: 650;
      cursor: pointer;
      &:hover {
        background: var(--surface-3);
      }
      &:focus-visible {
        outline: none;
        box-shadow: var(--focus-ring);
      }
    }
    .today .m-day {
      color: var(--primary-strong);
    }
    .m-count {
      display: inline-grid;
      place-items: center;
      min-width: 1.25rem;
      height: 1.25rem;
      padding: 0 0.25rem;
      border-radius: var(--radius-full);
      background: var(--primary);
      color: var(--on-primary);
      font-size: 0.68rem;
      font-weight: 700;
      @include up(md) {
        display: none;
      }
    }
    .m-chips {
      display: none;
      @include up(md) {
        display: grid;
        gap: 0.2rem;
      }
      .appt-chip .c-mode {
        display: none;
      }
    }
    .more {
      padding: 0.1rem 0.3rem;
      border: 0;
      background: none;
      color: var(--primary-strong);
      font: inherit;
      font-size: 0.75rem;
      font-weight: 650;
      text-align: start;
      cursor: pointer;
      border-radius: var(--radius-xs);
      &:hover {
        text-decoration: underline;
      }
      &:focus-visible {
        outline: none;
        box-shadow: var(--focus-ring);
      }
    }

    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 1rem;
      font-size: 0.8rem;
      color: var(--text-muted);
      li {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
      }
      .swatch {
        width: 0.8rem;
        height: 0.8rem;
        border-radius: 3px;
        background: var(--st-bg);
        border-left: 3px solid var(--st);
      }
    }

    /* Detail modal */
    .detail {
      display: grid;
      gap: 1rem;
    }
    .d-who {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .d-who-text {
      min-width: 0;
    }
    .d-name {
      font-size: 1.1rem;
      overflow-wrap: anywhere;
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin-top: 0.3rem;
    }
    .d-facts {
      display: grid;
      gap: 0.75rem 1.25rem;
      margin: 0;
      @include up(sm) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
        .wide {
          grid-column: 1 / -1;
        }
      }
      dt {
        font-size: 0.75rem;
        font-weight: 650;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: var(--text-muted);
        margin-bottom: 0.2rem;
      }
      dd {
        margin: 0;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.35rem 0.5rem;
        overflow-wrap: anywhere;
      }
    }
    .note {
      font-style: italic;
      color: var(--text-2);
    }
    .d-sub {
      margin: 0;
      font-size: 0.95rem;
    }
    .hist {
      display: grid;
      gap: 0.6rem;
      li {
        position: relative;
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 0.2rem 0.5rem;
        padding-left: 1.1rem;
      }
      .dot {
        position: absolute;
        left: 0;
        top: 0.45rem;
        width: 0.5rem;
        height: 0.5rem;
        border-radius: 50%;
        background: var(--primary);
      }
      .h-note {
        flex-basis: 100%;
        color: var(--text-2);
      }
    }
    .inapp {
      margin: 0;
    }
    .d-footer {
      display: flex;
      justify-content: flex-end;
      width: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorAppointmentsPage {
  private readonly appts = inject(AppointmentService);

  /** With the server: read again as the page opens, as the other side may have answered or moved one since. */
  private readonly refreshed = this.appts.loadMine().catch((err: unknown) => console.warn('[MediEase] Could not refresh the appointments', err));
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  protected readonly doctor = inject(AuthService).doctor;

  protected readonly statuses = STATUSES;
  protected readonly legend: readonly AppointmentStatus[] = ['pending', 'confirmed', 'completed', 'cancelled', 'no-show'];
  protected readonly pageSize = PAGE_SIZE;
  protected readonly monthChips = MONTH_CHIPS;

  // ---- State (view, date and status live in the URL) ----------------------------

  private readonly params = this.route.snapshot.queryParamMap;
  protected readonly viewValue = signal<string | null>(VIEWS.includes(this.params.get('view') as View) ? this.params.get('view') : 'week');
  protected readonly view = computed<View>(() => (VIEWS.includes(this.viewValue() as View) ? (this.viewValue() as View) : 'week'));
  protected readonly date = signal<ISODate>(/^\d{4}-\d{2}-\d{2}$/.test(this.params.get('date') ?? '') ? this.params.get('date')! : this.clock.today());
  protected readonly status = signal<string>(STATUSES.includes(this.params.get('status') as AppointmentStatus) ? this.params.get('status')! : '');
  protected readonly mode = signal<string | null>('all');
  protected readonly query = signal('');
  protected readonly scopeValue = signal<string | null>('upcoming');
  protected readonly page = linkedSignal({
    source: () => [this.scopeValue(), this.status(), this.mode(), this.query()],
    computation: () => 1,
  });

  protected readonly selectedId = signal<ID | null>(null);
  protected readonly modalOpen = signal(false);
  protected readonly selected = computed(() => this.appts.byId(this.selectedId()));

  protected readonly requestCount = computed(() => this.appts.doctorRequests().length);

  /** Phones: segmented controls drop icons and use short labels so nothing is cut off. */
  private readonly narrow = (() => {
    const mq = typeof matchMedia === 'function' ? matchMedia('(max-width: 519px)') : null;
    const s = signal(mq?.matches ?? false);
    if (mq) {
      const on = (e: MediaQueryListEvent) => s.set(e.matches);
      mq.addEventListener('change', on);
      inject(DestroyRef).onDestroy(() => mq.removeEventListener('change', on));
    }
    return s.asReadonly();
  })();

  protected readonly viewOptions = computed<SegmentOption[]>(() => {
    const icons = !this.narrow();
    return [
      { value: 'list', label: this.i18n.t('drs.appt.list'), icon: icons ? 'list' : undefined },
      { value: 'day', label: this.i18n.t('drs.appt.day'), icon: icons ? 'calendar' : undefined },
      { value: 'week', label: this.i18n.t('drs.appt.week'), icon: icons ? 'calendar-range' : undefined },
      { value: 'month', label: this.i18n.t('drs.appt.month'), icon: icons ? 'calendar-days' : undefined },
    ];
  });
  protected readonly scopeOptions = computed<SegmentOption[]>(() => [
    { value: 'upcoming', label: this.i18n.t('drs.appt.upcoming') },
    { value: 'past', label: this.i18n.t('drs.appt.past') },
    { value: 'all', label: this.i18n.t('common.all') },
  ]);
  protected readonly modeOptions = computed<SegmentOption[]>(() => [
    { value: 'all', label: this.i18n.t(this.narrow() ? 'common.all' : 'drs.appt.allModes') },
    this.narrow()
      ? { value: 'in-person', label: this.i18n.t('drs.appt.clinicShort') }
      : { value: 'in-person', label: this.i18n.t('mode.in-person'), icon: 'building-2' },
    this.narrow() ? { value: 'video', label: this.i18n.t('drs.appt.videoShort') } : { value: 'video', label: this.i18n.t('mode.video'), icon: 'video' },
  ]);

  constructor() {
    // Mirrors the view, date and status into the URL so the page can be shared or
    // reloaded. Defaults stay out, and an unchanged URL is not rewritten: a second
    // navigation right after arriving would cancel the page-change animation.
    effect(() => {
      const queryParams: Record<string, string | null> = {
        view: this.view() === 'week' ? null : this.view(),
        date: this.date() === this.clock.today() ? null : this.date(),
        status: this.status() || null,
      };
      untracked(() => {
        const current = this.route.snapshot.queryParamMap;
        if (Object.entries(queryParams).every(([k, v]) => current.get(k) === v)) return;
        void this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
      });
    });
  }

  // ---- Filtering ------------------------------------------------------------------

  protected readonly hasFilters = computed(() => !!this.status() || (this.mode() ?? 'all') !== 'all' || !!this.query().trim());

  private readonly filtered = computed(() => {
    const status = this.status();
    const mode = this.mode() ?? 'all';
    const q = this.query().trim().toLowerCase();
    return this.appts.doctorMine().filter(
      (a) =>
        (!status || a.status === status) &&
        (mode === 'all' || a.mode === mode) &&
        (!q || a.patientName.toLowerCase().includes(q) || a.reason.toLowerCase().includes(q) || a.code.toLowerCase().includes(q)),
    );
  });

  private readonly byDate = computed(() => {
    const map = new Map<ISODate, Appointment[]>();
    for (const a of this.filtered()) {
      const list = map.get(a.date);
      if (list) list.push(a);
      else map.set(a.date, [a]);
    }
    for (const list of map.values()) list.sort((x, y) => x.time.localeCompare(y.time));
    return map;
  });

  protected readonly listItems = computed(() => {
    const scope = (this.scopeValue() ?? 'upcoming') as Scope;
    const items = this.filtered();
    if (scope === 'upcoming') return items.filter((a) => this.appts.isUpcoming(a)).sort((x, y) => this.key(x).localeCompare(this.key(y)));
    if (scope === 'past') return items.filter((a) => !this.appts.isUpcoming(a)).sort((x, y) => this.key(y).localeCompare(this.key(x)));
    return [...items].sort((x, y) => this.key(y).localeCompare(this.key(x)));
  });
  protected readonly pageItems = computed(() => pageSlice(this.listItems(), this.page(), PAGE_SIZE));

  // ---- Day ------------------------------------------------------------------------

  protected readonly dayAppts = computed(() => this.byDate().get(this.date()) ?? []);
  private readonly dayRanges = computed(() => {
    const d = this.doctor();
    if (!d || d.blockedDates.includes(this.date())) return [];
    return d.schedule[dayKeyOf(this.date())] ?? [];
  });
  protected readonly dayState = computed(() => this.stateOf(this.date()));
  protected readonly dayHoursText = computed(() => {
    const lang = this.i18n.lang();
    return this.dayRanges()
      .map((r) => `${formatTime12(r.start, lang)} – ${formatTime12(r.end, lang)}`)
      .join(', ');
  });
  protected readonly dayRows = computed<HourRow[]>(() => {
    const ranges = this.dayRanges();
    const appts = this.dayAppts();
    const starts = [9, ...ranges.map((r) => Math.floor(toMinutes(r.start) / 60)), ...appts.map((a) => Math.floor(toMinutes(a.time) / 60))];
    const ends = [17, ...ranges.map((r) => Math.ceil(toMinutes(r.end) / 60)), ...appts.map((a) => Math.floor(toMinutes(a.time) / 60) + 1)];
    const from = Math.min(...starts);
    const to = Math.min(24, Math.max(...ends));
    const lang = this.i18n.lang();
    const rows: HourRow[] = [];
    for (let h = from; h < to; h++) {
      rows.push({
        hour: h,
        label: formatTime12(`${String(h).padStart(2, '0')}:00`, lang),
        working: ranges.some((r) => toMinutes(r.start) < (h + 1) * 60 && toMinutes(r.end) > h * 60),
        appts: appts.filter((a) => Math.floor(toMinutes(a.time) / 60) === h),
      });
    }
    return rows;
  });

  // ---- Week and month -----------------------------------------------------------------

  private readonly weekStart = computed(() => addDays(this.date(), -parseISODate(this.date()).getDay()));
  protected readonly weekCells = computed<DayCell[]>(() => Array.from({ length: 7 }, (_, i) => this.cell(addDays(this.weekStart(), i), true)));
  protected readonly monthCells = computed<DayCell[]>(() => {
    const month = this.date().slice(0, 7);
    return monthMatrix(parseISODate(this.date()))
      .flat()
      .map((d) => this.cell(d, d.startsWith(month)));
  });
  protected readonly weekdayNames = computed(() => {
    const lang = this.i18n.lang();
    const sunday = this.weekStart();
    return Array.from({ length: 7 }, (_, i) => formatDate(addDays(sunday, i), 'weekdayShort', lang));
  });

  protected readonly rangeLabel = computed(() => {
    const lang = this.i18n.lang();
    switch (this.view()) {
      case 'day':
        return formatDate(this.date(), 'full', lang);
      case 'week':
        return `${formatDate(this.weekStart(), 'dayMonth', lang)} – ${formatDate(addDays(this.weekStart(), 6), 'medium', lang)}`;
      case 'month':
        return formatDate(this.date(), 'month', lang);
      default:
        return '';
    }
  });

  protected readonly visibleCount = computed(() => {
    switch (this.view()) {
      case 'list':
        return this.listItems().length;
      case 'day':
        return this.dayAppts().length;
      case 'week':
        return this.weekCells().reduce((n, c) => n + c.appts.length, 0);
      default:
        return this.monthCells().reduce((n, c) => n + (c.inMonth ? c.appts.length : 0), 0);
    }
  });

  // ---- Actions ----------------------------------------------------------------------

  protected shift(step: number): void {
    const d = this.date();
    if (this.view() === 'day') this.date.set(addDays(d, step));
    else if (this.view() === 'week') this.date.set(addDays(d, step * 7));
    else this.date.set(toISODate(addMonths(parseISODate(`${d.slice(0, 8)}01`), step)));
  }

  protected goToday(): void {
    this.date.set(this.clock.today());
  }

  protected openDay(date: ISODate): void {
    this.date.set(date);
    this.viewValue.set('day');
  }

  protected openDetails(a: Appointment): void {
    this.selectedId.set(a.id);
    this.modalOpen.set(true);
  }

  protected onStatus(event: Event): void {
    this.status.set((event.target as HTMLSelectElement).value);
  }

  protected clearFilters(): void {
    this.status.set('');
    this.mode.set('all');
    this.query.set('');
  }

  protected dayNum(date: ISODate): number {
    return Number(date.slice(8, 10));
  }

  protected chipLabel(a: Appointment): string {
    const t = this.i18n;
    return `${formatTime12(a.time, t.lang())}, ${a.patientName}, ${t.t('mode.' + a.mode)}, ${t.t('status.' + a.status)}`;
  }

  protected recordsKey(a: Appointment): string {
    const n = a.sharedRecordIds.length;
    return n === 0 ? 'drs.records0' : n === 1 ? 'drs.records1' : 'drs.recordsN';
  }

  private key(a: Appointment): string {
    return `${a.date}T${a.time}`;
  }

  private stateOf(date: ISODate): DayCell['state'] {
    const d = this.doctor();
    if (!d) return 'open';
    if (d.blockedDates.includes(date)) return 'leave';
    return (d.schedule[dayKeyOf(date)] ?? []).length ? 'open' : 'off';
  }

  private cell(date: ISODate, inMonth: boolean): DayCell {
    return { date, inMonth, isToday: date === this.clock.today(), state: this.stateOf(date), appts: this.byDate().get(date) ?? [] };
  }
}
