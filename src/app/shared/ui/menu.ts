import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  booleanAttribute,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Icon } from './icon';

let nextId = 0;
const ITEM = '.me-menu-item:not(:disabled):not([aria-disabled="true"])';

/**
 * Dropdown menu in the top layer (Popover API), so it is never clipped by cards,
 * tables or dialogs. Items are plain buttons or links with class "me-menu-item":
 *
 * <me-menu icon="more-vertical" label="More actions" align="end">
 *   <button class="me-menu-item" (click)="edit()"><me-icon name="pencil" />Edit</button>
 * </me-menu>
 *
 * Keyboard: Enter/Space/↓ opens and focuses the first item, ↑/↓/Home/End move,
 * Esc closes and returns focus to the trigger. Choosing an item closes the menu
 * unless it has `data-keep-open`.
 */
@Component({
  selector: 'me-menu',
  imports: [Icon],
  template: `
    <button
      #trigger
      type="button"
      [class]="triggerClass()"
      [attr.aria-label]="text() ? null : label()"
      aria-haspopup="menu"
      [attr.aria-expanded]="open()"
      [attr.aria-controls]="id"
      (pointerdown)="pointerWasOpen = open()"
      (click)="onTriggerClick()"
      (keydown)="onTriggerKey($event)"
    >
      <ng-content select="[menu-trigger]" />
      @if (icon()) {
        <me-icon [name]="icon()!" [size]="iconSize()" />
      }
      @if (text()) {
        <span>{{ text() }}</span>
      }
      @if (caret()) {
        <me-icon class="caret" name="chevron-down" [size]="16" [class.up]="open()" />
      }
    </button>
    <div
      #panel
      popover
      class="me-menu"
      role="menu"
      [id]="id"
      [attr.aria-label]="label()"
      [style.min-width]="minWidth()"
      (toggle)="onToggle($event)"
      (keydown)="onMenuKey($event)"
      (click)="onMenuClick($event)"
    >
      <ng-content />
    </div>
  `,
  host: { class: 'me-menu-host' },
  styles: `
    :host {
      display: inline-flex;
    }
    .caret {
      transition: transform var(--dur-2) var(--ease-out);
    }
    .caret.up {
      transform: rotate(180deg);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Menu {
  /** Accessible name for the trigger (when it shows only an icon) and the menu. */
  readonly label = input.required<string>();
  readonly icon = input<string | null>(null);
  readonly iconSize = input(20);
  readonly text = input<string | null>(null);
  readonly caret = input(false, { transform: booleanAttribute });
  readonly align = input<'start' | 'end'>('start');
  readonly triggerClass = input('icon-btn');
  readonly minWidth = input<string | null>(null);
  readonly opened = output<boolean>();

  protected readonly id = `me-menu-${++nextId}`;
  protected readonly open = signal(false);
  protected pointerWasOpen: boolean | null = null;

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly reposition = () => this.position();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.detach());
  }

  show(focus: 'first' | 'last' | 'none' = 'first'): void {
    const panel = this.panel().nativeElement;
    if (!panel.matches(':popover-open')) panel.showPopover();
    this.position();
    for (const item of this.items()) {
      if (!item.hasAttribute('role')) item.setAttribute('role', 'menuitem');
      item.tabIndex = -1;
    }
    const items = this.items();
    if (focus !== 'none') items[focus === 'first' ? 0 : items.length - 1]?.focus({ preventScroll: true });
  }

  hide(returnFocus = true): void {
    const panel = this.panel().nativeElement;
    const hadFocus = panel.contains(document.activeElement);
    if (panel.matches(':popover-open')) panel.hidePopover();
    if (returnFocus && hadFocus) this.trigger().nativeElement.focus({ preventScroll: true });
  }

  protected onTriggerClick(): void {
    const wasOpen = this.pointerWasOpen ?? this.open();
    this.pointerWasOpen = null;
    if (wasOpen) this.hide();
    else this.show();
  }

  protected onTriggerKey(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.show(e.key === 'ArrowDown' ? 'first' : 'last');
    }
  }

  protected onToggle(e: Event): void {
    const isOpen = (e as ToggleEvent).newState === 'open';
    this.open.set(isOpen);
    this.opened.emit(isOpen);
    if (isOpen) {
      window.addEventListener('resize', this.reposition);
      window.addEventListener('scroll', this.reposition, true);
    } else {
      this.detach();
    }
  }

  protected onMenuKey(e: KeyboardEvent): void {
    const items = this.items();
    const index = items.indexOf(document.activeElement as HTMLElement);
    const move = (i: number) => {
      e.preventDefault();
      items[(i + items.length) % items.length]?.focus();
    };
    switch (e.key) {
      case 'ArrowDown':
        return move(index + 1);
      case 'ArrowUp':
        return move(index < 0 ? items.length - 1 : index - 1);
      case 'Home':
        return move(0);
      case 'End':
        return move(items.length - 1);
      case 'Escape':
        e.preventDefault();
        e.stopPropagation();
        return this.hide();
      case 'Tab':
        return this.hide(false);
    }
  }

  protected onMenuClick(e: MouseEvent): void {
    const item = (e.target as Element).closest<HTMLElement>('.me-menu-item');
    if (!item || item.matches(':disabled, [aria-disabled="true"], [data-keep-open]')) return;
    this.hide();
  }

  private items(): HTMLElement[] {
    return Array.from(this.panel().nativeElement.querySelectorAll<HTMLElement>(ITEM));
  }

  private position(): void {
    const panel = this.panel().nativeElement;
    if (!panel.matches(':popover-open')) return;
    const t = this.trigger().nativeElement.getBoundingClientRect();
    const w = panel.offsetWidth;
    const h = panel.offsetHeight;
    const gap = 6;
    const margin = 8;
    let top = t.bottom + gap;
    let vertical = 'bottom';
    if (top + h > innerHeight - margin && t.top - gap - h > margin) {
      top = t.top - gap - h;
      vertical = 'top';
    }
    const preferred = this.align() === 'end' ? t.right - w : t.left;
    const left = Math.min(Math.max(preferred, margin), innerWidth - w - margin);
    panel.style.top = `${Math.max(top, margin)}px`;
    panel.style.left = `${left}px`;
    panel.dataset['placement'] = `${vertical}-${this.align()}`;
    const originX = this.align() === 'end' ? 'right' : 'left';
    panel.style.setProperty('--menu-origin', `${vertical === 'top' ? 'bottom' : 'top'} ${originX}`);
  }

  private detach(): void {
    window.removeEventListener('resize', this.reposition);
    window.removeEventListener('scroll', this.reposition, true);
  }
}
