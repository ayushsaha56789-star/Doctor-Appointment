import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  booleanAttribute,
  computed,
  forwardRef,
  inject,
  input,
  model,
  numberAttribute,
  signal,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { formatNumber } from '../utils/format';

/** Lucide "star" outline, filled in CSS. */
const STAR =
  'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z';
const FIVE = [1, 2, 3, 4, 5] as const;

/** Read-only star rating with partial fill: ★★★★☆ 4.6 (128). */
@Component({
  selector: 'me-rating',
  template: `
    <span class="stars" role="img" [attr.aria-label]="label()" [style.--star-size.px]="size()">
      <span class="layer empty" aria-hidden="true">
        @for (i of five; track i) {
          <svg viewBox="0 0 24 24"><path [attr.d]="star" /></svg>
        }
      </span>
      <span class="layer full" aria-hidden="true" [style.width.%]="percent()">
        @for (i of five; track i) {
          <svg viewBox="0 0 24 24"><path [attr.d]="star" /></svg>
        }
      </span>
    </span>
    @if (showValue()) {
      <span class="value" aria-hidden="true">{{ valueText() }}</span>
    }
    @if (count() !== null) {
      <span class="count">({{ countText() }})</span>
    }
  `,
  host: { class: 'me-rating' },
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      line-height: 1;
      vertical-align: middle;
    }
    .stars {
      position: relative;
      display: inline-block;
      flex-shrink: 0;
    }
    .layer {
      display: flex;
      gap: 0.1em;
    }
    .full {
      position: absolute;
      inset: 0 auto 0 0;
      overflow: hidden;
      transition: width var(--dur-5) var(--ease-out);
    }
    @starting-style {
      .full {
        width: 0 !important;
      }
    }
    svg {
      flex-shrink: 0;
      width: var(--star-size);
      height: var(--star-size);
    }
    .empty path {
      fill: var(--star-empty, var(--surface-3));
      stroke: var(--star-empty-stroke, var(--border-strong));
      stroke-width: 1.2;
    }
    .full path {
      fill: var(--star, #f5a524);
      stroke: var(--star-stroke, #e8930c);
      stroke-width: 1.2;
    }
    .value {
      font-weight: 700;
      color: var(--text);
      font-size: 0.92em;
    }
    .count {
      color: var(--text-muted);
      font-size: 0.85em;
    }
    :host-context([data-contrast='high']) .empty path {
      fill: transparent;
      stroke: currentColor;
    }
    :host-context([data-contrast='high']) .full path {
      stroke: currentColor;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Rating {
  private readonly i18n = inject(I18nService);

  readonly value = input(0, { transform: numberAttribute });
  readonly size = input(16, { transform: numberAttribute });
  readonly showValue = input(false, { transform: booleanAttribute });
  /** Review count shown in brackets; null hides it. */
  readonly count = input<number | null>(null);

  protected readonly five = FIVE;
  protected readonly star = STAR;
  protected readonly clamped = computed(() => Math.min(5, Math.max(0, this.value() || 0)));
  protected readonly percent = computed(() => (this.clamped() / 5) * 100);
  protected readonly valueText = computed(() => formatNumber(this.clamped(), this.i18n.lang(), 1));
  protected readonly countText = computed(() => formatNumber(this.count() ?? 0, this.i18n.lang()));
  protected readonly label = computed(() => {
    let text = this.i18n.t('rating.outOf', { value: this.valueText() });
    const n = this.count();
    if (n !== null) text += ', ' + (n === 1 ? this.i18n.t('rating.oneReview') : this.i18n.t('rating.reviews', { n: this.countText() }));
    return text;
  });
}

/**
 * Star rating input (1–5) for review forms. Works with Reactive Forms
 * (formControlName) or with [(value)]. Arrow keys move between stars.
 */
@Component({
  selector: 'me-rating-input',
  imports: [TPipe],
  template: `
    <div
      class="group"
      role="radiogroup"
      [attr.aria-label]="ariaLabel() || ('rating.yours' | t)"
      [attr.aria-describedby]="describedBy() || null"
      (pointerleave)="hover.set(0)"
    >
      @for (i of five; track i) {
        <button
          type="button"
          role="radio"
          class="star-btn"
          data-no-ripple
          [class.on]="i <= shown()"
          [class.popped]="i === popped()"
          [attr.aria-checked]="value() === i"
          [attr.aria-label]="('rating.stars' | t: { n: i }) + ', ' + ('rating.' + i | t)"
          [tabIndex]="i === tabStop() ? 0 : -1"
          [disabled]="isDisabled()"
          [style.--i]="i - 1"
          (click)="pick(i)"
          (pointerenter)="hover.set(i)"
          (keydown)="onKey($event)"
          (blur)="touched()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="star" /></svg>
        </button>
      }
      <span class="caption" aria-hidden="true">
        @if (shown(); as n) {
          <span class="caption-text" [attr.data-level]="n">{{ 'rating.' + n | t }}</span>
        }
      </span>
    </div>
  `,
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => RatingInput), multi: true }],
  host: { class: 'me-rating-input' },
  styles: `
    :host {
      display: inline-block;
    }
    .group {
      display: inline-flex;
      align-items: center;
      gap: 0.2rem;
      flex-wrap: wrap;
    }
    .star-btn {
      display: grid;
      place-items: center;
      width: calc(var(--size, 36px) + 8px);
      height: calc(var(--size, 36px) + 8px);
      border-radius: var(--radius-sm);
      color: var(--border-strong);
      transition: transform var(--dur-2) var(--ease-spring);
      &:hover:not(:disabled) {
        transform: scale(1.12);
      }
      &:active:not(:disabled) {
        transform: scale(0.92);
      }
      &:disabled {
        cursor: not-allowed;
        opacity: 0.6;
      }
    }
    svg {
      width: var(--size, 36px);
      height: var(--size, 36px);
    }
    path {
      fill: var(--surface-3);
      stroke: var(--border-strong);
      stroke-width: 1.2;
      transition:
        fill var(--dur-2) var(--ease-out),
        stroke var(--dur-2) var(--ease-out);
    }
    .on path {
      fill: #f5a524;
      stroke: #e8930c;
    }
    .popped svg {
      animation: me-pop var(--dur-4) var(--ease-spring) both;
      animation-delay: calc(var(--i) * 40ms);
    }
    .caption {
      min-width: 6.5rem;
      margin-left: 0.5rem;
      font-weight: 650;
      font-size: 0.92rem;
      color: var(--text-2);
    }
    .caption-text {
      display: inline-block;
      animation: me-fade-in var(--dur-2) var(--ease-out) both;
    }
    .caption-text[data-level='1'],
    .caption-text[data-level='2'] {
      color: var(--warning);
    }
    .caption-text[data-level='4'],
    .caption-text[data-level='5'] {
      color: var(--success);
    }
    :host-context([data-contrast='high']) path {
      stroke: currentColor;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RatingInput implements ControlValueAccessor {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /** 0 = not rated yet. */
  readonly value = model(0);
  readonly ariaLabel = input('');
  readonly describedBy = input('');
  readonly disabled = input(false, { transform: booleanAttribute });

  protected readonly five = FIVE;
  protected readonly star = STAR;
  protected readonly hover = signal(0);
  protected readonly popped = signal(0);
  private readonly formDisabled = signal(false);
  protected readonly isDisabled = computed(() => this.disabled() || this.formDisabled());
  protected readonly shown = computed(() => this.hover() || this.value());
  protected readonly tabStop = computed(() => this.value() || 1);

  private onChange: (value: number) => void = () => {};
  private onTouched: () => void = () => {};

  protected pick(n: number): void {
    if (this.isDisabled()) return;
    this.value.set(n);
    this.popped.set(0);
    queueMicrotask(() => this.popped.set(n));
    this.onChange(n);
  }

  protected onKey(event: KeyboardEvent): void {
    const current = this.value() || 0;
    let next: number | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') next = Math.min(5, current + 1);
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') next = Math.max(1, current - 1);
    else if (event.key === 'Home') next = 1;
    else if (event.key === 'End') next = 5;
    if (next === null) return;
    event.preventDefault();
    this.pick(next);
    this.host.nativeElement.querySelectorAll<HTMLButtonElement>('.star-btn')[next - 1]?.focus();
  }

  protected touched(): void {
    this.onTouched();
  }

  writeValue(value: number | null): void {
    this.value.set(Number(value) || 0);
  }
  registerOnChange(fn: (value: number) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
  }
}
