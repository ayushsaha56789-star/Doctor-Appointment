import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import type { Appointment, ISODate, TimeHM } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { ApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Calendar } from '@shared/ui/calendar';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { SlotPicker } from '@shared/ui/slot-picker';
import { whenText } from './appt-utils';
import '@features/booking/booking.i18n';
import './appointments.i18n';

/** Pick a new date and time for an appointment; shows the policy and why it might be blocked. */
@Component({
  selector: 'me-reschedule-modal',
  imports: [Modal, Calendar, SlotPicker, Icon, TPipe, ...FORMAT_PIPES],
  template: `
    <me-modal [(open)]="open" [title]="'appt.rs.title' | t" icon="calendar-clock" size="lg" (closed)="reset()">
      @if (appointment(); as a) {
        <div class="stack rs">
          <div class="current">
            <span class="icon-tile sm"><me-icon name="history" [size]="16" /></span>
            <div>
              <div class="meta">{{ 'appt.rs.current' | t }}</div>
              <strong>{{ a.date | dateLabel: 'full' }} · {{ a.time | time12 }}</strong>
            </div>
            @if (picked(); as p) {
              <me-icon class="arrow" name="arrow-right" [size]="18" />
              <div animate.enter="anim-pop">
                <div class="meta">{{ 'appt.rs.newTime' | t }}</div>
                <strong class="new">{{ p.date | dateLabel: 'full' }} · {{ p.time | time12 }}</strong>
              </div>
            }
          </div>

          @if (block(); as b) {
            <div class="alert warning" role="status" animate.enter="anim-fade-up">
              <me-icon name="ban" />
              <div>
                <strong>{{ 'appt.rs.blocked' | t }}</strong>
                <p>{{ b }}</p>
                <p class="meta">{{ 'appt.rs.blockedHint' | t }}</p>
              </div>
            </div>
          } @else {
            <p class="meta rule">
              <me-icon name="info" [size]="15" />
              {{ 'appt.rs.rule' | t: { max: maxReschedules, h: cutoffHours } }}
              · {{ 'appt.detail.rescheduleLeft' | t: { n: left(), max: maxReschedules } }}
            </p>
            @if (timesFailed()) {
              <div class="alert danger" role="alert" animate.enter="anim-fade-in">
                <me-icon name="wifi-off" [size]="18" />
                <span>{{ 'common.timesFailed' | t }}</span>
                <button type="button" class="btn btn-ghost btn-sm alert-action" (click)="retryTimes()">
                  <me-icon name="refresh-cw" [size]="15" />{{ 'common.retry' | t }}
                </button>
              </div>
            }
            <div class="pick">
              <div>
                <h3 class="h-sub">{{ 'appt.rs.pickDate' | t }}</h3>
                <me-calendar
                  [(value)]="date"
                  [min]="window.min"
                  [max]="window.max"
                  [availability]="availability()"
                  [loading]="daysLoading()"
                />
              </div>
              <div>
                <h3 class="h-sub">{{ 'appt.rs.pickTime' | t }}</h3>
                @if (date() && !slotsFailed()) {
                  <me-slot-picker [slots]="slots()" [(value)]="time" [label]="'appt.rs.pickTime' | t" [loading]="slotsLoading()">
                    <p slot-empty class="meta">{{ 'booking.time.empty' | t }}</p>
                  </me-slot-picker>
                } @else {
                  <p class="meta empty-pick">
                    <me-icon name="calendar-search" [size]="18" />
                    {{ 'appt.rs.pickDateFirst' | t }}
                  </p>
                }
              </div>
            </div>
          }
        </div>
      }
      <div modal-footer>
        <button type="button" class="btn btn-ghost" (click)="open.set(false)">{{ 'common.cancel' | t }}</button>
        @if (!block()) {
          <button type="button" class="btn btn-primary" [disabled]="!picked() || busy()" (click)="submit()">
            @if (busy()) {
              <span class="spinner" aria-hidden="true"></span>
            } @else {
              <me-icon name="calendar-check" [size]="18" />
            }
            {{ 'appt.rs.confirm' | t }}
          </button>
        }
      </div>
    </me-modal>
  `,
  styles: `
    .rs {
      --gap: 1rem;
    }
    .current {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-wrap: wrap;
      padding: 0.75rem 1rem;
      border-radius: var(--radius);
      background: var(--surface-2);
    }
    .current .meta {
      display: flex;
    }
    .current .new {
      color: var(--primary-strong);
    }
    .current .arrow {
      color: var(--text-muted);
    }
    .rule {
      display: flex;
      gap: 0.4rem;
      align-items: flex-start;
      margin: 0;
    }
    .pick {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 1.25rem;
      align-items: start;
    }
    .h-sub {
      font-size: 0.95rem;
      margin: 0 0 0.5rem;
    }
    .empty-pick {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      padding: 1.5rem 1rem;
      border: 1px dashed var(--border-strong);
      border-radius: var(--radius);
      justify-content: center;
      text-align: center;
    }
    .alert p {
      margin: 0.25rem 0 0;
    }
    @media (max-width: 720px) {
      .pick {
        grid-template-columns: 1fr;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RescheduleModal {
  private readonly appointments = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);

  readonly open = model(false);
  readonly appointment = input<Appointment | null | undefined>(null);
  readonly done = output<Appointment>();

  protected readonly maxReschedules = POLICIES.maxReschedules;
  protected readonly cutoffHours = POLICIES.rescheduleCutoffHours;
  protected readonly window = this.appointments.bookingWindow();

  protected readonly date = signal<ISODate | null>(null);
  protected readonly time = signal<TimeHM | null>(null);
  protected readonly busy = signal(false);
  /** Bumped after a slot-taken error so the times re-read. */
  private readonly refresh = signal(0);

  protected readonly block = computed(() => {
    const a = this.appointment();
    if (!a) return null;
    const b = this.appointments.rescheduleBlock(a);
    return b ? this.i18n.l(b) : null;
  });
  protected readonly left = computed(() => Math.max(0, POLICIES.maxReschedules - (this.appointment()?.rescheduleCount ?? 0)));
  protected readonly availability = computed(() => {
    const a = this.appointment();
    this.refresh();
    return a ? this.doctors.availability(a.doctorId, this.window.min, POLICIES.bookingWindowDays) : [];
  });
  protected readonly slots = computed(() => {
    const a = this.appointment();
    const d = this.date();
    this.refresh();
    if (!a || !d) return [];
    return this.doctors.slots(a.doctorId, d, a.id).map((s) => (s.date === a.date && s.time === a.time ? { ...s, available: false } : s));
  });
  /**
   * With the server, while the dialog is open: the doctor's days, and the chosen day's times
   * with this appointment's own time counted as free, read again when they change.
   */
  private readonly shown = computed(() => {
    const a = this.appointment();
    return this.open() && a ? { id: a.id, doctorId: a.doctorId } : null;
  }, { equal: (x, y) => x?.id === y?.id && x?.doctorId === y?.doctorId });
  private readonly daysLoad = effect((onCleanup) => {
    const a = this.shown();
    if (!a) return;
    this.doctors.timesVersion(a.doctorId);
    const ctrl = new AbortController();
    onCleanup(() => ctrl.abort());
    untracked(
      () =>
        void this.doctors
          .loadAvailability(a.doctorId, this.window.min, POLICIES.bookingWindowDays, ctrl.signal)
          .catch(() => undefined),
    );
  });
  private readonly slotsLoad = effect((onCleanup) => {
    const a = this.shown();
    const date = this.date();
    if (!a || !date) return;
    this.doctors.timesVersion(a.doctorId);
    const ctrl = new AbortController();
    onCleanup(() => ctrl.abort());
    untracked(() => void this.doctors.loadSlots(a.doctorId, date, ctrl.signal, a.id).catch(() => undefined));
  });
  protected readonly daysFailed = computed(() => {
    const a = this.shown();
    return !!a && this.doctors.daysFailed(a.doctorId);
  });
  protected readonly slotsFailed = computed(() => {
    const a = this.shown();
    const date = this.date();
    return !!a && !!date && this.doctors.slotsFailed(a.doctorId, date, a.id);
  });
  protected readonly timesFailed = computed(() => this.daysFailed() || this.slotsFailed());
  protected readonly daysLoading = computed(() => {
    const a = this.shown();
    return !!a && !this.doctors.daysRead(a.doctorId) && !this.daysFailed();
  });
  protected readonly slotsLoading = computed(() => {
    const a = this.shown();
    const date = this.date();
    return !!a && !!date && !this.doctors.slotsRead(a.doctorId, date, a.id) && !this.slotsFailed();
  });

  /** After the server couldn't be reached: reads the doctor's days and times again. */
  protected retryTimes(): void {
    const a = this.shown();
    if (a) this.doctors.retryTimes(a.doctorId);
  }

  protected readonly picked = computed(() => {
    const d = this.date();
    const t = this.time();
    return d && t ? { date: d, time: t } : null;
  });

  constructor() {
    // A new date means a new list of times.
    let lastDate: ISODate | null = null;
    effect(() => {
      const d = this.date();
      if (d !== lastDate) {
        lastDate = d;
        this.time.set(null);
      }
    });
  }

  protected reset(): void {
    this.date.set(null);
    this.time.set(null);
    this.busy.set(false);
  }

  protected async submit(): Promise<void> {
    const a = this.appointment();
    const p = this.picked();
    if (!a || !p || this.busy()) return;
    this.busy.set(true);
    try {
      const updated = await this.appointments.reschedule(a.id, p.date, p.time);
      this.toast.success(this.i18n.t('appt.rs.done'), this.i18n.t('appt.rs.doneMsg', { when: whenText(updated, this.i18n.lang()) }));
      this.done.emit(updated);
      this.open.set(false);
    } catch (err) {
      const e = err instanceof ApiError ? err : null;
      this.toast.error(e ? this.i18n.l(e.text) : this.i18n.t('error.generic'));
      if (e?.code === 'slot-taken') {
        this.time.set(null);
        this.refresh.update((n) => n + 1);
      }
    } finally {
      this.busy.set(false);
    }
  }
}
