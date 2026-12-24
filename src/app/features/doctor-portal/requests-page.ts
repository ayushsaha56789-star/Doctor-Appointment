import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClockService } from '@core/clock.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { Appointment } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { AuthService } from '@services/auth.service';
import { DateLabelPipe, InrPipe, Time12Pipe, TimeAgoPipe } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { StatusBadge } from '@shared/ui/status-badge';
import { formatDuration } from '@shared/utils/format';
import { ScheduleActionsBar } from './schedule-actions-bar';
import './portal-schedule.i18n';

interface RequestItem {
  a: Appointment;
  /** Minutes left to answer (negative when overdue). */
  left: number;
  /** Share of the answer window still left, 0–100. */
  pct: number;
  urgency: 'calm' | 'soon' | 'urgent' | 'overdue';
  pastVisits: number;
}

/** Pending booking requests with a response-deadline countdown. */
@Component({
  selector: 'me-doctor-requests-page',
  imports: [RouterLink, TPipe, DateLabelPipe, InrPipe, Time12Pipe, TimeAgoPipe, Avatar, EmptyState, Icon, PageHeader, StatusBadge, ScheduleActionsBar],
  template: `
    <div class="container">
      <me-page-header [title]="'drs.req.title' | t" [description]="'drs.req.desc' | t: { h: hours }" icon="inbox">
        <a class="btn btn-secondary" routerLink="/doctor/availability">
          <me-icon name="sliders-horizontal" [size]="18" />
          {{ 'drs.req.settings' | t }}
        </a>
      </me-page-header>

      @if (doctor(); as d) {
        <p class="alert neutral mode-note" animate.enter="anim-fade-up">
          <me-icon [name]="d.instantBooking ? 'zap' : 'hourglass'" [size]="18" />
          <span>{{ (d.instantBooking ? 'drs.req.instantOn' : 'drs.req.instantOff') | t }} {{ 'drs.inAppOnly' | t }}</span>
        </p>
      }

      <p class="count muted" aria-live="polite">
        @if (items().length) {
          {{ 'drs.req.waiting' | t: { n: items().length } }}
        }
      </p>

      @if (items().length) {
        <ul class="list-plain req-list" role="list">
          @for (it of items(); track it.a.id; let i = $index) {
            @let a = it.a;
            <li class="card req" [attr.data-urgency]="it.urgency" animate.enter="anim-fade-up" animate.leave="anim-fade-out" [style.--i]="i">
              <div class="req-head">
                <div class="who">
                  <me-avatar [name]="a.patientName" [size]="46" />
                  <div class="who-text">
                    <h2 class="name">{{ a.patientName }}</h2>
                    <div class="tags">
                      @if (a.memberId) {
                        <span class="badge purple">{{ 'drs.family' | t }}</span>
                      }
                      @if (it.pastVisits === 0) {
                        <span class="badge primary">{{ 'drs.req.firstVisit' | t }}</span>
                      } @else {
                        <span class="badge">{{ (it.pastVisits === 1 ? 'drs.req.returning1' : 'drs.req.returningN') | t: { n: it.pastVisits } }}</span>
                      }
                      <span class="meta small">{{ 'drs.req.requested' | t: { ago: (a.createdAt | timeAgo) } }}</span>
                    </div>
                  </div>
                </div>
                <div class="deadline">
                  <span class="deadline-text">
                    <me-icon [name]="it.urgency === 'overdue' ? 'triangle-alert' : 'hourglass'" [size]="16" />
                    @if (it.urgency === 'overdue') {
                      {{ 'drs.req.overdue' | t }}
                    } @else {
                      {{ 'drs.req.left' | t: { time: leftText(it.left) } }}
                    }
                  </span>
                  <div
                    class="progress"
                    role="progressbar"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    [attr.aria-valuenow]="it.pct"
                    [attr.aria-label]="'drs.req.timeLeftLabel' | t"
                  >
                    <span [style.width.%]="it.pct"></span>
                  </div>
                </div>
              </div>

              <dl class="facts">
                <div>
                  <dt>{{ 'drs.req.visit' | t }}</dt>
                  <dd>
                    <strong>{{ a.date | dateLabel: 'full' }}</strong>
                    <span class="tabular">{{ a.time | time12 }}</span>
                    <span class="badge" [class.info]="a.mode === 'video'">
                      <me-icon [name]="a.mode === 'video' ? 'video' : 'building-2'" [size]="14" />
                      {{ 'mode.' + a.mode | t }}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>{{ 'drs.reason' | t }}</dt>
                  <dd>{{ a.reason || ('drs.noReason' | t) }}</dd>
                </div>
                @if (a.symptoms.length) {
                  <div>
                    <dt>{{ 'drs.symptoms' | t }}</dt>
                    <dd class="chips">
                      @for (s of a.symptoms; track s) {
                        <span class="badge outline">{{ s }}</span>
                      }
                    </dd>
                  </div>
                }
                @if (a.notes) {
                  <div>
                    <dt>{{ 'drs.notes' | t }}</dt>
                    <dd class="note">“{{ a.notes }}”</dd>
                  </div>
                }
                <div>
                  <dt>{{ 'drs.payment' | t }}</dt>
                  <dd>
                    <me-status-badge [status]="a.paymentStatus" />
                    <span class="tabular strong">{{ a.total | inr }}</span>
                    <span class="sim-tag">{{ 'common.simulated' | t }}</span>
                  </dd>
                </div>
                <div>
                  <dt>{{ 'drs.recordsLabel' | t }}</dt>
                  <dd class="meta">
                    <me-icon name="paperclip" [size]="16" />
                    {{ recordsKey(a) | t: { n: a.sharedRecordIds.length } }}
                  </dd>
                </div>
              </dl>

              <me-schedule-actions class="req-actions" [appt]="a" layout="full" />
            </li>
          }
        </ul>
      } @else {
        <div class="card" animate.enter="anim-fade-up">
          <me-empty-state icon="inbox" tone="green" [title]="'drs.req.empty' | t" [message]="'drs.req.emptyMsg' | t">
            <a class="btn btn-primary" routerLink="/doctor/appointments">
              <me-icon name="calendar" [size]="18" />
              {{ 'drs.dash.openCalendar' | t }}
            </a>
          </me-empty-state>
        </div>
      }
    </div>
  `,
  styles: `
    @use 'mixins' as *;
    .mode-note {
      margin: 0 0 1rem;
    }
    .count {
      min-height: 1.4em;
      margin: 0 0 0.75rem;
      font-size: 0.92rem;
    }
    .req-list {
      display: grid;
      gap: 1rem;
    }
    .req {
      --u: var(--primary);
      border-left: 4px solid var(--u);
      transition:
        box-shadow var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-out);
      &:hover {
        box-shadow: var(--shadow-md);
        transform: translateY(-2px);
      }
    }
    .req[data-urgency='soon'] {
      --u: var(--warning);
    }
    .req[data-urgency='urgent'],
    .req[data-urgency='overdue'] {
      --u: var(--danger);
    }
    .req-head {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
      justify-content: space-between;
      align-items: flex-start;
    }
    .who {
      display: flex;
      gap: 0.75rem;
      min-width: 0;
      flex: 1 1 16rem;
    }
    .who-text {
      min-width: 0;
    }
    .name {
      margin: 0;
      font-size: 1.1rem;
      overflow-wrap: anywhere;
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
      margin-top: 0.35rem;
    }
    .deadline {
      flex: 1 1 12rem;
      max-width: 18rem;
      display: grid;
      gap: 0.4rem;
    }
    .deadline-text {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      font-weight: 650;
      font-size: 0.9rem;
      color: var(--u);
    }
    .progress > span {
      background: var(--u);
    }
    .facts {
      display: grid;
      gap: 0.75rem 1.5rem;
      margin: 1.1rem 0;
      padding: 1rem 0 0;
      border-top: 1px solid var(--border);
      @include up(md) {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
      dt {
        font-size: 0.78rem;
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
        gap: 0.4rem 0.6rem;
        overflow-wrap: anywhere;
      }
    }
    .note {
      font-style: italic;
      color: var(--text-2);
    }
    .chips {
      gap: 0.35rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorRequestsPage {
  private readonly appts = inject(AppointmentService);

  /** With the server: read again as the page opens, as the other side may have answered or moved one since. */
  private readonly refreshed = this.appts.loadMine().catch((err: unknown) => console.warn('[MediEase] Could not refresh the requests', err));
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  protected readonly doctor = inject(AuthService).doctor;
  protected readonly hours = POLICIES.requestResponseHours;

  protected readonly items = computed<RequestItem[]>(() => {
    const now = this.clock.now();
    const windowMin = POLICIES.requestResponseHours * 60;
    const mine = this.appts.doctorMine();
    return this.appts
      .doctorRequests()
      .map((a): RequestItem => {
        const answerBy = Math.min(new Date(a.createdAt).getTime() + windowMin * 60_000, this.appts.start(a).getTime());
        const left = Math.round((answerBy - now) / 60_000);
        const pct = Math.max(0, Math.min(100, Math.round((left / windowMin) * 100)));
        const urgency = left <= 0 ? 'overdue' : left < 180 ? 'urgent' : left < 480 ? 'soon' : 'calm';
        const pastVisits = mine.filter((m) => m.patientId === a.patientId && m.memberId === a.memberId && m.status === 'completed').length;
        return { a, left, pct, urgency, pastVisits };
      })
      .sort((x, y) => x.left - y.left);
  });

  protected leftText(minutes: number): string {
    return formatDuration(Math.max(1, minutes), this.i18n.lang());
  }

  protected recordsKey(a: Appointment): string {
    const n = a.sharedRecordIds.length;
    return n === 0 ? 'drs.records0' : n === 1 ? 'drs.records1' : 'drs.recordsN';
  }
}
