import { ChangeDetectionStrategy, Component, booleanAttribute, input, output } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { Appointment } from '@models';
import { DateLabelPipe, Time12Pipe } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { Icon } from '@shared/ui/icon';
import { StatusBadge } from '@shared/ui/status-badge';
import { ScheduleActionsBar } from './schedule-actions-bar';
import './portal-schedule.i18n';

/** One appointment row: time, patient, reason, mode, status and actions. */
@Component({
  selector: 'me-schedule-appt',
  imports: [TPipe, DateLabelPipe, Time12Pipe, Avatar, Icon, StatusBadge, ScheduleActionsBar],
  template: `
    @let a = appt();
    <div class="when">
      @if (showDate()) {
        <span class="date">{{ a.date | dateLabel: 'weekdayShort' }}, {{ a.date | dateLabel: 'dayMonth' }}</span>
      }
      <span class="time tabular">{{ a.time | time12 }}</span>
      <span class="dur">{{ 'drs.mins' | t: { n: a.durationMin } }}</span>
    </div>
    <div class="main">
      <div class="who">
        <me-avatar [name]="a.patientName" [size]="38" />
        <div class="who-text">
          @if (detailsEnabled()) {
            <button type="button" class="name link" (click)="details.emit(a)">{{ a.patientName }}</button>
          } @else {
            <span class="name">{{ a.patientName }}</span>
          }
          <div class="tags">
            <span class="badge" [class.info]="a.mode === 'video'">
              <me-icon [name]="a.mode === 'video' ? 'video' : 'building-2'" [size]="14" />
              {{ 'mode.' + a.mode | t }}
            </span>
            <me-status-badge [status]="a.status" />
            @if (a.memberId) {
              <span class="badge purple">{{ 'drs.family' | t }}</span>
            }
            @if (a.followUpOf) {
              <span class="badge primary">{{ 'drs.followUp' | t }}</span>
            }
          </div>
        </div>
      </div>
      <p class="reason">{{ a.reason || ('drs.noReason' | t) }}</p>
    </div>
    <me-schedule-actions class="acts" [appt]="a" [layout]="layout() === 'row' ? 'full' : 'compact'" />
  `,
  host: {
    class: 'me-schedule-appt',
    '[attr.data-status]': 'appt().status',
    '[class.row-layout]': "layout() === 'row'",
  },
  styles: `
    @use 'mixins' as *;
    :host {
      --st: var(--border-strong);
      display: grid;
      grid-template-columns: 5.25rem minmax(0, 1fr);
      gap: 0.5rem 1rem;
      padding: 0.9rem 1rem;
      border: 1px solid var(--border);
      border-left: 4px solid var(--st);
      border-radius: var(--radius);
      background: var(--surface);
      transition:
        box-shadow var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-out);
    }
    :host(:hover) {
      box-shadow: var(--shadow-sm);
      transform: translateY(-1px);
    }
    :host([data-status='pending']) {
      --st: var(--warning);
    }
    :host([data-status='confirmed']) {
      --st: var(--info);
    }
    :host([data-status='completed']) {
      --st: var(--success);
    }
    :host([data-status='cancelled']),
    :host([data-status='rejected']) {
      --st: var(--danger);
    }
    :host([data-status='no-show']) {
      --st: var(--text-faint);
    }
    .when {
      display: flex;
      flex-direction: column;
      gap: 0.1rem;
      min-width: 0;
    }
    .date {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--text-muted);
    }
    .time {
      font-weight: 750;
      font-size: 0.98rem;
      white-space: nowrap;
    }
    .dur {
      font-size: 0.78rem;
      color: var(--text-muted);
    }
    .main {
      min-width: 0;
    }
    .who {
      display: flex;
      align-items: flex-start;
      gap: 0.65rem;
      min-width: 0;
    }
    .who-text {
      min-width: 0;
      flex: 1;
    }
    .name {
      display: block;
      font-weight: 650;
      color: var(--text);
      overflow-wrap: anywhere;
      text-align: start;
    }
    button.name {
      padding: 0;
      border: 0;
      background: none;
      font: inherit;
      font-weight: 650;
      cursor: pointer;
      border-radius: var(--radius-xs);
      &:hover {
        color: var(--primary-strong);
        text-decoration: underline;
      }
      &:focus-visible {
        outline: none;
        box-shadow: var(--focus-ring);
      }
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      margin-top: 0.3rem;
    }
    .reason {
      margin: 0.45rem 0 0;
      color: var(--text-2);
      font-size: 0.9rem;
      overflow-wrap: anywhere;
    }
    .acts {
      grid-column: 1 / -1;
    }
    @include up(md) {
      :host(:not(.row-layout)) .acts {
        grid-column: 2;
      }
      :host(.row-layout) {
        grid-template-columns: 6rem minmax(0, 1fr) auto;
        align-items: center;
      }
      :host(.row-layout) .acts {
        grid-column: 3;
        justify-content: flex-end;
        max-width: 22rem;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleApptCard {
  readonly appt = input.required<Appointment>();
  readonly showDate = input(false, { transform: booleanAttribute });
  readonly layout = input<'timeline' | 'row'>('timeline');
  readonly detailsEnabled = input(false, { transform: booleanAttribute });
  readonly details = output<Appointment>();
}
