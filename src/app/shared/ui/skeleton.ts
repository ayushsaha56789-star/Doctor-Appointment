import { ChangeDetectionStrategy, Component, computed, input, numberAttribute } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';

const WIDTHS = [92, 78, 85, 64, 88, 70, 95, 60];

/** Shimmering placeholders shaped like the content that is loading. */
@Component({
  selector: 'me-skeleton',
  imports: [TPipe],
  template: `
    <span class="sr-only">{{ 'common.loading' | t }}</span>
    @switch (variant()) {
      @case ('text') {
        <div class="lines" aria-hidden="true">
          @for (i of rows(); track i) {
            <span class="skeleton line" [style.width.%]="width(i)"></span>
          }
        </div>
      }
      @case ('list') {
        <div class="list" aria-hidden="true">
          @for (i of rows(); track i) {
            <div class="list-row">
              <span class="skeleton circle"></span>
              <div class="grow">
                <span class="skeleton line" [style.width.%]="width(i) * 0.6"></span>
                <span class="skeleton line sm" [style.width.%]="width(i + 3) * 0.85"></span>
              </div>
              <span class="skeleton pill"></span>
            </div>
          }
        </div>
      }
      @case ('stat') {
        <div class="grid" aria-hidden="true">
          @for (i of rows(); track i) {
            <div class="card stat">
              <span class="skeleton tile"></span>
              <span class="skeleton line sm" style="width: 45%"></span>
              <span class="skeleton line xl" style="width: 60%"></span>
              <span class="skeleton line sm" style="width: 75%"></span>
            </div>
          }
        </div>
      }
      @default {
        <div class="grid" aria-hidden="true">
          @for (i of rows(); track i) {
            <div class="card skel-card">
              <div class="head">
                <span class="skeleton avatar"></span>
                <div class="grow">
                  <span class="skeleton line" style="width: 70%"></span>
                  <span class="skeleton line sm" style="width: 45%"></span>
                </div>
              </div>
              <span class="skeleton line sm" [style.width.%]="width(i)"></span>
              <span class="skeleton line sm" [style.width.%]="width(i + 2)"></span>
              <div class="foot">
                <span class="skeleton pill wide"></span>
                <span class="skeleton pill wide"></span>
              </div>
            </div>
          }
        </div>
      }
    }
  `,
  host: { class: 'me-skeleton', role: 'status', 'aria-live': 'polite' },
  styles: `
    :host {
      display: block;
    }
    .line {
      height: 0.8rem;
      border-radius: var(--radius-full);
    }
    .line.sm {
      height: 0.65rem;
    }
    .line.xl {
      height: 1.6rem;
      border-radius: var(--radius-xs);
    }
    .lines {
      display: grid;
      gap: 0.6rem;
    }
    .circle {
      width: 2.75rem;
      height: 2.75rem;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .avatar {
      width: 3.5rem;
      height: 3.5rem;
      border-radius: var(--radius);
      flex-shrink: 0;
    }
    .tile {
      width: 2.5rem;
      height: 2.5rem;
      border-radius: var(--radius-sm);
    }
    .pill {
      width: 4.5rem;
      height: 1.6rem;
      border-radius: var(--radius-full);
      flex-shrink: 0;
    }
    .pill.wide {
      flex: 1;
      height: 2.4rem;
      border-radius: var(--radius-sm);
    }
    .grow {
      flex: 1;
      display: grid;
      gap: 0.5rem;
      min-width: 0;
    }
    .list {
      display: grid;
    }
    .list-row {
      display: flex;
      align-items: center;
      gap: 0.9rem;
      padding: 0.85rem 0;
      border-bottom: 1px solid var(--border);
      &:last-child {
        border-bottom: 0;
      }
    }
    .grid {
      display: grid;
      gap: 1rem;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, var(--skeleton-min, 260px)), 1fr));
    }
    .stat {
      display: grid;
      gap: 0.7rem;
      padding: 1.25rem;
    }
    .skel-card {
      display: grid;
      gap: 0.75rem;
      padding: 1.25rem;
    }
    .head,
    .foot {
      display: flex;
      align-items: center;
      gap: 0.85rem;
    }
    .foot {
      margin-top: 0.4rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Skeleton {
  readonly variant = input<'text' | 'card' | 'list' | 'stat'>('text');
  readonly count = input(3, { transform: numberAttribute });
  protected readonly rows = computed(() => Array.from({ length: Math.max(1, this.count()) }, (_, i) => i));
  protected width(i: number): number {
    return WIDTHS[i % WIDTHS.length];
  }
}
