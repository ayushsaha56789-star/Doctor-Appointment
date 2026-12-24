import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { I18nService } from '@core/i18n/i18n.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { POLICIES } from '@core/policies';
import type { Appointment, Doctor, L10n } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { DbService } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { DateLabelPipe, Time12Pipe } from '@shared/pipes/format.pipes';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { Skeleton } from '@shared/ui/skeleton';
import { StatusBadge } from '@shared/ui/status-badge';
import { TabItem, TabPanel, Tabs } from '@shared/ui/tabs';
import { formatTime12 } from '@shared/utils/format';
import { JoinState, countdownText, joinState, joinWindow, tickingNow } from './consult-utils';
import './consultation.i18n';

interface Row {
  a: Appointment;
  doctor?: Doctor;
  spec?: L10n;
  state: JoinState;
  opensInMs: number;
  opensAt: string;
}

/** The patient's upcoming and past video consultations, with join buttons and countdowns. */
@Component({
  selector: 'me-consultations-page',
  imports: [RouterLink, TPipe, L10nPipe, DateLabelPipe, Time12Pipe, Icon, PageHeader, Tabs, TabPanel, DoctorPortrait, StatusBadge, EmptyState, Skeleton],
  template: `
    <div class="container">
      <me-page-header [title]="'consult.list.title' | t" [description]="'consult.list.desc' | t" icon="video" tone="blue">
        <a class="btn btn-primary" routerLink="/patient/doctors" [queryParams]="{ mode: 'video' }">
          <me-icon name="calendar-plus" />{{ 'consult.list.book' | t }}
        </a>
      </me-page-header>

      <div class="notice">
        @if (live()) {
          <span class="live-tag"><me-icon name="video" [size]="14" />{{ 'consult.live.short' | t }}</span>
          <p class="small muted">{{ 'consult.live.label' | t }} {{ 'consult.list.joinRule' | t: { n: joinEarly } }}</p>
        } @else {
          <span class="sim-tag"><me-icon name="video" [size]="14" />{{ 'consult.simShort' | t }}</span>
          <p class="small muted">{{ 'consult.simLabel' | t }} {{ 'consult.list.joinRule' | t: { n: joinEarly } }}</p>
        }
      </div>

      @if (!ready()) {
        <me-skeleton variant="card" [count]="1" />
        <me-skeleton variant="list" [count]="3" />
      } @else {
        @if (next(); as n) {
          <section class="hero anim-fade-up" [attr.aria-label]="'consult.list.next' | t">
            <div class="hero-portrait">
              @if (n.doctor) {
                <me-doctor-portrait [seed]="n.doctor.portrait" [gender]="n.doctor.gender" [size]="88" [name]="n.doctor.name" />
              }
              @if (n.state === 'open') {
                <span class="live-dot" aria-hidden="true"></span>
              }
            </div>
            <div class="hero-body">
              <p class="eyebrow on-dark">{{ 'consult.list.next' | t }}</p>
              <h2>{{ n.doctor?.name }}</h2>
              <p class="hero-meta">
                {{ n.spec | l10n }} · {{ n.a.date | dateLabel: 'full' }} · {{ n.a.time | time12 }}
                @if (n.a.memberId) {
                  · {{ 'consult.list.forMember' | t: { name: n.a.patientName } }}
                }
              </p>
            </div>
            <div class="hero-action" aria-live="polite">
              @switch (n.state) {
                @case ('open') {
                  <a class="btn btn-white btn-lg" [routerLink]="['/consultation', n.a.id]"><me-icon name="video" />{{ 'consult.join' | t }}</a>
                }
                @case ('soon') {
                  <p class="cd-label">{{ 'consult.list.opensAt' | t: { time: n.opensAt } }}</p>
                  <p class="cd tabular">{{ cd(n.opensInMs) }}</p>
                  <a class="btn btn-outline-white btn-sm" [routerLink]="['/consultation', n.a.id]">{{ 'consult.pre.check' | t }}</a>
                }
                @default {
                  <span class="badge">{{ 'consult.list.awaitingConfirm' | t }}</span>
                }
              }
            </div>
          </section>
        }

        <me-tabs #tabs [tabs]="tabItems()" [(value)]="tab" [label]="'consult.list.tabs' | t" />
        <section [meTabPanel]="tabs" class="panel">
          @let rows = tab() === 'upcoming' ? upcoming() : past();
          @if (!rows.length) {
            @if (tab() === 'upcoming') {
              <me-empty-state icon="video" tone="blue" [title]="'consult.list.emptyUpcoming' | t" [message]="'consult.list.emptyUpcomingMsg' | t">
                <a class="btn btn-primary btn-sm" routerLink="/patient/doctors" [queryParams]="{ mode: 'video' }">
                  <me-icon name="search" />{{ 'consult.list.book' | t }}
                </a>
              </me-empty-state>
            } @else {
              <me-empty-state icon="history" [title]="'consult.list.emptyPast' | t" [message]="'consult.list.emptyPastMsg' | t" />
            }
          } @else {
            <ul class="list-plain rows">
              @for (r of rows; track r.a.id; let i = $index) {
                <li class="card row-card anim-fade-up" [style.--i]="i">
                  <div class="who">
                    @if (r.doctor) {
                      <me-doctor-portrait [seed]="r.doctor.portrait" [gender]="r.doctor.gender" [size]="56" [name]="r.doctor.name" />
                    }
                    <div class="who-text">
                      <h3>{{ r.doctor?.name }}</h3>
                      <p class="muted small">{{ r.spec | l10n }}</p>
                      @if (r.a.memberId) {
                        <p class="tiny for"><me-icon name="users" [size]="13" />{{ 'consult.list.forMember' | t: { name: r.a.patientName } }}</p>
                      }
                    </div>
                  </div>
                  <div class="when">
                    <span class="meta"><me-icon name="calendar" [size]="15" />{{ r.a.date | dateLabel: 'medium' }}</span>
                    <span class="meta"><me-icon name="clock" [size]="15" />{{ r.a.time | time12 }}</span>
                    <me-status-badge [status]="r.a.status" [live]="r.state === 'open'" />
                  </div>
                  <p class="reason small">{{ r.a.reason }}</p>
                  <div class="actions">
                    @if (tab() === 'upcoming') {
                      @switch (r.state) {
                        @case ('open') {
                          <a class="btn btn-primary btn-sm join" [routerLink]="['/consultation', r.a.id]">
                            <span class="status-dot live" aria-hidden="true"></span>{{ 'consult.join' | t }}
                          </a>
                        }
                        @case ('soon') {
                          <span class="opens tabular" [attr.aria-label]="'consult.list.opensAt' | t: { time: r.opensAt }">
                            <me-icon name="hourglass" [size]="15" />{{ 'consult.list.opensIn' | t: { t: cd(r.opensInMs) } }}
                          </span>
                        }
                        @default {
                          <span class="opens"><me-icon name="clock" [size]="15" />{{ 'consult.list.awaitingConfirm' | t }}</span>
                        }
                      }
                      <a class="btn btn-ghost btn-sm" [routerLink]="['/patient/appointments', r.a.id]">{{ 'consult.list.details' | t }}</a>
                    } @else {
                      @if (r.a.status === 'completed') {
                        <a class="btn btn-soft btn-sm" [routerLink]="['/consultation', r.a.id]"><me-icon name="clipboard-list" />{{ 'consult.list.summary' | t }}</a>
                        @if (r.a.prescriptionId) {
                          <span class="badge success"><me-icon name="pill" [size]="13" />{{ 'consult.list.prescription' | t }}</span>
                        }
                        @if (canReview(r.a)) {
                          <a class="btn btn-secondary btn-sm" routerLink="/patient/reviews" [queryParams]="{ write: r.a.id }">
                            <me-icon name="star" />{{ 'consult.list.rate' | t }}
                          </a>
                        }
                      } @else {
                        <a class="btn btn-ghost btn-sm" [routerLink]="['/patient/appointments', r.a.id]">{{ 'consult.list.details' | t }}</a>
                      }
                      @if (r.doctor?.status === 'active') {
                        <a class="btn btn-ghost btn-sm" [routerLink]="['/patient/book', r.a.doctorId]" [queryParams]="{ mode: 'video' }">
                          <me-icon name="repeat" />{{ 'consult.list.bookAgain' | t }}
                        </a>
                      }
                    }
                  </div>
                </li>
              }
            </ul>
          }
        </section>
      }
    </div>
  `,
  styles: `
    .notice {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem 0.75rem;
      margin-bottom: 1.25rem;
      p {
        margin: 0;
        flex: 1 1 18rem;
      }
    }
    .hero {
      display: grid;
      grid-template-columns: auto 1fr auto;
      align-items: center;
      gap: 1.25rem;
      padding: 1.5rem;
      margin-bottom: 1.5rem;
      border-radius: var(--radius-xl);
      background: var(--primary-gradient);
      color: #fff;
      box-shadow: var(--shadow-primary);
      h2 {
        color: #fff;
        font-size: 1.35rem;
        margin: 0.15rem 0;
      }
    }
    .hero-portrait {
      position: relative;
      border-radius: 50%;
      box-shadow: 0 0 0 4px rgba(255, 255, 255, 0.35);
    }
    .live-dot {
      position: absolute;
      right: 4px;
      bottom: 4px;
      width: 16px;
      height: 16px;
      border-radius: 50%;
      background: var(--success);
      border: 3px solid #fff;
      --pulse-color: rgba(255, 255, 255, 0.7);
      animation: me-pulse-ring 1.8s var(--ease-out) infinite;
    }
    .eyebrow.on-dark {
      color: rgba(255, 255, 255, 0.85);
    }
    .hero-meta {
      margin: 0;
      color: rgba(255, 255, 255, 0.9);
      font-size: 0.95rem;
    }
    .hero-action {
      display: grid;
      justify-items: end;
      gap: 0.35rem;
      text-align: end;
    }
    .cd-label {
      margin: 0;
      font-size: 0.85rem;
      color: rgba(255, 255, 255, 0.85);
    }
    .cd {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.9rem;
      font-weight: 750;
      line-height: 1.1;
    }
    .panel {
      padding-top: 1.25rem;
    }
    .rows {
      display: grid;
      gap: 0.85rem;
    }
    .row-card {
      display: grid;
      grid-template-columns: minmax(14rem, 1.3fr) auto 1fr;
      grid-template-areas: 'who when actions' 'who reason actions';
      align-items: center;
      gap: 0.5rem 1.25rem;
      transition:
        translate var(--dur-2) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out);
      &:hover {
        translate: 0 -2px;
        box-shadow: var(--shadow-md);
      }
    }
    .who {
      grid-area: who;
      display: flex;
      align-items: center;
      gap: 0.85rem;
      min-width: 0;
      h3 {
        font-size: 1.02rem;
        margin: 0;
      }
      p {
        margin: 0;
      }
    }
    .who-text {
      min-width: 0;
    }
    .for {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      color: var(--primary-strong);
      font-weight: 600;
    }
    .when {
      grid-area: when;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem 0.9rem;
    }
    .reason {
      grid-area: reason;
      margin: 0;
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .actions {
      grid-area: actions;
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      align-items: center;
      gap: 0.5rem;
    }
    .opens {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      padding: 0.35rem 0.75rem;
      border-radius: var(--radius-full);
      background: var(--surface-2);
      color: var(--text-2);
      font-size: 0.85rem;
      font-weight: 600;
    }
    .join .status-dot {
      background: #fff;
      --pulse-color: rgba(255, 255, 255, 0.6);
    }
    @media (max-width: 1023.98px) {
      .row-card {
        grid-template-columns: 1fr;
        grid-template-areas: 'who' 'when' 'reason' 'actions';
      }
      .actions {
        justify-content: flex-start;
      }
    }
    @media (max-width: 639.98px) {
      .hero {
        grid-template-columns: auto 1fr;
        padding: 1.25rem;
      }
      .hero-action {
        grid-column: 1 / -1;
        justify-items: start;
        text-align: start;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsultationsPage {
  private readonly appts = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly db = inject(DbService);
  private readonly i18n = inject(I18nService);
  /** With the server the calls are real; without it, simulated. */
  protected readonly live = inject(BackendService).isApi;
  /** With the server: read again as the page opens, as the doctor may have confirmed or moved one since. */
  private readonly refreshed = this.appts.loadMine().catch((err: unknown) => console.warn('[MediEase] Could not refresh the appointments', err));

  protected readonly joinEarly = POLICIES.videoJoinEarlyMinutes;
  protected readonly ready = this.db.ready;
  protected readonly tab = signal<string>('upcoming');
  private readonly now = tickingNow(1000);

  private readonly rows = computed<Row[]>(() => {
    const now = this.now();
    const lang = this.i18n.lang();
    return this.appts
      .mine()
      .filter((a) => a.mode === 'video')
      .map((a) => {
        const doctor = this.doctors.byId(a.doctorId);
        const w = joinWindow(a);
        const opens = new Date(w.opens);
        return {
          a,
          doctor,
          spec: this.doctors.specialization(doctor?.specializationId)?.name,
          state: joinState(a, now),
          opensInMs: w.opens - now,
          opensAt: formatTime12(`${String(opens.getHours()).padStart(2, '0')}:${String(opens.getMinutes()).padStart(2, '0')}`, lang),
        };
      });
  });

  protected readonly upcoming = computed(() =>
    this.rows()
      .filter((r) => (r.a.status === 'pending' || r.a.status === 'confirmed') && r.state !== 'over' && this.now() < joinWindow(r.a).closes)
      .sort((x, y) => joinWindow(x.a).start - joinWindow(y.a).start),
  );
  protected readonly past = computed(() => {
    const up = new Set(this.upcoming().map((r) => r.a.id));
    return this.rows().filter((r) => !up.has(r.a.id));
  });
  protected readonly next = computed(() => this.upcoming().find((r) => r.a.status === 'confirmed') ?? this.upcoming()[0] ?? null);

  protected readonly tabItems = computed<TabItem[]>(() => [
    { id: 'upcoming', label: this.i18n.t('consult.list.upcoming'), icon: 'calendar-clock', count: this.upcoming().length },
    { id: 'past', label: this.i18n.t('consult.list.past'), icon: 'history', count: this.past().length },
  ]);

  protected cd(ms: number): string {
    return countdownText(this.i18n, ms);
  }

  protected canReview(a: Appointment): boolean {
    return this.appts.canReview(a);
  }
}
