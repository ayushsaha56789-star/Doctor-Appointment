import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ServerStatus } from '@core/api/server-status';
import { ClockService } from '@core/clock.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { AppointmentStatus, ConsultMode } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { AuthService } from '@services/auth.service';
import { DoctorService } from '@services/doctor.service';
import { ReviewService } from '@services/review.service';
import { DateLabelPipe, NumPipe, Time12Pipe, TimeAgoPipe } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { ChartSeries, ChartView } from '@shared/ui/chart';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { Rating } from '@shared/ui/rating';
import { Skeleton } from '@shared/ui/skeleton';
import { StatCard } from '@shared/ui/stat-card';
import { addDays, addMonths, parseISODate, toISODate } from '@shared/utils/dates';
import { formatDate, formatTime12 } from '@shared/utils/format';
import { ScheduleActionsBar } from './schedule-actions-bar';
import { ScheduleApptCard } from './schedule-appt-card';
import './portal-schedule.i18n';

const STATUS_ORDER: readonly AppointmentStatus[] = ['completed', 'confirmed', 'pending', 'no-show', 'cancelled', 'rejected'];
const MODES: readonly ConsultMode[] = ['in-person', 'video'];
/** Statuses that count as a visit that took place or will take place. */
const HELD = new Set<AppointmentStatus>(['pending', 'confirmed', 'completed', 'no-show']);

@Component({
  selector: 'me-doctor-dashboard-page',
  imports: [
    RouterLink,
    TPipe,
    DateLabelPipe,
    NumPipe,
    Time12Pipe,
    TimeAgoPipe,
    Avatar,
    ChartView,
    EmptyState,
    Icon,
    PageHeader,
    Rating,
    Skeleton,
    StatCard,
    ScheduleActionsBar,
    ScheduleApptCard,
  ],
  template: `
    <div class="container">
      @if (doctor(); as d) {
        <me-page-header [eyebrow]="'drs.dash.eyebrow' | t" [title]="greetingKey() | t: { name: shortName() }" [description]="summary()">
          <a class="btn btn-secondary" routerLink="/doctor/availability">
            <me-icon name="clock" [size]="18" />
            {{ 'drs.dash.editHours' | t }}
          </a>
          <a class="btn btn-primary" routerLink="/doctor/appointments">
            <me-icon name="calendar" [size]="18" />
            {{ 'drs.dash.openCalendar' | t }}
          </a>
        </me-page-header>

        @if (next(); as n) {
          <p class="alert next-up" animate.enter="anim-fade-up">
            <me-icon name="alarm-clock" [size]="18" />
            <span>{{ 'drs.dash.next' | t: { name: n.patientName, time: (n.time | time12) } }}</span>
          </p>
        } @else if (todayList().length) {
          <p class="alert success next-up" animate.enter="anim-fade-up">
            <me-icon name="party-popper" [size]="18" />
            <span>{{ 'drs.dash.dayDone' | t }}</span>
          </p>
        }

        <section class="stats" [attr.aria-label]="'drs.dash.insights' | t">
          <me-stat-card
            style="--i: 0"
            [label]="'drs.dash.todayVisits' | t"
            [value]="todayCount()"
            icon="calendar-check"
            tone="teal"
            [hint]="'drs.dash.leftToday' | t: { n: leftToday() }"
            link="/doctor/appointments"
          />
          <me-stat-card
            style="--i: 1"
            [label]="'drs.dash.pending' | t"
            [value]="requestCount()"
            icon="inbox"
            tone="amber"
            [hint]="'drs.dash.respondWithin' | t: { h: hours }"
            link="/doctor/requests"
          />
          <me-stat-card
            style="--i: 2"
            [label]="'drs.dash.completedMonth' | t"
            [value]="month().current"
            icon="check-check"
            tone="green"
            [delta]="month().delta"
            [deltaLabel]="'drs.dash.vsLastMonth' | t"
            [trend]="month().trend"
          />
          <a class="card rating-tile" data-glow routerLink="/doctor/reviews" style="--i: 3">
            <span class="icon-tile amber"><me-icon name="star" [size]="22" /></span>
            <span class="rt-label">{{ 'drs.dash.rating' | t }}</span>
            @if (d.reviewCount === 0) {
              <span class="badge primary">{{ 'common.new' | t }}</span>
            } @else {
              <span class="rt-value tabular">{{ d.rating | num: 'plain' : 1 }}</span>
              <me-rating [value]="d.rating" [size]="16" />
              <span class="rt-hint">{{ 'rating.reviews' | t: { n: (d.reviewCount | num) } }}</span>
            }
          </a>
        </section>

        <div class="main-grid">
          <section class="card schedule" aria-labelledby="dash-today">
            <div class="card-head">
              <h2 id="dash-today">{{ 'drs.dash.schedule' | t }}</h2>
              <span class="muted small">{{ today() | dateLabel: 'full' }}</span>
            </div>
            @if (todayList().length) {
              <ol class="list-plain timeline">
                @for (a of todayList(); track a.id; let i = $index) {
                  @if (i === nowIndex()) {
                    <li class="now" animate.enter="anim-fade-in">
                      <span>{{ 'drs.dash.now' | t }} · {{ nowTime() }}</span>
                    </li>
                  }
                  <li animate.enter="anim-fade-up" [style.--i]="i">
                    <me-schedule-appt [appt]="a" />
                  </li>
                }
                @if (nowIndex() === todayList().length) {
                  <li class="now">
                    <span>{{ 'drs.dash.now' | t }} · {{ nowTime() }}</span>
                  </li>
                }
              </ol>
            } @else {
              <me-empty-state compact icon="calendar" [title]="'drs.dash.scheduleEmpty' | t" [message]="'drs.dash.scheduleEmptyMsg' | t" />
            }
          </section>

          <section class="card requests" aria-labelledby="dash-req">
            <div class="card-head">
              <h2 id="dash-req">
                {{ 'drs.dash.pending' | t }}
                @if (requestCount()) {
                  <span class="badge warning">{{ requestCount() }}</span>
                }
              </h2>
              <a class="card-link" routerLink="/doctor/requests">
                {{ 'drs.dash.allRequests' | t }}
                <me-icon name="arrow-right" [size]="16" />
              </a>
            </div>
            @if (requests().length) {
              <ul class="list-plain req-list" aria-live="polite">
                @for (a of requests(); track a.id; let i = $index) {
                  <li class="req" animate.enter="anim-fade-up" animate.leave="anim-fade-out" [style.--i]="i">
                    <div class="req-top">
                      <me-avatar [name]="a.patientName" [size]="36" />
                      <div class="req-text">
                        <span class="strong name">{{ a.patientName }}</span>
                        <span class="meta small">
                          <me-icon [name]="a.mode === 'video' ? 'video' : 'building-2'" [size]="14" />
                          {{ a.date | dateLabel: 'dayMonth' }}, {{ a.time | time12 }}
                        </span>
                        <span class="small muted reason">{{ a.reason || ('drs.noReason' | t) }}</span>
                      </div>
                    </div>
                    <me-schedule-actions [appt]="a" />
                  </li>
                }
              </ul>
            } @else {
              <me-empty-state compact icon="check-check" tone="green" [title]="'drs.dash.caughtUp' | t" [message]="'drs.dash.caughtUpMsg' | t" />
            }
          </section>
        </div>

        <section class="card insights" aria-labelledby="dash-insights">
          <div class="card-head">
            <h2 id="dash-insights">{{ 'drs.dash.insights' | t }}</h2>
            <span class="badge">{{ 'drs.dash.last30' | t }}</span>
          </div>
          <div class="chart-block">
            <h3 class="chart-title">{{ 'drs.dash.perDay' | t }}</h3>
            <me-chart
              type="bar"
              [title]="'drs.dash.perDayTitle' | t"
              [labels]="dayLabels()"
              [series]="perDay()"
              [categoryLabel]="'drs.dash.day' | t"
              [height]="230"
            />
          </div>
          <div class="chart-pair">
            <div class="chart-block">
              <h3 class="chart-title">{{ 'drs.dash.byMode' | t }}</h3>
              <me-chart
                type="bar"
                [title]="'drs.dash.byModeTitle' | t"
                [labels]="modeLabels()"
                [series]="byMode()"
                [categoryLabel]="'drs.appt.mode' | t"
                [height]="220"
              />
            </div>
            <div class="chart-block">
              <h3 class="chart-title">{{ 'drs.dash.byStatus' | t }}</h3>
              <me-chart
                type="hbar"
                [title]="'drs.dash.byStatusTitle' | t"
                [labels]="statusLabels()"
                [series]="byStatus()"
                [categoryLabel]="'drs.dash.status' | t"
                [height]="220"
              />
            </div>
          </div>
        </section>

        <div class="bottom-grid">
          <section class="card" aria-labelledby="dash-week">
            <div class="card-head">
              <div>
                <h2 id="dash-week">{{ 'drs.dash.week' | t }}</h2>
                <p class="small muted hint">{{ 'drs.dash.weekHint' | t }}</p>
              </div>
            </div>
            <ul class="list-plain week">
              @for (w of week(); track w.date; let i = $index) {
                <li [class.is-today]="w.isToday" animate.enter="anim-fade-up" [style.--i]="i">
                  <span class="wk-day">
                    <span class="strong">{{ w.isToday ? ('common.today' | t) : (w.date | dateLabel: 'weekdayShort') }}</span>
                    <span class="tiny muted">{{ w.date | dateLabel: 'dayMonth' }}</span>
                  </span>
                  @if (w.state === 'open') {
                    <span class="wk-bar">
                      <span class="progress" aria-hidden="true"><span [style.width.%]="w.pct"></span></span>
                    </span>
                    <span class="wk-count small">
                      <span class="strong">{{ (w.booked === 1 ? 'drs.dash.visits1' : 'drs.dash.visitsN') | t: { n: w.booked } }}</span>
                      <span class="muted">· {{ 'drs.dash.freeN' | t: { n: w.free } }}</span>
                    </span>
                  } @else {
                    <span class="wk-off">
                      <span class="badge" [class.warning]="w.state === 'leave'">
                        <me-icon [name]="w.state === 'leave' ? 'calendar-x' : 'coffee'" [size]="14" />
                        {{ (w.state === 'leave' ? 'drs.dash.onLeave' : 'drs.dash.dayOff') | t }}
                      </span>
                      @if (w.booked) {
                        <span class="small muted">{{ (w.booked === 1 ? 'drs.dash.visits1' : 'drs.dash.visitsN') | t: { n: w.booked } }}</span>
                      }
                    </span>
                  }
                </li>
              }
            </ul>
          </section>

          <section class="card" aria-labelledby="dash-reviews">
            <div class="card-head">
              <h2 id="dash-reviews">{{ 'drs.dash.reviews' | t }}</h2>
              <a class="card-link" routerLink="/doctor/reviews">
                {{ 'drs.dash.allReviews' | t }}
                <me-icon name="arrow-right" [size]="16" />
              </a>
            </div>
            @if (recentReviews().length) {
              <ul class="list-plain reviews">
                @for (r of recentReviews(); track r.id; let i = $index) {
                  <li animate.enter="anim-fade-up" [style.--i]="i">
                    <div class="rv-top">
                      <me-avatar [name]="r.patientName" [size]="32" />
                      <span class="strong rv-name">{{ r.patientName }}</span>
                      <me-rating [value]="r.rating" [size]="14" />
                      <span class="tiny muted rv-ago">{{ r.date | timeAgo }}</span>
                    </div>
                    <p class="rv-text">{{ r.comment }}</p>
                    @if (r.doctorReply) {
                      <span class="badge success"><me-icon name="check" [size]="12" />{{ 'drs.dash.replied' | t }}</span>
                    } @else {
                      <a class="badge warning" routerLink="/doctor/reviews">{{ 'drs.dash.needsReply' | t }}</a>
                    }
                  </li>
                }
              </ul>
            } @else {
              <me-empty-state compact icon="star" [title]="'drs.dash.noReviews' | t" />
            }
          </section>
        </div>
      } @else {
        <me-skeleton variant="stat" [count]="4" />
      }
    </div>
  `,
  styles: `
    @use 'mixins' as *;
    .next-up {
      margin: 0 0 1.25rem;
    }
    .stats {
      display: grid;
      gap: 1rem;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
      margin-bottom: 1.5rem;
      > * {
        animation: me-fade-up var(--dur-4) var(--ease-out) both;
        animation-delay: calc(var(--i, 0) * 70ms);
      }
    }
    .rating-tile {
      display: grid;
      grid-template-columns: auto 1fr;
      align-items: center;
      gap: 0.35rem 0.75rem;
      color: inherit;
      text-decoration: none;
      @include lift;
      .icon-tile {
        grid-row: span 2;
      }
      .rt-label {
        color: var(--text-muted);
        font-size: 0.88rem;
        font-weight: 600;
      }
      .rt-value {
        font-family: var(--font-display);
        font-size: 1.75rem;
        font-weight: 750;
        line-height: 1.1;
      }
      me-rating,
      .rt-hint,
      .badge {
        grid-column: 1 / -1;
      }
      .badge {
        justify-self: start;
      }
      .rt-hint {
        font-size: 0.85rem;
        color: var(--text-muted);
      }
      &:focus-visible {
        outline: none;
        box-shadow: var(--focus-ring);
      }
    }
    .main-grid,
    .bottom-grid {
      display: grid;
      gap: 1.25rem;
      margin-bottom: 1.5rem;
      @include up(lg) {
        grid-template-columns: minmax(0, 1.7fr) minmax(0, 1fr);
        align-items: start;
      }
    }
    .bottom-grid {
      @include up(lg) {
        grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      }
    }
    .card-head h2 {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0;
    }
    .hint {
      margin: 0.2rem 0 0;
    }
    .timeline {
      display: grid;
      gap: 0.75rem;
    }
    .now {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      color: var(--danger);
      font-size: 0.8rem;
      font-weight: 700;
      &::before,
      &::after {
        content: '';
        height: 2px;
        background: currentColor;
        opacity: 0.6;
      }
      &::before {
        width: 0.75rem;
      }
      &::after {
        flex: 1;
      }
    }
    .req-list {
      display: grid;
      gap: 0.75rem;
    }
    .req {
      display: grid;
      gap: 0.65rem;
      padding: 0.85rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface-2);
    }
    .req-top {
      display: flex;
      gap: 0.65rem;
      min-width: 0;
    }
    .req-text {
      display: grid;
      gap: 0.15rem;
      min-width: 0;
    }
    .name,
    .reason {
      overflow-wrap: anywhere;
    }
    .insights {
      margin-bottom: 1.5rem;
    }
    .chart-title {
      margin: 0 0 0.5rem;
      font-size: 0.95rem;
      color: var(--text-2);
    }
    .chart-pair {
      display: grid;
      gap: 1.25rem;
      margin-top: 1.5rem;
      @include up(md) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .chart-block {
      min-width: 0;
    }
    .week {
      display: grid;
      gap: 0.35rem;
      li {
        display: grid;
        grid-template-columns: 4.5rem minmax(0, 1fr);
        align-items: center;
        gap: 0.4rem 0.9rem;
        padding: 0.55rem 0.65rem;
        border-radius: var(--radius-sm);
        @include up(sm) {
          grid-template-columns: 5rem minmax(0, 1fr) auto;
        }
      }
      li.is-today {
        background: var(--primary-soft);
      }
    }
    .wk-day {
      display: grid;
      line-height: 1.25;
    }
    .wk-bar {
      min-width: 0;
      .progress {
        display: block;
      }
    }
    .wk-count {
      display: flex;
      flex-wrap: wrap;
      gap: 0.3rem;
      grid-column: 2;
      @include up(sm) {
        grid-column: 3;
        justify-content: flex-end;
        text-align: end;
      }
    }
    .wk-off {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      grid-column: 2 / -1;
    }
    .reviews {
      display: grid;
      gap: 1rem;
      li {
        padding-bottom: 1rem;
        border-bottom: 1px solid var(--border);
      }
      li:last-child {
        padding-bottom: 0;
        border-bottom: 0;
      }
      a.badge {
        text-decoration: none;
      }
    }
    .rv-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    .rv-ago {
      margin-left: auto;
    }
    .rv-text {
      margin: 0.5rem 0;
      color: var(--text-2);
      font-size: 0.92rem;
      @include line-clamp(3);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorDashboardPage {
  private readonly appts = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly reviews = inject(ReviewService);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  protected readonly doctor = inject(AuthService).doctor;
  protected readonly hours = POLICIES.requestResponseHours;
  protected readonly today = this.clock.today;

  constructor() {
    // With the server: the reviews for the recent-reviews card (it shows none if they can't be read),
    // read again when the server answers after it couldn't be reached.
    void this.reviews.loadAboutMe().catch(() => undefined);
    inject(DestroyRef).onDestroy(inject(ServerStatus).onBack(() => void this.reviews.loadAboutMe().catch(() => undefined)));
  }

  protected readonly greetingKey = computed(() => {
    const h = new Date(this.clock.now()).getHours();
    return h < 12 ? 'drs.dash.morning' : h < 17 ? 'drs.dash.afternoon' : 'drs.dash.evening';
  });

  /** "Dr. Ananya Rao" → "Dr. Ananya". */
  protected readonly shortName = computed(() => {
    const parts = (this.doctor()?.name ?? '').split(' ');
    return parts[0] === 'Dr.' && parts[1] ? `Dr. ${parts[1]}` : parts.join(' ');
  });

  protected readonly todayList = this.appts.doctorToday;
  protected readonly todayCount = computed(() => this.todayList().filter((a) => a.status !== 'cancelled').length);
  protected readonly leftToday = computed(() => this.todayList().filter((a) => a.status === 'confirmed' && this.appts.isUpcoming(a)).length);
  protected readonly next = computed(() =>
    this.todayList().find((a) => (a.status === 'confirmed' || a.status === 'pending') && this.appts.minutesUntil(a) > -a.durationMin),
  );
  /** Where the "Now" line goes in today's list. */
  protected readonly nowIndex = computed(() => {
    const i = this.todayList().findIndex((a) => this.appts.minutesUntil(a) > 0);
    return i === -1 ? this.todayList().length : i;
  });
  protected readonly nowTime = computed(() => {
    const d = new Date(this.clock.now());
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return formatTime12(hm, this.i18n.lang());
  });

  protected readonly requestCount = computed(() => this.appts.doctorRequests().length);
  /** Oldest requests first: their answer window closes soonest. */
  protected readonly requests = computed(() =>
    [...this.appts.doctorRequests()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)).slice(0, 3),
  );

  protected readonly summary = computed(() => {
    const visits = this.todayCount();
    return visits ? this.i18n.t('drs.dash.summary', { visits, requests: this.requestCount() }) : this.i18n.t('drs.dash.noVisits');
  });

  /** Completed visits this month to date, compared with the same days last month. */
  protected readonly month = computed(() => {
    const today = this.today();
    const first = parseISODate(`${today.slice(0, 8)}01`);
    const ym = (n: number) => toISODate(addMonths(first, n)).slice(0, 7);
    const dayOfMonth = Number(today.slice(8, 10));
    const done = this.appts.doctorMine().filter((a) => a.status === 'completed' && a.date <= today);
    const current = done.filter((a) => a.date.startsWith(ym(0))).length;
    const previous = done.filter((a) => a.date.startsWith(ym(-1)) && Number(a.date.slice(8, 10)) <= dayOfMonth).length;
    const delta = previous ? Math.round(((current - previous) / previous) * 1000) / 10 : null;
    const trend = [5, 4, 3, 2, 1, 0].map((i) => done.filter((a) => a.date.startsWith(ym(-i))).length);
    return { current, delta, trend };
  });

  // ---- Charts: last 30 days ------------------------------------------------------

  private readonly days = computed(() => Array.from({ length: 30 }, (_, i) => addDays(this.today(), i - 29)));
  private readonly recent = computed(() => {
    const from = this.days()[0];
    const to = this.today();
    return this.appts.doctorMine().filter((a) => a.date >= from && a.date <= to);
  });
  private readonly label = computed(() => this.i18n.t('drs.dash.appointments'));

  protected readonly dayLabels = computed(() => this.days().map((d) => formatDate(d, 'dayMonth', this.i18n.lang())));
  protected readonly perDay = computed<ChartSeries[]>(() => {
    const counts = new Map<string, number>();
    for (const a of this.recent()) if (HELD.has(a.status)) counts.set(a.date, (counts.get(a.date) ?? 0) + 1);
    return [{ label: this.label(), data: this.days().map((d) => counts.get(d) ?? 0) }];
  });

  protected readonly modeLabels = computed(() => MODES.map((m) => this.i18n.t(`mode.${m}`)));
  protected readonly byMode = computed<ChartSeries[]>(() => {
    const held = this.recent().filter((a) => HELD.has(a.status));
    return [{ label: this.label(), data: MODES.map((m) => held.filter((a) => a.mode === m).length) }];
  });

  private readonly statuses = computed(() => STATUS_ORDER.filter((s) => this.recent().some((a) => a.status === s)));
  protected readonly statusLabels = computed(() => this.statuses().map((s) => this.i18n.t(`status.${s}`)));
  protected readonly byStatus = computed<ChartSeries[]>(() => [
    { label: this.label(), data: this.statuses().map((s) => this.recent().filter((a) => a.status === s).length) },
  ]);

  // ---- Week ahead ----------------------------------------------------------------

  protected readonly week = computed(() => {
    const d = this.doctor();
    if (!d) return [];
    const mine = this.appts.doctorMine();
    this.clock.now();
    return Array.from({ length: 7 }, (_, i) => {
      const date = addDays(this.today(), i);
      const slots = this.doctors.grid(d, date).length;
      const booked = mine.filter((a) => a.date === date && HELD.has(a.status)).length;
      const state: 'open' | 'off' | 'leave' = d.blockedDates.includes(date) ? 'leave' : slots === 0 ? 'off' : 'open';
      const free = state === 'open' ? this.doctors.freeCount(d, date) : 0;
      const pct = slots ? Math.min(100, Math.round((booked / slots) * 100)) : 0;
      return { date, booked, free, state, pct, isToday: i === 0 };
    });
  });

  protected readonly recentReviews = computed(() => this.reviews.aboutMe().slice(0, 3));
}
