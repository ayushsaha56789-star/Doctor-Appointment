import { ChangeDetectionStrategy, Component, ElementRef, ViewEncapsulation, computed, effect, inject, input, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ConfettiService } from '@core/confetti.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import { AppointmentService } from '@services/appointment.service';
import { DoctorService } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { StatusBadge } from '@shared/ui/status-badge';
import { SuccessCheck } from '@shared/ui/success-check';
import { ApptActions } from '@features/appointments/appt-actions';
import { relationKey } from '@features/appointments/appt-utils';
import '@features/appointments/appointments.i18n';
import './booking.i18n';

/**
 * Shown right after booking: reference, status, details, a simulated receipt,
 * the in-app reminder, "add to calendar" (.ics) and print.
 */
@Component({
  selector: 'me-booking-confirmed-page',
  imports: [RouterLink, DoctorPortrait, EmptyState, Icon, StatusBadge, SuccessCheck, TPipe, L10nPipe, ...FORMAT_PIPES],
  template: `
    <div class="container bk-done">
      @if (appt(); as a) {
        <div class="bk-print-root">
          <section class="card hero" [class.pending]="a.status === 'pending'" animate.enter="anim-fade-up">
            <div #check class="check-wrap">
              @if (a.status === 'pending') {
                <span class="icon-tile lg amber pending-icon"><me-icon name="hourglass" [size]="32" /></span>
              } @else {
                <me-success-check [size]="84" [label]="'booking.done.titleConfirmed' | t" />
              }
            </div>
            <h1 tabindex="-1" id="bk-done-title">{{ (a.status === 'pending' ? 'booking.done.titlePending' : 'booking.done.titleConfirmed') | t }}</h1>
            <p class="lead">
              @if (a.status === 'pending') {
                {{ 'booking.done.msgPending' | t: { name: doctor()?.name ?? '', h: responseHours } }}
              } @else {
                {{ 'booking.done.msgConfirmed' | t }}
              }
            </p>
            <div class="ref">
              <span class="meta">{{ 'booking.done.ref' | t }}</span>
              <strong class="code">{{ a.code }}</strong>
              <button type="button" class="icon-btn no-print" (click)="copy(a.code)" [attr.aria-label]="'booking.done.copyRef' | t">
                <me-icon name="copy" [size]="16" />
              </button>
              <me-status-badge [status]="a.status" />
            </div>
            <div class="actions no-print">
              <a class="btn btn-primary" [routerLink]="['/patient/appointments', a.id]"><me-icon name="eye" [size]="16" />{{ 'booking.done.view' | t }}</a>
              <button type="button" class="btn btn-secondary" (click)="actions.addToCalendar(a)"><me-icon name="calendar-plus" [size]="16" />{{ 'appt.addToCalendar' | t }}</button>
              <button type="button" class="btn btn-ghost" (click)="print()"><me-icon name="printer" [size]="16" />{{ 'common.print' | t }}</button>
            </div>
          </section>

          <div class="grid">
            <section class="card" animate.enter="anim-fade-up" [style.--i]="1">
              <h2 class="title"><me-icon name="calendar-check" [size]="18" />{{ 'booking.done.details' | t }}</h2>
              @if (doctor(); as d) {
                <div class="doc">
                  <me-doctor-portrait [seed]="d.portrait" [gender]="d.gender" [size]="52" shape="rounded" [name]="d.name" />
                  <div>
                    <strong>{{ d.name }}</strong>
                    <p class="meta">{{ spec()?.specialist | l10n }}</p>
                  </div>
                </div>
              }
              <dl class="facts">
                <div>
                  <dt>{{ 'appt.detail.when' | t }}</dt>
                  <dd>{{ a.date | dateLabel: 'full' }} · {{ a.time | time12 }}</dd>
                </div>
                <div>
                  <dt>{{ 'appt.detail.type' | t }}</dt>
                  <dd>{{ 'mode.' + a.mode | t }} · {{ a.durationMin | duration }}</dd>
                </div>
                <div>
                  <dt>{{ 'appt.detail.where' | t }}</dt>
                  <dd>{{ where() }}</dd>
                </div>
                <div>
                  <dt>{{ 'appt.detail.patient' | t }}</dt>
                  <dd>{{ a.patientName }} ({{ relKey() | t }})</dd>
                </div>
                <div>
                  <dt>{{ 'appt.detail.reason' | t }}</dt>
                  <dd>{{ a.reason }}</dd>
                </div>
              </dl>
            </section>

            <section class="card receipt" animate.enter="anim-fade-up" [style.--i]="2">
              <h2 class="title"><me-icon name="receipt" [size]="18" />{{ 'booking.done.receipt' | t }}</h2>
              <table class="lines">
                <tbody>
                  <tr>
                    <td>{{ 'booking.fee' | t }}</td>
                    <td class="num">{{ a.fee | inr }}</td>
                  </tr>
                  <tr>
                    <td>{{ 'booking.platformFee' | t }}</td>
                    <td class="num">{{ a.platformFee | inr }}</td>
                  </tr>
                  @if (a.discount > 0) {
                    <tr class="disc">
                      <td>{{ 'pay.r.discount' | t }}@if (a.coupon) {<span class="muted">{{ ' (' + a.coupon + ')' }}</span>}</td>
                      <td class="num">−{{ a.discount | inr }}</td>
                    </tr>
                  }
                  <tr class="total">
                    <td>{{ 'booking.total' | t }}</td>
                    <td class="num">{{ a.total | inr }}</td>
                  </tr>
                </tbody>
              </table>
              @if (payment(); as p) {
                <p class="meta">{{ 'booking.done.paidVia' | t: { method: p.methodLabel } }}</p>
                <p class="meta mono">{{ 'booking.done.txn' | t: { ref: p.txnRef } }}</p>
                <p class="meta">{{ p.createdAt | dateTime }}</p>
              } @else {
                <p class="meta">{{ 'booking.pay.laterNote' | t: { amount: (a.total | inr) } }}</p>
              }
              <span class="sim-tag"><me-icon name="info" [size]="13" />{{ 'booking.pay.simBig' | t }}</span>
            </section>

            <section class="card" animate.enter="anim-fade-up" [style.--i]="3">
              <h2 class="title"><me-icon name="bell-ring" [size]="18" />{{ 'booking.done.reminders' | t }}</h2>
              <p>{{ 'booking.done.remindersMsg' | t: { when: reminderText() } }}</p>
              <h3 class="sub">{{ 'booking.done.whatNext' | t }}</h3>
              <ul class="check-list">
                @if (a.mode === 'video') {
                  <li>{{ 'booking.done.next1Video' | t: { n: joinEarly } }}</li>
                } @else {
                  <li>{{ 'booking.done.next1' | t }}</li>
                }
                <li>{{ 'booking.done.next2' | t }}</li>
              </ul>
            </section>
          </div>

          <div class="links no-print">
            <a class="btn btn-soft" routerLink="/patient/appointments"><me-icon name="list" [size]="16" />{{ 'booking.done.all' | t }}</a>
            <a class="btn btn-ghost" routerLink="/patient/dashboard"><me-icon name="layout-dashboard" [size]="16" />{{ 'booking.done.dashboard' | t }}</a>
          </div>
        </div>
      } @else {
        <me-empty-state icon="search-x" tone="amber" [title]="'booking.done.notFound' | t" [message]="'booking.done.notFoundMsg' | t">
          <a class="btn btn-primary" routerLink="/patient/appointments">{{ 'booking.done.all' | t }}</a>
        </me-empty-state>
      }
    </div>
  `,
  styles: `
    .bk-done {
      max-width: 980px;
      padding-block: 1rem 2.5rem;
    }
    .bk-done .hero {
      display: grid;
      justify-items: center;
      gap: 0.6rem;
      padding: 2rem 1.5rem;
      text-align: center;
      background:
        radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--success-soft) 90%, transparent), transparent 70%),
        var(--surface);
    }
    .bk-done .hero.pending {
      background:
        radial-gradient(circle at 50% 0%, color-mix(in srgb, var(--warning-soft) 90%, transparent), transparent 70%),
        var(--surface);
    }
    .bk-done .hero h1 {
      margin: 0.25rem 0 0;
      font-size: 1.7rem;
      outline: none;
    }
    /* Focus moves here for screen readers; the heading is not interactive, so no ring. */
    .bk-done .hero h1:focus-visible {
      box-shadow: none;
      outline: none;
    }
    .bk-done .lead {
      margin: 0;
      max-width: 36rem;
      color: var(--text-2);
    }
    .bk-done .pending-icon {
      width: 84px;
      height: 84px;
      border-radius: 50%;
    }
    .bk-done .ref {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      align-items: center;
      gap: 0.5rem;
      margin-top: 0.5rem;
      padding: 0.5rem 0.9rem;
      border: 1px dashed var(--border-strong);
      border-radius: var(--radius-full);
    }
    .bk-done .code {
      font-family: var(--font-mono);
      font-size: 1.1rem;
      letter-spacing: 0.04em;
    }
    .bk-done .actions,
    .bk-done .links {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.5rem;
      margin-top: 0.75rem;
    }
    .bk-done .links {
      margin-top: 1.25rem;
    }
    .bk-done .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1rem;
      margin-top: 1rem;
    }
    .bk-done .grid > .card {
      padding: 1.25rem;
    }
    .bk-done .grid > .card:last-child {
      grid-column: 1 / -1;
    }
    .bk-done .title {
      display: flex;
      gap: 0.5rem;
      align-items: center;
      font-size: 1.05rem;
      margin: 0 0 0.85rem;
    }
    .bk-done .title me-icon {
      color: var(--primary);
    }
    .bk-done .sub {
      font-size: 0.95rem;
      margin: 1rem 0 0.4rem;
    }
    .bk-done .doc {
      display: flex;
      gap: 0.75rem;
      align-items: center;
      margin-bottom: 0.85rem;
    }
    .bk-done .doc p {
      margin: 0.1rem 0 0;
    }
    .bk-done .doc strong {
      display: block;
    }
    .bk-done p.meta {
      display: flex;
    }
    .bk-done .facts {
      margin: 0;
      display: grid;
      gap: 0.6rem;
    }
    .bk-done .facts dt {
      font-size: 0.8rem;
      color: var(--text-muted);
    }
    .bk-done .facts dd {
      margin: 0.1rem 0 0;
      font-weight: 550;
      overflow-wrap: anywhere;
    }
    .bk-done .lines {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 0.75rem;
    }
    .bk-done .lines td {
      padding: 0.45rem 0;
      border-bottom: 1px solid var(--border);
    }
    .bk-done .lines .num {
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .bk-done .lines .disc td {
      color: var(--success);
    }
    .bk-done .lines .total td {
      border-bottom: 0;
      border-top: 2px solid var(--border-strong);
      font-weight: 800;
    }
    .bk-done .receipt p {
      margin: 0.2rem 0;
      overflow-wrap: anywhere;
    }
    .bk-done .receipt .sim-tag {
      margin-top: 0.6rem;
    }
    .bk-done .mono {
      font-family: var(--font-mono);
    }
    @media (max-width: 720px) {
      .bk-done .grid {
        grid-template-columns: 1fr;
      }
      .bk-done .hero h1 {
        font-size: 1.4rem;
      }
    }
    @media print {
      body:has(.bk-print-root) * {
        visibility: hidden;
      }
      body:has(.bk-print-root) .bk-print-root,
      body:has(.bk-print-root) .bk-print-root * {
        visibility: visible;
      }
      body:has(.bk-print-root) .bk-print-root {
        position: absolute;
        inset: 0 0 auto 0;
        padding: 0 1rem;
        color: #000;
      }
      .bk-print-root .no-print {
        display: none !important;
      }
      .bk-print-root .card {
        box-shadow: none !important;
        border: 1px solid #bbb !important;
        background: #fff !important;
        break-inside: avoid;
      }
      .bk-print-root .card {
        animation: none !important;
        opacity: 1 !important;
        transform: none !important;
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BookingConfirmedPage {
  private readonly appointments = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly patients = inject(PatientService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly confetti = inject(ConfettiService);
  protected readonly actions = inject(ApptActions);

  /** Route param. */
  readonly id = input<string>('');

  protected readonly responseHours = POLICIES.requestResponseHours;
  protected readonly joinEarly = POLICIES.videoJoinEarlyMinutes;

  private readonly check = viewChild<ElementRef<HTMLElement>>('check');

  protected readonly appt = computed(() => this.appointments.mine().find((a) => a.id === this.id()));
  protected readonly doctor = computed(() => this.doctors.byId(this.appt()?.doctorId));
  protected readonly spec = computed(() => this.doctors.specialization(this.doctor()?.specializationId));
  protected readonly payment = computed(() => this.appointments.payment(this.appt()?.paymentId));
  protected readonly where = computed(() => {
    const a = this.appt();
    return a ? this.actions.location(a) : '';
  });
  protected readonly relKey = computed(() => {
    const a = this.appt();
    const person = this.patients.people().find((p) => (p.memberId ?? null) === (a?.memberId ?? null));
    return relationKey(person?.relation ?? (a?.memberId ? 'other' : 'self'));
  });
  protected readonly reminderText = computed(() => {
    const m = this.appt()?.reminderMinutesBefore ?? 60;
    const key = `booking.reminder.${m}`;
    return this.i18n.has(key) ? this.i18n.t(key) : this.i18n.t('booking.reminder.60');
  });

  constructor() {
    let fired = false;
    effect(() => {
      const el = this.check()?.nativeElement;
      const a = this.appt();
      if (fired || !el || !a) return;
      fired = true;
      setTimeout(() => {
        if (a.status !== 'pending') this.confetti.fromElement(el, 90);
        document.getElementById('bk-done-title')?.focus({ preventScroll: true });
      }, 250);
    });
  }

  protected async copy(code: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(code);
      this.toast.success(this.i18n.t('common.copied'), code);
    } catch {
      this.toast.info(code);
    }
  }

  protected print(): void {
    window.print();
  }
}
