import {
  ChangeDetectionStrategy,
  Component,
  booleanAttribute,
  contentChildren,
  inject,
  input,
  model,
  numberAttribute,
} from '@angular/core';
import type { Tone } from '@models';
import { Icon } from './icon';

let nextId = 0;

/**
 * Expandable sections, e.g. FAQs or record details. One item open at a time
 * unless `multi`. Items animate their height open and closed.
 *
 * <me-accordion>
 *   <me-accordion-item title="Can I reschedule?" [open]="true">…</me-accordion-item>
 *   <me-accordion-item title="Is my payment real?">…</me-accordion-item>
 * </me-accordion>
 */
@Component({
  selector: 'me-accordion',
  template: `<ng-content />`,
  host: { class: 'me-accordion', '[class.flush]': "variant() === 'flush'" },
  styles: `
    :host {
      display: grid;
      gap: 0.75rem;
    }
    :host(.flush) {
      gap: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Accordion {
  /** Allow several items open at once. */
  readonly multi = input(false, { transform: booleanAttribute });
  /** `cards`: separate bordered cards. `flush`: a divided list for use inside a card. */
  readonly variant = input<'cards' | 'flush'>('cards');

  private readonly items = contentChildren(AccordionItem, { descendants: true });

  /** Called by an item as it opens, so the others close. */
  opened(item: AccordionItem): void {
    if (this.multi()) return;
    for (const other of this.items()) if (other !== item && other.open()) other.open.set(false);
  }
}

@Component({
  selector: 'me-accordion-item',
  imports: [Icon],
  template: `
    <div class="head" role="heading" [attr.aria-level]="level()">
      <button
        type="button"
        class="trigger"
        [id]="headId"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="panelId"
        [disabled]="disabled()"
        (click)="toggle()"
      >
        @if (icon()) {
          <span class="icon-tile sm" [class]="tone()" aria-hidden="true">
            <me-icon [name]="icon()!" [size]="18" />
          </span>
        }
        <span class="titles">
          <span class="title">{{ title() }}</span>
          @if (subtitle()) {
            <span class="subtitle">{{ subtitle() }}</span>
          }
        </span>
        <ng-content select="[accordion-meta]" />
        <span class="chev" aria-hidden="true"><me-icon name="chevron-down" [size]="18" /></span>
      </button>
    </div>
    <div class="region" [id]="panelId" [class.open]="open()">
      <div class="clip">
        <div class="body"><ng-content /></div>
      </div>
    </div>
  `,
  host: {
    class: 'me-accordion-item',
    '[class.is-open]': 'open()',
    // `title` is an input here; keep the browser from showing it as a tooltip.
    '[attr.title]': 'null',
  },
  styles: `
    :host {
      display: block;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
      transition:
        border-color var(--dur-3) var(--ease-out),
        box-shadow var(--dur-3) var(--ease-out);
    }
    :host(.is-open) {
      border-color: color-mix(in srgb, var(--primary) 35%, var(--border));
      box-shadow: var(--shadow-sm);
    }
    :host-context(.me-accordion.flush) {
      border-width: 0 0 1px;
      border-radius: 0;
      background: none;
      box-shadow: none;
    }
    :host-context(.me-accordion.flush):last-child {
      border-bottom: 0;
    }
    .trigger {
      display: flex;
      align-items: center;
      gap: 0.85rem;
      width: 100%;
      min-height: 3.5rem;
      padding: 0.85rem 1.15rem;
      border: 0;
      border-radius: inherit;
      background: none;
      color: var(--text);
      font: inherit;
      text-align: start;
      cursor: pointer;
      transition: background-color var(--dur-2) var(--ease-out);
    }
    .trigger:hover:not(:disabled) {
      background: color-mix(in srgb, var(--surface-2) 70%, transparent);
    }
    .trigger:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: -2px;
    }
    .trigger:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    :host-context(.me-accordion.flush) .trigger {
      padding-inline: 0.25rem;
    }
    .titles {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 0.15rem;
    }
    .title {
      font-weight: 650;
      line-height: 1.35;
    }
    .subtitle {
      font-size: 0.85rem;
      color: var(--text-muted);
    }
    .chev {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 2rem;
      height: 2rem;
      border-radius: 50%;
      color: var(--text-muted);
      background: var(--surface-2);
      transition:
        transform var(--dur-3) var(--ease-spring),
        background-color var(--dur-2) var(--ease-out),
        color var(--dur-2) var(--ease-out);
    }
    [aria-expanded='true'] .chev {
      transform: rotate(180deg);
      background: var(--primary-soft);
      color: var(--primary-strong);
    }
    .region {
      display: grid;
      grid-template-rows: 0fr;
      transition: grid-template-rows var(--dur-3) var(--ease-out);
    }
    .region.open {
      grid-template-rows: 1fr;
    }
    .clip {
      min-height: 0;
      overflow: hidden;
      visibility: hidden;
      transition: visibility 0s linear var(--dur-3);
    }
    .region.open .clip {
      visibility: visible;
      transition-delay: 0s;
    }
    .body {
      padding: 0 1.15rem 1.15rem;
      color: var(--text-2);
      line-height: 1.6;
      opacity: 0;
      transform: translateY(-4px);
      transition:
        opacity var(--dur-2) var(--ease-out),
        transform var(--dur-3) var(--ease-out);
    }
    :host(:has(.icon-tile)) .body {
      padding-left: calc(1.15rem + 2.25rem + 0.85rem);
    }
    :host-context(.me-accordion.flush) .body {
      padding-inline: 0.25rem;
    }
    .region.open .body {
      opacity: 1;
      transform: none;
      transition-delay: 60ms;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccordionItem {
  readonly title = input.required<string>();
  readonly subtitle = input('');
  readonly icon = input<string | null>(null);
  readonly tone = input<Tone | ''>('');
  /** Heading level of the item's title (2–6). */
  readonly level = input(3, { transform: numberAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly open = model(false);

  private readonly accordion = inject(Accordion, { optional: true });
  private readonly id = ++nextId;
  protected readonly headId = `me-acc-head-${this.id}`;
  protected readonly panelId = `me-acc-panel-${this.id}`;

  toggle(): void {
    const next = !this.open();
    this.open.set(next);
    if (next) this.accordion?.opened(this);
  }
}
