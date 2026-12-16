import { ChangeDetectionStrategy, Component, ElementRef, computed, forwardRef, inject, input, signal, viewChild } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { Icon } from '@shared/ui/icon';
import './patient-home.i18n';

const MAX_LEN = 40;

/**
 * A list of short free-text items (allergies, conditions, medicines) edited as chips.
 * Enter or comma adds, Backspace on an empty box removes the last chip, and the
 * optional suggestions add with one tap. Works with formControlName (string[]).
 */
@Component({
  selector: 'me-chip-input',
  imports: [Icon, TPipe],
  providers: [{ provide: NG_VALUE_ACCESSOR, useExisting: forwardRef(() => ChipInput), multi: true }],
  template: `
    <div class="box" [class.is-disabled]="disabled()" (click)="focusBox($event)">
      <ul class="chips" [attr.aria-label]="label()">
        @for (v of items(); track v) {
          <li class="tag" animate.enter="anim-scale-in" animate.leave="anim-scale-out">
            <span class="tag-text">{{ v }}</span>
            <button
              type="button"
              class="x"
              [disabled]="disabled()"
              (click)="remove(v)"
              [attr.aria-label]="'profile.chip.remove' | t: { v }"
            >
              <me-icon name="x" [size]="13" />
            </button>
          </li>
        }
        <li class="grow">
          <input
            #box
            class="raw"
            type="text"
            autocomplete="off"
            enterkeyhint="done"
            [id]="inputId()"
            [attr.maxlength]="maxLen"
            [attr.aria-describedby]="describedBy()"
            [placeholder]="full() ? '' : ('profile.chip.placeholder' | t)"
            [disabled]="disabled() || full()"
            [value]="draft()"
            (input)="onInput($event)"
            (keydown)="onKey($event)"
            (blur)="onBlur()"
          />
        </li>
      </ul>
      <button type="button" class="btn btn-soft btn-sm add" [disabled]="!draft().trim() || disabled()" (click)="commit()">
        <me-icon name="plus" [size]="15" />{{ 'profile.chip.add' | t }}
      </button>
    </div>
    @if (openSuggestions().length && !disabled() && !full()) {
      <div class="sugs">
        <span class="tiny muted">{{ 'profile.chip.suggest' | t }}</span>
        @for (s of openSuggestions(); track s) {
          <button type="button" class="sug" (click)="add(s)"><me-icon name="plus" [size]="12" />{{ s }}</button>
        }
      </div>
    }
    @if (full()) {
      <span class="tiny muted">{{ 'profile.chip.limit' | t: { n: max() } }}</span>
    }
    <span class="sr-only" aria-live="polite">{{ announce() }}</span>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.5rem;
      min-width: 0;
    }
    .box {
      display: flex;
      align-items: flex-start;
      /* A grid item: without this it grows to its chips' width and overflows phones. */
      min-width: 0;
      gap: 0.4rem;
      min-height: var(--control-h);
      padding: 0.3rem 0.35rem 0.3rem 0.45rem;
      border: 1.5px solid var(--border-strong);
      border-radius: var(--radius-sm);
      background: var(--surface);
      cursor: text;
      transition:
        border-color var(--dur-2) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out);
      &:hover {
        border-color: var(--navy-400);
      }
      &:focus-within {
        border-color: var(--primary);
        box-shadow: var(--focus-ring);
      }
      &.is-disabled {
        background: var(--surface-2);
        cursor: not-allowed;
      }
    }
    .chips {
      flex: 1;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem;
      min-width: 0;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .tag {
      display: inline-flex;
      align-items: center;
      gap: 0.2rem;
      max-width: 100%;
      min-height: 1.9rem;
      padding: 0.15rem 0.2rem 0.15rem 0.7rem;
      border-radius: var(--radius-full);
      background: var(--primary-soft);
      color: var(--primary-strong);
      font-size: 0.875rem;
      font-weight: 600;
    }
    .tag-text {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .x {
      display: inline-grid;
      place-items: center;
      width: 1.5rem;
      height: 1.5rem;
      flex-shrink: 0;
      border-radius: 50%;
      color: inherit;
      transition:
        background-color var(--dur-2) var(--ease-out),
        transform var(--dur-1) var(--ease-out);
      &:hover {
        background: color-mix(in srgb, currentColor 16%, transparent);
      }
      &:active {
        transform: scale(0.9);
      }
    }
    .grow {
      flex: 1 1 8rem;
      min-width: 6rem;
    }
    .raw {
      width: 100%;
      min-height: 1.9rem;
      border: 0;
      outline: none;
      background: transparent;
      color: var(--text);
      font-size: 1rem;
      &::placeholder {
        color: var(--text-faint);
      }
    }
    .add {
      flex-shrink: 0;
      align-self: center;
    }
    .sugs {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem;
    }
    .sug {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      min-height: 1.85rem;
      padding: 0.15rem 0.65rem;
      border: 1px dashed var(--border-strong);
      border-radius: var(--radius-full);
      color: var(--text-2);
      font-size: 0.82rem;
      font-weight: 550;
      transition:
        border-color var(--dur-2) var(--ease-out),
        color var(--dur-2) var(--ease-out),
        background-color var(--dur-2) var(--ease-out),
        transform var(--dur-1) var(--ease-out);
      &:hover {
        border-color: var(--primary);
        border-style: solid;
        color: var(--primary-strong);
        background: var(--primary-soft);
      }
      &:active {
        transform: scale(0.95);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChipInput implements ControlValueAccessor {
  private readonly i18n = inject(I18nService);

  readonly inputId = input.required<string>();
  /** Accessible name of the chip list (the visible label text). */
  readonly label = input('');
  readonly describedBy = input<string | null>(null);
  /** Already-translated one-tap suggestions. */
  readonly suggestions = input<readonly string[]>([]);
  readonly max = input(20);

  protected readonly maxLen = MAX_LEN;
  protected readonly items = signal<string[]>([]);
  protected readonly draft = signal('');
  protected readonly disabled = signal(false);
  protected readonly announce = signal('');
  protected readonly full = computed(() => this.items().length >= this.max());
  protected readonly openSuggestions = computed(() => {
    const have = new Set(this.items().map((v) => v.toLowerCase()));
    return this.suggestions().filter((s) => !have.has(s.toLowerCase()));
  });

  private readonly boxEl = viewChild<ElementRef<HTMLInputElement>>('box');
  private onChange: (v: string[]) => void = () => {};
  private onTouched: () => void = () => {};

  writeValue(value: string[] | null | undefined): void {
    this.items.set(Array.isArray(value) ? [...value] : []);
  }
  registerOnChange(fn: (v: string[]) => void): void {
    this.onChange = fn;
  }
  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }
  setDisabledState(disabled: boolean): void {
    this.disabled.set(disabled);
  }

  protected focusBox(e: MouseEvent): void {
    if ((e.target as HTMLElement).closest('button')) return;
    this.boxEl()?.nativeElement.focus();
  }

  protected onInput(e: Event): void {
    this.draft.set((e.target as HTMLInputElement).value);
  }

  protected onKey(e: KeyboardEvent): void {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      this.commit();
    } else if (e.key === 'Backspace' && !this.draft()) {
      const last = this.items().at(-1);
      if (last) this.remove(last);
    }
  }

  protected onBlur(): void {
    if (this.draft().trim()) this.commit(false);
    this.onTouched();
  }

  protected commit(refocus = true): void {
    const parts = this.draft()
      .split(',')
      .map((p) => p.trim().replace(/\s+/g, ' ').slice(0, MAX_LEN))
      .filter(Boolean);
    this.draft.set('');
    const box = this.boxEl()?.nativeElement;
    if (box) box.value = '';
    for (const p of parts) this.add(p, false);
    if (refocus) box?.focus();
  }

  protected add(value: string, refocus = true): void {
    const v = value.trim();
    if (!v || this.full() || this.items().some((x) => x.toLowerCase() === v.toLowerCase())) return;
    this.items.update((list) => [...list, v]);
    this.emit();
    this.announce.set(this.i18n.t('profile.chip.added', { v }));
    if (refocus) this.boxEl()?.nativeElement.focus();
  }

  protected remove(value: string): void {
    this.items.update((list) => list.filter((x) => x !== value));
    this.emit();
    this.announce.set(this.i18n.t('profile.chip.removed', { v: value }));
    this.boxEl()?.nativeElement.focus();
  }

  private emit(): void {
    this.onChange([...this.items()]);
    this.onTouched();
  }
}
