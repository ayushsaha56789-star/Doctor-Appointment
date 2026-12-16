import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, signal, untracked } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { Doctor, ID, MedicalRecord } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { isApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { RecordService } from '@services/record.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import './patient-health.i18n';

interface ShareOption {
  doctor: Doctor;
  specialty: string;
  lastVisit?: string;
  nextVisit?: string;
}

/** Choose which of your doctors can see a record. */
@Component({
  selector: 'me-records-share',
  imports: [TPipe, ...FORMAT_PIPES, DoctorPortrait, EmptyState, Icon, Modal],
  template: `
    <me-modal
      [(open)]="open"
      [title]="'records.share.title' | t"
      [subtitle]="'records.share.subtitle' | t: { title: record()?.title ?? '' }"
      icon="share"
      tone="blue"
      size="md"
      [dismissible]="!busy()"
    >
      @if (options().length) {
        <p class="small muted hint">{{ 'records.share.hint' | t }}</p>
        <ul class="list-plain options" role="list">
          @for (o of options(); track o.doctor.id; let i = $index) {
            <li animate.enter="anim-fade-up" [style.--i]="i">
              <label class="option" [class.on]="selected().has(o.doctor.id)">
                <input type="checkbox" [checked]="selected().has(o.doctor.id)" (change)="toggle(o.doctor.id)" />
                <me-doctor-portrait [seed]="o.doctor.portrait" [gender]="o.doctor.gender" [name]="o.doctor.name" [size]="44" />
                <span class="who">
                  <strong>{{ o.doctor.name }}</strong>
                  <span class="small muted">{{ o.specialty }}</span>
                  <span class="tiny muted">
                    @if (o.nextVisit) {
                      {{ 'records.share.nextVisit' | t: { date: (o.nextVisit | dateLabel) } }}
                    } @else if (o.lastVisit) {
                      {{ 'records.share.lastVisit' | t: { date: (o.lastVisit | dateLabel) } }}
                    }
                  </span>
                </span>
                <me-icon class="tick" [name]="selected().has(o.doctor.id) ? 'circle-check' : 'circle'" [size]="22" />
              </label>
            </li>
          }
        </ul>
      } @else {
        <me-empty-state icon="stethoscope" [title]="'records.share.title' | t" [message]="'records.share.none' | t" compact />
      }

      <span modal-footer class="count small muted">{{ 'records.share.count' | t: { n: selected().size } }}</span>
      <button modal-footer type="button" class="btn btn-ghost" [disabled]="busy()" (click)="open.set(false)">{{ 'common.cancel' | t }}</button>
      <button modal-footer type="button" class="btn btn-primary" [disabled]="busy() || !options().length" (click)="save()">
        @if (busy()) {
          <span class="spinner" aria-hidden="true"></span>
        } @else {
          <me-icon name="check" [size]="18" />
        }
        {{ 'records.share.save' | t }}
      </button>
    </me-modal>
  `,
  styles: `
    .hint {
      margin: 0 0 0.85rem;
    }
    .options {
      display: grid;
      gap: 0.5rem;
    }
    .option {
      display: flex;
      align-items: center;
      gap: 0.8rem;
      padding: 0.7rem 0.85rem;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
      cursor: pointer;
      transition:
        border-color var(--dur-2) var(--ease-out),
        background var(--dur-2) var(--ease-out);
    }
    .option:hover {
      border-color: var(--border-strong);
    }
    .option.on {
      border-color: var(--primary);
      background: var(--primary-soft);
    }
    .option:focus-within {
      box-shadow: var(--focus-ring);
    }
    .option input {
      position: absolute;
      opacity: 0;
      pointer-events: none;
    }
    .who {
      display: grid;
      flex: 1;
      min-width: 0;
    }
    .tick {
      color: var(--text-faint);
    }
    .on .tick {
      color: var(--primary);
    }
    .count {
      margin-right: auto;
      align-self: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordsShare {
  private readonly records = inject(RecordService);
  private readonly appts = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);

  readonly record = input<MedicalRecord | null>(null);
  readonly open = model(false);

  protected readonly selected = signal<Set<ID>>(new Set());
  protected readonly busy = signal(false);

  /** Doctors you have seen or are booked with, plus anyone the record is already shared with. */
  protected readonly options = computed<ShareOption[]>(() => {
    const map = new Map<ID, ShareOption>();
    const add = (id: ID): ShareOption | undefined => {
      if (map.has(id)) return map.get(id);
      const doctor = this.doctors.byId(id);
      if (!doctor) return undefined;
      const spec = this.doctors.specialization(doctor.specializationId);
      const o: ShareOption = { doctor, specialty: spec ? this.i18n.l(spec.specialist) : '' };
      map.set(id, o);
      return o;
    };
    for (const a of this.appts.mine()) {
      if (a.status === 'completed') {
        const o = add(a.doctorId);
        if (o && (!o.lastVisit || a.date > o.lastVisit)) o.lastVisit = a.date;
      } else if (this.appts.isUpcoming(a)) {
        const o = add(a.doctorId);
        if (o && (!o.nextVisit || a.date < o.nextVisit)) o.nextVisit = a.date;
      }
    }
    for (const id of this.record()?.sharedWithDoctorIds ?? []) add(id);
    return [...map.values()].sort((x, y) => (y.lastVisit ?? y.nextVisit ?? '').localeCompare(x.lastVisit ?? x.nextVisit ?? ''));
  });

  constructor() {
    effect(() => {
      if (!this.open()) return;
      const ids = this.record()?.sharedWithDoctorIds ?? [];
      untracked(() => {
        this.selected.set(new Set(ids));
        this.busy.set(false);
      });
    });
  }

  protected toggle(id: ID): void {
    this.selected.update((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  protected async save(): Promise<void> {
    const r = this.record();
    if (!r || this.busy()) return;
    const ids = [...this.selected()];
    this.busy.set(true);
    try {
      await this.records.share(r.id, ids);
      const body =
        ids.length === 0
          ? this.i18n.t('records.toast.unshared')
          : ids.length === 1
            ? this.i18n.t('records.toast.sharedOne')
            : this.i18n.t('records.toast.sharedBody', { n: ids.length });
      this.toast.success(this.i18n.t('records.toast.shared'), body);
      this.open.set(false);
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.busy.set(false);
    }
  }
}
