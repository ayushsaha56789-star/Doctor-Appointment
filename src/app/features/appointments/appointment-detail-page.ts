import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import type { AppointmentEvent, ISODate } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { DoctorService } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { RecordService } from '@services/record.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Crumb, PageHeader } from '@shared/ui/page-header';
import { Rating } from '@shared/ui/rating';
import { Skeleton } from '@shared/ui/skeleton';
import { StatusBadge } from '@shared/ui/status-badge';
import { ageFrom, combine, daysBetween } from '@shared/utils/dates';
import { timeOf } from '@shared/utils/format';
import { ApptActions } from './appt-actions';
import { countdownParts, relationKey } from './appt-utils';
import { CancelModal } from './cancel-modal';
import { ReceiptModal } from './receipt-modal';
import { RescheduleModal } from './reschedule-modal';
import '@features/booking/booking.i18n';
import './appointments.i18n';

const EVENT_ICONS: Record<AppointmentEvent['type'], string> = {
  booked: 'calendar-plus',
  confirmed: 'circle-check',
  rescheduled: 'calendar-clock',
  cancelled: 'calendar-x',
  rejected: 'ban',
  completed: 'badge-check',
  'no-show': 'user-x',
  payment: 'credit-card',
  refund: 'rotate-ccw',
  reminder: 'bell-ring',
  prescription: 'pill',
};

@Component({
  selector: 'me-appointment-detail-page',
  imports: [
    RouterLink,
    PageHeader,
    StatusBadge,
    EmptyState,
    Icon,
    Avatar,
    DoctorPortrait,
    Rating,
    Skeleton,
    RescheduleModal,
    CancelModal,
    ReceiptModal,
    TPipe,
    L10nPipe,
    ...FORMAT_PIPES,
  ],
  templateUrl: './appointment-detail-page.html',
  styleUrl: './appointment-detail-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppointmentDetailPage {
  private readonly appointments = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly patients = inject(PatientService);
  private readonly recordsService = inject(RecordService);
  private readonly i18n = inject(I18nService);
  protected readonly actions = inject(ApptActions);

  /** Route param. */
  readonly id = input<string>('');
  /** Query param: `?action=reschedule` or `?action=cancel` opens that dialog once the appointment loads. */
  readonly action = input<string | undefined>();

  protected readonly responseHours = POLICIES.requestResponseHours;
  protected readonly joinEarly = POLICIES.videoJoinEarlyMinutes;
  protected readonly maxReschedules = POLICIES.maxReschedules;

  protected readonly rescheduleOpen = signal(false);
  protected readonly cancelOpen = signal(false);
  protected readonly receiptOpen = signal(false);

  /** Only the signed-in patient's own appointments are shown. */
  protected readonly appt = computed(() => this.appointments.mine().find((a) => a.id === this.id()));
  /** With the server: the appointment is read again as the page opens, as it may have changed. */
  private readonly readId = signal<string | null>(null);
  private readonly oneLoad = effect(() => {
    const id = this.id();
    if (!id) return;
    untracked(() =>
      void this.appointments
        .loadOne(id)
        .catch((err: unknown) => console.warn('[MediEase] Could not refresh the appointment', err))
        .finally(() => this.readId.set(id)),
    );
  });
  /** True while an appointment not yet in the cache is being looked for. */
  protected readonly looking = computed(() => !this.appt() && this.readId() !== this.id());
  protected readonly doctor = computed(() => this.doctors.byId(this.appt()?.doctorId));
  protected readonly spec = computed(() => this.doctors.specialization(this.doctor()?.specializationId));
  protected readonly hospital = computed(() => this.doctors.hospital(this.appt()?.hospitalId));
  protected readonly payment = computed(() => this.appointments.payment(this.appt()?.paymentId));
  protected readonly rx = computed(() => {
    const a = this.appt();
    if (!a) return undefined;
    return this.appointments.prescription(a.prescriptionId) ?? this.appointments.prescriptions().find((p) => p.appointmentId === a.id);
  });
  protected readonly records = computed(() =>
    (this.appt()?.sharedRecordIds ?? []).map((id) => this.recordsService.byId(id)).filter((r) => !!r),
  );
  protected readonly person = computed(() => {
    const a = this.appt();
    if (!a) return undefined;
    return this.patients.people().find((p) => (p.memberId ?? null) === (a.memberId ?? null));
  });
  protected readonly relKey = computed(() => relationKey(this.person()?.relation ?? (this.appt()?.memberId ? 'other' : 'self')));
  protected readonly timeline = computed(() => [...(this.appt()?.history ?? [])].sort((x, y) => x.at.localeCompare(y.at)));
  protected readonly crumbs = computed<Crumb[]>(() => [
    { label: this.i18n.t('appt.title'), link: '/patient/appointments' },
    { label: this.appt()?.code ?? '' },
  ]);
  protected readonly originalCode = computed(() => this.appointments.byId(this.appt()?.followUpOf)?.code ?? '');

  protected readonly upcoming = computed(() => {
    const a = this.appt();
    return !!a && this.appointments.isUpcoming(a);
  });
  protected readonly canJoin = computed(() => {
    const a = this.appt();
    return !!a && this.appointments.canJoin(a);
  });
  protected readonly canReview = computed(() => {
    const a = this.appt();
    return !!a && this.appointments.canReview(a);
  });
  protected readonly canCancel = computed(() => {
    const a = this.appt();
    return !!a && this.appointments.canCancel(a);
  });
  protected readonly canReschedule = computed(() => {
    const a = this.appt();
    return !!a && this.appointments.canReschedule(a);
  });
  protected readonly rescheduleBlock = computed(() => {
    const a = this.appt();
    const b = a ? this.appointments.rescheduleBlock(a) : null;
    return b ? this.i18n.l(b) : null;
  });
  protected readonly reschedulesLeft = computed(() => Math.max(0, POLICIES.maxReschedules - (this.appt()?.rescheduleCount ?? 0)));
  protected readonly live = computed(() => {
    const a = this.appt();
    if (!a || a.status !== 'confirmed') return false;
    const m = this.appointments.minutesUntil(a);
    return m <= 0 && m > -a.durationMin;
  });
  protected readonly endTime = computed(() => {
    const a = this.appt();
    return a ? timeOf(new Date(combine(a.date, a.time).getTime() + a.durationMin * 60_000)) : '00:00';
  });
  protected readonly startsIn = computed(() => {
    const a = this.appt();
    if (!a || !this.upcoming()) return null;
    const m = this.appointments.minutesUntil(a);
    if (m <= 0) return this.i18n.t('appt.inProgress');
    const c = countdownParts(m);
    return this.i18n.t('appt.startsIn', { time: this.i18n.t(c.key, c.params) });
  });
  protected readonly joinIn = computed(() => {
    const a = this.appt();
    if (!a || a.mode !== 'video' || a.status !== 'confirmed' || this.canJoin() || !this.upcoming()) return null;
    const m = this.appointments.minutesUntil(a) - POLICIES.videoJoinEarlyMinutes;
    if (m <= 0) return null;
    const c = countdownParts(m);
    return this.i18n.t('appt.joinsIn', { time: this.i18n.t(c.key, c.params) });
  });

  /** A follow-up the doctor suggested, if it hasn't been booked yet. */
  protected readonly followUpDate = computed<ISODate | null>(() => {
    const a = this.appt();
    if (!a || a.status !== 'completed') return null;
    const date = a.followUpDate ?? this.rx()?.followUpDate;
    if (!date) return null;
    const booked = this.appointments.mine().some((x) => x.followUpOf === a.id && x.status !== 'cancelled' && x.status !== 'rejected');
    return booked ? null : date;
  });
  protected readonly followUpParams = computed(() => {
    const a = this.appt();
    const date = this.followUpDate();
    if (!a) return {};
    const { min, max } = this.appointments.bookingWindow();
    const params: Record<string, string> = { followUpOf: a.id, mode: a.mode };
    if (a.memberId) params['memberId'] = a.memberId;
    if (date && daysBetween(min, date) >= 0 && daysBetween(date, max) >= 0) params['date'] = date;
    return params;
  });
  protected readonly bookAgainParams = computed(() => {
    const a = this.appt();
    if (!a) return {};
    return { mode: a.mode, ...(a.memberId ? { memberId: a.memberId } : {}) };
  });

  constructor() {
    const router = inject(Router);
    const route = inject(ActivatedRoute);
    effect(() => {
      const action = this.action();
      if (!action || !this.appt()) return;
      untracked(() => {
        if (action === 'reschedule' && this.canReschedule()) this.rescheduleOpen.set(true);
        else if (action === 'cancel' && this.canCancel()) this.cancelOpen.set(true);
        // Drop the param so a reload or Back doesn't reopen the dialog.
        void router.navigate([], { relativeTo: route, queryParams: { action: null }, queryParamsHandling: 'merge', replaceUrl: true });
      });
    });
  }

  protected evIcon(type: AppointmentEvent['type']): string {
    return EVENT_ICONS[type] ?? 'circle-dot';
  }

  protected age(dob: ISODate): number {
    return ageFrom(dob);
  }
}
