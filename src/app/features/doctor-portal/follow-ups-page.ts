import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ClockService } from '@core/clock.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { Appointment, ISODate } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { isApiError } from '@services/db.service';
import { DateLabelPipe, Time12Pipe } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { EmptyState } from '@shared/ui/empty-state';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { PageHeader } from '@shared/ui/page-header';
import { Segmented, SegmentOption } from '@shared/ui/segmented';
import { StatCard } from '@shared/ui/stat-card';
import { StatusBadge } from '@shared/ui/status-badge';
import { addDays, daysBetween } from '@shared/utils/dates';
import { followUpValidator } from './clinical-rx-form';
import './portal-clinical.i18n';

type FuState = 'upcoming' | 'overdue' | 'booked' | 'unset';

interface FuRow {
  origin: Appointment;
  state: FuState;
  /** Suggested follow-up date (missing when the patient booked one without a suggestion). */
  due?: ISODate;
  /** Days from today to `due` (negative when overdue). */
  delta?: number;
  booking?: Appointment;
}

/** Bookings that still count as "the follow-up was booked". */
const LIVE = new Set(['pending', 'confirmed', 'completed']);
/** Visits that can carry a suggested follow-up. */
const ORIGIN = new Set(['confirmed', 'completed']);
/** How far back completed visits without a follow-up are listed. */
const UNSET_WINDOW_DAYS = 60;

/** /doctor/follow-ups — suggested follow-ups: due, overdue and booked, plus recent visits without one. */
@Component({
  selector: 'me-follow-ups-page',
  imports: [ReactiveFormsModule, RouterLink, TPipe, DateLabelPipe, Time12Pipe, Avatar, EmptyState, FieldError, Icon, Modal, PageHeader, Segmented, StatCard, StatusBadge],
  template: `
    <div class="container">
      <me-page-header [title]="'drc.fu.title' | t" [description]="'drc.fu.desc' | t" icon="calendar-plus" />

      <div class="stats grid-3">
        <me-stat-card [label]="'drc.fu.statUpcoming' | t" [value]="count('upcoming')" icon="calendar-clock" tone="blue" [hint]="'drc.fu.statUpcomingHint' | t" />
        <me-stat-card [label]="'drc.fu.statOverdue' | t" [value]="count('overdue')" icon="triangle-alert" tone="amber" [hint]="'drc.fu.statOverdueHint' | t" />
        <me-stat-card [label]="'drc.fu.statBooked' | t" [value]="count('booked')" icon="calendar-check" tone="green" [hint]="'drc.fu.statBookedHint' | t" />
      </div>

      <div class="bar">
        <me-segmented [options]="tabOptions()" [value]="tab()" (valueChange)="setTab($event)" [label]="'drc.fu.show' | t" />
      </div>

      <p class="sr-only" aria-live="polite">{{ (shown().length === 1 ? 'common.oneResult' : 'common.results') | t: { n: shown().length } }}</p>

      @if (!shown().length) {
        <me-empty-state [icon]="emptyIcon()" [title]="'drc.fu.empty.' + tab() | t" [message]="'drc.fu.emptyMsg.' + tab() | t: { n: unsetWindow }" />
      } @else {
        <ul class="list-plain list">
          @for (r of shown(); track r.origin.id; let i = $index) {
            <li class="card fu" [class]="'s-' + r.state" animate.enter="anim-fade-up" [style.--i]="i">
              <div class="who">
                <me-avatar [name]="r.origin.patientName" [size]="44" />
                <div class="who-text">
                  <h2 class="name">
                    <a [routerLink]="['/doctor/patients', r.origin.patientId]" [queryParams]="r.origin.memberId ? { member: r.origin.memberId } : {}">{{ r.origin.patientName }}</a>
                  </h2>
                  <p class="tiny muted">
                    {{ 'drc.fu.after' | t: { date: (r.origin.date | dateLabel: 'medium') } }} · {{ r.origin.code }}
                  </p>
                  <p class="small reason">{{ r.origin.reason }}</p>
                </div>
              </div>

              <div class="when">
                @switch (r.state) {
                  @case ('upcoming') {
                    <span class="badge info">{{ 'drc.fu.state.upcoming' | t }}</span>
                    <p class="strong">{{ r.due! | dateLabel: 'medium' }}</p>
                    <p class="tiny muted">{{ (r.delta === 0 ? 'drc.fu.dueToday' : 'drc.fu.inN') | t: { n: r.delta } }}</p>
                  }
                  @case ('overdue') {
                    <span class="badge warning">{{ 'drc.fu.state.overdue' | t }}</span>
                    <p class="strong">{{ r.due! | dateLabel: 'medium' }}</p>
                    <p class="tiny overdue">{{ 'drc.fu.overdueN' | t: { n: -(r.delta ?? 0) } }}</p>
                  }
                  @case ('booked') {
                    <span class="badge success">{{ 'drc.fu.state.booked' | t }}</span>
                    @if (r.booking; as b) {
                      <p class="strong">{{ b.date | dateLabel: 'medium' }}, {{ b.time | time12 }}</p>
                      <p class="tiny muted row-gap">
                        <me-status-badge [status]="b.status" />
                        @if (r.due) {
                          <span>{{ 'drc.fu.suggested' | t: { date: (r.due | dateLabel: 'dayMonth') } }}</span>
                        }
                      </p>
                    }
                  }
                  @default {
                    <span class="badge">{{ 'drc.fu.state.unset' | t }}</span>
                    <p class="tiny muted">{{ 'drc.fu.unsetHint' | t }}</p>
                  }
                }
              </div>

              <div class="actions">
                @if (r.state === 'booked' && r.booking; as b) {
                  @if (b.status === 'pending') {
                    <a class="btn btn-soft btn-sm" routerLink="/doctor/requests">{{ 'drc.detail.reviewRequest' | t }}</a>
                  } @else {
                    <a class="btn btn-soft btn-sm" [routerLink]="['/doctor/consult', b.id]"><me-icon name="notebook-pen" [size]="16" />{{ 'drc.openConsult' | t }}</a>
                  }
                } @else {
                  <button type="button" class="btn btn-sm" [class.btn-primary]="r.state === 'unset'" [class.btn-soft]="r.state !== 'unset'" (click)="openSchedule(r)">
                    <me-icon [name]="r.state === 'unset' ? 'calendar-plus' : 'pencil'" [size]="16" />{{ (r.state === 'unset' ? 'drc.fu.schedule' : 'drc.fu.change') | t }}
                  </button>
                }
                <a class="btn btn-ghost btn-sm" [routerLink]="['/doctor/consult', r.origin.id]" [attr.aria-label]="'drc.fu.visitFor' | t: { name: r.origin.patientName }">
                  <me-icon name="file-text" [size]="16" />{{ 'drc.fu.visit' | t }}
                </a>
              </div>
            </li>
          }
        </ul>
      }

      <p class="tiny muted inapp"><me-icon name="info" [size]="14" />{{ 'drc.fu.inApp' | t }}</p>

      <me-modal [(open)]="modalOpen" [title]="(target()?.due ? 'drc.fu.changeTitle' : 'drc.fu.scheduleTitle') | t" [subtitle]="target()?.origin?.patientName ?? ''" icon="calendar-plus" size="sm">
        <form id="fu-form" [formGroup]="form" (ngSubmit)="save()" novalidate>
          @if (target(); as t) {
            <p class="small muted">{{ 'drc.fu.after' | t: { date: (t.origin.date | dateLabel: 'medium') } }} · {{ t.origin.reason }}</p>
          }
          <div class="field">
            <label class="field-label" for="fu-date">{{ 'drc.consult.followUp' | t }}</label>
            <input id="fu-date" class="input" type="date" formControlName="date" [min]="minDate()" [max]="maxDate()" aria-describedby="fu-date-err" aria-required="true" />
            <me-field-error id="fu-date-err" [control]="form.controls.date" [force]="submitted()" [messages]="fuMessages()" />
          </div>
          <div class="chips" role="group" [attr.aria-label]="'drc.consult.quickFollowUp' | t">
            @for (d of presets; track d) {
              <button type="button" class="chip" (click)="preset(d)">{{ 'drc.consult.inDays' | t: { n: d } }}</button>
            }
          </div>
          <p class="tiny muted note"><me-icon name="bell" [size]="14" />{{ 'drc.fu.notifyNote' | t }}</p>
        </form>
        <div modal-footer class="foot">
          <button type="button" class="btn btn-ghost" (click)="modalOpen.set(false)">{{ 'common.cancel' | t }}</button>
          <button type="submit" form="fu-form" class="btn btn-primary" [disabled]="busy()" [attr.aria-busy]="busy()">
            @if (busy()) {
              <me-icon name="loader" [size]="18" class="spin" />{{ 'drc.consult.saving' | t }}
            } @else {
              <me-icon name="check" [size]="18" />{{ 'drc.fu.save' | t }}
            }
          </button>
        </div>
      </me-modal>
    </div>
  `,
  styles: `
    .stats {
      margin-bottom: 1.25rem;
    }
    .bar {
      margin-bottom: 1rem;
      overflow-x: auto;
      padding-bottom: 2px;
    }
    .list {
      display: grid;
      gap: 0.85rem;
    }
    .fu {
      display: grid;
      gap: 0.85rem 1.25rem;
      grid-template-columns: minmax(0, 1fr);
      padding: 1rem 1.1rem;
      border-left: 4px solid var(--border);
      animation-delay: calc(var(--i, 0) * 40ms);
      transition:
        transform 0.15s,
        box-shadow 0.15s;
    }
    .fu:hover {
      transform: translateY(-2px);
      box-shadow: var(--shadow-md);
    }
    .s-upcoming {
      border-left-color: var(--info, var(--primary));
    }
    .s-overdue {
      border-left-color: var(--warning);
    }
    .s-booked {
      border-left-color: var(--success);
    }
    @media (min-width: 820px) {
      .fu {
        grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) auto;
        align-items: center;
      }
    }
    .who {
      display: flex;
      gap: 0.75rem;
      align-items: flex-start;
      min-width: 0;
    }
    .who-text {
      min-width: 0;
    }
    .who-text p {
      margin: 0.1rem 0 0;
    }
    .name {
      font-size: 1rem;
      margin: 0;
      overflow-wrap: anywhere;
    }
    .name a {
      color: inherit;
      text-decoration: none;
    }
    .name a:hover {
      color: var(--primary);
      text-decoration: underline;
    }
    .reason {
      color: var(--text-muted);
      overflow-wrap: anywhere;
    }
    .when p {
      margin: 0.3rem 0 0;
    }
    .overdue {
      color: var(--warning);
      font-weight: 700;
    }
    .row-gap {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    @media (min-width: 820px) {
      .actions {
        flex-direction: column;
        align-items: stretch;
      }
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }
    .chips .chip {
      cursor: pointer;
    }
    .note,
    .inapp {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: 1rem 0 0;
    }
    .inapp {
      margin-top: 1.5rem;
    }
    .foot {
      display: flex;
      justify-content: flex-end;
      gap: 0.6rem;
      width: 100%;
    }
    .spin {
      animation: drc-fu-spin 0.9s linear infinite;
    }
    @keyframes drc-fu-spin {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .spin {
        animation: none;
      }
      .fu:hover {
        transform: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FollowUpsPage {
  private readonly appts = inject(AppointmentService);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly presets = [7, 14, 30];
  protected readonly unsetWindow = UNSET_WINDOW_DAYS;
  protected readonly tab = signal<FuState>('upcoming');
  protected readonly modalOpen = signal(false);
  protected readonly target = signal<FuRow | null>(null);
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);

  protected readonly form = this.fb.group({
    date: ['', [Validators.required, followUpValidator(() => this.clock.today())]],
  });

  protected readonly minDate = computed(() => addDays(this.clock.today(), 1));
  protected readonly maxDate = computed(() => addDays(this.clock.today(), 365));
  protected readonly fuMessages = computed(() => ({
    followUpPast: this.i18n.t('drc.consult.fuPast'),
    followUpFar: this.i18n.t('drc.consult.fuFar'),
  }));

  protected readonly rows = computed<FuRow[]>(() => {
    const today = this.clock.today();
    const mine = this.appts.doctorMine();
    const byOrigin = new Map<string, Appointment>();
    for (const b of mine) {
      if (!b.followUpOf || !LIVE.has(b.status)) continue;
      const prev = byOrigin.get(b.followUpOf);
      // Keep the earliest live booking for each origin.
      if (!prev || b.date < prev.date || (b.date === prev.date && b.time < prev.time)) byOrigin.set(b.followUpOf, b);
    }
    const out: FuRow[] = [];
    const seen = new Set<string>();
    for (const a of mine) {
      if (!ORIGIN.has(a.status)) continue;
      const booking = byOrigin.get(a.id);
      if (booking) {
        out.push({ origin: a, state: 'booked', due: a.followUpDate, booking });
        seen.add(a.id);
        continue;
      }
      if (a.followUpDate) {
        const delta = daysBetween(today, a.followUpDate);
        out.push({ origin: a, state: delta < 0 ? 'overdue' : 'upcoming', due: a.followUpDate, delta });
        seen.add(a.id);
        continue;
      }
      if (a.status === 'completed' && daysBetween(a.date, today) <= UNSET_WINDOW_DAYS && !a.followUpOf) {
        out.push({ origin: a, state: 'unset' });
      }
    }
    // A patient may book a follow-up for a visit that is older than the window or not yet completed.
    for (const [originId, booking] of byOrigin) {
      if (seen.has(originId)) continue;
      const origin = this.appts.byId(originId);
      if (origin && origin.doctorId === booking.doctorId && !out.some((r) => r.origin.id === originId)) {
        out.push({ origin, state: 'booked', due: origin.followUpDate, booking });
      }
    }
    return out;
  });

  protected readonly shown = computed(() => {
    const t = this.tab();
    const list = this.rows().filter((r) => r.state === t);
    switch (t) {
      case 'upcoming':
        return list.sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
      case 'overdue':
        return list.sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''));
      case 'booked':
        return list.sort((a, b) => (a.booking?.date ?? '').localeCompare(b.booking?.date ?? '') || (a.booking?.time ?? '').localeCompare(b.booking?.time ?? ''));
      default:
        return list.sort((a, b) => b.origin.date.localeCompare(a.origin.date));
    }
  });

  protected readonly tabOptions = computed<SegmentOption[]>(() => [
    { value: 'upcoming', label: `${this.i18n.t('drc.fu.tab.upcoming')} (${this.count('upcoming')})` },
    { value: 'overdue', label: `${this.i18n.t('drc.fu.tab.overdue')} (${this.count('overdue')})` },
    { value: 'booked', label: `${this.i18n.t('drc.fu.tab.booked')} (${this.count('booked')})` },
    { value: 'unset', label: `${this.i18n.t('drc.fu.tab.unset')} (${this.count('unset')})` },
  ]);

  protected readonly emptyIcon = computed(() => ({ upcoming: 'calendar-clock', overdue: 'circle-check', booked: 'calendar-check', unset: 'check-check' })[this.tab()]);

  protected setTab(v: string | null): void {
    if (v) this.tab.set(v as FuState);
  }

  protected count(state: FuState): number {
    return this.rows().filter((r) => r.state === state).length;
  }

  protected openSchedule(r: FuRow): void {
    this.target.set(r);
    this.submitted.set(false);
    this.form.reset({ date: r.due && r.due > this.clock.today() ? r.due : addDays(this.clock.today(), 14) });
    this.modalOpen.set(true);
  }

  protected preset(days: number): void {
    this.form.controls.date.setValue(addDays(this.clock.today(), days));
    this.form.controls.date.markAsDirty();
  }

  protected async save(): Promise<void> {
    const r = this.target();
    if (!r || this.busy()) return;
    this.submitted.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    const date = this.form.controls.date.value;
    this.busy.set(true);
    try {
      await this.appts.scheduleFollowUp(r.origin.id, date);
      this.modalOpen.set(false);
      this.toast.success(this.i18n.t('drc.fu.saved'), this.i18n.t('drc.fu.savedMsg', { name: r.origin.patientName }));
      this.tab.set(daysBetween(this.clock.today(), date) < 0 ? 'overdue' : 'upcoming');
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('drc.consult.saveFailed'));
    } finally {
      this.busy.set(false);
    }
  }
}
