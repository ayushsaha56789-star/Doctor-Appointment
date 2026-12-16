import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Directive,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { I18nService } from '@core/i18n/i18n.service';
import { NumPipe } from '@shared/pipes/format.pipes';
import { Icon } from './icon';

export interface TabItem {
  id: string;
  label: string;
  icon?: string;
  /** Small count after the label, e.g. number of upcoming appointments. */
  count?: number | null;
  disabled?: boolean;
}

let nextId = 0;

/**
 * Tab bar with a sliding indicator. It only renders the tabs; put the content in
 * an element with `[meTabPanel]` so screen readers connect the two:
 *
 * <me-tabs #tabs [tabs]="tabItems" [(value)]="tab" label="Appointments" />
 * <section [meTabPanel]="tabs">@switch (tab()) { … }</section>
 *
 * Arrow keys / Home / End move between tabs (selection follows focus).
 * Narrow screens scroll the bar sideways and keep the active tab in view.
 */
@Component({
  selector: 'me-tabs',
  imports: [Icon, NumPipe],
  template: `
    <div class="scroller" #scroller>
      <div
        #list
        class="list"
        role="tablist"
        [attr.aria-label]="label() || null"
        (keydown)="onKey($event)"
      >
        <span class="indicator" aria-hidden="true"></span>
        @for (tab of tabs(); track tab.id) {
          <button
            type="button"
            role="tab"
            class="tab"
            data-no-ripple
            [id]="tabId(tab.id)"
            [attr.data-id]="tab.id"
            [attr.aria-selected]="tab.id === current()"
            [attr.aria-controls]="panelId"
            [tabIndex]="tab.id === current() ? 0 : -1"
            [disabled]="tab.disabled"
            (click)="select(tab.id)"
          >
            @if (tab.icon) {
              <me-icon [name]="tab.icon" [size]="18" />
            }
            <span class="label">{{ tab.label }}</span>
            @if (tab.count != null) {
              <span class="count" [class.zero]="!tab.count">{{ tab.count | num }}</span>
            }
          </button>
        }
      </div>
    </div>
  `,
  host: {
    class: 'me-tabs',
    '[class.pills]': "variant() === 'pills'",
    '[class.stretch]': 'stretch()',
  },
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .scroller {
      overflow-x: auto;
      overscroll-behavior-x: contain;
      scrollbar-width: none;
      &::-webkit-scrollbar {
        display: none;
      }
    }
    :host(:not(.pills)) .scroller {
      border-bottom: 1px solid var(--border);
    }
    .list {
      position: relative;
      display: flex;
      width: max-content;
      min-width: 100%;
      gap: 0.25rem;
    }
    .tab {
      position: relative;
      z-index: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 0.5rem;
      min-height: 2.9rem;
      padding: 0.5rem 0.9rem;
      border: 0;
      background: none;
      color: var(--text-muted);
      font: inherit;
      font-size: 0.95rem;
      font-weight: 600;
      white-space: nowrap;
      cursor: pointer;
      border-radius: var(--radius-sm) var(--radius-sm) 0 0;
      transition:
        color var(--dur-2) var(--ease-out),
        background-color var(--dur-2) var(--ease-out);
    }
    .tab:hover:not(:disabled) {
      color: var(--text);
      background: color-mix(in srgb, var(--surface-2) 70%, transparent);
    }
    .tab[aria-selected='true'] {
      color: var(--primary-strong);
    }
    .tab:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: -2px;
    }
    .tab:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }
    .count {
      min-width: 1.4rem;
      padding: 0.05rem 0.45rem;
      border-radius: var(--radius-full);
      background: var(--surface-3);
      color: var(--text-2);
      font-size: 0.75rem;
      font-weight: 700;
      line-height: 1.35;
      font-variant-numeric: tabular-nums;
      transition:
        background-color var(--dur-2) var(--ease-out),
        color var(--dur-2) var(--ease-out);
    }
    .tab[aria-selected='true'] .count {
      background: var(--primary);
      color: var(--on-primary);
    }
    .count.zero {
      opacity: 0.7;
    }
    .indicator {
      position: absolute;
      left: 0;
      bottom: 0;
      width: var(--ind-w, 0);
      height: 3px;
      border-radius: 3px 3px 0 0;
      background: var(--primary);
      transform: translateX(var(--ind-x, 0));
      opacity: var(--ind-o, 0);
    }
    .list.ready .indicator {
      transition:
        transform var(--dur-3) var(--ease-out),
        width var(--dur-3) var(--ease-out),
        opacity var(--dur-2) var(--ease-out);
    }
    :host(.stretch) .tab {
      flex: 1 1 0;
    }

    /* Pills: a soft track with a raised thumb behind the active tab */
    :host(.pills) .list {
      width: auto;
      min-width: 0;
      display: inline-flex;
      padding: 0.25rem;
      border-radius: var(--radius-full);
      background: var(--surface-2);
      border: 1px solid var(--border);
    }
    :host(.pills.stretch) .list {
      display: flex;
    }
    :host(.pills) .tab {
      min-height: 2.4rem;
      padding: 0.35rem 1rem;
      border-radius: var(--radius-full);
      font-size: 0.9rem;
    }
    :host(.pills) .tab:hover:not(:disabled) {
      background: none;
    }
    :host(.pills) .tab[aria-selected='true'] {
      color: var(--text);
    }
    :host(.pills) .indicator {
      top: 0.25rem;
      bottom: 0.25rem;
      height: auto;
      border-radius: var(--radius-full);
      background: var(--surface-raised);
      box-shadow: var(--shadow-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Tabs {
  private readonly i18n = inject(I18nService);

  readonly tabs = input.required<readonly TabItem[]>();
  /** Id of the selected tab; defaults to the first enabled tab. */
  readonly value = model<string | null>(null);
  readonly variant = input<'underline' | 'pills'>('underline');
  /** Accessible name for the tab list. */
  readonly label = input('');
  /** Tabs share the full width equally. */
  readonly stretch = input(false, { transform: booleanAttribute });

  private readonly prefix = `me-tabs-${++nextId}`;
  /** Id for the element marked with `[meTabPanel]`. */
  readonly panelId = `${this.prefix}-panel`;
  /** The tab actually shown as selected (falls back when `value` is unknown or disabled). */
  readonly current = computed(() => {
    const tabs = this.tabs();
    const value = this.value();
    return tabs.find((t) => t.id === value && !t.disabled)?.id ?? tabs.find((t) => !t.disabled)?.id ?? null;
  });
  readonly currentTabId = computed(() => {
    const id = this.current();
    return id === null ? null : this.tabId(id);
  });

  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  private readonly layoutTick = signal(0);

  constructor() {
    afterRenderEffect(() => {
      const id = this.current();
      this.tabs();
      this.i18n.lang();
      this.layoutTick();
      untracked(() => this.placeIndicator(id));
    });

    const observer = new ResizeObserver(() => this.layoutTick.update((n) => n + 1));
    afterNextRender(() => observer.observe(this.list().nativeElement));
    document.fonts?.ready.then(() => this.layoutTick.update((n) => n + 1));
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }

  tabId(id: string): string {
    return `${this.prefix}-tab-${id}`;
  }

  select(id: string): void {
    const tab = this.tabs().find((t) => t.id === id);
    if (!tab || tab.disabled) return;
    this.value.set(id);
  }

  protected onKey(e: KeyboardEvent): void {
    const enabled = this.tabs().filter((t) => !t.disabled);
    if (!enabled.length) return;
    const i = Math.max(0, enabled.findIndex((t) => t.id === this.current()));
    let next: number;
    switch (e.key) {
      case 'ArrowRight':
        next = (i + 1) % enabled.length;
        break;
      case 'ArrowLeft':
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
    const id = enabled[next].id;
    this.select(id);
    this.buttonFor(id)?.focus();
  }

  private buttonFor(id: string | null): HTMLElement | null {
    if (id === null) return null;
    return this.list().nativeElement.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
  }

  private placeIndicator(id: string | null): void {
    const list = this.list().nativeElement;
    const button = this.buttonFor(id);
    if (!button) {
      list.style.setProperty('--ind-o', '0');
      return;
    }
    list.style.setProperty('--ind-x', `${button.offsetLeft}px`);
    list.style.setProperty('--ind-w', `${button.offsetWidth}px`);
    list.style.setProperty('--ind-o', '1');
    if (!list.classList.contains('ready')) {
      // Enable the slide only after the first placement, so it doesn't sweep in from 0.
      requestAnimationFrame(() => list.classList.add('ready'));
    }
    this.keepInView(button);
  }

  private keepInView(button: HTMLElement): void {
    const scroller = this.scroller().nativeElement;
    if (scroller.scrollWidth <= scroller.clientWidth) return;
    const pad = 24;
    const left = button.offsetLeft - pad;
    const right = button.offsetLeft + button.offsetWidth + pad;
    if (left < scroller.scrollLeft) scroller.scrollTo({ left, behavior: 'smooth' });
    else if (right > scroller.scrollLeft + scroller.clientWidth) {
      scroller.scrollTo({ left: right - scroller.clientWidth, behavior: 'smooth' });
    }
  }
}

/**
 * Marks the region that shows the selected tab's content, and fades the new
 * content in when the tab changes.
 */
@Directive({
  selector: '[meTabPanel]',
  host: {
    role: 'tabpanel',
    tabindex: '0',
    class: 'me-tab-panel',
    '[id]': 'tabs().panelId',
    '[attr.aria-labelledby]': 'tabs().currentTabId()',
  },
})
export class TabPanel {
  readonly tabs = input.required<Tabs>({ alias: 'meTabPanel' });

  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let previous: string | null | undefined;
    effect(() => {
      const id = this.tabs().current();
      if (previous !== undefined && id !== previous && !reducedMotion()) {
        el.animate(
          [
            { opacity: 0, transform: 'translateY(8px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 280, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
        );
      }
      previous = id;
    });
  }
}

function reducedMotion(): boolean {
  return (
    document.documentElement.dataset['motion'] === 'reduced' ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}
