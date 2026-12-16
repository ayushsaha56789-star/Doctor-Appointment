import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  computed,
  forwardRef,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { NG_VALUE_ACCESSOR, type ControlValueAccessor } from '@angular/forms';
import { TPipe } from '@core/i18n/i18n.pipes';
import { registerDict } from '@core/i18n/i18n.service';
import type { DayPeriod, Slot, TimeHM, Tone } from '@models';
import { Time12Pipe } from '@shared/pipes/format.pipes';
import { EmptyState } from './empty-state';
import { Icon } from './icon';

registerDict({
  'slots.label': ['Choose a time', 'समय चुनें'],
  'slots.periodCount': ['{n} available', '{n} उपलब्ध'],
  'slots.periodOne': ['1 available', '1 उपलब्ध'],
  'slots.periodNone': ['All booked', 'सभी बुक'],
});

const PERIODS: readonly { period: DayPeriod; key: string; icon: string; tone: Tone }[] = [
  { period: 'morning', key: 'time.morning', icon: 'sunrise', tone: 'amber' },
  { period: 'afternoon', key: 'time.afternoon', icon: 'sun', tone: 'blue' },
  { period: 'evening', key: 'time.evening', icon: 'moon', tone: 'purple' },
];

let nextId = 0;

/**
 * Time slots for one day, grouped into morning / afternoon / evening. Built on
 * native radio buttons, so arrow keys move between free times and taken ones
 * are skipped. Shows an empty state when nothing is free.
 *
 * <me-slot-picker [slots]="slots()" [(value)]="time" (picked)="onSlot($event)">
 *   <button slot-empty class="btn btn-soft">Next available day</button>
 * </me-slot-picker>
 */
@Component({
  selector: 'me-slot-picker',
  imports: [EmptyState, Icon, TPipe, Time12Pipe],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => SlotPicker), multi: true }],
  template: `
    @if (loading()) {
      <div class="loading" aria-hidden="true">
        @for (g of [0, 1]; track g) {
          <span class="skeleton bar"></span>
          <div class="chips">
            @for (i of [0, 1, 2, 3, 4, 5]; track i) {
              <span class="skeleton chip"></span>
            }
          </div>
        }
      </div>
      <span class="sr-only" role="status">{{ 'common.loading' | t }}</span>
    } @else if (freeCount() === 0) {
      <me-empty-state
        compact
        icon="calendar-x"
        tone="amber"
        [title]="'slots.none' | t"
        [message]="'slots.noneHint' | t"
      >
        <ng-content select="[slot-empty]" />
      </me-empty-state>
    } @else {
      @for (view of [{ day: dayKey() }]; track view.day) {
        <div class="groups" role="radiogroup" [attr.aria-label]="label() || ('slots.label' | t)">
          @for (g of groups(); track g.period; let gi = $index) {
            <div class="group" role="group" [attr.aria-labelledby]="name + '-' + g.period" [style.--g]="gi">
              <div class="group-head" [id]="name + '-' + g.period">
                <span class="icon-tile sm" [class]="g.tone" aria-hidden="true">
                  <me-icon [name]="g.icon" [size]="16" />
                </span>
                <span class="period">{{ g.key | t }}</span>
                <span class="count" [class.none]="!g.free">
                  {{
                    g.free === 0
                      ? ('slots.periodNone' | t)
                      : g.free === 1
                        ? ('slots.periodOne' | t)
                        : ('slots.periodCount' | t: { n: g.free })
                  }}
                </span>
              </div>
              <div class="chips">
                @for (s of g.slots; track s.time; let i = $index) {
                  <label
                    class="slot"
                    [class.is-selected]="s.time === value()"
                    [class.is-off]="!s.available"
                    [attr.data-reason]="s.available ? null : (s.reason ?? 'blocked')"
                    [style.--i]="i"
                  >
                    <input
                      type="radio"
                      class="sr-only"
                      [name]="name"
                      [value]="s.time"
                      [checked]="s.time === value()"
                      [disabled]="!s.available || isDisabled()"
                      (change)="pick(s)"
                      (blur)="onTouched()"
                    />
                    <span class="time">{{ s.time | time12 }}</span>
                    @if (!s.available) {
                      <span class="sr-only">({{ 'slots.' + (s.reason ?? 'blocked') | t }})</span>
                    }
                    @if (s.time === value()) {
                      <me-icon class="tick" name="check" [size]="14" [stroke]="3" animate.enter="anim-pop" />
                    }
                  </label>
                }
              </div>
            </div>
          }
        </div>
      }
    }
  `,
  host: { class: 'me-slot-picker' },
  styles: `
    :host {
      display: block;
    }
    .groups {
      display: grid;
      gap: 1.25rem;
    }
    .group {
      animation: me-fade-up var(--dur-4) var(--ease-out) both;
      animation-delay: calc(var(--g, 0) * 70ms);
    }
    .group-head {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      margin-bottom: 0.65rem;
    }
    .period {
      font-weight: 700;
      color: var(--text);
    }
    .count {
      margin-left: auto;
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--success);
    }
    .count.none {
      color: var(--text-muted);
    }
    .chips {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(7rem, 1fr));
      gap: 0.5rem;
    }
    .slot {
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.35rem;
      min-height: 2.75rem;
      padding: 0.45rem 0.6rem;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--text);
      font-size: 0.9rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      cursor: pointer;
      user-select: none;
      animation: me-scale-in var(--dur-3) var(--ease-out) both;
      animation-delay: calc(var(--g, 0) * 70ms + min(var(--i, 0), 12) * 22ms);
      transition:
        background-color var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out),
        color var(--dur-2) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-spring);
    }
    .slot:not(.is-off):not(.is-selected):hover {
      border-color: var(--primary);
      background: var(--primary-soft);
      color: var(--primary-strong);
      transform: translateY(-2px);
    }
    .slot:not(.is-off):active {
      transform: scale(0.96);
    }
    .slot:has(input:focus-visible) {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .slot.is-selected {
      border-color: var(--primary);
      background: var(--primary);
      color: var(--on-primary);
      box-shadow: 0 8px 18px -8px color-mix(in srgb, var(--primary) 75%, transparent);
    }
    .slot.is-off {
      border-style: dashed;
      border-color: var(--border);
      background: var(--surface-2);
      color: var(--text-faint);
      cursor: not-allowed;
    }
    .slot[data-reason='booked'] .time {
      text-decoration: line-through;
    }
    .tick {
      margin-right: -0.15rem;
    }
    .loading {
      display: grid;
      gap: 0.75rem;
    }
    .bar {
      width: 9rem;
      height: 1.1rem;
      border-radius: var(--radius-full);
    }
    .chip {
      height: 2.75rem;
      border-radius: var(--radius-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SlotPicker implements ControlValueAccessor {
  /** Slots of one day, as computed by the schedule service. */
  readonly slots = input.required<readonly Slot[]>();
  /** Selected time (`HH:mm`). */
  readonly value = model<TimeHM | null>(null);
  readonly label = input('');
  readonly loading = input(false, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Show booked and past times (greyed out) as well as free ones. */
  readonly showUnavailable = input(true, { transform: booleanAttribute });
  readonly picked = output<Slot>();

  protected readonly name = `me-slots-${++nextId}`;
  private readonly formDisabled = signal(false);
  protected readonly isDisabled = computed(() => this.disabled() || this.formDisabled());

  protected readonly freeCount = computed(() => this.slots().filter((s) => s.available).length);
  /** Re-runs the entrance animation when another day's slots arrive. */
  protected readonly dayKey = computed(() => this.slots()[0]?.date ?? '');
  protected readonly groups = computed(() => {
    const shown = this.showUnavailable() ? this.slots() : this.slots().filter((s) => s.available);
    return PERIODS.map((p) => {
      const slots = shown.filter((s) => s.period === p.period);
      return { ...p, slots, free: slots.filter((s) => s.available).length };
    }).filter((g) => g.slots.length > 0);
  });

  private onChange: (value: TimeHM | null) => void = () => {};
  protected onTouched: () => void = () => {};

  protected pick(slot: Slot): void {
    if (!slot.available || this.isDisabled()) return;
    this.value.set(slot.time);
    this.onChange(slot.time);
    this.picked.emit(slot);
  }

  writeValue(value: TimeHM | null): void {
    this.value.set(value || null);
  }
  registerOnChange(fn: (value: TimeHM | null) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
  }
}
