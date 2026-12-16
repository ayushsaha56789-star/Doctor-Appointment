import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import type { Chart as ChartJs, ChartConfiguration, ChartType, Plugin, TooltipModel } from 'chart.js';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService, registerDict } from '@core/i18n/i18n.service';
import { SettingsService } from '@core/settings.service';
import { formatCompact, formatINR, formatNumber, formatPercent } from '../utils/format';
import { Icon } from './icon';

registerDict({
  'chart.viewChart': ['Chart', 'चार्ट'],
  'chart.viewTable': ['Table', 'तालिका'],
  'chart.views': ['Show as', 'ऐसे दिखाएँ'],
  'chart.summary': [
    '{title}. {points} points. Use the arrow keys to read values, or switch to the table.',
    '{title}। {points} बिंदु। मान पढ़ने के लिए तीर कुंजियों का उपयोग करें, या तालिका देखें।',
  ],
});

export interface ChartSeries {
  /** Already translated. */
  label: string;
  data: readonly number[];
  /** Categorical slot 1–8. Defaults to the series position, so colour follows the entity. */
  slot?: number;
}

export type ChartKind = 'line' | 'bar' | 'hbar';
export type ChartValueFormat = 'number' | 'inr' | 'percent';

type ChartModule = typeof import('chart.js');
let chartModule: Promise<ChartModule> | null = null;

/** Chart.js is loaded on first use and only the pieces we draw are registered. */
function loadChartJs(): Promise<ChartModule> {
  chartModule ??= import('chart.js').then((m) => {
    m.Chart.register(
      m.LineController,
      m.BarController,
      m.LineElement,
      m.BarElement,
      m.PointElement,
      m.CategoryScale,
      m.LinearScale,
      m.Filler,
      m.Tooltip,
    );
    return m;
  });
  return chartModule;
}

interface Theme {
  surface: string;
  ink: string;
  ink2: string;
  grid: string;
  axis: string;
  font: string;
  series: string[];
}

/** Mix a hex colour toward another (for the hovered mark's lift). */
function mix(hex: string, toward: string, amount: number): string {
  const parse = (h: string) => {
    const v = h.trim().replace('#', '');
    const full = v.length === 3 ? [...v].map((c) => c + c).join('') : v.slice(0, 6);
    return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
  };
  const a = parse(hex);
  const b = parse(toward);
  if (a.some(Number.isNaN) || b.some(Number.isNaN)) return hex;
  return `rgb(${a.map((c, i) => Math.round(c + (b[i] - c) * amount)).join(',')})`;
}

function withAlpha(hex: string, alpha: number): string {
  const rgb = mix(hex, hex, 0);
  return rgb.startsWith('rgb(') ? rgb.replace('rgb(', 'rgba(').replace(')', `,${alpha})`) : hex;
}

/** Vertical hairline that follows the active x on line charts. */
const crosshair: Plugin = {
  id: 'meCrosshair',
  afterDatasetsDraw(chart, _args, opts: { color?: string }) {
    const active = chart.tooltip?.getActiveElements?.() ?? [];
    if (!active.length || (chart.config as { type?: string }).type !== 'line') return;
    const x = active[0].element.x;
    const { top, bottom } = chart.chartArea;
    const ctx = chart.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(Math.round(x) + 0.5, top);
    ctx.lineTo(Math.round(x) + 0.5, bottom);
    ctx.lineWidth = 1;
    ctx.strokeStyle = opts.color ?? '#999';
    ctx.stroke();
    ctx.restore();
  },
};

/**
 * Line / bar / horizontal-bar chart on Chart.js (loaded lazily), drawn to the
 * MediEase data-viz spec: validated categorical slots in fixed order, 2 px
 * lines, ≤24 px bars with 4 px rounded data-ends, hairline grid, value-first
 * HTML tooltip with a crosshair on lines, a legend for 2+ series, keyboard
 * reading with the arrow keys, and a table view twin. Theme-aware.
 */
@Component({
  selector: 'me-chart',
  host: { '[attr.title]': 'null' },
  imports: [Icon, TPipe],
  template: `
    <div class="bar-top">
      @if (series().length > 1) {
        <ul class="legend" role="list">
          @for (s of series(); track s.label; let i = $index) {
            <li>
              <span class="key" [class.rect]="kind() !== 'line'" [style.background]="'var(--series-' + slotOf(s, i) + ')'"></span>
              {{ s.label }}
            </li>
          }
        </ul>
      } @else {
        <span></span>
      }
      <div class="views" role="group" [attr.aria-label]="'chart.views' | t">
        <button type="button" class="view-btn" [attr.aria-pressed]="!tableView()" (click)="tableView.set(false)">
          <me-icon [name]="kind() === 'line' ? 'chart-line' : 'chart-column'" [size]="16" />
          {{ 'chart.viewChart' | t }}
        </button>
        <button type="button" class="view-btn" [attr.aria-pressed]="tableView()" (click)="tableView.set(true)">
          <me-icon name="list" [size]="16" />
          {{ 'chart.viewTable' | t }}
        </button>
      </div>
    </div>

    @if (isEmpty()) {
      <p class="no-data" [style.min-height.px]="height()">{{ 'chart.noData' | t }}</p>
    } @else if (tableView()) {
      <div class="table-wrap scroll-x" animate.enter="anim-fade-in">
        <table class="table">
          <caption class="sr-only">{{ title() }}</caption>
          <thead>
            <tr>
              <th scope="col">{{ categoryLabel() }}</th>
              @for (s of series(); track s.label) {
                <th scope="col" class="num">{{ s.label }}</th>
              }
            </tr>
          </thead>
          <tbody>
            @for (label of labels(); track $index; let r = $index) {
              <tr>
                <th scope="row">{{ label }}</th>
                @for (s of series(); track s.label) {
                  <td class="num">{{ fullFormat()(s.data[r] ?? 0) }}</td>
                }
              </tr>
            }
          </tbody>
        </table>
      </div>
    } @else {
      <div
        class="plot"
        tabindex="0"
        role="img"
        [attr.aria-label]="'chart.summary' | t: { title: title(), points: labels().length }"
        [style.height.px]="height()"
        [class.loading]="!ready()"
        (keydown)="onKey($event)"
        (blur)="clearActive()"
      >
        <canvas #canvas aria-hidden="true"></canvas>
        <div #tip class="tip" role="presentation" aria-hidden="true"></div>
        <span class="sr-only" aria-live="polite">{{ liveText() }}</span>
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .bar-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem 1rem;
      margin-bottom: 0.75rem;
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem 1rem;
      margin: 0;
      padding: 0;
      list-style: none;
      color: var(--chart-ink-2);
      font-size: 0.84rem;
    }
    .legend li {
      display: inline-flex;
      align-items: center;
      gap: 0.45rem;
    }
    .key {
      width: 14px;
      height: 2px;
      border-radius: 2px;
    }
    .key.rect {
      width: 10px;
      height: 10px;
      border-radius: 2px;
    }
    .views {
      display: inline-flex;
      padding: 2px;
      border-radius: var(--radius-sm);
      background: var(--surface-2);
      border: 1px solid var(--border);
    }
    .view-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      min-height: 1.9rem;
      padding: 0.2rem 0.6rem;
      border: 0;
      border-radius: calc(var(--radius-sm) - 2px);
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-size: 0.8rem;
      font-weight: 600;
      cursor: pointer;
      transition:
        background-color var(--dur-2) var(--ease-out),
        color var(--dur-2) var(--ease-out);
    }
    .view-btn[aria-pressed='true'] {
      background: var(--surface-raised);
      color: var(--text);
      box-shadow: var(--shadow-xs);
    }
    .plot {
      position: relative;
      border-radius: var(--radius-sm);
      transition: opacity var(--dur-3) var(--ease-out);
    }
    .plot:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 4px;
    }
    .plot.loading {
      background: linear-gradient(180deg, transparent 0 calc(100% - 1px), var(--chart-axis) 0);
      opacity: 0.6;
    }
    canvas {
      display: block;
    }
    .tip {
      position: absolute;
      top: 0;
      left: 0;
      z-index: 2;
      min-width: 9rem;
      max-width: 15rem;
      padding: 0.55rem 0.7rem;
      border-radius: var(--radius-sm);
      background: var(--surface-raised);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-lg);
      color: var(--chart-ink);
      font-size: 0.82rem;
      pointer-events: none;
      opacity: 0;
      transform: translateY(4px);
      transition:
        opacity var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-out),
        left 90ms linear,
        top 90ms linear;
    }
    .tip.show {
      opacity: 1;
      transform: none;
    }
    .tip :is(.t-title) {
      margin: 0 0 0.35rem;
      color: var(--chart-ink-2);
      font-weight: 600;
    }
    .tip :is(.t-row) {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      margin: 0.15rem 0 0;
    }
    .tip :is(.t-key) {
      flex-shrink: 0;
      width: 12px;
      height: 2px;
      border-radius: 2px;
    }
    .tip :is(.t-val) {
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .tip :is(.t-name) {
      color: var(--chart-ink-2);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .table-wrap {
      max-height: 22rem;
      overflow: auto;
    }
    .table .num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .no-data {
      display: grid;
      place-items: center;
      margin: 0;
      color: var(--text-muted);
      border: 1px dashed var(--border-strong);
      border-radius: var(--radius);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChartView {
  readonly kind = input<ChartKind>('line', { alias: 'type' });
  /** Accessible name (also the table caption). Already translated. */
  readonly title = input.required<string>();
  readonly labels = input.required<readonly string[]>();
  readonly series = input.required<readonly ChartSeries[]>();
  readonly format = input<ChartValueFormat>('number');
  /** Total height in px, axis labels included. */
  readonly height = input(260);
  /** Header of the table's first column. */
  readonly categoryLabel = input('');
  /** Fill under a single line series (10% wash). */
  readonly area = input(true);
  readonly beginAtZero = input(true);

  protected readonly tableView = signal(false);
  protected readonly ready = signal(false);
  protected readonly liveText = signal('');

  private readonly settings = inject(SettingsService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canvas = viewChild<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly tip = viewChild<ElementRef<HTMLElement>>('tip');
  private chart: ChartJs | null = null;
  private chartKind: ChartKind | null = null;
  private activeIndex = -1;

  protected readonly isEmpty = computed(
    () => !this.labels().length || !this.series().length || this.series().every((s) => !s.data.length),
  );

  /** Full-precision value text (tooltip, table). */
  protected readonly fullFormat = computed(() => {
    const lang = this.i18n.lang();
    switch (this.format()) {
      case 'inr':
        return (n: number) => formatINR(n, lang);
      case 'percent':
        return (n: number) => formatPercent(n, lang, 1);
      default:
        return (n: number) => formatNumber(n, lang, 1);
    }
  });

  constructor() {
    afterRenderEffect(() => {
      const canvas = this.canvas()?.nativeElement;
      // Track everything the drawing depends on.
      const state = {
        kind: this.kind(),
        labels: this.labels(),
        series: this.series(),
        format: this.format(),
        area: this.area(),
        zero: this.beginAtZero(),
        theme: this.settings.theme(),
        contrast: this.settings.settings().highContrast,
        lang: this.i18n.lang(),
        reduced: this.settings.reducedMotion(),
      };
      untracked(() => {
        if (!canvas) return this.destroy();
        void this.draw(canvas, state.reduced);
      });
    });
    inject(DestroyRef).onDestroy(() => this.destroy());
  }

  protected slotOf(s: ChartSeries, index: number): number {
    return Math.min(8, Math.max(1, s.slot ?? index + 1));
  }

  protected onKey(e: KeyboardEvent): void {
    const chart = this.chart;
    const count = this.labels().length;
    if (!chart || !count) return;
    const horizontal = this.kind() === 'hbar';
    const next = horizontal ? ['ArrowDown', 'ArrowRight'] : ['ArrowRight', 'ArrowUp'];
    const prev = horizontal ? ['ArrowUp', 'ArrowLeft'] : ['ArrowLeft', 'ArrowDown'];
    let index = this.activeIndex;
    if (next.includes(e.key)) index = index < 0 ? 0 : Math.min(count - 1, index + 1);
    else if (prev.includes(e.key)) index = index < 0 ? count - 1 : Math.max(0, index - 1);
    else if (e.key === 'Home') index = 0;
    else if (e.key === 'End') index = count - 1;
    else if (e.key === 'Escape') return this.clearActive();
    else return;
    e.preventDefault();
    this.activeIndex = index;
    const elements = this.series().map((_, datasetIndex) => ({ datasetIndex, index }));
    const meta = chart.getDatasetMeta(0).data[index];
    chart.setActiveElements(elements);
    chart.tooltip?.setActiveElements(elements, { x: meta?.x ?? 0, y: meta?.y ?? 0 });
    chart.update();
    const values = this.series()
      .map((s) => `${s.label}: ${this.fullFormat()(s.data[index] ?? 0)}`)
      .join(', ');
    this.liveText.set(`${this.labels()[index]} — ${values}`);
  }

  protected clearActive(): void {
    this.activeIndex = -1;
    if (!this.chart) return;
    this.chart.setActiveElements([]);
    this.chart.tooltip?.setActiveElements([], { x: 0, y: 0 });
    this.chart.update();
  }

  private readTheme(): Theme {
    const css = getComputedStyle(this.host);
    const v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    return {
      surface: v('--surface-raised', '#ffffff'),
      ink: v('--text', '#13233a'),
      ink2: v('--text-muted', '#5b6f8c'),
      grid: v('--chart-grid', '#e7ecf1'),
      axis: v('--chart-axis', '#c2ccd6'),
      font: v('--font-sans', 'system-ui, sans-serif'),
      series: Array.from({ length: 8 }, (_, i) => v(`--series-${i + 1}`, '#257de0')),
    };
  }

  /** Axis ticks: full numbers under 10,000, compact above; one style per axis. */
  private tickFormatter(max: number): (n: number) => string {
    const lang = this.i18n.lang();
    const compact = Math.abs(max) >= 10_000;
    switch (this.format()) {
      case 'inr':
        return (n) => (compact ? `₹${formatCompact(n, lang)}` : formatINR(n, lang));
      case 'percent':
        return (n) => formatPercent(n, lang);
      default:
        return (n) => (compact ? formatCompact(n, lang) : formatNumber(n, lang));
    }
  }

  private async draw(canvas: HTMLCanvasElement, reduced: boolean): Promise<void> {
    const m = await loadChartJs();
    if (this.canvas()?.nativeElement !== canvas) return;
    const config = this.buildConfig(reduced);
    const kind = this.kind();
    if (this.chart && this.chartKind === kind && this.chart.canvas === canvas) {
      this.chart.data = config.data;
      this.chart.options = config.options ?? {};
      this.chart.update();
    } else {
      this.destroy();
      this.chart = new m.Chart(canvas, config);
      this.chartKind = kind;
    }
    this.ready.set(true);
  }

  private buildConfig(reduced: boolean): ChartConfiguration<ChartType> {
    const theme = this.readTheme();
    const kind = this.kind();
    const isLine = kind === 'line';
    const horizontal = kind === 'hbar';
    const series = this.series();
    const single = series.length === 1;
    const max = Math.max(0, ...series.flatMap((s) => s.data));
    const tick = this.tickFormatter(max);

    const datasets = series.map((s, i) => {
      const color = theme.series[this.slotOf(s, i) - 1];
      if (isLine) {
        const last = s.data.length - 1;
        return {
          label: s.label,
          data: [...s.data],
          borderColor: color,
          backgroundColor: withAlpha(color, 0.1),
          fill: single && this.area() ? 'origin' : false,
          borderWidth: 2,
          borderCapStyle: 'round' as const,
          borderJoinStyle: 'round' as const,
          cubicInterpolationMode: 'monotone' as const,
          // Only the end point is marked: r=4 (8 px) with a 2 px surface ring.
          pointRadius: s.data.map((_, j) => (j === last ? 4 : 0)),
          pointHoverRadius: 5,
          pointHitRadius: 12,
          pointBackgroundColor: color,
          pointBorderColor: theme.surface,
          pointBorderWidth: 2,
          pointHoverBorderWidth: 2,
        };
      }
      return {
        label: s.label,
        data: [...s.data],
        backgroundColor: color,
        hoverBackgroundColor: mix(color, theme.surface, 0.18),
        borderWidth: 0,
        borderRadius: 4,
        borderSkipped: 'start' as const,
        maxBarThickness: 24,
        barPercentage: 0.88,
        categoryPercentage: 0.72,
      };
    });

    const valueAxis = {
      beginAtZero: this.beginAtZero(),
      border: { display: false },
      grid: { color: theme.grid, lineWidth: 1, drawTicks: false },
      ticks: {
        color: theme.ink2,
        padding: 8,
        maxTicksLimit: 6,
        // Counts and money never need fractional gridlines (no "2.5 appointments").
        precision: this.format() === 'percent' ? undefined : 0,
        font: { family: theme.font, size: 12 },
        callback: (value: string | number) => tick(Number(value)),
      },
    };
    const categoryAxis = {
      border: { display: true, color: theme.axis, width: 1 },
      grid: { display: false },
      ticks: {
        color: theme.ink2,
        padding: 6,
        autoSkip: true,
        maxRotation: 0,
        font: { family: theme.font, size: 12 },
      },
    };

    return {
      type: isLine ? 'line' : 'bar',
      data: { labels: [...this.labels()], datasets: datasets as never },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        indexAxis: horizontal ? 'y' : 'x',
        animation: reduced ? false : { duration: 750, easing: 'easeOutQuart' },
        layout: { padding: { top: 6, right: isLine ? 10 : 4 } },
        interaction: isLine
          ? { mode: 'index', intersect: false }
          : { mode: 'nearest', intersect: false, axis: horizontal ? 'y' : 'x' },
        scales: horizontal ? { x: valueAxis, y: categoryAxis } : { x: categoryAxis, y: valueAxis },
        plugins: {
          legend: { display: false },
          tooltip: { enabled: false, external: (ctx: { tooltip: TooltipModel<ChartType> }) => this.renderTip(ctx.tooltip, theme) },
          meCrosshair: { color: theme.axis },
        } as never,
        onHover: (_e, elements) => {
          if (elements.length) this.activeIndex = elements[0].index;
        },
      },
      plugins: [crosshair],
    };
  }

  /** Value-first tooltip, built with textContent (labels are data, not markup). */
  private renderTip(model: TooltipModel<ChartType>, theme: Theme): void {
    const tip = this.tip()?.nativeElement;
    if (!tip) return;
    if (!model.opacity || !model.dataPoints?.length) {
      tip.classList.remove('show');
      return;
    }
    const index = model.dataPoints[0].dataIndex;
    const isLine = this.kind() === 'line';
    const points = isLine ? this.series().map((s, i) => ({ s, i })) : model.dataPoints.map((p) => ({ s: this.series()[p.datasetIndex], i: p.datasetIndex }));
    tip.replaceChildren();
    const title = document.createElement('p');
    title.className = 't-title';
    title.textContent = this.labels()[index] ?? '';
    tip.appendChild(title);
    for (const { s, i } of points) {
      if (!s) continue;
      const row = document.createElement('p');
      row.className = 't-row';
      const key = document.createElement('span');
      key.className = 't-key';
      key.style.background = theme.series[this.slotOf(s, i) - 1];
      const val = document.createElement('span');
      val.className = 't-val';
      val.textContent = this.fullFormat()(s.data[index] ?? 0);
      row.append(key, val);
      if (this.series().length > 1 || !isLine) {
        const name = document.createElement('span');
        name.className = 't-name';
        name.textContent = s.label;
        row.appendChild(name);
      }
      tip.appendChild(row);
    }
    const plot = tip.parentElement as HTMLElement;
    const pw = plot.clientWidth;
    const ph = plot.clientHeight;
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    let left = model.caretX + 14;
    if (left + w > pw) left = model.caretX - w - 14;
    let top = Math.min(Math.max(model.caretY - h / 2, 0), Math.max(0, ph - h));
    if (this.kind() === 'hbar') top = Math.min(Math.max(model.caretY - h - 10, 0), Math.max(0, ph - h));
    tip.style.left = `${Math.max(0, left)}px`;
    tip.style.top = `${top}px`;
    tip.classList.add('show');
  }

  private destroy(): void {
    this.chart?.destroy();
    this.chart = null;
    this.chartKind = null;
    this.activeIndex = -1;
  }
}
