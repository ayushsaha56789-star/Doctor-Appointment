import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import type { Appointment } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { DoctorService } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { Icon } from '@shared/ui/icon';
import { Menu } from '@shared/ui/menu';
import { StatusBadge } from '@shared/ui/status-badge';
import { countdownParts, relationKey } from './appt-utils';
import './appointments.i18n';

/** One appointment in the list, with the actions that apply to it right now. */
@Component({
  selector: 'me-appt-card',
  imports: [RouterLink, DoctorPortrait, Icon, Menu, StatusBadge, TPipe, L10nPipe, ...FORMAT_PIPES],
  template: `
    @let a = appt();
    @let d = doctor();
    <article class="card ac" [class.muted]="a.status === 'cancelled' || a.status === 'rejected'" [attr.aria-labelledby]="'ac-' + a.id">
      <div class="date-tile" [class.video]="a.mode === 'video'" aria-hidden="true">
        <span class="dt-month">{{ a.date | dateLabel: 'month' }}</span>
        <span class="dt-day">{{ dayNum() }}</span>
        <span class="dt-week">{{ a.date | dateLabel: 'weekdayShort' }}</span>
      </div>

      <div class="body">
        <div class="top">
          <div class="doc">
            @if (d) {
              <me-doctor-portrait [seed]="d.portrait" [gender]="d.gender" [size]="44" [name]="d.name" />
            }
            <div class="doc-text">
              <h3 class="name" [id]="'ac-' + a.id">
                <a [routerLink]="['/patient/appointments', a.id]">{{ d?.name ?? '—' }}</a>
              </h3>
              <p class="spec">{{ spec()?.specialist | l10n }}</p>
            </div>
          </div>
          <div class="badges">
            <me-status-badge [status]="a.status" [live]="live()" />
            @if (a.rescheduleCount > 0) {
              <span class="badge purple"><me-icon name="repeat" [size]="12" />{{ 'appt.rescheduled' | t }}</span>
            }
            @if (a.followUpOf) {
              <span class="badge info">{{ 'appt.followUpTag' | t }}</span>
            }
          </div>
        </div>

        <ul class="facts list-plain">
          <li><me-icon name="clock" [size]="15" />{{ a.date | dateLabel: 'medium' }} · {{ a.time | time12 }}</li>
          <li>
            <me-icon [name]="a.mode === 'video' ? 'video' : 'hospital'" [size]="15" />
            @if (a.mode === 'video') {
              {{ 'mode.video' | t }}
            } @else {
              {{ hospital()?.name }}, {{ hospital()?.area }}
            }
          </li>
          <li>
            <me-icon name="user-round" [size]="15" />{{ a.patientName }}
            <span class="rel">({{ relKey() | t }})</span>
          </li>
          <li class="code"><me-icon name="tag" [size]="15" />{{ a.code }}</li>
        </ul>

        @if (upcoming()) {
          @if (a.status === 'pending') {
            <p class="hint warn"><me-icon name="hourglass" [size]="15" />{{ 'appt.awaiting' | t }}</p>
          } @else if (startsIn(); as s) {
            <p class="hint"><me-icon name="timer" [size]="15" />{{ s }}</p>
          }
        }

        <div class="actions">
          @if (canJoin()) {
            <a class="btn btn-primary btn-sm join" [routerLink]="['/consultation', a.id]">
              <me-icon name="video" [size]="16" />{{ 'appt.join' | t }}
            </a>
          } @else if (joinIn(); as j) {
            <span class="btn btn-soft btn-sm" aria-disabled="true"><me-icon name="video" [size]="16" />{{ j }}</span>
          }
          @if (canReview()) {
            <a class="btn btn-primary btn-sm" routerLink="/patient/reviews" [queryParams]="{ write: a.id }">
              <me-icon name="star" [size]="16" />{{ 'appt.review' | t }}
            </a>
          }
          <a class="btn btn-outline btn-sm" [routerLink]="['/patient/appointments', a.id]">
            <me-icon name="eye" [size]="16" />{{ 'appt.view' | t }}
          </a>
          @if (upcoming()) {
            @if (canReschedule()) {
              <button type="button" class="btn btn-ghost btn-sm" (click)="reschedule.emit(a)">
                <me-icon name="calendar-clock" [size]="16" />{{ 'appt.reschedule' | t }}
              </button>
            }
            @if (canCancel()) {
              <button type="button" class="btn btn-ghost btn-sm danger" (click)="cancel.emit(a)">
                <me-icon name="calendar-x" [size]="16" />{{ 'appt.cancel' | t }}
              </button>
            }
          } @else {
            <a class="btn btn-ghost btn-sm" [routerLink]="['/patient/book', a.doctorId]" [queryParams]="bookAgainParams()">
              <me-icon name="calendar-plus" [size]="16" />{{ 'appt.bookAgain' | t }}
            </a>
          }
          <span class="spacer"></span>
          <me-menu [label]="'appt.moreActions' | t: { code: a.code }" icon="more-vertical" align="end">
            <button type="button" class="me-menu-item" (click)="quickView.emit(a)">
              <me-icon name="list" [size]="16" />{{ 'appt.quickView' | t }}
            </button>
            @if (upcoming()) {
              <button type="button" class="me-menu-item" (click)="calendar.emit(a)">
                <me-icon name="calendar-plus" [size]="16" />{{ 'appt.addToCalendar' | t }}
              </button>
            }
            <a class="me-menu-item" [routerLink]="['/patient/doctors', a.doctorId]">
              <me-icon name="stethoscope" [size]="16" />{{ 'appt.detail.viewProfile' | t }}
            </a>
            @if (upcoming()) {
              <a class="me-menu-item" [routerLink]="['/patient/book', a.doctorId]" [queryParams]="bookAgainParams()">
                <me-icon name="calendar-plus" [size]="16" />{{ 'appt.bookAgain' | t }}
              </a>
            }
          </me-menu>
        </div>
      </div>
    </article>
  `,
  styles: `
    :host {
      display: block;
    }
    .ac {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr);
      gap: 1rem;
      padding: 1rem;
      transition:
        box-shadow var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-out);
    }
    .ac:hover {
      box-shadow: var(--shadow-md);
      transform: translateY(-2px);
    }
    .ac.muted .date-tile {
      filter: grayscale(0.7);
      opacity: 0.75;
    }
    .date-tile {
      display: grid;
      justify-items: center;
      align-content: center;
      width: 4.25rem;
      padding: 0.5rem 0.25rem;
      border-radius: var(--radius);
      background: var(--primary-soft);
      color: var(--primary-strong);
      line-height: 1.1;
      align-self: start;
    }
    .date-tile.video {
      background: var(--purple-soft);
      color: var(--purple);
    }
    .dt-month,
    .dt-week {
      font-size: 0.72rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .dt-day {
      font-family: var(--font-display);
      font-size: 1.6rem;
      font-weight: 800;
    }
    .body {
      display: grid;
      gap: 0.6rem;
      min-width: 0;
    }
    .top {
      display: flex;
      justify-content: space-between;
      gap: 0.75rem;
      flex-wrap: wrap;
    }
    .doc {
      display: flex;
      gap: 0.65rem;
      align-items: center;
      min-width: 0;
    }
    .doc-text {
      min-width: 0;
    }
    .name {
      font-size: 1.02rem;
      margin: 0;
    }
    .name a {
      color: inherit;
      text-decoration: none;
    }
    .name a:hover {
      color: var(--primary);
      text-decoration: underline;
    }
    .spec {
      margin: 0;
      font-size: 0.85rem;
      color: var(--text-muted);
    }
    .badges {
      display: flex;
      gap: 0.35rem;
      flex-wrap: wrap;
      align-items: flex-start;
    }
    .badges .badge me-icon {
      margin-right: 0.2rem;
    }
    .facts {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem 1.1rem;
      font-size: 0.9rem;
      color: var(--text-2);
    }
    .facts li {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
    }
    .facts me-icon {
      color: var(--text-muted);
    }
    .rel {
      color: var(--text-muted);
    }
    .code {
      font-family: var(--font-mono);
      font-size: 0.82rem;
    }
    .hint {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      margin: 0;
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--primary-strong);
    }
    .hint.warn {
      color: var(--warning);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
      align-items: center;
    }
    .actions .danger {
      color: var(--danger);
    }
    .join {
      animation: me-heartbeat 2.4s var(--ease-out) infinite;
    }
    @media (max-width: 520px) {
      .ac {
        grid-template-columns: 1fr;
      }
      .date-tile {
        grid-auto-flow: column;
        width: auto;
        justify-content: start;
        gap: 0.5rem;
        align-items: baseline;
        padding: 0.4rem 0.75rem;
      }
      .dt-day {
        font-size: 1.15rem;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .join {
        animation: none;
      }
      .ac:hover {
        transform: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentCard {
  private readonly appointments = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly patients = inject(PatientService);
  private readonly i18n = inject(I18nService);

  readonly appt = input.required<Appointment>();
  readonly reschedule = output<Appointment>();
  readonly cancel = output<Appointment>();
  readonly quickView = output<Appointment>();
  readonly calendar = output<Appointment>();

  protected readonly doctor = computed(() => this.doctors.byId(this.appt().doctorId));
  protected readonly spec = computed(() => this.doctors.specialization(this.doctor()?.specializationId));
  protected readonly hospital = computed(() => this.doctors.hospital(this.appt().hospitalId));
  protected readonly dayNum = computed(() => Number(this.appt().date.slice(8, 10)));
  protected readonly relKey = computed(() => {
    const id = this.appt().memberId;
    return relationKey(id ? this.patients.member(id)?.relation : 'self');
  });

  protected readonly upcoming = computed(() => this.appointments.isUpcoming(this.appt()));
  protected readonly canJoin = computed(() => this.appointments.canJoin(this.appt()));
  protected readonly canReview = computed(() => this.appointments.canReview(this.appt()));
  protected readonly canCancel = computed(() => this.appointments.canCancel(this.appt()));
  protected readonly canReschedule = computed(() => this.appointments.canReschedule(this.appt()));
  protected readonly live = computed(() => {
    const a = this.appt();
    const m = this.appointments.minutesUntil(a);
    return a.status === 'confirmed' && m <= 0 && m > -a.durationMin;
  });
  protected readonly startsIn = computed(() => {
    const a = this.appt();
    const m = this.appointments.minutesUntil(a);
    if (m <= 0) return this.i18n.t('appt.inProgress');
    if (m > 7 * 24 * 60) return null;
    const c = countdownParts(m);
    return this.i18n.t('appt.startsIn', { time: this.i18n.t(c.key, c.params) });
  });
  /** "Opens in 2 h 10 min" for a confirmed video visit that is not joinable yet. */
  protected readonly joinIn = computed(() => {
    const a = this.appt();
    if (a.mode !== 'video' || a.status !== 'confirmed' || this.canJoin() || !this.upcoming()) return null;
    const m = this.appointments.minutesUntil(a) - POLICIES.videoJoinEarlyMinutes;
    if (m <= 0) return null;
    const c = countdownParts(m);
    return this.i18n.t('appt.joinsIn', { time: this.i18n.t(c.key, c.params) });
  });
  protected readonly bookAgainParams = computed(() => {
    const a = this.appt();
    return { mode: a.mode, ...(a.memberId ? { memberId: a.memberId } : {}) };
  });
}
