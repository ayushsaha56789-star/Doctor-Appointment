import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  numberAttribute,
  untracked,
} from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { NumPipe } from '../pipes/format.pipes';
import { Icon } from './icon';

/** Page numbers with ellipses: 1 … 4 5 [6] 7 8 … 20 */
function pageList(current: number, total: number): (number | null)[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  if (current <= 3) [2, 3, 4].forEach((p) => pages.add(p));
  if (current >= total - 2) [total - 3, total - 2, total - 1].forEach((p) => pages.add(p));
  const sorted = [...pages].filter((p) => p >= 1 && p <= total).sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1] > 1) out.push(null);
    out.push(p);
  });
  return out;
}

/** <me-pagination [total]="items.length" [pageSize]="10" [(page)]="page" /> — page is 1-based. */
@Component({
  selector: 'me-pagination',
  imports: [Icon, TPipe, NumPipe],
  template: `
    <p class="summary" aria-live="polite">
      {{ 'pagination.showing' | t: { from: (from() | num), to: (to() | num), total: (total() | num) } }}
    </p>
    @if (pageCount() > 1) {
      <nav [attr.aria-label]="'pagination.label' | t">
        <button
          type="button"
          class="icon-btn"
          [disabled]="page() <= 1"
          (click)="go(page() - 1)"
          [attr.aria-label]="'pagination.prev' | t"
        >
          <me-icon name="chevron-left" />
        </button>
        @for (p of pages(); track $index) {
          @if (p === null) {
            <span class="gap" aria-hidden="true">…</span>
          } @else {
            <button
              type="button"
              class="num"
              [class.is-active]="p === page()"
              [attr.aria-current]="p === page() ? 'page' : null"
              [attr.aria-label]="'pagination.page' | t: { n: p }"
              (click)="go(p)"
            >
              {{ p | num }}
            </button>
          }
        }
        <button
          type="button"
          class="icon-btn"
          [disabled]="page() >= pageCount()"
          (click)="go(page() + 1)"
          [attr.aria-label]="'pagination.next' | t"
        >
          <me-icon name="chevron-right" />
        </button>
      </nav>
    }
  `,
  host: { class: 'me-pagination' },
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem 1rem;
      margin-top: 1.25rem;
    }
    .summary {
      margin: 0;
      color: var(--text-muted);
      font-size: 0.88rem;
    }
    nav {
      display: flex;
      align-items: center;
      gap: 0.25rem;
    }
    .num {
      min-width: 2.5rem;
      height: 2.5rem;
      padding: 0 0.5rem;
      border: 1px solid transparent;
      border-radius: var(--radius-sm);
      background: none;
      color: var(--text-2);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      transition:
        background-color var(--dur-2) var(--ease-out),
        color var(--dur-2) var(--ease-out),
        transform var(--dur-1) var(--ease-out);
    }
    .num:hover {
      background: var(--surface-2);
      color: var(--text);
    }
    .num:active {
      transform: scale(0.94);
    }
    .num.is-active {
      background: var(--primary);
      color: var(--on-primary);
      box-shadow: var(--shadow-sm);
    }
    .gap {
      min-width: 1.5rem;
      text-align: center;
      color: var(--text-faint);
    }
    @media (max-width: 479.98px) {
      :host {
        justify-content: center;
      }
      .summary {
        width: 100%;
        text-align: center;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Pagination {
  readonly total = input.required<number>();
  readonly pageSize = input(10, { transform: numberAttribute });
  readonly page = model(1);

  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / Math.max(1, this.pageSize()))));

  constructor() {
    // Filtering can shrink the list below the current page; step back to the last page.
    effect(() => {
      const last = this.pageCount();
      if (untracked(this.page) > last) this.page.set(last);
    });
  }
  protected readonly from = computed(() => (this.total() === 0 ? 0 : (this.page() - 1) * this.pageSize() + 1));
  protected readonly to = computed(() => Math.min(this.total(), this.page() * this.pageSize()));
  protected readonly pages = computed(() => pageList(this.page(), this.pageCount()));

  protected go(p: number): void {
    const next = Math.min(Math.max(1, p), this.pageCount());
    if (next !== this.page()) this.page.set(next);
  }
}

/** Slice helper for paginated lists. */
export function pageSlice<T>(items: readonly T[], page: number, size: number): T[] {
  const start = (Math.max(1, page) - 1) * size;
  return items.slice(start, start + size);
}
