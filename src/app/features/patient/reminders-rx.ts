import { ChangeDetectionStrategy, Component, computed, inject, model, signal } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { ID, Prescription } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { isApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { ReminderService } from '@services/reminder.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import './patient-health.i18n';

/** Pick one of your prescriptions and add its medicines to the schedule exactly as written. */
@Component({
  selector: 'me-reminders-rx',
  imports: [TPipe, ...FORMAT_PIPES, EmptyState, Icon, Modal],
  template: `
    <me-modal [(open)]="open" [title]="'rem.rx.title' | t" [subtitle]="'rem.rx.subtitle' | t" icon="clipboard-list" size="lg">
      @if (items().length) {
        <p class="small muted start"><me-icon name="info" [size]="15" /> {{ 'rem.rx.startsToday' | t }}</p>
        <ul class="list-plain list" role="list">
          @for (it of items(); track it.rx.id; let i = $index) {
            <li class="rx card" animate.enter="anim-fade-up" [style.--i]="i">
              <div class="rx-head">
                <span class="icon-tile sm"><me-icon name="pill" [size]="18" /></span>
                <div class="who">
                  <strong>{{ it.rx.diagnosis }}</strong>
                  <span class="small muted">{{ 'rem.rx.by' | t: { doctor: it.doctor, date: (it.rx.date | dateLabel) } }}</span>
                  @if (it.person) {
                    <span class="badge primary">{{ it.person }}</span>
                  }
                </div>
                @if (it.added) {
                  <span class="badge success"><me-icon name="circle-check" [size]="13" /> {{ 'rem.rx.added' | t }}</span>
                }
              </div>
              <ul class="list-plain meds">
                @for (m of it.rx.medicines; track $index) {
                  <li>
                    <strong>{{ m.name }}</strong>
                    <span class="small muted">
                      {{ m.dosage }} · {{ m.frequency }} · {{ 'rem.timing.' + m.timing | t }} ·
                      {{ m.durationDays > 0 ? ('records.rx.days' | t: { n: m.durationDays }) : ('records.rx.asNeeded' | t) }}
                    </span>
                  </li>
                }
              </ul>
              <div class="rx-foot">
                <button
                  type="button"
                  class="btn btn-sm"
                  [class.btn-primary]="!it.added"
                  [class.btn-secondary]="it.added"
                  [disabled]="busy() !== null"
                  (click)="add(it.rx)"
                >
                  @if (busy() === it.rx.id) {
                    <span class="spinner" aria-hidden="true"></span>
                  } @else {
                    <me-icon [name]="it.added ? 'repeat' : 'plus'" [size]="16" />
                  }
                  {{
                    it.added
                      ? ('rem.rx.addAgain' | t)
                      : it.rx.medicines.length === 1
                        ? ('rem.rx.addOne' | t)
                        : ('rem.rx.add' | t: { n: it.rx.medicines.length })
                  }}
                </button>
              </div>
            </li>
          }
        </ul>
      } @else {
        <me-empty-state icon="clipboard-list" [title]="'rem.rx.title' | t" [message]="'rem.rx.none' | t" compact />
      }
      <button modal-footer type="button" class="btn btn-ghost" (click)="open.set(false)">{{ 'common.close' | t }}</button>
    </me-modal>
  `,
  styles: `
    .start {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: 0 0 0.85rem;
    }
    .list {
      display: grid;
      gap: 0.75rem;
    }
    .rx {
      padding: 0.9rem 1rem;
      display: grid;
      gap: 0.6rem;
    }
    .rx-head {
      display: flex;
      align-items: flex-start;
      gap: 0.7rem;
    }
    .who {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 0.1rem;
      justify-items: start;
    }
    .meds {
      display: grid;
      gap: 0.35rem;
      padding-left: 3rem;
    }
    .meds li {
      display: grid;
    }
    .rx-foot {
      display: flex;
      justify-content: flex-end;
    }
    @media (max-width: 479.98px) {
      .meds {
        padding-left: 0;
      }
      .rx-foot .btn {
        width: 100%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemindersRx {
  private readonly appts = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly patients = inject(PatientService);
  private readonly reminders = inject(ReminderService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);

  readonly open = model(false);
  protected readonly busy = signal<ID | null>(null);

  protected readonly items = computed(() => {
    const me = this.patients.me()?.id;
    if (!me) return [];
    const meds = this.reminders.medicines();
    return this.appts
      .prescriptions()
      .filter((rx) => rx.patientId === me && rx.medicines.length > 0)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((rx) => ({
        rx,
        doctor: this.doctors.byId(rx.doctorId)?.name ?? '',
        person: rx.memberId ? (this.patients.member(rx.memberId)?.name ?? '') : '',
        added: meds.some((m) => m.prescriptionId === rx.id),
      }));
  });

  protected async add(rx: Prescription): Promise<void> {
    if (this.busy()) return;
    this.busy.set(rx.id);
    try {
      const n = await this.reminders.addFromPrescription(rx);
      this.toast.success(this.i18n.t('rem.rx.toast', { n }));
      this.open.set(false);
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.busy.set(null);
    }
  }
}
