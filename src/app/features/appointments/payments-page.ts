import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '@core/i18n/i18n.pipes';
import type { Payment, PaymentMethod } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { DoctorService } from '@services/doctor.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { SearchInput } from '@shared/ui/search-input';
import { StatusBadge } from '@shared/ui/status-badge';
import { ReceiptModal } from './receipt-modal';
import './appointments.i18n';

type SortId = 'newest' | 'oldest' | 'amount';
const METHODS: PaymentMethod[] = ['upi', 'card', 'netbanking', 'wallet'];
const METHOD_ICONS: Record<PaymentMethod, string> = {
  upi: 'qr-code',
  card: 'credit-card',
  netbanking: 'landmark',
  wallet: 'wallet',
  'pay-later': 'banknote',
};

interface Row {
  p: Payment;
  code: string;
  doctor: string;
  status: string;
}

@Component({
  selector: 'me-payments-page',
  imports: [RouterLink, PageHeader, SearchInput, EmptyState, StatusBadge, Icon, ReceiptModal, TPipe, ...FORMAT_PIPES],
  template: `
    <div class="container">
      <me-page-header [title]="'pay.title' | t" [description]="'pay.subtitle' | t" icon="receipt">
        <span header-meta class="sim-tag big">{{ 'pay.simulated' | t }}</span>
        <a class="btn btn-outline" routerLink="/patient/appointments"><me-icon name="calendar-days" [size]="18" />{{ 'appt.title' | t }}</a>
      </me-page-header>

      <div class="stats">
        @for (s of stats(); track s.key; let i = $index) {
          <div class="card stat" animate.enter="anim-fade-up" [style.--i]="i">
            <span class="icon-tile" [class]="'icon-tile ' + s.tone"><me-icon [name]="s.icon" /></span>
            <div>
              <div class="stat-label">{{ s.key | t }}</div>
              <div class="stat-value">{{ s.money ? (s.value | inr) : (s.value | num) }}</div>
            </div>
          </div>
        }
      </div>

      @if (dueAtClinic().length) {
        <section class="card due" animate.enter="anim-fade-up">
          <h2 class="h-card"><me-icon name="banknote" />{{ 'pay.dueAtClinic' | t }}</h2>
          <p class="meta">{{ 'pay.dueAtClinicHint' | t }}</p>
          <ul class="list-plain due-list">
            @for (a of dueAtClinic(); track a.id) {
              <li>
                <a [routerLink]="['/patient/appointments', a.id]">{{ doctorName(a.doctorId) }}</a>
                <span class="meta">{{ a.date | dateLabel: 'medium' }} · {{ a.time | time12 }} · {{ a.code }}</span>
                <strong>{{ a.total | inr }}</strong>
              </li>
            }
          </ul>
        </section>
      }

      <section class="card flush history" animate.enter="anim-fade-up">
        <div class="toolbar">
          <h2 class="h-card"><me-icon name="history" />{{ 'pay.txns' | t }}</h2>
          <me-search-input class="search" [(value)]="query" [placeholder]="'pay.search' | t" [label]="'pay.search' | t" />
          <select class="select" [value]="method()" (change)="method.set($any($event.target).value)" [attr.aria-label]="'pay.method' | t">
            <option value="">{{ 'pay.allMethods' | t }}</option>
            @for (m of methods; track m) {
              <option [value]="m">{{ 'pay.m.' + m | t }}</option>
            }
          </select>
          <select class="select" [value]="status()" (change)="status.set($any($event.target).value)" [attr.aria-label]="'common.status' | t">
            <option value="">{{ 'pay.allStatuses' | t }}</option>
            <option value="success">{{ 'status.paid' | t }}</option>
            <option value="refunded">{{ 'status.refunded' | t }}</option>
            <option value="failed">{{ 'status.failed' | t }}</option>
          </select>
          <select class="select" [value]="sort()" (change)="sort.set($any($event.target).value)" [attr.aria-label]="'common.sortBy' | t">
            <option value="newest">{{ 'pay.sort.newest' | t }}</option>
            <option value="oldest">{{ 'pay.sort.oldest' | t }}</option>
            <option value="amount">{{ 'pay.sort.amount' | t }}</option>
          </select>
        </div>

        @if (rows().length) {
          <div class="table-wrap desktop">
            <table class="table">
              <caption class="sr-only">{{ 'pay.tableLabel' | t }}</caption>
              <thead>
                <tr>
                  <th scope="col">{{ 'common.date' | t }}</th>
                  <th scope="col">{{ 'pay.col.doctor' | t }}</th>
                  <th scope="col">{{ 'pay.method' | t }}</th>
                  <th scope="col">{{ 'pay.col.ref' | t }}</th>
                  <th scope="col">{{ 'common.status' | t }}</th>
                  <th scope="col" class="num">{{ 'pay.amount' | t }}</th>
                  <th scope="col"><span class="sr-only">{{ 'pay.receipt' | t }}</span></th>
                </tr>
              </thead>
              <tbody>
                @for (r of rows(); track r.p.id) {
                  <tr>
                    <td>{{ r.p.createdAt | dateLabel: 'medium' }}</td>
                    <td>
                      <strong>{{ r.doctor }}</strong>
                      <div class="meta"><a [routerLink]="['/patient/appointments', r.p.appointmentId]">{{ r.code }}</a></div>
                    </td>
                    <td>
                      <span class="method"><me-icon [name]="methodIcon(r.p.method)" [size]="16" />{{ r.p.methodLabel }}</span>
                    </td>
                    <td class="mono">{{ r.p.txnRef }}</td>
                    <td><me-status-badge [status]="r.status" /></td>
                    <td class="num">
                      <strong>{{ r.p.amount | inr }}</strong>
                      @if (r.p.refundAmount) {
                        <div class="refund">− {{ r.p.refundAmount | inr }}</div>
                      }
                    </td>
                    <td class="num">
                      <button type="button" class="btn btn-ghost btn-sm" (click)="openReceipt(r.p)" [attr.aria-label]="'pay.viewReceipt' | t: { ref: r.p.txnRef }">
                        <me-icon name="receipt" [size]="16" />{{ 'pay.receipt' | t }}
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <ul class="list-plain mobile">
            @for (r of rows(); track r.p.id; let i = $index) {
              <li class="m-row" animate.enter="anim-fade-up" [style.--i]="i < 10 ? i : 10">
                <span class="icon-tile sm"><me-icon [name]="methodIcon(r.p.method)" [size]="16" /></span>
                <div class="m-main">
                  <strong>{{ r.doctor }}</strong>
                  <span class="meta">{{ r.p.createdAt | dateLabel: 'medium' }} · {{ r.p.methodLabel }}</span>
                  <span class="meta mono">{{ r.p.txnRef }}</span>
                  <me-status-badge [status]="r.status" />
                </div>
                <div class="m-side">
                  <strong>{{ r.p.amount | inr }}</strong>
                  @if (r.p.refundAmount) {
                    <span class="refund">− {{ r.p.refundAmount | inr }}</span>
                  }
                  <button type="button" class="btn btn-ghost btn-sm" (click)="openReceipt(r.p)" [attr.aria-label]="'pay.viewReceipt' | t: { ref: r.p.txnRef }">
                    <me-icon name="receipt" [size]="16" />{{ 'pay.receipt' | t }}
                  </button>
                </div>
              </li>
            }
          </ul>
        } @else if (payments().length) {
          <me-empty-state icon="search-x" [title]="'empty.noResults' | t" [message]="'empty.noResultsHint' | t" compact>
            <button type="button" class="btn btn-soft" (click)="reset()"><me-icon name="rotate-ccw" [size]="16" />{{ 'common.reset' | t }}</button>
          </me-empty-state>
        } @else {
          <me-empty-state icon="wallet" [title]="'pay.empty' | t" [message]="'pay.emptyMsg' | t">
            <a class="btn btn-primary" routerLink="/patient/doctors"><me-icon name="search" [size]="16" />{{ 'appt.findDoctor' | t }}</a>
          </me-empty-state>
        }
        <p class="foot meta"><me-icon name="shield-check" [size]="15" />{{ 'sim.payment' | t }}</p>
      </section>
    </div>

    <me-receipt-modal [(open)]="receiptOpen" [payment]="selected()" />
  `,
  styles: `
    div.meta {
      display: flex;
    }
    td.mono {
      white-space: nowrap;
    }
    .sim-tag.big {
      font-size: 0.85rem;
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 1rem;
      margin-bottom: 1.25rem;
    }
    @media (max-width: 560px) {
      .stats {
        grid-template-columns: 1fr 1fr;
        gap: 0.6rem;
      }
      .stat {
        flex-direction: column;
        align-items: flex-start;
        gap: 0.5rem;
        padding: 0.85rem;
      }
    }
    .stat {
      display: flex;
      gap: 0.85rem;
      align-items: center;
      padding: 1rem 1.1rem;
    }
    .stat-label {
      font-size: 0.85rem;
      color: var(--text-muted);
    }
    .stat-value {
      font-family: var(--font-display);
      font-size: 1.45rem;
      font-weight: 800;
      font-variant-numeric: tabular-nums;
    }
    .h-card {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 1.05rem;
      margin: 0;
    }
    .h-card me-icon {
      color: var(--primary);
    }
    .due {
      padding: 1.1rem 1.25rem;
      margin-bottom: 1.25rem;
      border-left: 4px solid var(--warning);
    }
    .due .meta {
      margin: 0.25rem 0 0.75rem;
    }
    .due-list {
      display: grid;
      gap: 0.5rem;
    }
    .due-list li {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 0.75rem;
      align-items: baseline;
    }
    .due-list strong {
      margin-left: auto;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem;
      align-items: center;
      padding: 1rem 1.25rem;
      border-bottom: 1px solid var(--border);
    }
    .toolbar .h-card {
      margin-right: auto;
    }
    .toolbar .search {
      flex: 1 1 240px;
      max-width: 360px;
    }
    .toolbar .select {
      flex: 0 1 170px;
      width: auto;
    }
    .table-wrap {
      border: 0;
      border-radius: 0;
    }
    .num {
      text-align: right;
      white-space: nowrap;
    }
    .mono {
      font-family: var(--font-mono);
      font-size: 0.85rem;
    }
    .method {
      display: inline-flex;
      gap: 0.35rem;
      align-items: center;
    }
    .refund {
      color: var(--success);
      font-size: 0.85rem;
      font-weight: 600;
    }
    .mobile {
      display: none;
    }
    .m-row {
      display: flex;
      gap: 0.75rem;
      padding: 0.9rem 1rem;
      border-bottom: 1px solid var(--border);
    }
    .m-main {
      display: grid;
      gap: 0.2rem;
      flex: 1;
      min-width: 0;
      justify-items: start;
    }
    .m-main .meta {
      overflow-wrap: anywhere;
    }
    .m-side {
      display: grid;
      justify-items: end;
      align-content: start;
      gap: 0.2rem;
    }
    .foot {
      display: flex;
      gap: 0.4rem;
      align-items: center;
      margin: 0;
      padding: 0.85rem 1.25rem;
    }
    @media (max-width: 760px) {
      .desktop {
        display: none;
      }
      .mobile {
        display: block;
      }
      .toolbar .h-card {
        width: 100%;
      }
      .toolbar .search {
        max-width: none;
        flex-basis: 100%;
      }
      .toolbar .select {
        flex: 1 1 30%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaymentsPage {
  private readonly appointments = inject(AppointmentService);

  /** With the server: read again as the page opens, as the other side may have answered or moved one since. */
  private readonly refreshed = this.appointments.loadPayments().catch((err: unknown) => console.warn('[MediEase] Could not refresh the payments', err));
  private readonly doctors = inject(DoctorService);

  protected readonly methods = METHODS;
  protected readonly payments = this.appointments.myPayments;

  protected readonly query = signal('');
  protected readonly method = signal('');
  protected readonly status = signal('');
  protected readonly sort = signal<SortId>('newest');
  protected readonly receiptOpen = signal(false);
  private readonly selectedId = signal<string | null>(null);
  protected readonly selected = computed(() => this.appointments.payment(this.selectedId()));

  protected readonly stats = computed(() => {
    const ps = this.payments();
    const paid = ps.filter((p) => p.status === 'success' || p.status === 'refunded').reduce((s, p) => s + p.amount, 0);
    const refunded = ps.reduce((s, p) => s + (p.refundAmount ?? 0), 0);
    return [
      { key: 'pay.totalPaid', value: paid, money: true, icon: 'indian-rupee', tone: 'green' },
      { key: 'pay.refunded', value: refunded, money: true, icon: 'rotate-ccw', tone: 'purple' },
      { key: 'pay.net', value: paid - refunded, money: true, icon: 'wallet', tone: 'blue' },
      { key: 'pay.txns', value: ps.length, money: false, icon: 'receipt', tone: 'amber' },
    ];
  });

  protected readonly dueAtClinic = computed(() =>
    this.appointments.myUpcoming().filter((a) => a.paymentStatus === 'pay-later'),
  );

  protected readonly rows = computed<Row[]>(() => {
    const q = this.query().trim().toLowerCase();
    const method = this.method();
    const status = this.status();
    const rows = this.payments()
      .map((p) => ({
        p,
        code: this.appointments.byId(p.appointmentId)?.code ?? '',
        doctor: this.doctorName(p.doctorId),
        status: p.status === 'success' ? 'paid' : p.status,
      }))
      .filter((r) => (!method || r.p.method === method) && (!status || r.p.status === status))
      .filter((r) => !q || [r.doctor, r.code, r.p.txnRef, r.p.methodLabel].join(' ').toLowerCase().includes(q));
    const sort = this.sort();
    return rows.sort((a, b) =>
      sort === 'amount' ? b.p.amount - a.p.amount : sort === 'oldest' ? a.p.createdAt.localeCompare(b.p.createdAt) : b.p.createdAt.localeCompare(a.p.createdAt),
    );
  });

  protected doctorName(id: string): string {
    return this.doctors.byId(id)?.name ?? '—';
  }

  protected methodIcon(m: PaymentMethod): string {
    return METHOD_ICONS[m] ?? 'credit-card';
  }

  protected openReceipt(p: Payment): void {
    this.selectedId.set(p.id);
    this.receiptOpen.set(true);
  }

  protected reset(): void {
    this.query.set('');
    this.method.set('');
    this.status.set('');
  }
}
