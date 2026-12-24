import { ChangeDetectionStrategy, Component, computed, inject, input, model, output, signal } from '@angular/core';
import { ConfirmService } from '@core/confirm.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import type { Appointment } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { ApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { formatINR } from '@shared/utils/format';
import { whenText } from './appt-utils';
import './appointments.i18n';

const REASONS = ['conflict', 'better', 'mistake', 'other-doctor', 'travel', 'other'] as const;
type ReasonId = (typeof REASONS)[number];

/** Cancel with a reason, a refund preview from the policy, and a final confirmation. */
@Component({
  selector: 'me-cancel-modal',
  imports: [Modal, Icon, TPipe, ...FORMAT_PIPES],
  template: `
    <me-modal [(open)]="open" [title]="'appt.cx.title' | t" icon="calendar-x" tone="red" (closed)="reset()">
      @if (appointment(); as a) {
        <div class="stack cx">
          <p class="who">
            <strong>{{ doctorName() }}</strong>
            <span class="meta">{{ a.date | dateLabel: 'full' }} · {{ a.time | time12 }} · {{ a.code }}</span>
          </p>

          @if (!canCancel()) {
            <div class="alert warning"><me-icon name="ban" />{{ 'appt.cx.cant' | t }}</div>
          } @else {
            <fieldset class="reasons">
              <legend class="field-label req">{{ 'appt.cx.reason' | t }}</legend>
              <div class="chips">
                @for (r of reasons; track r) {
                  <button type="button" class="chip" [attr.aria-pressed]="reason() === r" (click)="reason.set(r)">
                    {{ 'appt.cx.r.' + r | t }}
                  </button>
                }
              </div>
            </fieldset>

            <label class="field">
              <span class="field-label" [class.req]="reason() === 'other'" [class.opt]="reason() !== 'other'">{{ 'appt.cx.note' | t }}</span>
              <textarea
                class="textarea"
                rows="3"
                maxlength="300"
                [placeholder]="'appt.cx.notePh' | t"
                [value]="note()"
                (input)="note.set($any($event.target).value)"
                [attr.aria-invalid]="noteMissing() && tried() ? 'true' : null"
              ></textarea>
              @if (noteMissing() && tried()) {
                <span class="field-error" animate.enter="anim-fade-down">{{ 'appt.cx.noteRequired' | t }}</span>
              }
            </label>

            <div class="refund card tinted" animate.enter="anim-fade-up">
              <div class="row-between">
                <span class="refund-label"><me-icon name="rotate-ccw" [size]="16" /> {{ 'appt.cx.refund' | t }}</span>
                <strong class="refund-amount" [class.zero]="refund() === 0">{{ refund() | inr }}</strong>
              </div>
              <p class="meta">{{ refundText() }}</p>
            </div>
          }
        </div>
      }
      <div modal-footer>
        <button type="button" class="btn btn-ghost" (click)="open.set(false)">{{ 'appt.cx.keep' | t }}</button>
        @if (canCancel()) {
          <button type="button" class="btn btn-danger" [disabled]="busy()" (click)="submit()">
            @if (busy()) {
              <span class="spinner" aria-hidden="true"></span>
            } @else {
              <me-icon name="calendar-x" [size]="18" />
            }
            {{ 'appt.cx.submit' | t }}
          </button>
        }
      </div>
    </me-modal>
  `,
  styles: `
    .cx {
      --gap: 1rem;
    }
    .who {
      margin: 0;
      display: grid;
      gap: 0.15rem;
    }
    .reasons {
      border: 0;
      padding: 0;
      margin: 0;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-top: 0.4rem;
    }
    .refund {
      padding: 0.85rem 1rem;
    }
    .refund p {
      margin: 0.35rem 0 0;
    }
    .refund-label {
      display: inline-flex;
      gap: 0.4rem;
      align-items: center;
      font-weight: 600;
    }
    .refund-amount {
      font-size: 1.2rem;
      color: var(--success);
    }
    .refund-amount.zero {
      color: var(--text-muted);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CancelModal {
  private readonly appointments = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);

  readonly open = model(false);
  readonly appointment = input<Appointment | null | undefined>(null);
  readonly done = output<number>();

  protected readonly reasons = REASONS;
  protected readonly reason = signal<ReasonId>('conflict');
  protected readonly note = signal('');
  protected readonly tried = signal(false);
  protected readonly busy = signal(false);

  protected readonly doctorName = computed(() => this.doctors.byId(this.appointment()?.doctorId)?.name ?? '');
  protected readonly canCancel = computed(() => {
    const a = this.appointment();
    return !!a && this.appointments.canCancel(a);
  });
  protected readonly refund = computed(() => {
    const a = this.appointment();
    return a ? this.appointments.refundFor(a) : 0;
  });
  protected readonly noteMissing = computed(() => this.reason() === 'other' && this.note().trim().length < 3);
  protected readonly refundText = computed(() => {
    const a = this.appointment();
    if (!a) return '';
    if (a.paymentStatus !== 'paid') return this.i18n.t('appt.cx.refundNone');
    if (a.status === 'pending') return this.i18n.t('appt.cx.refundPending');
    if (this.appointments.minutesUntil(a) >= POLICIES.freeCancelHours * 60) return this.i18n.t('appt.cx.refundFull', { h: POLICIES.freeCancelHours });
    return this.i18n.t('appt.cx.refundLate', { h: POLICIES.freeCancelHours, p: POLICIES.lateCancelRefundPercent });
  });

  protected reset(): void {
    this.reason.set('conflict');
    this.note.set('');
    this.tried.set(false);
    this.busy.set(false);
  }

  protected async submit(): Promise<void> {
    const a = this.appointment();
    if (!a || this.busy()) return;
    this.tried.set(true);
    if (this.noteMissing()) return;
    const lang = this.i18n.lang();
    const ok = await this.confirm.confirm({
      title: this.i18n.t('appt.cx.confirmTitle'),
      message: this.i18n.t('appt.cx.confirmMsg', { doctor: this.doctorName(), when: whenText(a, lang) }),
      confirmText: this.i18n.t('appt.cx.submit'),
      cancelText: this.i18n.t('appt.cx.keep'),
      tone: 'danger',
      icon: 'calendar-x',
    });
    if (!ok) return;
    this.busy.set(true);
    // Stored in English so the doctor-side views read the same whatever language the patient uses.
    // At most 300 characters, as the server takes.
    const reasonText = [EN_REASONS[this.reason()], this.note().trim()].filter(Boolean).join(': ').slice(0, 300);
    try {
      const refund = await this.appointments.cancel(a.id, reasonText);
      this.toast.success(
        this.i18n.t('appt.cx.done'),
        refund > 0 ? this.i18n.t('appt.cx.doneRefund', { amount: formatINR(refund, lang) }) : this.i18n.t('appt.cx.doneNoRefund'),
      );
      this.done.emit(refund);
      this.open.set(false);
    } catch (err) {
      this.toast.error(err instanceof ApiError ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.busy.set(false);
    }
  }
}

const EN_REASONS: Record<ReasonId, string> = {
  conflict: 'Schedule conflict',
  better: 'Feeling better',
  mistake: 'Booked by mistake',
  'other-doctor': 'Seeing another doctor',
  travel: 'Travel or distance',
  other: 'Another reason',
};
