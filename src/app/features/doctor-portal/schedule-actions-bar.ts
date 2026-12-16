import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '@core/i18n/i18n.pipes';
import { Appointment } from '@models';
import { Icon } from '@shared/ui/icon';
import { Menu } from '@shared/ui/menu';
import { ScheduleActions } from './schedule-actions';
import './portal-schedule.i18n';

/**
 * The buttons a doctor can use on one appointment. `compact` keeps the primary
 * action visible and tucks the rest into a menu; `full` shows every action.
 */
@Component({
  selector: 'me-schedule-actions',
  imports: [RouterLink, TPipe, Icon, Menu],
  template: `
    @let a = appt();
    @switch (a.status) {
      @case ('pending') {
        <button type="button" class="btn btn-sm btn-success" [disabled]="busy()" (click)="actions.accept(a)">
          @if (busy()) {
            <span class="spinner" aria-hidden="true"></span>
          } @else {
            <me-icon name="check" [size]="16" />
          }
          {{ 'drs.accept' | t }}
        </button>
        <button type="button" class="btn btn-sm btn-danger-soft" [disabled]="busy()" (click)="actions.reject(a)">
          <me-icon name="x" [size]="16" />
          {{ 'drs.reject' | t }}
        </button>
        @if (layout() === 'full') {
          <a class="btn btn-sm btn-ghost" [routerLink]="['/doctor/patients', a.patientId]">
            <me-icon name="user" [size]="16" />
            {{ 'drs.viewPatient' | t }}
          </a>
        }
      }
      @case ('confirmed') {
        @if (actions.canJoin(a)) {
          <a class="btn btn-sm btn-gradient" [routerLink]="['/consultation', a.id]">
            <me-icon name="video" [size]="16" />
            {{ 'drs.join' | t }}
          </a>
        }
        <a class="btn btn-sm btn-soft" [routerLink]="['/doctor/consult', a.id]">
          <me-icon name="stethoscope" [size]="16" />
          {{ 'drs.consult' | t }}
        </a>
        @if (layout() === 'full') {
          @if (actions.canComplete(a)) {
            <button type="button" class="btn btn-sm btn-success" [disabled]="busy()" (click)="actions.complete(a)">
              @if (busy()) {
                <span class="spinner" aria-hidden="true"></span>
              } @else {
                <me-icon name="check-check" [size]="16" />
              }
              {{ 'drs.complete' | t }}
            </button>
          }
          @if (actions.canNoShow(a)) {
            <button type="button" class="btn btn-sm btn-secondary" [disabled]="busy()" (click)="actions.noShow(a)">
              <me-icon name="user-x" [size]="16" />
              {{ 'drs.noShow' | t }}
            </button>
          }
          @if (actions.canCancel(a)) {
            <button type="button" class="btn btn-sm btn-danger-soft" [disabled]="busy()" (click)="actions.cancel(a)">
              <me-icon name="ban" [size]="16" />
              {{ 'drs.cancel' | t }}
            </button>
          }
          <a class="btn btn-sm btn-ghost" [routerLink]="['/doctor/patients', a.patientId]">
            <me-icon name="user" [size]="16" />
            {{ 'drs.viewPatient' | t }}
          </a>
        } @else {
          @if (busy()) {
            <span class="spinner busy" role="status" [attr.aria-label]="'common.loading' | t"></span>
          }
          <me-menu icon="more-horizontal" [label]="'drs.more' | t: { name: a.patientName }" align="end" triggerClass="icon-btn sm bordered">
            @if (actions.canComplete(a)) {
              <button type="button" class="me-menu-item" [disabled]="busy()" (click)="actions.complete(a)">
                <me-icon name="check-check" [size]="18" />{{ 'drs.complete' | t }}
              </button>
            }
            @if (actions.canNoShow(a)) {
              <button type="button" class="me-menu-item" [disabled]="busy()" (click)="actions.noShow(a)">
                <me-icon name="user-x" [size]="18" />{{ 'drs.noShow' | t }}
              </button>
            }
            @if (actions.canCancel(a)) {
              <button type="button" class="me-menu-item danger" [disabled]="busy()" (click)="actions.cancel(a)">
                <me-icon name="ban" [size]="18" />{{ 'drs.cancel' | t }}
              </button>
            }
            <a class="me-menu-item" [routerLink]="['/doctor/patients', a.patientId]">
              <me-icon name="user" [size]="18" />{{ 'drs.viewPatient' | t }}
            </a>
          </me-menu>
        }
      }
      @case ('completed') {
        <a class="btn btn-sm btn-soft" [routerLink]="['/doctor/consult', a.id]">
          <me-icon name="file-text" [size]="16" />
          {{ 'drs.consult' | t }}
        </a>
        <a class="btn btn-sm btn-ghost" [routerLink]="['/doctor/patients', a.patientId]">
          <me-icon name="user" [size]="16" />
          {{ 'drs.viewPatient' | t }}
        </a>
      }
      @default {
        <a class="btn btn-sm btn-ghost" [routerLink]="['/doctor/patients', a.patientId]">
          <me-icon name="user" [size]="16" />
          {{ 'drs.viewPatient' | t }}
        </a>
      }
    }
  `,
  host: { class: 'me-schedule-actions' },
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    .busy {
      color: var(--primary);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleActionsBar {
  protected readonly actions = inject(ScheduleActions);

  readonly appt = input.required<Appointment>();
  readonly layout = input<'compact' | 'full'>('compact');

  protected readonly busy = computed(() => this.actions.busy().has(this.appt().id));
}
