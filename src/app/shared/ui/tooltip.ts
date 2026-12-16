import { DOCUMENT, DestroyRef, Directive, ElementRef, effect, inject, input } from '@angular/core';

let nextId = 0;

/**
 * <button meTooltip="Download PDF" aria-label="Download PDF">…</button>
 * Shows on mouse hover (after a short delay) and keyboard focus, hides on leave,
 * blur or Esc. Rendered in the top layer, so dialogs and cards never clip it.
 * Touch taps don't open it: anything important must also be visible as text.
 */
@Directive({
  selector: '[meTooltip]',
  host: {
    '(pointerenter)': 'onEnter($event)',
    '(pointerleave)': 'hide()',
    '(focusin)': 'onFocus()',
    '(focusout)': 'hide()',
    '(keydown.escape)': 'hide()',
    '(click)': 'hide()',
  },
})
export class Tooltip {
  readonly text = input<string | null | undefined>('', { alias: 'meTooltip' });
  readonly placement = input<'top' | 'bottom'>('top', { alias: 'meTooltipPlacement' });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly doc = inject(DOCUMENT);
  private readonly id = `me-tooltip-${++nextId}`;
  private tip: HTMLElement | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const text = this.text() ?? '';
      if (this.tip) this.tip.textContent = text;
      if (!text) this.hide();
    });
    inject(DestroyRef).onDestroy(() => {
      this.hide();
      this.tip?.remove();
      this.tip = null;
    });
  }

  protected onEnter(e: PointerEvent): void {
    if (e.pointerType === 'touch') return;
    this.clearTimer();
    this.timer = setTimeout(() => this.show(), 350);
  }

  protected onFocus(): void {
    if (this.host.matches(':focus-visible') || this.host.querySelector(':focus-visible')) this.show();
  }

  show(): void {
    this.clearTimer();
    const text = this.text();
    if (!text) return;
    const tip = this.ensureTip();
    tip.textContent = text;
    if (!tip.matches(':popover-open')) tip.showPopover();
    this.position(tip);
  }

  hide(): void {
    this.clearTimer();
    if (this.tip?.matches(':popover-open')) this.tip.hidePopover();
  }

  private ensureTip(): HTMLElement {
    if (this.tip) return this.tip;
    const tip = this.doc.createElement('div');
    tip.id = this.id;
    tip.className = 'me-tooltip';
    tip.setAttribute('role', 'tooltip');
    tip.setAttribute('popover', 'manual');
    // Inside a modal dialog the rest of the page is inert, so keep the tip inside it.
    (this.host.closest('dialog') ?? this.doc.body).appendChild(tip);
    const describedBy = this.host.getAttribute('aria-describedby');
    if (!describedBy?.includes(this.id)) {
      this.host.setAttribute('aria-describedby', describedBy ? `${describedBy} ${this.id}` : this.id);
    }
    this.tip = tip;
    return tip;
  }

  private position(tip: HTMLElement): void {
    const r = this.host.getBoundingClientRect();
    const w = tip.offsetWidth;
    const h = tip.offsetHeight;
    const gap = 8;
    let placement = this.placement();
    let top = placement === 'top' ? r.top - h - gap : r.bottom + gap;
    if (placement === 'top' && top < 4) {
      placement = 'bottom';
      top = r.bottom + gap;
    } else if (placement === 'bottom' && top + h > innerHeight - 4) {
      placement = 'top';
      top = r.top - h - gap;
    }
    const left = Math.min(Math.max(r.left + r.width / 2 - w / 2, 6), innerWidth - w - 6);
    tip.style.top = `${top}px`;
    tip.style.left = `${left}px`;
    tip.dataset['placement'] = placement;
  }

  private clearTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}
