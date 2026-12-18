import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { I18nService, registerDict } from '@core/i18n/i18n.service';
import type { Tone } from '@models';
import { CountUp } from '../directives/count-up';
import { formatCompact, formatINR, formatNumber, formatPercent } from '../utils/format';
import { Icon } from './icon';
import { Sparkline } from './sparkline';

registerDict({
  'stat.up': ['Up {value}', '{value} बढ़ा'],
  'stat.down': ['Down {value}', '{value} घटा'],
  'stat.flat': ['No change', 'कोई बदलाव नहीं'],
  'stat.trend': ['Trend over the last {n} periods: from {from} to {to}.', 'पिछली {n} अवधियों का रुझान: {from} से {to}।'],
});

export type StatFormat = 'number' | 'compact' | 'inr' | 'percent';

/**
 * KPI tile: label · value (counts up) · optional delta vs a named period ·
 * optional sparkline (history muted, current period in the accent).
 * Delta colour = direction × whether up is good, always with an arrow and text.
 */
@Component({
  selector: 'me-stat-card',
  imports: [NgTemplateOutlet, RouterLink, Icon, CountUp, Sparkline],
  template: `
    <ng-template #body>
      <div class="top">
        <p class="label">{{ label() }}</p>
        @if (icon()) {
          <span class="icon-tile sm" [class]="tone()"><me-icon [name]="icon()!" [size]="18" /></span>
        }
      </div>
      <p class="value">
        <span aria-hidden="true" [meCountUp]="value()" [countFormat]="formatter()"></span>
        <span class="sr-only">{{ formatter()(value()) }}</span>
        @if (unit()) {
          <span class="unit">{{ unit() }}</span>
        }
      </p>
      @if (delta() !== null) {
        <p class="delta" [class]="deltaClass()">
          <me-icon [name]="deltaIcon()" [size]="15" [stroke]="2.4" />
          <strong>{{ deltaText() }}</strong>
          @if (deltaLabel()) {
            <span class="vs">{{ deltaLabel() }}</span>
          }
        </p>
      } @else if (hint()) {
        <p class="delta neutral"><span class="vs">{{ hint() }}</span></p>
      }
      @if (trend().length > 1) {
        <me-sparkline [data]="trend()" />
        <span class="sr-only">{{ trendText() }}</span>
      }
    </ng-template>

    @if (link()) {
      <a class="card stat link" data-glow [routerLink]="link()"><ng-container *ngTemplateOutlet="body" /></a>
    } @else {
      <div class="card stat" data-glow><ng-container *ngTemplateOutlet="body" /></div>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .stat {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
      height: 100%;
      padding: 1.15rem 1.25rem;
      color: inherit;
      text-decoration: none;
      transition:
        transform var(--dur-2) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out);
    }
    .stat.link:hover {
      transform: translateY(-3px);
      box-shadow: var(--shadow-lg);
      border-color: color-mix(in srgb, var(--primary) 35%, var(--border));
    }
    .top {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 0.75rem;
    }
    .label {
      margin: 0;
      color: var(--text-muted);
      font-size: 0.88rem;
      font-weight: 600;
    }
    .value {
      margin: 0.1rem 0 0;
      display: flex;
      align-items: baseline;
      gap: 0.35rem;
      font-family: var(--font-sans);
      font-size: clamp(1.6rem, 1.4rem + 0.6vw, 1.95rem);
      font-weight: 650;
      line-height: 1.15;
      letter-spacing: -0.01em;
      color: var(--text);
    }
    .unit {
      font-size: 0.9rem;
      font-weight: 600;
      color: var(--text-muted);
    }
    .delta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.3rem;
      margin: 0;
      font-size: 0.84rem;
    }
    .delta.good {
      color: var(--success);
    }
    .delta.bad {
      color: var(--danger);
    }
    .delta.neutral {
      color: var(--text-muted);
    }
    .vs {
      color: var(--text-muted);
      font-weight: 500;
    }
    me-sparkline {
      margin-top: auto;
      padding-top: 0.5rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatCard {
  /** Sentence case, no trailing colon. */
  readonly label = input.required<string>();
  readonly value = input.required<number>();
  readonly format = input<StatFormat>('number');
  readonly unit = input('');
  readonly icon = input<string | null>(null);
  readonly tone = input<Tone | ''>('');
  /** Percentage change vs the previous period, e.g. 12.5 or -3. */
  readonly delta = input<number | null>(null);
  /** The named comparison period, already translated: "vs last month". */
  readonly deltaLabel = input('');
  /** For costs or cancellations, a rise is bad. */
  readonly upIsGood = input(true);
  /** Secondary line when there is no delta. */
  readonly hint = input('');
  /** Up to ~12 points; last = current period. */
  readonly trend = input<readonly number[]>([]);
  readonly link = input<string | readonly unknown[] | null>(null);

  private readonly i18n = inject(I18nService);

  protected readonly formatter = computed(() => {
    const lang = this.i18n.lang();
    switch (this.format()) {
      case 'inr':
        return (n: number) => formatINR(Math.round(n), lang);
      case 'compact':
        return (n: number) => formatCompact(n, lang);
      case 'percent':
        return (n: number) => formatPercent(n, lang);
      default:
        return (n: number) => formatNumber(Math.round(n), lang);
    }
  });

  protected readonly direction = computed(() => {
    const d = this.delta() ?? 0;
    return Math.abs(d) < 0.05 ? 'flat' : d > 0 ? 'up' : 'down';
  });

  protected readonly deltaClass = computed(() => {
    const dir = this.direction();
    if (dir === 'flat') return 'neutral';
    return (dir === 'up') === this.upIsGood() ? 'good' : 'bad';
  });

  protected readonly deltaIcon = computed(() =>
    this.direction() === 'up' ? 'trending-up' : this.direction() === 'down' ? 'trending-down' : 'minus',
  );

  protected readonly deltaText = computed(() => {
    const dir = this.direction();
    if (dir === 'flat') return this.i18n.t('stat.flat');
    const value = formatPercent(Math.abs(this.delta() ?? 0), this.i18n.lang(), 1);
    return this.i18n.t(dir === 'up' ? 'stat.up' : 'stat.down', { value });
  });

  protected readonly trendText = computed(() => {
    const t = this.trend();
    const f = this.formatter();
    return this.i18n.t('stat.trend', { n: t.length, from: f(t[0]), to: f(t[t.length - 1]) });
  });
}
