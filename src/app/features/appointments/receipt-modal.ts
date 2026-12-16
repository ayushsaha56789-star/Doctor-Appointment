import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '@core/i18n/i18n.pipes';
import type { Payment } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { DoctorService } from '@services/doctor.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { StatusBadge } from '@shared/ui/status-badge';
import { ApptActions } from './appt-actions';
import './appointments.i18n';

/** An on-screen simulated receipt with a print button. */
@Component({
  selector: 'me-receipt-modal',
  imports: [Modal, Icon, StatusBadge, RouterLink, TPipe, ...FORMAT_PIPES],
  template: `
    <me-modal [(open)]="open" [title]="'pay.r.title' | t" [subtitle]="payment()?.txnRef ?? ''" icon="receipt">
      @if (payment(); as p) {
        <div class="stack receipt">
          <div class="sim-banner">
            <span class="sim-tag">{{ 'pay.simulated' | t }}</span>
            <me-status-badge [status]="p.status === 'success' ? 'paid' : p.status" />
          </div>
          <dl class="grid-dl">
            <div>
              <dt>{{ 'pay.r.booking' | t }}</dt>
              <dd>
                @if (appt(); as a) {
                  <a [routerLink]="['/patient/appointments', a.id]" (click)="open.set(false)">{{ a.code }}</a>
                } @else {
                  —
                }
              </dd>
            </div>
            <div>
              <dt>{{ 'pay.r.paidOn' | t }}</dt>
              <dd>{{ p.createdAt | dateTime }}</dd>
            </div>
            <div>
              <dt>{{ 'pay.col.doctor' | t }}</dt>
              <dd>{{ doctor()?.name ?? '—' }}</dd>
            </div>
            <div>
              <dt>{{ 'appt.detail.patient' | t }}</dt>
              <dd>{{ appt()?.patientName ?? '—' }}</dd>
            </div>
            <div>
              <dt>{{ 'pay.r.paidVia' | t }}</dt>
              <dd>{{ p.methodLabel }}</dd>
            </div>
            <div>
              <dt>{{ 'pay.r.txn' | t }}</dt>
              <dd class="mono">{{ p.txnRef }}</dd>
            </div>
          </dl>
          <table class="lines">
            <tbody>
              <tr>
                <td>{{ 'pay.r.fee' | t }}</td>
                <td class="num">{{ p.fee | inr }}</td>
              </tr>
              <tr>
                <td>{{ 'pay.r.platform' | t }}</td>
                <td class="num">{{ p.platformFee | inr }}</td>
              </tr>
              @if (p.discount) {
                <tr class="disc">
                  <td>{{ 'pay.r.discount' | t }}@if (p.coupon) {<span class="muted">{{ ' (' + p.coupon + ')' }}</span>}</td>
                  <td class="num">− {{ p.discount | inr }}</td>
                </tr>
              }
              <tr class="total">
                <td>{{ 'pay.r.total' | t }}</td>
                <td class="num">{{ p.amount | inr }}</td>
              </tr>
              @if (p.refundAmount) {
                <tr class="refund">
                  <td>
                    {{ 'pay.r.refund' | t }}
                    @if (p.refundedAt) {
                      <span class="meta">· {{ p.refundedAt | dateTime }}</span>
                    }
                  </td>
                  <td class="num">− {{ p.refundAmount | inr }}</td>
                </tr>
                <tr class="total">
                  <td>{{ 'pay.r.net' | t }}</td>
                  <td class="num">{{ p.amount - p.refundAmount | inr }}</td>
                </tr>
              }
            </tbody>
          </table>
          <p class="alert neutral note"><me-icon name="info" />{{ 'pay.r.note' | t }}</p>
        </div>
      }
      <div modal-footer>
        <button type="button" class="btn btn-ghost" (click)="open.set(false)">{{ 'common.close' | t }}</button>
        <button type="button" class="btn btn-primary" [disabled]="!payment()" (click)="print()">
          <me-icon name="printer" [size]="18" />{{ 'pay.r.print' | t }}
        </button>
      </div>
    </me-modal>
  `,
  styles: `
    .receipt {
      --gap: 1rem;
    }
    .sim-banner {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .grid-dl {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 0.75rem 1.25rem;
      margin: 0;
    }
    dt {
      font-size: 0.8rem;
      color: var(--text-muted);
    }
    dd {
      margin: 0.1rem 0 0;
      font-weight: 600;
      overflow-wrap: anywhere;
    }
    .mono {
      font-family: var(--font-mono);
      font-size: 0.9rem;
    }
    .lines {
      width: 100%;
      border-collapse: collapse;
    }
    .lines td {
      padding: 0.5rem 0;
      border-bottom: 1px solid var(--border);
    }
    .lines .num {
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .lines .total td {
      font-weight: 800;
      border-bottom: 0;
      border-top: 2px solid var(--border-strong);
    }
    .lines .disc td,
    .lines .refund td {
      color: var(--success);
    }
    .note {
      margin: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReceiptModal {
  private readonly appointments = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly actions = inject(ApptActions);

  readonly open = model(false);
  readonly payment = input<Payment | null | undefined>(null);

  protected readonly appt = computed(() => this.appointments.byId(this.payment()?.appointmentId));
  protected readonly doctor = computed(() => this.doctors.byId(this.payment()?.doctorId));

  protected print(): void {
    const p = this.payment();
    if (p) this.actions.printReceipt(p);
  }
}
