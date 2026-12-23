import { ChangeDetectionStrategy, Component, computed, inject, input, model, signal } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { Icon } from '@shared/ui/icon';
import './portal-schedule.i18n';

let nextId = 0;

/**
 * Editable list of short text items shown as chips: type and press Enter (or the
 * add button) to add, × to remove, optional suggestion chips. Duplicates are refused.
 */
@Component({
  selector: 'me-schedule-chip-list',
  imports: [TPipe, Icon],
  template: `
    <div class="field">
      <label class="field-label" [for]="uid + '-in'">{{ label() }}</label>
      @if (items().length) {
        <ul class="list-plain chips" [attr.aria-label]="label()">
          @for (item of items(); track item) {
            <li class="item" animate.enter="anim-scale-in" animate.leave="anim-fade-out">
              <span>{{ item }}</span>
              <button type="button" class="x" [attr.aria-label]="'drs.pf.remove' | t: { item }" (click)="remove(item)">
                <me-icon name="x" [size]="14" />
              </button>
            </li>
          }
        </ul>
      } @else {
        <p class="small muted none">{{ 'drs.pf.listEmpty' | t }}</p>
      }
      <div class="add">
        <input
          class="input"
          [id]="uid + '-in'"
          [placeholder]="'drs.pf.addPh' | t"
          [value]="draft()"
          [attr.aria-invalid]="error() ? 'true' : null"
          [attr.aria-describedby]="uid + '-msg'"
          [attr.maxlength]="itemLength()"
          autocomplete="off"
          (input)="draft.set($any($event.target).value); note.set(null)"
          (keydown.enter)="add(); false"
        />
        <button type="button" class="btn btn-secondary" [disabled]="!draft().trim()" [attr.aria-label]="'drs.pf.addTo' | t: { list: label() }" (click)="add()">
          <me-icon name="plus" [size]="18" />
          <span class="add-text">{{ 'common.add' | t }}</span>
        </button>
      </div>
      <p class="msg" [id]="uid + '-msg'" aria-live="polite">
        @if (note(); as n) {
          <span class="warn"><me-icon name="info" [size]="14" />{{ n }}</span>
        } @else if (error()) {
          <span class="bad"><me-icon name="circle-alert" [size]="14" />{{ error() }}</span>
        }
      </p>
      @if (openSuggestions().length) {
        <div class="suggest">
          <span class="tiny muted">{{ 'drs.pf.suggestions' | t }}</span>
          @for (s of openSuggestions(); track s) {
            <button type="button" class="chip sm" (click)="push(s)">
              <me-icon name="plus" [size]="14" />{{ s }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
    }
    .item {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      max-width: 100%;
      padding: 0.25rem 0.3rem 0.25rem 0.75rem;
      border-radius: var(--radius-full);
      background: var(--primary-soft);
      color: var(--primary-strong);
      font-size: 0.87rem;
      font-weight: 600;
      span {
        overflow-wrap: anywhere;
      }
    }
    .x {
      display: grid;
      place-items: center;
      width: 1.6rem;
      height: 1.6rem;
      flex-shrink: 0;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: inherit;
      cursor: pointer;
      &:hover {
        background: color-mix(in srgb, currentColor 14%, transparent);
      }
    }
    .none {
      margin: 0;
    }
    .add {
      display: flex;
      gap: 0.5rem;
      .input {
        flex: 1;
        min-width: 0;
      }
    }
    .msg {
      min-height: 0;
      margin: 0;
      font-size: 0.82rem;
      font-weight: 550;
      span {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
      }
      .warn {
        color: var(--warning);
      }
      .bad {
        color: var(--danger);
      }
    }
    .suggest {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem;
    }
    .chip.sm {
      min-height: 2rem;
      padding: 0.2rem 0.7rem;
      font-size: 0.82rem;
    }
    @media (max-width: 400px) {
      .add-text {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScheduleChipList {
  private readonly i18n = inject(I18nService);
  readonly label = input.required<string>();
  readonly items = model<string[]>([]);
  readonly suggestions = input<readonly string[]>([]);
  /** Already translated message, e.g. when the list may not be empty. */
  readonly error = input<string | null>(null);
  readonly max = input(20);
  /** The longest entry the server takes. */
  readonly itemLength = input(60);

  protected readonly uid = `me-cl-${nextId++}`;
  protected readonly draft = signal('');
  protected readonly note = signal<string | null>(null);

  protected readonly openSuggestions = computed(() => {
    const have = new Set(this.items().map((i) => i.toLowerCase()));
    return this.suggestions()
      .filter((s) => !have.has(s.toLowerCase()))
      .slice(0, 6);
  });

  protected add(): void {
    if (this.push(this.draft())) this.draft.set('');
  }

  protected push(raw: string): boolean {
    const value = raw.trim().replace(/\s+/g, ' ');
    if (!value) return false;
    if (this.items().some((i) => i.toLowerCase() === value.toLowerCase())) {
      this.note.set(this.i18n.t('drs.pf.duplicate', { item: value }));
      return false;
    }
    if (this.items().length >= this.max()) return false;
    this.items.update((list) => [...list, value]);
    this.note.set(null);
    return true;
  }

  protected remove(item: string): void {
    this.items.update((list) => list.filter((i) => i !== item));
  }
}
