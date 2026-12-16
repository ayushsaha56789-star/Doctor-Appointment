import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  booleanAttribute,
  inject,
  input,
  model,
  numberAttribute,
  output,
  viewChild,
} from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { Icon } from './icon';

/**
 * Search box with icon, clear button and debounce. `value` updates after the
 * user pauses typing; Enter emits `submitted` immediately; Esc clears.
 */
@Component({
  selector: 'me-search-input',
  imports: [Icon, TPipe],
  template: `
    <me-icon class="lead" name="search" [size]="size() === 'lg' ? 22 : 18" aria-hidden="true" />
    <input
      #box
      type="search"
      class="input"
      enterkeyhint="search"
      autocomplete="off"
      [value]="value()"
      [placeholder]="placeholder() || ('search.placeholder' | t)"
      [attr.aria-label]="label() || placeholder() || ('common.search' | t)"
      [attr.aria-controls]="controls()"
      (input)="onInput(box.value)"
      (keydown.enter)="submit(box.value)"
      (keydown.escape)="onEscape($event)"
    />
    @if (value()) {
      <button
        type="button"
        class="icon-btn clear"
        animate.enter="anim-pop"
        (click)="clear()"
        [attr.aria-label]="'search.clear' | t"
      >
        <me-icon name="x" [size]="16" />
      </button>
    }
    <ng-content />
  `,
  host: { class: 'me-search-input', '[class.lg]': "size() === 'lg'" },
  styles: `
    :host {
      position: relative;
      display: flex;
      align-items: center;
      min-width: 0;
    }
    .lead {
      position: absolute;
      left: 0.9rem;
      color: var(--text-faint);
      pointer-events: none;
      transition: color var(--dur-2) var(--ease-out);
    }
    :host(:focus-within) .lead {
      color: var(--primary);
    }
    .input {
      width: 100%;
      padding-left: 2.6rem;
      padding-right: 2.75rem;
    }
    .input::-webkit-search-cancel-button {
      display: none;
    }
    :host(.lg) .input {
      min-height: 3.4rem;
      padding-left: 3rem;
      border-radius: var(--radius-lg);
      font-size: 1.05rem;
    }
    :host(.lg) .lead {
      left: 1rem;
    }
    .clear {
      position: absolute;
      right: 0.35rem;
      width: 2.1rem;
      height: 2.1rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SearchInput {
  readonly value = model('');
  readonly placeholder = input('');
  readonly label = input('');
  readonly debounce = input(250, { transform: numberAttribute });
  readonly size = input<'md' | 'lg'>('md');
  /** id of the results region this box filters. */
  readonly controls = input<string | null>(null);
  readonly autofocus = input(false, { transform: booleanAttribute });
  readonly submitted = output<string>();

  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cancel());
    afterNextRender(() => {
      if (this.autofocus()) this.focus();
    });
  }

  focus(): void {
    this.box().nativeElement.focus();
  }

  protected onInput(text: string): void {
    this.cancel();
    if (!text) return this.value.set('');
    this.timer = setTimeout(() => this.value.set(text), this.debounce());
  }

  protected submit(text: string): void {
    this.cancel();
    this.value.set(text.trim() ? text : '');
    this.submitted.emit(text.trim());
  }

  protected onEscape(e: Event): void {
    if (!this.box().nativeElement.value) return;
    e.preventDefault();
    e.stopPropagation();
    this.clear();
  }

  protected clear(): void {
    this.cancel();
    this.box().nativeElement.value = '';
    this.value.set('');
    this.focus();
  }

  private cancel(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
