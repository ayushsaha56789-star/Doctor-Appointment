import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClockService } from '@core/clock.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import { DoctorCard } from '@features/doctors/doctor-card';
import type { Appointment, Doctor, NotificationType, ReminderType, Tone } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { DbService, isApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { NotificationService } from '@services/notification.service';
import { PatientService } from '@services/patient.service';
import { Dose, ReminderService } from '@services/reminder.service';
import { SupportService } from '@services/support.service';
import { CountUp } from '@shared/directives/count-up';
import { Reveal } from '@shared/directives/reveal';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { Skeleton } from '@shared/ui/skeleton';
import { StatusBadge } from '@shared/ui/status-badge';
import { daysBetween } from '@shared/utils/dates';
import { formatTime12 } from '@shared/utils/format';
import './patient-home.i18n';
import { bmiBand, bmiOf } from './profile-validators';

const REMINDER_ICONS: Record<ReminderType, string> = {
  checkup: 'stethoscope',
  test: 'test-tube',
  vaccination: 'syringe',
  'follow-up': 'calendar-clock',
  appointment: 'calendar-check',
  custom: 'bell',
};

const NOTIFICATION_ICONS: Record<NotificationType, string> = {
  appointment: 'calendar-check',
  request: 'calendar-clock',
  reminder: 'bell-ring',
  medicine: 'pill',
  payment: 'wallet',
  prescription: 'file-text',
  record: 'folder',
  review: 'star',
  account: 'user',
  system: 'info',
};

interface Tile {
  key: string;
  icon: string;
  tone: Tone;
  link: string[];
  value?: number;
  hint?: string;
}

interface ApptView {
  a: Appointment;
  doctor?: Doctor;
  specialist: string;
  place: string;
  member: string | null;
}

/** /patient/dashboard: the patient's home, with live data from every service. */
@Component({
  selector: 'me-patient-dashboard-page',
  imports: [
    RouterLink,
    TPipe,
    L10nPipe,
    ...FORMAT_PIPES,
    CountUp,
    Reveal,
    DoctorCard,
    DoctorPortrait,
    EmptyState,
    Icon,
    PageHeader,
    Skeleton,
    StatusBadge,
  ],
  templateUrl: './dashboard-page.html',
  styleUrl: './dashboard-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PatientDashboardPage {
  private readonly db = inject(DbService);
  private readonly clock = inject(ClockService);
  protected readonly i18n = inject(I18nService);
  private readonly appts = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly patients = inject(PatientService);
  private readonly reminders = inject(ReminderService);
  private readonly notifications = inject(NotificationService);
  private readonly support = inject(SupportService);
  private readonly toast = inject(ToastService);

  protected readonly policies = POLICIES;
  protected readonly ready = this.db.ready;
  protected readonly me = this.patients.me;
  protected readonly today = this.clock.today;

  // ── Greeting ───────────────────────────────────────────────
  private readonly hour = computed(() => new Date(this.clock.now()).getHours());
  private readonly period = computed(() => {
    const h = this.hour();
    return h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : h >= 17 && h < 22 ? 'evening' : 'night';
  });
  protected readonly greeting = computed(() =>
    this.i18n.t(`pdash.greet.${this.period()}`, { name: (this.me()?.name ?? '').split(' ')[0] }),
  );
  protected readonly greetIcon = computed(
    () => ({ morning: 'sunrise', afternoon: 'sun', evening: 'sunset', night: 'moon-star' })[this.period()],
  );

  // ── Appointments ───────────────────────────────────────────
  protected readonly upcoming = computed(() => this.appts.myUpcoming().map((a) => this.view(a)));
  protected readonly next = computed(() => this.upcoming()[0] ?? null);
  protected readonly laterOnes = computed(() => this.upcoming().slice(1, 5));
  protected readonly nextState = computed(() => {
    const n = this.next();
    if (!n) return null;
    const mins = Math.max(0, this.appts.minutesUntil(n.a));
    return {
      started: this.appts.minutesUntil(n.a) <= 0,
      d: Math.floor(mins / 1440),
      h: Math.floor((mins % 1440) / 60),
      m: mins % 60,
      canJoin: this.appts.canJoin(n.a),
      canReschedule: this.appts.canReschedule(n.a),
    };
  });

  /** Most recent doctor seen, for "Book again". */
  protected readonly lastDoctor = computed(() => {
    const last = this.appts.mine().find((a) => a.status === 'completed');
    return last ? (this.doctors.byId(last.doctorId) ?? null) : null;
  });
  protected readonly bookLink = computed(() => {
    const d = this.lastDoctor();
    return d ? ['/patient/book', d.id] : ['/patient/doctors'];
  });

  protected readonly quickActions = computed<Tile[]>(() => {
    const t = (k: string, p?: Record<string, string | number>) => this.i18n.t(k, p);
    const last = this.lastDoctor();
    return [
      { key: 'find', icon: 'search', tone: 'teal', link: ['/patient/doctors'], hint: t('pdash.qa.findHint') },
      {
        key: 'book',
        icon: 'calendar-plus',
        tone: 'blue',
        link: this.bookLink(),
        hint: last ? t('pdash.qa.bookAgain', { name: last.name }) : t('pdash.qa.bookHint'),
      },
      { key: 'records', icon: 'folder', tone: 'purple', link: ['/patient/records'], hint: t('pdash.qa.recordsHint') },
      { key: 'reminders', icon: 'alarm-clock', tone: 'amber', link: ['/patient/reminders'], hint: t('pdash.qa.remindersHint') },
      { key: 'family', icon: 'users', tone: 'pink', link: ['/patient/family'], hint: t('pdash.qa.familyHint') },
      { key: 'help', icon: 'life-buoy', tone: 'green', link: ['/patient/help'], hint: t('pdash.qa.helpHint') },
    ];
  });

  protected readonly stats = computed<Tile[]>(() => [
    { key: 'upcoming', icon: 'calendar-days', tone: 'teal', link: ['/patient/appointments'], value: this.upcoming().length },
    { key: 'doses', icon: 'pill', tone: 'purple', link: ['/patient/reminders'], value: this.dosesLeft() },
    { key: 'unread', icon: 'bell', tone: 'amber', link: ['/patient/notifications'], value: this.unreadCount() },
    { key: 'family', icon: 'users', tone: 'blue', link: ['/patient/family'], value: this.familyCount() },
  ]);

  // ── Medicines ──────────────────────────────────────────────
  protected readonly doses = computed(() => this.reminders.todayDoses());
  protected readonly dosesTaken = computed(() => this.doses().filter((d) => d.status === 'taken').length);
  protected readonly dosesLeft = computed(() => this.doses().filter((d) => d.status === 'due' || d.status === 'upcoming').length);
  protected readonly dosePct = computed(() => {
    const total = this.doses().length;
    return total ? Math.round((this.dosesTaken() / total) * 100) : 0;
  });

  // ── Reminders, prescriptions, notifications ────────────────
  protected readonly nextReminders = computed(() => this.reminders.upcoming().slice(0, 3));
  protected readonly overdueCount = computed(() => this.reminders.overdue().length);
  protected readonly prescriptions = computed(() => {
    const id = this.me()?.id;
    if (!id) return [];
    return this.appts
      .prescriptions()
      .filter((p) => p.patientId === id)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 3)
      .map((rx) => ({ rx, doctor: this.doctors.byId(rx.doctorId) }));
  });
  protected readonly unread = computed(() => this.notifications.mine().filter((n) => !n.read).slice(0, 4));
  protected readonly unreadCount = this.notifications.unreadCount;
  protected readonly familyCount = computed(() => this.patients.family().length);

  // ── Health summary ─────────────────────────────────────────
  protected readonly bmi = computed(() => bmiOf(this.me()?.heightCm, this.me()?.weightKg));
  protected readonly bmiBand = computed(() => {
    const b = this.bmi();
    return b === null ? null : bmiBand(b);
  });
  protected readonly adherence = computed(() => {
    this.doses(); // re-run when a dose is logged
    return this.reminders.adherence(7);
  });
  /** Circumference of the r=26 adherence ring. */
  protected readonly ring = 2 * Math.PI * 26;

  // ── Recommended doctors ────────────────────────────────────
  protected readonly recommended = computed(() => {
    const seen = this.appts.mine().filter((a) => a.status === 'completed');
    const seenDoctorIds = new Set(seen.map((a) => a.doctorId));
    const specs = [...new Set(seen.map((a) => this.doctors.byId(a.doctorId)?.specializationId).filter((s): s is string => !!s))];
    const byRating = (a: Doctor, b: Doctor) => b.rating - a.rating || b.reviewCount - a.reviewCount;
    const pools = specs.map((s) =>
      this.doctors
        .doctors()
        .filter((d) => d.specializationId === s && !seenDoctorIds.has(d.id))
        .sort(byRating),
    );
    const picks: Doctor[] = [];
    for (let round = 0; picks.length < 3 && pools.some((p) => p.length > round); round++) {
      for (const pool of pools) if (pool[round] && picks.length < 3) picks.push(pool[round]);
    }
    const fromHistory = picks.length > 0;
    for (const d of this.doctors.featured()) {
      if (picks.length >= 3) break;
      if (!picks.some((p) => p.id === d.id)) picks.push(d);
    }
    return { doctors: picks, fromHistory };
  });

  // ── Tip of the day ─────────────────────────────────────────
  private readonly tipOffset = signal(0);
  protected readonly tip = computed(() => {
    const tips = this.support.tips;
    if (!tips.length) return null;
    const day = daysBetween('2026-01-01', this.today());
    return tips[(((day + this.tipOffset()) % tips.length) + tips.length) % tips.length];
  });

  protected nextTip(): void {
    this.tipOffset.update((n) => n + 1);
  }

  // ── Actions ────────────────────────────────────────────────
  protected take(d: Dose): void {
    void this.reminders.logDose(d.schedule.id, d.date, d.time, 'taken').catch((err) => this.doseFailed(err));
    this.toast.show({
      kind: 'success',
      title: this.i18n.t('pdash.doses.taken', { name: d.schedule.medicine }),
      duration: 6000,
      action: { label: this.i18n.t('common.undo'), run: () => this.undo(d, false) },
    });
  }

  protected undo(d: Dose, notify = true): void {
    void this.reminders.undoDose(d.schedule.id, d.date, d.time).catch((err) => this.doseFailed(err));
    if (notify) this.toast.info(this.i18n.t('pdash.doses.undone'));
  }

  /** A dose mark the server refused (it has been taken back). */
  private doseFailed(err: unknown): void {
    this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
  }

  protected openNotification(id: string): void {
    this.notifications.markRead(id);
  }

  protected markAllRead(): void {
    this.notifications.markAllRead();
  }

  // ── Template helpers ───────────────────────────────────────
  protected memberName(id: string | undefined): string | null {
    return id ? (this.patients.member(id)?.name ?? null) : null;
  }

  protected doseTime(time: string): string {
    return formatTime12(time, this.i18n.lang());
  }

  /** Short month and day number for the calendar chip. */
  protected chip(iso: string): { mon: string; day: number } {
    const [y, m, d] = iso.split('-').map(Number);
    const mon = new Intl.DateTimeFormat(this.i18n.lang() === 'hi' ? 'hi-IN' : 'en-IN', { month: 'short' }).format(
      new Date(y, m - 1, d),
    );
    return { mon, day: d };
  }

  protected reminderIcon(type: ReminderType): string {
    return REMINDER_ICONS[type] ?? 'bell';
  }

  protected notificationIcon(type: NotificationType): string {
    return NOTIFICATION_ICONS[type] ?? 'bell';
  }

  private view(a: Appointment): ApptView {
    const doctor = this.doctors.byId(a.doctorId);
    const spec = doctor ? this.doctors.specialization(doctor.specializationId) : undefined;
    const hospital = this.doctors.hospital(a.hospitalId);
    return {
      a,
      doctor,
      specialist: spec ? this.i18n.l(spec.specialist) : '',
      place: hospital ? `${hospital.name}, ${hospital.area}` : '',
      member: this.memberName(a.memberId),
    };
  }
}
