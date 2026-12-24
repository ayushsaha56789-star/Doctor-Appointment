import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { ServerStatus } from '@core/api/server-status';
import { ClockService } from '@core/clock.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import { DayKey, Doctor, ID, ISODate, TimeHM, TimeRange } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { AuthService } from '@services/auth.service';
import { isApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { ScheduleService } from '@services/schedule.service';
import { DateLabelPipe, Time12Pipe } from '@shared/pipes/format.pipes';
import { Calendar } from '@shared/ui/calendar';
import { Icon } from '@shared/ui/icon';
import { Menu } from '@shared/ui/menu';
import { PageHeader } from '@shared/ui/page-header';
import { Segmented, SegmentOption } from '@shared/ui/segmented';
import { addDays, combine, daysBetween, dayKeyOf, fromMinutes, toMinutes } from '@shared/utils/dates';
import { formatDate, formatNumber, formatTime12 } from '@shared/utils/format';
import './portal-schedule.i18n';

type Week = Record<DayKey, TimeRange[]>;
type SlotLength = Doctor['slotMinutes'];

/** Monday first, as clinics plan their week. */
const ORDER: readonly DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const WEEKDAYS: readonly DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri'];
/** A known Sunday, used to name weekdays in the current language. */
const SUNDAY = '2023-01-01';
const DAY_INDEX: Record<DayKey, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const MAX_LEAVE_DAYS = 60;
/** Days off can be set up to a year ahead, as the server allows. */
const LEAVE_DAYS_AHEAD = 365;
const LAST_MINUTE = 23 * 60 + 55;

interface DayRow {
  key: DayKey;
  name: string;
  ranges: TimeRange[];
  errors: (string | null)[];
  breaks: string[];
  slots: number;
}

interface LeaveRun {
  from: ISODate;
  to: ISODate;
  days: number;
  booked: number;
  label: string;
}

interface PreviewSlot {
  time: TimeHM;
  state: 'free' | 'booked' | 'past';
}

function emptyWeek(): Week {
  return { sun: [], mon: [], tue: [], wed: [], thu: [], fri: [], sat: [] };
}

function sortRanges(ranges: readonly TimeRange[]): TimeRange[] {
  return [...ranges].sort((a, b) => a.start.localeCompare(b.start));
}

/** Weekly hours, slot length, booking switches, leave and a live slot preview. */
@Component({
  selector: 'me-availability-page',
  imports: [RouterLink, TPipe, DateLabelPipe, Time12Pipe, Calendar, Icon, Menu, PageHeader, Segmented],
  template: `
    <div class="container">
      <me-page-header [title]="'drs.av.title' | t" [description]="'drs.av.desc' | t" icon="calendar-clock">
        <a class="btn btn-secondary" routerLink="/doctor/appointments">
          <me-icon name="calendar-days" [size]="18" />
          {{ 'drs.dash.openCalendar' | t }}
        </a>
      </me-page-header>

      <div class="layout">
        <div class="col">
          <section class="card" aria-labelledby="av-week">
            <div class="card-head">
              <div>
                <h2 id="av-week">{{ 'drs.av.weekly' | t }}</h2>
                <p class="small muted sub">{{ 'drs.av.weeklyHint' | t }}</p>
              </div>
            </div>
            <p class="week-total" aria-live="polite">
              <me-icon name="clock" [size]="16" />
              {{ 'drs.av.weekTotal' | t: { hours: weekHours(), slots: weekSlots() } }}
            </p>

            <ul class="list-plain days">
              @for (row of rows(); track row.key; let i = $index) {
                <li class="day" [class.off]="!row.ranges.length" animate.enter="anim-fade-up" [style.--i]="i">
                  <div class="day-head">
                    <label class="switch">
                      <input type="checkbox" role="switch" [checked]="row.ranges.length > 0" (change)="toggleDay(row.key, $event)" />
                      <span class="track"></span>
                      <span class="day-name">{{ row.name }}</span>
                    </label>
                    @if (row.ranges.length) {
                      <span class="small muted">{{ 'slots.count' | t: { n: row.slots } }}</span>
                      <me-menu icon="copy" [iconSize]="18" [label]="'drs.av.copyMenu' | t: { day: row.name }" align="end" triggerClass="icon-btn sm">
                        <button type="button" class="me-menu-item" (click)="copy(row.key, 'all')">
                          <me-icon name="copy" [size]="18" />{{ 'drs.av.copyAll' | t }}
                        </button>
                        <button type="button" class="me-menu-item" (click)="copy(row.key, 'weekdays')">
                          <me-icon name="calendar-range" [size]="18" />{{ 'drs.av.copyWeekdays' | t }}
                        </button>
                      </me-menu>
                    } @else {
                      <span class="badge">{{ 'drs.av.closed' | t }}</span>
                    }
                  </div>

                  @if (row.ranges.length) {
                    <div class="ranges">
                      @for (r of row.ranges; track $index; let j = $index) {
                        <div class="range" [class.invalid]="!!row.errors[j]" animate.enter="anim-fade-up" animate.leave="anim-fade-out">
                          <div class="times">
                            <input
                              type="time"
                              class="input time"
                              step="300"
                              [value]="r.start"
                              [attr.aria-label]="'drs.av.fromLabel' | t: { day: row.name, n: j + 1 }"
                              [attr.aria-invalid]="row.errors[j] ? 'true' : null"
                              [attr.aria-describedby]="row.errors[j] ? 'err-' + row.key + '-' + j : null"
                              (input)="setTime(row.key, j, 'start', $event)"
                            />
                            <span class="dash" aria-hidden="true">–</span>
                            <input
                              type="time"
                              class="input time"
                              step="300"
                              [value]="r.end"
                              [attr.aria-label]="'drs.av.toLabel' | t: { day: row.name, n: j + 1 }"
                              [attr.aria-invalid]="row.errors[j] ? 'true' : null"
                              [attr.aria-describedby]="row.errors[j] ? 'err-' + row.key + '-' + j : null"
                              (input)="setTime(row.key, j, 'end', $event)"
                            />
                            <button
                              type="button"
                              class="icon-btn sm"
                              [attr.aria-label]="'drs.av.removeRange' | t: { start: (r.start | time12), end: (r.end | time12) }"
                              (click)="removeRange(row.key, j)"
                            >
                              <me-icon name="trash" [size]="18" />
                            </button>
                          </div>
                          @if (row.errors[j]; as err) {
                            <p class="err" [id]="'err-' + row.key + '-' + j" role="alert">
                              <me-icon name="circle-alert" [size]="14" />
                              {{ err | t: { n: slotMinutes() } }}
                            </p>
                          }
                        </div>
                      }
                      <div class="day-foot">
                        <button type="button" class="btn btn-sm btn-ghost" [attr.aria-label]="'drs.av.addRangeFor' | t: { day: row.name }" (click)="addRange(row.key)">
                          <me-icon name="plus" [size]="16" />
                          {{ 'drs.av.addRange' | t }}
                        </button>
                        @for (b of row.breaks; track b) {
                          <span class="badge break"><me-icon name="coffee" [size]="13" />{{ b }}</span>
                        }
                      </div>
                    </div>
                  }
                </li>
              }
            </ul>
          </section>

          <section class="card" aria-labelledby="av-slot">
            <h2 id="av-slot" class="h2">{{ 'drs.av.slotLength' | t }}</h2>
            <p class="small muted sub">{{ 'drs.av.slotHint' | t }}</p>
            <me-segmented [options]="slotOptions()" [(value)]="slotValue" [label]="'drs.av.slotLength' | t" />

            <h2 class="h2 booking-title">{{ 'drs.av.booking' | t }}</h2>
            <div class="toggles">
              <label class="toggle">
                <span class="switch">
                  <input type="checkbox" role="switch" [checked]="instant()" (change)="instant.set($any($event.target).checked)" aria-describedby="instant-hint" />
                  <span class="track"></span>
                  <span class="strong">{{ 'drs.av.instant' | t }}</span>
                </span>
                <span id="instant-hint" class="small muted">{{ 'drs.av.instantHint' | t: { h: hours } }}</span>
              </label>
              <label class="toggle">
                <span class="switch">
                  <input type="checkbox" role="switch" [checked]="accepting()" (change)="accepting.set($any($event.target).checked)" aria-describedby="new-hint" />
                  <span class="track"></span>
                  <span class="strong">{{ 'drs.av.newPatients' | t }}</span>
                </span>
                <span id="new-hint" class="small muted">{{ 'drs.av.newPatientsHint' | t }}</span>
              </label>
            </div>
          </section>
        </div>

        <div class="col">
          <section class="card" aria-labelledby="av-leave">
            <h2 id="av-leave" class="h2">{{ 'drs.av.leave' | t }}</h2>
            <p class="small muted sub">{{ 'drs.av.leaveHint' | t }}</p>
            <me-segmented size="sm" [options]="leaveKindOptions()" [(value)]="leaveKind" [label]="'drs.av.leaveKind' | t" />
            <div class="leave-cal">
              <me-calendar [(value)]="leaveStart" [min]="today()" [max]="leaveMax()" [dateFilter]="leaveFilter()" [legend]="false" />
            </div>
            @if (leaveKind() === 'range') {
              <label class="field">
                <span class="field-label">{{ 'drs.av.lastDay' | t }}</span>
                <input
                  type="date"
                  class="input"
                  [min]="leaveStart() ?? today()"
                  [max]="leaveMax()"
                  [value]="leaveEnd() ?? ''"
                  (input)="leaveEnd.set($any($event.target).value || null)"
                />
              </label>
            }
            <div class="leave-add">
              @if (leaveStart(); as s) {
                <button type="button" class="btn btn-primary" [disabled]="!canAddLeave()" (click)="addLeave()">
                  <me-icon name="calendar-x" [size]="18" />
                  @if (leaveKind() === 'range' && leaveEnd() && leaveEnd()! > s) {
                    {{ 'drs.av.blockRange' | t: { from: (s | dateLabel: 'dayMonth'), to: (leaveEnd()! | dateLabel: 'dayMonth') } }}
                  } @else {
                    {{ 'drs.av.block' | t: { date: (s | dateLabel: 'medium') } }}
                  }
                </button>
              } @else {
                <p class="small muted">{{ 'drs.av.pickDay' | t }}</p>
              }
            </div>

            <h3 class="h3">{{ 'drs.av.upcomingLeave' | t }}</h3>
            @if (leaveRuns().length) {
              <ul class="list-plain leaves" aria-live="polite">
                @for (run of leaveRuns(); track run.from; let i = $index) {
                  <li animate.enter="anim-fade-up" animate.leave="anim-fade-out" [style.--i]="i">
                    <span class="icon-tile sm amber"><me-icon name="calendar-x" [size]="18" /></span>
                    <span class="leave-text">
                      <span class="strong">{{ run.label }}</span>
                      <span class="small muted">
                        {{ (run.days === 1 ? 'drs.av.days1' : 'drs.av.daysN') | t: { n: run.days } }}
                        @if (run.booked) {
                          · <span class="booked">{{ 'drs.av.bookedN' | t: { n: run.booked } }}</span>
                        }
                      </span>
                    </span>
                    <button type="button" class="icon-btn sm" [attr.aria-label]="'drs.av.removeLeave' | t: { label: run.label }" (click)="removeLeave(run)">
                      <me-icon name="x" [size]="18" />
                    </button>
                  </li>
                }
              </ul>
            } @else {
              <p class="small muted none">{{ 'drs.av.noLeave' | t }}</p>
            }
          </section>

          <section class="card" aria-labelledby="av-preview">
            <h2 id="av-preview" class="h2">{{ 'drs.av.preview' | t }}</h2>
            <p class="small muted sub">{{ 'drs.av.previewHint' | t }}</p>
            <div class="preview-cal">
              <me-calendar [(value)]="previewDate" [min]="today()" [max]="maxDate()" [legend]="false" />
            </div>
            @if (previewDate(); as p) {
              <div class="preview" aria-live="polite">
                <p class="preview-head">
                  <span class="strong">{{ p | dateLabel: 'full' }}</span>
                  @if (preview().state === 'open') {
                    <span class="badge success">{{ 'drs.av.previewSummary' | t: { free: previewFree(), total: preview().slots.length } }}</span>
                  } @else if (preview().state === 'leave') {
                    <span class="badge warning">{{ 'drs.dash.onLeave' | t }}</span>
                  } @else {
                    <span class="badge">{{ 'drs.dash.dayOff' | t }}</span>
                  }
                </p>
                @if (preview().slots.length) {
                  <ul class="list-plain slots">
                    @for (s of preview().slots; track s.time; let i = $index) {
                      <li class="slot" [attr.data-state]="s.state" animate.enter="anim-scale-in" [style.--i]="i">
                        <span class="tabular">{{ s.time | time12 }}</span>
                        <span class="sr-only">{{ slotStateLabel(s.state) }}</span>
                      </li>
                    }
                  </ul>
                  <ul class="list-plain slot-legend" aria-hidden="true">
                    <li><span class="sw" data-state="free"></span>{{ 'drs.av.free' | t }}</li>
                    <li><span class="sw" data-state="booked"></span>{{ 'slots.booked' | t }}</li>
                    <li><span class="sw" data-state="past"></span>{{ 'slots.past' | t }}</li>
                  </ul>
                } @else {
                  <p class="small muted">{{ 'drs.av.previewNone' | t }}</p>
                }
              </div>
            }
          </section>
        </div>
      </div>

      <div class="savebar" [class.dirty]="dirty()" role="region" [attr.aria-label]="'common.save' | t">
        <p class="save-state" aria-live="polite">
          @if (!scheduleRead()) {
            @if (readFailed()) {
              <me-icon name="circle-alert" [size]="18" class="bad" />
              {{ 'drs.av.readFailed' | t }}
              <button type="button" class="btn btn-ghost btn-sm" (click)="fetchSaved()">{{ 'common.retry' | t }}</button>
            } @else {
              <span class="spinner" aria-hidden="true"></span>
              {{ 'drs.av.reading' | t }}
            }
          } @else if (invalid()) {
            <me-icon name="circle-alert" [size]="18" class="bad" />
            {{ 'drs.av.err.summary' | t }}
          } @else if (dirty()) {
            <span class="status-dot" aria-hidden="true"></span>
            {{ 'drs.av.unsaved' | t }}
          } @else {
            <me-icon name="circle-check" [size]="18" class="good" [class.anim-pop]="justSaved()" />
            {{ 'drs.av.allSaved' | t }}
          }
        </p>
        <div class="save-actions">
          <button type="button" class="btn btn-ghost" [disabled]="!dirty() || saving()" (click)="discard()">
            <me-icon name="undo" [size]="18" />
            <span class="discard-text">{{ 'drs.av.discard' | t }}</span>
          </button>
          <button type="button" class="btn btn-primary" [disabled]="!dirty() || saving() || !scheduleRead()" (click)="save()">
            @if (saving()) {
              <span class="spinner" aria-hidden="true"></span>
            } @else {
              <me-icon name="check" [size]="18" />
            }
            {{ 'common.saveChanges' | t }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: `
    @use 'mixins' as *;
    .layout {
      display: grid;
      gap: 1.25rem;
      @include up(lg) {
        grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
        align-items: start;
      }
    }
    .col {
      display: grid;
      gap: 1.25rem;
      min-width: 0;
    }
    .card-head {
      margin-bottom: 0.5rem;
    }
    .card-head h2,
    .h2 {
      margin: 0;
      font-size: 1.075rem;
    }
    .h3 {
      margin: 1.25rem 0 0.6rem;
      font-size: 0.95rem;
    }
    .sub {
      margin: 0.25rem 0 0.9rem;
    }
    .booking-title {
      margin-top: 1.5rem;
    }
    .week-total {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      margin: 0 0 0.75rem;
      padding: 0.5rem 0.75rem;
      border-radius: var(--radius-sm);
      background: var(--primary-soft);
      color: var(--primary-strong);
      font-weight: 650;
      font-size: 0.9rem;
    }
    .days {
      display: grid;
    }
    .day {
      padding: 0.8rem 0;
      border-top: 1px solid var(--border);
      &:first-child {
        border-top: 0;
      }
    }
    .day-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 0.75rem;
      .switch {
        margin-right: auto;
      }
    }
    .day-name {
      font-weight: 650;
      min-width: 6.5rem;
    }
    .off .day-name {
      color: var(--text-muted);
    }
    .ranges {
      display: grid;
      gap: 0.5rem;
      margin-top: 0.65rem;
      @include up(sm) {
        padding-left: 3.5rem;
      }
    }
    .times {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 0.4rem;
      @include up(sm) {
        grid-template-columns: minmax(0, 10rem) auto minmax(0, 10rem) auto;
        justify-content: start;
      }
    }
    .time {
      width: 100%;
      min-width: 0;
      font-variant-numeric: tabular-nums;
      @include down(sm) {
        padding-inline: 0.55rem 0.35rem;
        font-size: 0.92rem;
        &::-webkit-calendar-picker-indicator {
          margin-inline-start: 0.1rem;
          padding: 0;
        }
      }
    }
    .invalid .time {
      border-color: var(--danger);
    }
    .dash {
      color: var(--text-muted);
    }
    .err {
      display: flex;
      align-items: center;
      gap: 0.3rem;
      margin: 0.3rem 0 0;
      color: var(--danger);
      font-size: 0.82rem;
      font-weight: 600;
    }
    .day-foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
    }
    .break {
      font-weight: 600;
    }
    .toggles {
      display: grid;
      gap: 1rem;
      margin-top: 0.75rem;
    }
    .toggle {
      display: grid;
      gap: 0.3rem;
      cursor: pointer;
      > .small {
        padding-left: 3.5rem;
      }
    }
    .leave-cal,
    .preview-cal {
      max-width: 22rem;
      margin: 0.9rem 0;
    }
    .leave-add {
      margin-top: 0.75rem;
    }
    .leaves {
      display: grid;
      gap: 0.5rem;
      li {
        display: flex;
        align-items: center;
        gap: 0.65rem;
        padding: 0.55rem 0.65rem;
        border: 1px solid var(--border);
        border-radius: var(--radius-sm);
        background: var(--surface-2);
      }
    }
    .leave-text {
      display: grid;
      flex: 1;
      min-width: 0;
    }
    .booked {
      color: var(--warning);
      font-weight: 650;
    }
    .none {
      margin: 0;
    }
    .preview-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin: 0 0 0.75rem;
    }
    .slots {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(5.25rem, 1fr));
      gap: 0.4rem;
    }
    .slot,
    .sw {
      --s-bg: var(--accent-soft);
      --s-fg: var(--accent-strong);
      --s-bd: color-mix(in srgb, var(--accent) 35%, transparent);
    }
    .slot {
      padding: 0.4rem 0.3rem;
      border: 1px solid var(--s-bd);
      border-radius: var(--radius-sm);
      background: var(--s-bg);
      color: var(--s-fg);
      font-size: 0.82rem;
      font-weight: 650;
      text-align: center;
      animation-delay: calc(min(var(--i, 0), 20) * 15ms);
    }
    [data-state='booked'] {
      --s-bg: var(--info-soft);
      --s-fg: var(--info);
      --s-bd: color-mix(in srgb, var(--info) 35%, transparent);
    }
    .slot[data-state='booked'] {
      text-decoration: line-through;
    }
    [data-state='past'] {
      --s-bg: var(--surface-2);
      --s-fg: var(--text-faint);
      --s-bd: var(--border);
    }
    .slot-legend {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem 1rem;
      margin-top: 0.75rem;
      font-size: 0.78rem;
      color: var(--text-muted);
      li {
        display: inline-flex;
        align-items: center;
        gap: 0.35rem;
      }
    }
    .sw {
      width: 0.8rem;
      height: 0.8rem;
      border-radius: 3px;
      background: var(--s-bg);
      border: 1px solid var(--s-bd);
    }
    .savebar {
      position: sticky;
      /* Sits above the phone bottom bar, and leaves room for the assistant button. */
      bottom: calc(var(--me-bottom-nav-h, 0px) + env(safe-area-inset-bottom, 0px) + 0.75rem);
      margin-inline-end: 4.5rem;
      z-index: 5;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      margin-top: 1.25rem;
      padding: 0.75rem 1rem;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface-raised);
      box-shadow: var(--shadow-md);
      transition:
        border-color var(--dur-2) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out);
      &.dirty {
        border-color: var(--primary);
        box-shadow: var(--shadow-lg);
      }
      @include down(sm) {
        gap: 0.4rem;
        padding: 0.6rem 0.75rem;
        .save-state {
          flex: 1 0 100%;
          font-size: 0.85rem;
        }
        .discard-text {
          @include visually-hidden;
        }
      }
    }
    .save-state {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      margin: 0;
      font-weight: 600;
      font-size: 0.92rem;
      .good {
        color: var(--success);
      }
      .bad {
        color: var(--danger);
      }
      .status-dot {
        background: var(--warning);
      }
    }
    .save-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-left: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvailabilityPage {
  private readonly doctors = inject(DoctorService);
  private readonly appts = inject(AppointmentService);
  private readonly schedules = inject(ScheduleService);
  private readonly backend = inject(BackendService);
  private readonly toast = inject(ToastService);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  protected readonly doctor = inject(AuthService).doctor;
  protected readonly hours = POLICIES.requestResponseHours;
  protected readonly today = this.clock.today;
  /** The last day patients can book: today and the next bookingWindowDays - 1 days, as the server counts. */
  protected readonly maxDate = computed(() => addDays(this.today(), POLICIES.bookingWindowDays - 1));
  protected readonly leaveMax = computed(() => addDays(this.today(), LEAVE_DAYS_AHEAD));

  // ---- Draft -------------------------------------------------------------------

  protected readonly week = signal<Week>(emptyWeek());
  protected readonly slotValue = signal<string | null>('15');
  protected readonly slotMinutes = computed<SlotLength>(() => (Number(this.slotValue()) || 15) as SlotLength);
  protected readonly instant = signal(false);
  protected readonly accepting = signal(true);
  protected readonly blocked = signal<ISODate[]>([]);
  /** Hours of a day that was switched off, restored when it is switched back on. */
  private readonly remembered = new Map<DayKey, TimeRange[]>();
  private loadedId: ID | null = null;

  protected readonly saving = signal(false);
  protected readonly justSaved = signal(false);
  /** With the server: saving waits until the saved hours have been read. */
  protected readonly scheduleRead = this.schedules.read;
  protected readonly readFailed = signal(false);

  // Leave picker
  protected readonly leaveKind = signal<string | null>('single');
  protected readonly leaveStart = signal<ISODate | null>(null);
  protected readonly leaveEnd = signal<ISODate | null>(null);
  protected readonly previewDate = signal<ISODate | null>(null);

  protected readonly slotOptions = computed<SegmentOption[]>(() =>
    ['15', '20', '30'].map((v) => ({ value: v, label: this.i18n.t('drs.mins', { n: v }) })),
  );
  protected readonly leaveKindOptions = computed<SegmentOption[]>(() => [
    { value: 'single', label: this.i18n.t('drs.av.single') },
    { value: 'range', label: this.i18n.t('drs.av.range') },
  ]);

  constructor() {
    effect(() => {
      const d = this.doctor();
      if (!d || d.id === this.loadedId) return;
      this.loadedId = d.id;
      untracked(() => {
        this.load(d);
        void this.fetchSaved();
      });
    });
    // With the server: the saved hours are read again when it answers after it couldn't be reached (changes made here are kept).
    inject(DestroyRef).onDestroy(inject(ServerStatus).onBack(() => void this.fetchSaved()));
    effect(() => {
      if (this.previewDate() === null) this.previewDate.set(this.today());
    });
  }

  // ---- Derived -------------------------------------------------------------------

  protected readonly rows = computed<DayRow[]>(() => {
    const week = this.week();
    const lang = this.i18n.lang();
    const slot = this.slotMinutes();
    return ORDER.map((key) => {
      const ranges = week[key];
      const errors = ranges.map((r, i) => this.rangeError(r, i, ranges, slot));
      const valid = sortRanges(ranges.filter((_, i) => !errors[i]));
      const breaks: string[] = [];
      for (let i = 1; i < valid.length; i++) {
        if (valid[i].start > valid[i - 1].end) {
          breaks.push(this.i18n.t('drs.av.break', { start: formatTime12(valid[i - 1].end, lang), end: formatTime12(valid[i].start, lang) }));
        }
      }
      const slots = valid.reduce((n, r) => n + Math.floor((toMinutes(r.end) - toMinutes(r.start)) / slot), 0);
      return { key, name: formatDate(addDays(SUNDAY, DAY_INDEX[key]), 'weekday', lang), ranges, errors, breaks, slots };
    });
  });

  protected readonly invalid = computed(() => this.rows().some((r) => r.errors.some(Boolean)));
  protected readonly weekSlots = computed(() => this.rows().reduce((n, r) => n + r.slots, 0));
  protected readonly weekHours = computed(() => {
    const minutes = this.rows().reduce(
      (n, row) => n + row.ranges.reduce((m, r, i) => m + (row.errors[i] ? 0 : toMinutes(r.end) - toMinutes(r.start)), 0),
      0,
    );
    return formatNumber(minutes / 60, this.i18n.lang(), 1);
  });

  private readonly draft = computed(() => ({
    schedule: this.normalized(this.week()),
    slotMinutes: this.slotMinutes(),
    instantBooking: this.instant(),
    acceptingNewPatients: this.accepting(),
    blockedDates: [...new Set(this.blocked())].sort(),
  }));

  protected readonly dirty = computed(() => {
    const d = this.doctor();
    if (!d) return false;
    const saved = {
      schedule: this.normalized({ ...emptyWeek(), ...d.schedule }),
      slotMinutes: d.slotMinutes,
      instantBooking: d.instantBooking,
      acceptingNewPatients: d.acceptingNewPatients,
      blockedDates: [...new Set(d.blockedDates)].sort(),
    };
    return JSON.stringify(saved) !== JSON.stringify(this.draft());
  });

  protected readonly leaveFilter = computed(() => {
    const set = new Set(this.blocked());
    return (iso: ISODate) => !set.has(iso);
  });

  private readonly leaveDates = computed<ISODate[]>(() => {
    const start = this.leaveStart();
    if (!start) return [];
    const end = this.leaveKind() === 'range' ? this.leaveEnd() : null;
    if (!end || end <= start) return [start];
    const span = Math.min(daysBetween(start, end), MAX_LEAVE_DAYS - 1);
    // A typed last day can pass the date input's max: stop at the last day the server takes.
    const last = this.leaveMax();
    return Array.from({ length: span + 1 }, (_, i) => addDays(start, i)).filter((d) => d <= last);
  });

  protected readonly canAddLeave = computed(() => {
    const dates = this.leaveDates();
    if (!dates.length) return false;
    if (this.leaveKind() === 'range' && this.leaveEnd() && this.leaveEnd()! < this.leaveStart()!) return false;
    const set = new Set(this.blocked());
    return dates.some((d) => !set.has(d));
  });

  /** Upcoming blocked dates grouped into runs of consecutive days. */
  protected readonly leaveRuns = computed<LeaveRun[]>(() => {
    const today = this.today();
    const lang = this.i18n.lang();
    const dates = [...new Set(this.blocked())].filter((d) => d >= today).sort();
    const held = this.appts.doctorMine().filter((a) => a.status === 'pending' || a.status === 'confirmed');
    // With the server it also counts the bookings on the saved days off.
    const heldOnSaved = new Map((this.schedules.leave() ?? []).map((r) => [`${r.from}|${r.to}`, r.held]));
    const runs: LeaveRun[] = [];
    for (const date of dates) {
      const last = runs[runs.length - 1];
      if (last && addDays(last.to, 1) === date) last.to = date;
      else runs.push({ from: date, to: date, days: 0, booked: 0, label: '' });
    }
    for (const run of runs) {
      run.days = daysBetween(run.from, run.to) + 1;
      run.booked = Math.max(held.filter((a) => a.date >= run.from && a.date <= run.to).length, heldOnSaved.get(`${run.from}|${run.to}`) ?? 0);
      run.label =
        run.from === run.to
          ? formatDate(run.from, 'medium', lang)
          : `${formatDate(run.from, 'dayMonth', lang)} – ${formatDate(run.to, 'medium', lang)}`;
    }
    return runs;
  });

  /** The slots patients would see on the preview date with the draft settings. */
  protected readonly preview = computed<{ state: 'open' | 'off' | 'leave'; slots: PreviewSlot[] }>(() => {
    const date = this.previewDate();
    const d = this.doctor();
    if (!date || !d) return { state: 'off', slots: [] };
    if (this.blocked().includes(date)) return { state: 'leave', slots: [] };
    const row = this.rows().find((r) => r.key === dayKeyOf(date));
    if (!row || !row.ranges.length) return { state: 'off', slots: [] };
    const slot = this.slotMinutes();
    const taken = new Set(
      this.appts
        .doctorMine()
        .filter((a) => a.date === date && (a.status === 'pending' || a.status === 'confirmed'))
        .map((a) => a.time),
    );
    const cutoff = this.clock.now() + 15 * 60_000;
    const out: PreviewSlot[] = [];
    for (const r of sortRanges(row.ranges.filter((_, i) => !row.errors[i]))) {
      for (let t = toMinutes(r.start); t + slot <= toMinutes(r.end); t += slot) {
        const time = fromMinutes(t);
        out.push({ time, state: taken.has(time) ? 'booked' : combine(date, time).getTime() < cutoff ? 'past' : 'free' });
      }
    }
    return { state: 'open', slots: out };
  });
  protected readonly previewFree = computed(() => this.preview().slots.filter((s) => s.state === 'free').length);

  // ---- Weekly editor ----------------------------------------------------------------

  protected toggleDay(day: DayKey, event: Event): void {
    const on = (event.target as HTMLInputElement).checked;
    this.week.update((w) => {
      if (!on) {
        if (w[day].length) this.remembered.set(day, w[day]);
        return { ...w, [day]: [] };
      }
      return { ...w, [day]: this.remembered.get(day) ?? [{ start: '09:00', end: '13:00' }] };
    });
  }

  protected setTime(day: DayKey, index: number, field: 'start' | 'end', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.week.update((w) => ({ ...w, [day]: w[day].map((r, i) => (i === index ? { ...r, [field]: value } : r)) }));
  }

  protected addRange(day: DayKey): void {
    this.week.update((w) => {
      const ranges = w[day];
      const lastEnd = ranges.length ? Math.max(...ranges.map((r) => toMinutes(r.end || '00:00'))) : 9 * 60 - 60;
      let start = lastEnd + 60;
      let end = start + 120;
      if (end > LAST_MINUTE) {
        start = Math.min(lastEnd, LAST_MINUTE - 60);
        end = Math.min(start + 60, LAST_MINUTE);
      }
      return { ...w, [day]: [...ranges, { start: fromMinutes(start), end: fromMinutes(end) }] };
    });
  }

  protected removeRange(day: DayKey, index: number): void {
    this.week.update((w) => ({ ...w, [day]: w[day].filter((_, i) => i !== index) }));
  }

  protected copy(from: DayKey, to: 'all' | 'weekdays'): void {
    const source = sortRanges(this.week()[from]);
    const targets = to === 'all' ? ORDER : WEEKDAYS;
    this.week.update((w) => {
      const next = { ...w };
      for (const day of targets) next[day] = source.map((r) => ({ ...r }));
      return next;
    });
    this.toast.success(this.i18n.t(to === 'all' ? 'drs.av.copiedAll' : 'drs.av.copiedWeekdays'));
  }

  // ---- Leave ------------------------------------------------------------------------

  protected addLeave(): void {
    const set = new Set(this.blocked());
    const fresh = this.leaveDates().filter((d) => !set.has(d));
    if (!fresh.length) {
      this.toast.info(this.i18n.t('drs.av.alreadyBlocked'));
      return;
    }
    this.blocked.update((list) => [...list, ...fresh].sort());
    this.leaveStart.set(null);
    this.leaveEnd.set(null);
    this.toast.success(this.i18n.t('drs.av.blocked'), this.i18n.t('drs.av.blockedMsg'));
  }

  protected removeLeave(run: LeaveRun): void {
    this.blocked.update((list) => list.filter((d) => d < run.from || d > run.to));
  }

  protected slotStateLabel(state: PreviewSlot['state']): string {
    return this.i18n.t(state === 'free' ? 'drs.av.free' : state === 'booked' ? 'slots.booked' : 'slots.past');
  }

  // ---- Save -------------------------------------------------------------------------

  protected discard(): void {
    const d = this.doctor();
    if (d) this.load(d);
  }

  protected async save(): Promise<void> {
    const d = this.doctor();
    if (!d || this.saving() || !this.scheduleRead()) return;
    if (this.invalid()) {
      this.toast.error(this.i18n.t('drs.av.err.summary'));
      return;
    }
    this.saving.set(true);
    try {
      const draft = this.draft();
      if (this.backend.isApi()) await this.schedules.save(draft);
      else await this.doctors.update(d.id, draft);
      this.week.set({ ...emptyWeek(), ...draft.schedule });
      this.toast.success(this.i18n.t('drs.av.saved'), this.i18n.t('drs.av.savedMsg'));
      this.justSaved.set(true);
      setTimeout(() => this.justSaved.set(false), 1200);
    } catch (err) {
      // The page has no field to mark (the server names them like schedule.mon[0]), so say which one.
      const field = isApiError(err) ? Object.values(err.fields)[0] : undefined;
      this.toast.error(field ?? (isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic')));
    } finally {
      this.saving.set(false);
    }
  }

  /** With the server: reads the saved hours, and shows them unless they were changed here meanwhile. */
  protected async fetchSaved(): Promise<void> {
    if (!this.backend.isApi()) return;
    this.readFailed.set(false);
    const before = JSON.stringify(this.draft());
    const pristine = !this.dirty();
    try {
      await this.schedules.load();
    } catch (err) {
      console.warn('[MediEase] Could not load the schedule', err);
      this.readFailed.set(true);
      return;
    }
    const d = this.doctor();
    if (d && pristine && JSON.stringify(this.draft()) === before) this.load(d);
  }

  // ---- Helpers ----------------------------------------------------------------------

  private load(d: Doctor): void {
    const week = emptyWeek();
    for (const key of ORDER) week[key] = sortRanges(d.schedule[key] ?? []).map((r) => ({ ...r }));
    this.week.set(week);
    this.slotValue.set(String(d.slotMinutes));
    this.instant.set(d.instantBooking);
    this.accepting.set(d.acceptingNewPatients);
    this.blocked.set([...d.blockedDates]);
    this.remembered.clear();
  }

  private normalized(week: Partial<Week>): Partial<Record<DayKey, TimeRange[]>> {
    const out: Partial<Record<DayKey, TimeRange[]>> = {};
    for (const key of ORDER) {
      const ranges = week[key] ?? [];
      if (ranges.length) out[key] = sortRanges(ranges).map((r) => ({ start: r.start, end: r.end }));
    }
    return out;
  }

  private rangeError(r: TimeRange, index: number, all: readonly TimeRange[], slot: number): string | null {
    if (!r.start || !r.end) return 'drs.av.err.empty';
    const s = toMinutes(r.start);
    const e = toMinutes(r.end);
    if (e <= s) return 'drs.av.err.order';
    if (e - s < slot) return 'drs.av.err.short';
    const overlaps = all.some((o, i) => i !== index && o.start && o.end && toMinutes(o.start) < e && s < toMinutes(o.end));
    return overlaps ? 'drs.av.err.overlap' : null;
  }
}
