import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';

/**
 * Temporary page for routes whose feature is scheduled in a later phase
 * (see docs/PROJECT_PLAN.md). Each phase replaces its routes with real pages.
 */
@Component({
  selector: 'me-coming-soon',
  template: `
    <section class="soon" role="status">
      <span class="soon-badge">Phase {{ phase() }}</span>
      <h1>{{ title() }}</h1>
      <p>This page is planned for Phase {{ phase() }} of the MediEase build.</p>
    </section>
  `,
  styles: `
    .soon {
      display: grid;
      place-items: center;
      gap: 0.75rem;
      min-height: 60vh;
      padding: 3rem 1.5rem;
      text-align: center;
      align-content: center;
    }
    .soon-badge {
      padding: 0.35rem 0.9rem;
      border-radius: 999px;
      background: var(--primary-soft, #e6f6f4);
      color: var(--primary-strong, #0b6f69);
      font-weight: 700;
      font-size: 0.85rem;
    }
    h1 {
      margin: 0;
      font-size: 1.75rem;
    }
    p {
      margin: 0;
      color: var(--text-muted, #4a6385);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComingSoon {
  private readonly route = inject(ActivatedRoute);
  /** The phase that builds this page (falls back to the route's `data.phase`). */
  readonly forPhase = input<number>(undefined, { alias: 'phase' });
  private readonly routePhase = toSignal(this.route.data.pipe(map((d) => d['phase'] ?? '–')), { initialValue: '–' });
  protected readonly phase = computed(() => this.forPhase() ?? this.routePhase());
  protected readonly title = toSignal(this.route.title.pipe(map((t) => t ?? 'MediEase')), { initialValue: 'MediEase' });
}
