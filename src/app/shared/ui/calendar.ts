import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  booleanAttribute,
  computed,
  forwardRef,
  inject,
  input,
  linkedSignal,
  model,
  numberAttribute,
  output,
  signal,
} from '@angular/core';
import { NG_VALUE_ACCESSOR, type ControlValueAccessor } from '@angular/forms';
import { ClockService } from '@core/clock.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService, registerDict } from '@core/i18n/i18n.service';
import type { DayAvailability, ISODate, Lang } from '@models';
import { addDays, addMonths, monthMatrix, parseISODate, toISODate } from '@shared/utils/dates';
import { formatDate } from '@shared/utils/format';
import { Icon } from './icon';

registerDict({
  'calendar.jumpToday': ['Today', 'आज'],
  'calendar.jumpTodayLabel': ['Go to today', 'आज पर जाएँ'],
  'calendar.legend': ['What the marks mean', 'निशानों का मतलब'],
  'calendar.todayPrefix': ['Today, {date}', 'आज, {date}'],
  'calendar.selected': ['{label}, selected', '{label}, चुना गया'],
  'calendar.oneSlotLeft': ['1 slot available', '1 स्लॉट उपलब्ध'],
  'calendar.outOfRange': ['Not open for booking', 'बुकिंग के लिए उपलब्ध नहीं'],
});

type DayState = 'available' | 'few' | 'full' | 'off' | 'none';

interface CalendarDay {
  iso: ISODate;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  state: DayState;
  disabled: boolean;
  label: string;
}

/** Any Sunday, for weekday names (the grid starts on Sunday, as Indian calendars do). */
const A_SUNDAY: ISODate = '2023-01-01';
const monthKey = (iso: ISODate): ISODate => `${iso.slice(0, 7)}-01`;

/** The same day of the month `n` months away, clamped to that month's length. */
function shiftMonths(iso: ISODate, n: number): ISODate {
  const from = parseISODate(iso);
  const target = addMonths(from, n);
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(from.getDate(), lastDay));
  return toISODate(target);
}

let nextId = 0;

/**
 * Month calendar for picking a date. Pass `availability` to mark how busy each
 * day is (dot = free slots, amber = few left, struck through = full) and to
 * block fully booked or non-working days.
 *
 * <me-calendar [(value)]="date" [min]="today" [max]="lastBookable" [availability]="days()" />
 * Also works as a form control: <me-calendar formControlName="date" />
 *
 * Keyboard (WAI-ARIA date grid): arrows move by day/week, Home/End to the week's
 * start/end, PageUp/PageDown by month (Shift: by year), Enter/Space picks.
 */
@Component({
  selector: 'me-calendar',
  imports: [Icon, TPipe],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => Calendar), multi: true }],
  template: `
    <div class="head">
      <div class="title" [id]="titleId" aria-live="polite">{{ monthLabel() }}</div>
      @if (showTodayJump()) {
        <button
          type="button"
          class="btn btn-ghost btn-sm today-jump"
          animate.enter="anim-pop"
          [attr.aria-label]="'calendar.jumpTodayLabel' | t"
          (click)="goToday()"
        >
          {{ 'calendar.jumpToday' | t }}
        </button>
      }
      <button
        type="button"
        class="icon-btn"
        [disabled]="!canPrev()"
        [attr.aria-label]="'calendar.prevMonth' | t"
        (click)="go(-1)"
      >
        <me-icon name="chevron-left" />
      </button>
      <button
        type="button"
        class="icon-btn"
        [disabled]="!canNext()"
        [attr.aria-label]="'calendar.nextMonth' | t"
        (click)="go(1)"
      >
        <me-icon name="chevron-right" />
      </button>
    </div>

    @if (loading()) {
      <div class="loading-bar" aria-hidden="true"><span></span></div>
    }

    <div
      class="grid"
      role="grid"
      [attr.aria-labelledby]="titleId"
      [attr.aria-busy]="loading() || null"
      [attr.aria-disabled]="isDisabled() || null"
      (keydown)="onKey($event)"
    >
      <div class="row weekdays" role="row">
        @for (w of weekdays(); track $index) {
          <div class="wd" role="columnheader" [attr.aria-label]="w.long">
            <span aria-hidden="true">{{ w.short }}</span>
          </div>
        }
      </div>
      @for (view of [{ key: viewKey() }]; track view.key) {
        <div class="weeks" role="rowgroup" [animate.enter]="'cal-' + dir()">
          @for (week of weeks(); track $index) {
            <div class="row" role="row">
              @for (d of week; track d.iso) {
                <div
                  class="cell"
                  role="gridcell"
                  [attr.aria-selected]="d.inMonth ? d.iso === value() : null"
                >
                  @if (d.inMonth) {
                    <button
                      type="button"
                      class="day"
                      data-no-ripple
                      [attr.data-date]="d.iso"
                      [attr.data-state]="d.state"
                      [class.today]="d.isToday"
                      [class.selected]="d.iso === value()"
                      [attr.aria-disabled]="d.disabled || isDisabled() || null"
                      [attr.aria-current]="d.isToday ? 'date' : null"
                      [attr.aria-label]="d.iso === value() ? ('calendar.selected' | t: { label: d.label }) : d.label"
                      [tabIndex]="d.iso === tabDate() ? 0 : -1"
                      (click)="pick(d)"
                    >
                      <span class="num">{{ d.day }}</span>
                      @if (d.state === 'available' || d.state === 'few') {
                        <span class="mark" aria-hidden="true"></span>
                      }
                    </button>
                  } @else {
                    <span class="outside" aria-hidden="true">{{ d.day }}</span>
                  }
                </div>
              }
            </div>
          }
        </div>
      }
    </div>

    @if (legend() && availability()) {
      <ul class="legend" [attr.aria-label]="'calendar.legend' | t">
        <li><span class="key key-available" aria-hidden="true"></span>{{ 'calendar.available' | t }}</li>
        <li><span class="key key-few" aria-hidden="true"></span>{{ 'calendar.few' | t }}</li>
        <li><span class="key key-full" aria-hidden="true">8</span>{{ 'calendar.full' | t }}</li>
      </ul>
    }
  `,
  host: { class: 'me-calendar' },
  styles: `
    :host {
      display: block;
      container: calendar / inline-size;
      max-width: 26rem;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin-bottom: 0.75rem;
    }
    .title {
      flex: 1;
      min-width: 0;
      padding-left: 0.4rem;
      font-family: var(--font-display);
      font-size: 1.05rem;
      font-weight: 700;
      color: var(--text);
    }
    .today-jump {
      min-height: 2rem;
      padding-inline: 0.7rem;
    }
    .loading-bar {
      height: 3px;
      margin: -0.45rem 0 0.4rem;
      overflow: hidden;
      border-radius: var(--radius-full);
      background: var(--primary-soft);
      span {
        display: block;
        height: 100%;
        background: var(--primary);
        border-radius: inherit;
        animation: me-indeterminate 1.1s var(--ease-in-out) infinite;
      }
    }
    .grid {
      display: grid;
      gap: 0.2rem;
    }
    .grid[aria-busy='true'] .weeks {
      opacity: 0.55;
      transition: opacity var(--dur-2) var(--ease-out);
    }
    .row {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 0.2rem;
    }
    .weeks {
      display: grid;
      gap: 0.2rem;
    }
    .cal-next {
      --from-x: 28px;
      animation: me-slide-x-in var(--dur-3) var(--ease-out) both;
    }
    .cal-prev {
      --from-x: -28px;
      animation: me-slide-x-in var(--dur-3) var(--ease-out) both;
    }
    .cal-none {
      animation: me-fade-in var(--dur-3) var(--ease-out) both;
    }
    .wd {
      padding: 0.2rem 0 0.35rem;
      text-align: center;
      font-size: 0.72rem;
      font-weight: 700;
      letter-spacing: 0.03em;
      color: var(--text-muted);
    }
    .cell {
      display: grid;
      place-items: center;
      min-width: 0;
    }
    .day {
      position: relative;
      display: grid;
      place-items: center;
      width: 100%;
      max-width: 2.85rem;
      aspect-ratio: 1;
      padding: 0;
      border: 0;
      border-radius: 0.8rem;
      background: none;
      color: var(--text);
      font: inherit;
      font-size: 0.92rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      transition:
        background-color var(--dur-2) var(--ease-out),
        color var(--dur-2) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-spring);
    }
    .day:not([aria-disabled]):hover {
      background: var(--primary-soft);
      color: var(--primary-strong);
    }
    .day:not([aria-disabled]):active {
      transform: scale(0.9);
    }
    .day:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .day.today {
      color: var(--primary-strong);
      box-shadow: inset 0 0 0 1.5px var(--primary);
    }
    .day.selected,
    .day.selected:hover {
      background: var(--primary);
      color: var(--on-primary);
      box-shadow: 0 6px 14px -6px color-mix(in srgb, var(--primary) 70%, transparent);
      animation: day-pop var(--dur-3) var(--ease-spring);
    }
    .day[aria-disabled] {
      color: var(--text-faint);
      cursor: not-allowed;
    }
    .day[data-state='full'] .num {
      text-decoration: line-through;
      text-decoration-thickness: 1.5px;
    }
    .mark {
      position: absolute;
      bottom: 14%;
      left: 50%;
      width: 0.3rem;
      height: 0.3rem;
      margin-left: -0.15rem;
      border-radius: 50%;
      background: var(--success);
    }
    .day[data-state='few'] .mark {
      background: var(--warning-solid);
    }
    .day.selected .mark {
      background: currentColor;
    }
    .outside {
      font-size: 0.85rem;
      font-weight: 500;
      color: var(--text-faint);
      opacity: 0.5;
      font-variant-numeric: tabular-nums;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem 1rem;
      margin: 0.9rem 0 0;
      padding: 0.75rem 0 0;
      border-top: 1px solid var(--border);
      list-style: none;
      font-size: 0.8rem;
      color: var(--text-muted);
      li {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
      }
    }
    .key {
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 50%;
    }
    .key-available {
      background: var(--success);
    }
    .key-few {
      background: var(--warning-solid);
    }
    .key-full {
      width: auto;
      height: auto;
      border-radius: 0;
      font-size: 0.75rem;
      font-weight: 700;
      color: var(--text-faint);
      text-decoration: line-through;
    }
    @container calendar (max-width: 300px) {
      .day {
        font-size: 0.82rem;
        border-radius: 0.6rem;
      }
      .wd {
        font-size: 0.66rem;
      }
    }
    @keyframes day-pop {
      0% {
        transform: scale(0.82);
      }
      60% {
        transform: scale(1.08);
      }
      100% {
        transform: scale(1);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Calendar implements ControlValueAccessor {
  private readonly i18n = inject(I18nService);
  private readonly clock = inject(ClockService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  /** Selected date (`YYYY-MM-DD`). */
  readonly value = model<ISODate | null>(null);
  /** Earliest selectable date, e.g. today. */
  readonly min = input<ISODate | null>(null);
  /** Latest selectable date, e.g. 60 days ahead. */
  readonly max = input<ISODate | null>(null);
  /** Free slots per day; days that are not working or have no free slots are blocked. */
  readonly availability = input<readonly DayAvailability[] | null>(null);
  /** At or below this many free slots a day shows "few left". */
  readonly few = input(3, { transform: numberAttribute });
  /** Extra rule: return false to block a date. */
  readonly dateFilter = input<((date: ISODate) => boolean) | null>(null);
  readonly legend = input(true, { transform: booleanAttribute });
  readonly loading = input(false, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  /** Emits the first day (`YYYY-MM-01`) of the month shown after navigating. */
  readonly monthChange = output<ISODate>();

  protected readonly titleId = `me-calendar-${++nextId}`;
  protected readonly dir = signal<'next' | 'prev' | 'none'>('none');
  private readonly formDisabled = signal(false);
  protected readonly isDisabled = computed(() => this.disabled() || this.formDisabled());

  /** First day of the month on screen; follows the value until the user navigates. */
  protected readonly viewKey = linkedSignal(() => monthKey(this.value() ?? this.clamp(this.clock.today())));
  /** The day that holds keyboard focus (roving tabindex). */
  private readonly focused = linkedSignal<ISODate>(() => this.value() ?? this.clamp(this.clock.today()));

  private readonly byDate = computed(() => {
    const map = new Map<ISODate, DayAvailability>();
    for (const day of this.availability() ?? []) map.set(day.date, day);
    return map;
  });

  protected readonly monthLabel = computed(() => formatDate(this.viewKey(), 'month', this.i18n.lang()));

  protected readonly weekdays = computed(() => {
    const lang = this.i18n.lang();
    return Array.from({ length: 7 }, (_, i) => {
      const iso = addDays(A_SUNDAY, i);
      return { short: formatDate(iso, 'weekdayShort', lang), long: formatDate(iso, 'weekday', lang) };
    });
  });

  protected readonly weeks = computed<CalendarDay[][]>(() => {
    const key = this.viewKey();
    const month = key.slice(0, 7);
    const today = this.clock.today();
    const map = this.byDate();
    const known = this.availability() !== null;
    const filter = this.dateFilter();
    const lang = this.i18n.lang();
    return monthMatrix(parseISODate(key)).map((week) =>
      week.map((iso) => {
        const inMonth = iso.slice(0, 7) === month;
        const info = map.get(iso);
        const state = known ? this.stateOf(info) : 'none';
        const inRange = this.inRange(iso);
        const disabled = !inRange || state === 'full' || state === 'off' || (filter ? !filter(iso) : false);
        return {
          iso,
          day: Number(iso.slice(8)),
          inMonth,
          isToday: iso === today,
          state,
          disabled,
          label: inMonth ? this.labelFor(iso, iso === today, state, inRange, disabled, info, lang) : '',
        };
      }),
    );
  });

  protected readonly canPrev = computed(() => {
    const min = this.min();
    return !min || addDays(this.viewKey(), -1) >= min;
  });
  protected readonly canNext = computed(() => {
    const max = this.max();
    return !max || toISODate(addMonths(parseISODate(this.viewKey()), 1)) <= max;
  });

  protected readonly showTodayJump = computed(() => {
    const today = this.clock.today();
    return monthKey(today) !== this.viewKey() && this.inRange(today);
  });

  /** Which day button is in the tab order. */
  protected readonly tabDate = computed(() => {
    const month = this.viewKey().slice(0, 7);
    const inView = (iso: ISODate | null): iso is ISODate => !!iso && iso.slice(0, 7) === month;
    const focused = this.focused();
    if (inView(focused)) return focused;
    const value = this.value();
    if (inView(value)) return value;
    const today = this.clock.today();
    if (inView(today) && this.inRange(today)) return today;
    const first = this.clamp(this.viewKey());
    return inView(first) ? first : this.viewKey();
  });

  private onChange: (value: ISODate | null) => void = () => {};
  private onTouched: () => void = () => {};

  protected go(months: number): void {
    const key = toISODate(addMonths(parseISODate(this.viewKey()), months));
    this.showMonth(key, months > 0 ? 'next' : 'prev');
    this.focused.set(this.clamp(shiftMonths(this.focused(), months)));
  }

  protected goToday(): void {
    const today = this.clock.today();
    this.showMonth(monthKey(today), today > this.viewKey() ? 'next' : 'prev');
    this.focused.set(today);
  }

  protected pick(day: CalendarDay): void {
    this.focused.set(day.iso);
    if (day.disabled || this.isDisabled()) return;
    this.value.set(day.iso);
    this.onChange(day.iso);
    this.onTouched();
  }

  protected onKey(e: KeyboardEvent): void {
    if (!(e.target instanceof HTMLElement) || !e.target.matches('.day')) return;
    const from = this.tabDate();
    const weekday = parseISODate(from).getDay();
    let to: ISODate;
    switch (e.key) {
      case 'ArrowLeft':
        to = addDays(from, -1);
        break;
      case 'ArrowRight':
        to = addDays(from, 1);
        break;
      case 'ArrowUp':
        to = addDays(from, -7);
        break;
      case 'ArrowDown':
        to = addDays(from, 7);
        break;
      case 'Home':
        to = addDays(from, -weekday);
        break;
      case 'End':
        to = addDays(from, 6 - weekday);
        break;
      case 'PageUp':
        to = shiftMonths(from, e.shiftKey ? -12 : -1);
        break;
      case 'PageDown':
        to = shiftMonths(from, e.shiftKey ? 12 : 1);
        break;
      default:
        return;
    }
    e.preventDefault();
    to = this.clamp(to);
    if (monthKey(to) !== this.viewKey()) this.showMonth(monthKey(to), to > from ? 'next' : 'prev');
    this.focused.set(to);
    afterNextRender(() => this.host.querySelector<HTMLElement>(`.day[data-date="${to}"]`)?.focus(), {
      injector: this.injector,
    });
  }

  writeValue(value: ISODate | null): void {
    this.value.set(value || null);
  }
  registerOnChange(fn: (value: ISODate | null) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
  }

  private showMonth(key: ISODate, dir: 'next' | 'prev'): void {
    if (key === this.viewKey()) return;
    this.dir.set(dir);
    this.viewKey.set(key);
    this.monthChange.emit(key);
  }

  private stateOf(info: DayAvailability | undefined): DayState {
    if (!info) return 'none';
    if (!info.working) return 'off';
    if (info.free <= 0) return 'full';
    return info.free <= this.few() ? 'few' : 'available';
  }

  private inRange(iso: ISODate): boolean {
    const min = this.min();
    const max = this.max();
    return (!min || iso >= min) && (!max || iso <= max);
  }

  private clamp(iso: ISODate): ISODate {
    const min = this.min();
    const max = this.max();
    if (min && iso < min) return min;
    if (max && iso > max) return max;
    return iso;
  }

  private labelFor(
    iso: ISODate,
    isToday: boolean,
    state: DayState,
    inRange: boolean,
    disabled: boolean,
    info: DayAvailability | undefined,
    lang: Lang,
  ): string {
    const t = (key: string, params?: Record<string, string | number>) => this.i18n.t(key, params);
    const date = formatDate(iso, 'full', lang);
    const name = isToday ? t('calendar.todayPrefix', { date }) : date;
    const free = info?.free ?? 0;
    const slots = free === 1 ? t('calendar.oneSlotLeft') : t('calendar.slotsLeft', { n: free });
    let status = '';
    if (!inRange) status = t('calendar.outOfRange');
    else if (state === 'off') status = t('calendar.off');
    else if (state === 'full') status = t('calendar.full');
    else if (state === 'few') status = `${t('calendar.few')} (${slots})`;
    else if (state === 'available') status = slots;
    else if (disabled) status = t('common.unavailable');
    return status ? `${name}, ${status}` : name;
  }
}
