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
  signal,
} from '@angular/core';
import { NG_VALUE_ACCESSOR, type ControlValueAccessor } from '@angular/forms';
import { Icon } from './icon';

export interface SegmentOption {
  value: string;
  label: string;
  icon?: string;
  disabled?: boolean;
}

/**
 * A small set of mutually exclusive choices with a sliding thumb, e.g.
 * In-clinic / Video, List / Grid, Week / Month. Equal-width segments.
 *
 * <me-segmented [options]="modes" [(value)]="mode" label="Consultation type" />
 * Also a form control: <me-segmented [options]="genders" formControlName="gender" />
 *
 * It's a radio group: arrow keys move the choice, Tab leaves the control.
 */
@Component({
  selector: 'me-segmented',
  imports: [Icon],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => Segmented), multi: true }],
  template: `
    <div
      class="track"
      role="radiogroup"
      [attr.aria-label]="label() || null"
      [attr.aria-labelledby]="labelledBy()"
      [attr.aria-disabled]="isDisabled() || null"
      [style.--n]="options().length"
      [style.--i]="index()"
      [class.has-value]="index() >= 0"
      (keydown)="onKey($event)"
    >
      <span class="thumb" aria-hidden="true"></span>
      @for (o of options(); track o.value) {
        <button
          type="button"
          role="radio"
          class="seg"
          data-no-ripple
          [attr.data-value]="o.value"
          [attr.aria-checked]="o.value === value()"
          [tabIndex]="o.value === tabValue() ? 0 : -1"
          [disabled]="o.disabled || isDisabled()"
          (click)="select(o.value)"
          (blur)="onTouched()"
        >
          @if (o.icon) {
            <me-icon [name]="o.icon" [size]="size() === 'sm' ? 15 : 17" />
          }
          @if (iconOnly() && o.icon) {
            <span class="sr-only">{{ o.label }}</span>
          } @else {
            <span class="text">{{ o.label }}</span>
          }
        </button>
      }
    </div>
  `,
  host: {
    class: 'me-segmented',
    '[class.block]': 'block()',
    '[class.sm]': "size() === 'sm'",
  },
  styles: `
    :host {
      display: inline-block;
      max-width: 100%;
    }
    :host(.block) {
      display: block;
    }
    .track {
      --pad: 4px;
      position: relative;
      display: inline-grid;
      grid-auto-flow: column;
      grid-auto-columns: minmax(0, 1fr);
      width: 100%;
      padding: var(--pad);
      border: 1px solid var(--border);
      border-radius: var(--radius-full);
      background: var(--surface-2);
    }
    :host(.block) .track {
      display: grid;
    }
    .thumb {
      position: absolute;
      top: var(--pad);
      bottom: var(--pad);
      left: var(--pad);
      width: calc((100% - 2 * var(--pad)) / var(--n, 1));
      border-radius: var(--radius-full);
      background: var(--surface-raised);
      box-shadow: var(--shadow-sm);
      transform: translateX(calc(var(--i, 0) * 100%));
      opacity: 0;
      transition:
        transform var(--dur-3) var(--ease-spring),
        opacity var(--dur-2) var(--ease-out);
    }
    .has-value .thumb {
      opacity: 1;
    }
    .seg {
      position: relative;
      z-index: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.45rem;
      min-width: 0;
      min-height: 2.4rem;
      padding: 0.35rem 1rem;
      border: 0;
      border-radius: var(--radius-full);
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-size: 0.9rem;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      transition:
        color var(--dur-2) var(--ease-out),
        transform var(--dur-1) var(--ease-out);
    }
    .text {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .seg:hover:not(:disabled) {
      color: var(--text);
    }
    .seg:active:not(:disabled) {
      transform: scale(0.96);
    }
    .seg[aria-checked='true'] {
      color: var(--primary-strong);
    }
    .seg:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 1px;
    }
    .seg:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    :host(.sm) .seg {
      min-height: 2rem;
      padding: 0.25rem 0.75rem;
      font-size: 0.82rem;
    }
    :host-context(html[data-contrast='high']) .thumb {
      outline: 2px solid var(--primary);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Segmented implements ControlValueAccessor {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  readonly options = input.required<readonly SegmentOption[]>();
  readonly value = model<string | null>(null);
  /** Accessible name; or point `labelledBy` at a visible label's id. */
  readonly label = input('');
  readonly labelledBy = input<string | null>(null);
  readonly size = input<'sm' | 'md'>('md');
  /** Stretch to the container's width. */
  readonly block = input(false, { transform: booleanAttribute });
  /** Show only the icons (labels stay available to screen readers). */
  readonly iconOnly = input(false, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });

  private readonly formDisabled = signal(false);
  protected readonly isDisabled = computed(() => this.disabled() || this.formDisabled());
  protected readonly index = computed(() => this.options().findIndex((o) => o.value === this.value()));
  /** The option in the tab order: the checked one, else the first enabled one. */
  protected readonly tabValue = computed(() => {
    const options = this.options();
    const checked = options.find((o) => o.value === this.value() && !o.disabled);
    return (checked ?? options.find((o) => !o.disabled))?.value ?? null;
  });

  private onChange: (value: string | null) => void = () => {};
  protected onTouched: () => void = () => {};

  protected select(value: string): void {
    if (this.isDisabled() || value === this.value()) return;
    this.value.set(value);
    this.onChange(value);
  }

  protected onKey(e: KeyboardEvent): void {
    const enabled = this.options().filter((o) => !o.disabled);
    if (!enabled.length || this.isDisabled()) return;
    const i = enabled.findIndex((o) => o.value === this.tabValue());
    let next: number;
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowDown':
        next = (i + 1) % enabled.length;
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        next = (i - 1 + enabled.length) % enabled.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = enabled.length - 1;
        break;
      default:
        return;
    }
    e.preventDefault();
    const value = enabled[next].value;
    this.select(value);
    this.host.querySelector<HTMLElement>(`[data-value="${CSS.escape(value)}"]`)?.focus();
  }

  writeValue(value: string | null): void {
    this.value.set(value ?? null);
  }
  registerOnChange(fn: (value: string | null) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.formDisabled.set(disabled);
  }
}
