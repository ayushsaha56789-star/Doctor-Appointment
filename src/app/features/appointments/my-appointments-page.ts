import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import type { Appointment } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { DoctorService } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { PageHeader } from '@shared/ui/page-header';
import { SearchInput } from '@shared/ui/search-input';
import { StatusBadge } from '@shared/ui/status-badge';
import { TabItem, TabPanel, Tabs } from '@shared/ui/tabs';
import { AppointmentCard } from './appointment-card';
import { ApptActions } from './appt-actions';
import { ApptTab, relationKey } from './appt-utils';
import { CancelModal } from './cancel-modal';
import { RescheduleModal } from './reschedule-modal';
import './appointments.i18n';

type SortId = 'soonest' | 'latest' | 'doctor';
const TABS: ApptTab[] = ['upcoming', 'past', 'cancelled'];
const EMPTY_ICONS: Record<ApptTab, string> = { upcoming: 'calendar-plus', past: 'history', cancelled: 'calendar-x' };

@Component({
  selector: 'me-my-appointments-page',
  imports: [
    RouterLink,
    PageHeader,
    Tabs,
    TabPanel,
    SearchInput,
    EmptyState,
    Icon,
    Modal,
    StatusBadge,
    AppointmentCard,
    RescheduleModal,
    CancelModal,
    TPipe,
    L10nPipe,
    ...FORMAT_PIPES,
  ],
  template: `
    <div class="container">
      <me-page-header [title]="'appt.title' | t" [description]="'appt.subtitle' | t" icon="calendar-days">
        <a class="btn btn-outline" routerLink="/patient/payments"><me-icon name="receipt" [size]="18" />{{ 'appt.payments' | t }}</a>
        <a class="btn btn-primary" routerLink="/patient/doctors"><me-icon name="calendar-plus" [size]="18" />{{ 'nav.bookAppointment' | t }}</a>
      </me-page-header>

      <me-tabs #tabs [tabs]="tabItems()" [value]="tab()" (valueChange)="setTab($event)" [label]="'appt.tabsLabel' | t" />

      <div class="toolbar" animate.enter="anim-fade-up">
        <me-search-input class="search" [(value)]="query" [placeholder]="'appt.search' | t" [label]="'appt.search' | t" />
        <label class="field inline">
          <span class="sr-only">{{ 'appt.member' | t }}</span>
          <span class="input-wrap">
            <me-icon class="lead-icon" name="users" [size]="18" />
            <select class="select" [value]="member()" (change)="member.set($any($event.target).value)" [attr.aria-label]="'appt.member' | t">
              <option value="">{{ 'appt.allMembers' | t }}</option>
              @for (p of people(); track p.memberId ?? 'self') {
                <option [value]="p.memberId ?? 'self'">{{ p.name }} ({{ relKey(p.relation) | t }})</option>
              }
            </select>
          </span>
        </label>
        <label class="field inline">
          <span class="sr-only">{{ 'common.sortBy' | t }}</span>
          <span class="input-wrap">
            <me-icon class="lead-icon" name="sliders-horizontal" [size]="18" />
            <select class="select" [value]="sortValue()" (change)="sort.set($any($event.target).value)" [attr.aria-label]="'common.sortBy' | t">
              <option value="soonest">{{ 'appt.sort.soonest' | t }}</option>
              <option value="latest">{{ 'appt.sort.latest' | t }}</option>
              <option value="doctor">{{ 'appt.sort.doctor' | t }}</option>
            </select>
          </span>
        </label>
      </div>

      <section [meTabPanel]="tabs" class="panel">
        @if (list().length) {
          <p class="meta count" aria-live="polite">
            {{ list().length === 1 ? ('appt.countOne' | t) : ('appt.count' | t: { n: list().length }) }}
          </p>
          <ul class="list list-plain" [attr.aria-label]="'appt.listLabel' | t: { tab: ('appt.tab.' + tab() | t) }">
            @for (a of list(); track a.id; let i = $index) {
              <li animate.enter="anim-fade-up" [style.--i]="i < 12 ? i : 12">
                <me-appt-card
                  [appt]="a"
                  (reschedule)="openReschedule($event)"
                  (cancel)="openCancel($event)"
                  (quickView)="openQuick($event)"
                  (calendar)="actions.addToCalendar($event)"
                />
              </li>
            }
          </ul>
        } @else if (filtered()) {
          <me-empty-state icon="search-x" [title]="'appt.empty.filtered' | t" [message]="'empty.noResultsHint' | t" compact>
            <button type="button" class="btn btn-soft" (click)="clearFilters()"><me-icon name="rotate-ccw" [size]="16" />{{ 'common.reset' | t }}</button>
          </me-empty-state>
        } @else {
          <me-empty-state [icon]="emptyIcon()" [title]="'appt.empty.' + tab() + '.title' | t" [message]="'appt.empty.' + tab() + '.msg' | t">
            <a class="btn btn-primary" routerLink="/patient/doctors"><me-icon name="search" [size]="16" />{{ 'appt.findDoctor' | t }}</a>
          </me-empty-state>
        }
      </section>
    </div>

    <me-reschedule-modal [(open)]="rescheduleOpen" [appointment]="target()" />
    <me-cancel-modal [(open)]="cancelOpen" [appointment]="target()" (done)="tab.set('cancelled')" />

    <me-modal [(open)]="quickOpen" variant="drawer" [title]="'appt.quickView' | t" [subtitle]="quick()?.code ?? ''" icon="calendar-check">
      @if (quick(); as a) {
        @let d = doctors.byId(a.doctorId);
        <div class="stack qv">
          <div class="row-between">
            <strong class="qv-doc">{{ d?.name }}</strong>
            <me-status-badge [status]="a.status" />
          </div>
          <p class="meta">{{ doctors.specialization(d?.specializationId)?.specialist | l10n }}</p>
          <dl class="qv-dl">
            <div>
              <dt><me-icon name="clock" [size]="15" />{{ 'appt.detail.when' | t }}</dt>
              <dd>{{ a.date | dateLabel: 'full' }} · {{ a.time | time12 }} ({{ a.durationMin | duration }})</dd>
            </div>
            <div>
              <dt><me-icon [name]="a.mode === 'video' ? 'video' : 'map-pin'" [size]="15" />{{ 'appt.detail.where' | t }}</dt>
              <dd>{{ actions.location(a) }}</dd>
            </div>
            <div>
              <dt><me-icon name="user-round" [size]="15" />{{ 'appt.detail.patient' | t }}</dt>
              <dd>{{ a.patientName }}</dd>
            </div>
            <div>
              <dt><me-icon name="clipboard-list" [size]="15" />{{ 'appt.detail.reason' | t }}</dt>
              <dd>{{ a.reason }}</dd>
            </div>
            @if (a.symptoms.length) {
              <div>
                <dt><me-icon name="thermometer" [size]="15" />{{ 'appt.detail.symptoms' | t }}</dt>
                <dd class="chips">
                  @for (s of a.symptoms; track s) {
                    <span class="chip">{{ s }}</span>
                  }
                </dd>
              </div>
            }
            <div>
              <dt><me-icon name="indian-rupee" [size]="15" />{{ 'appt.detail.payment' | t }}</dt>
              <dd>{{ a.total | inr }} · <me-status-badge [status]="a.paymentStatus" /></dd>
            </div>
          </dl>
          <p class="sim-tag">{{ 'pay.simulated' | t }}</p>
        </div>
      }
      <div modal-footer>
        <button type="button" class="btn btn-ghost" (click)="quickOpen.set(false)">{{ 'common.close' | t }}</button>
        @if (quick(); as a) {
          <a class="btn btn-primary" [routerLink]="['/patient/appointments', a.id]" (click)="quickOpen.set(false)">
            {{ 'appt.openDetails' | t }}<me-icon name="arrow-right" [size]="16" />
          </a>
        }
      </div>
    </me-modal>
  `,
  styles: `
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin: 1.25rem 0 1rem;
      align-items: center;
    }
    .search {
      flex: 1 1 260px;
    }
    .field.inline {
      flex: 0 1 220px;
      margin: 0;
    }
    .input-wrap > .select {
      padding-left: 2.6rem;
    }
    p.meta {
      display: flex;
    }
    .panel {
      outline: none;
    }
    .count {
      margin: 0 0 0.75rem;
    }
    .list {
      display: grid;
      gap: 0.85rem;
    }
    .qv {
      --gap: 0.75rem;
    }
    .qv-doc {
      font-size: 1.1rem;
    }
    .qv .meta {
      margin: -0.5rem 0 0;
    }
    .qv-dl {
      display: grid;
      gap: 0.9rem;
      margin: 0.5rem 0 0;
    }
    .qv-dl dt {
      display: flex;
      gap: 0.4rem;
      align-items: center;
      font-size: 0.8rem;
      color: var(--text-muted);
    }
    .qv-dl dd {
      margin: 0.2rem 0 0;
      font-weight: 500;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    @media (max-width: 640px) {
      .field.inline {
        flex: 1 1 45%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyAppointmentsPage {
  private readonly appointments = inject(AppointmentService);

  /** With the server: read again as the page opens, as the other side may have answered or moved one since. */
  private readonly refreshed = this.appointments.loadMine().catch((err: unknown) => console.warn('[MediEase] Could not refresh the appointments', err));
  protected readonly doctors = inject(DoctorService);
  private readonly patients = inject(PatientService);
  private readonly i18n = inject(I18nService);
  protected readonly actions = inject(ApptActions);

  protected readonly tab = signal<ApptTab>(initialTab(inject(ActivatedRoute).snapshot.queryParamMap.get('tab')));
  protected readonly query = signal('');
  protected readonly member = signal('');
  protected readonly sort = signal<SortId | null>(null);

  protected readonly rescheduleOpen = signal(false);
  protected readonly cancelOpen = signal(false);
  protected readonly quickOpen = signal(false);
  private readonly targetId = signal<string | null>(null);
  private readonly quickId = signal<string | null>(null);
  /** Read live so the modals see the latest version after a change. */
  protected readonly target = computed(() => this.appointments.byId(this.targetId()));
  protected readonly quick = computed(() => this.appointments.byId(this.quickId()));

  protected readonly people = this.patients.people;

  private readonly groups = computed(() => {
    const out: Record<ApptTab, Appointment[]> = { upcoming: [], past: [], cancelled: [] };
    for (const a of this.appointments.mine()) {
      if (a.status === 'cancelled' || a.status === 'rejected') out.cancelled.push(a);
      else if (this.appointments.isUpcoming(a)) out.upcoming.push(a);
      else out.past.push(a);
    }
    return out;
  });

  protected readonly tabItems = computed<TabItem[]>(() => {
    const g = this.groups();
    return TABS.map((id) => ({
      id,
      label: this.i18n.t(`appt.tab.${id}`),
      icon: EMPTY_ICONS[id],
      count: g[id].length,
    }));
  });

  protected readonly sortValue = computed<SortId>(() => this.sort() ?? (this.tab() === 'upcoming' ? 'soonest' : 'latest'));
  protected readonly filtered = computed(() => !!this.query().trim() || !!this.member());
  protected readonly emptyIcon = computed(() => EMPTY_ICONS[this.tab()]);

  protected readonly list = computed(() => {
    const q = this.query().trim().toLowerCase();
    const member = this.member();
    const sort = this.sortValue();
    const items = this.groups()[this.tab()].filter((a) => {
      if (member === 'self' && a.memberId) return false;
      if (member && member !== 'self' && a.memberId !== member) return false;
      if (!q) return true;
      const d = this.doctors.byId(a.doctorId);
      const spec = this.doctors.specialization(d?.specializationId);
      const hay = [d?.name, a.reason, a.code, a.patientName, spec?.name.en, spec?.name.hi, spec?.specialist.en, spec?.specialist.hi].join(' ').toLowerCase();
      return hay.includes(q);
    });
    const key = (a: Appointment) => `${a.date} ${a.time}`;
    if (sort === 'doctor') {
      const name = (a: Appointment) => this.doctors.byId(a.doctorId)?.name.replace(/^Dr\.?\s*/, '') ?? '';
      return [...items].sort((x, y) => name(x).localeCompare(name(y)) || key(x).localeCompare(key(y)));
    }
    return [...items].sort((x, y) => (sort === 'soonest' ? key(x).localeCompare(key(y)) : key(y).localeCompare(key(x))));
  });

  protected setTab(id: string | null): void {
    this.tab.set(initialTab(id));
  }

  protected relKey(relation: string): string {
    return relationKey(relation);
  }

  protected clearFilters(): void {
    this.query.set('');
    this.member.set('');
  }

  protected openReschedule(a: Appointment): void {
    this.targetId.set(a.id);
    this.rescheduleOpen.set(true);
  }

  protected openCancel(a: Appointment): void {
    this.targetId.set(a.id);
    this.cancelOpen.set(true);
  }

  protected openQuick(a: Appointment): void {
    this.quickId.set(a.id);
    this.quickOpen.set(true);
  }
}

function initialTab(value: string | null): ApptTab {
  return TABS.includes(value as ApptTab) ? (value as ApptTab) : 'upcoming';
}
