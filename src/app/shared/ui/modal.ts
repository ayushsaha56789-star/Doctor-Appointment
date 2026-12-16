import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  booleanAttribute,
  effect,
  inject,
  input,
  model,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { ScrollLock } from '@core/scroll-lock.service';
import type { Tone } from '@models';
import { Icon } from './icon';

let nextId = 0;

/**
 * Modal dialog or side drawer built on the native <dialog> (top layer, inert
 * background, Esc support). On phones a dialog becomes a bottom sheet.
 *
 * <me-modal [(open)]="showCancel" title="Cancel appointment?" icon="calendar-x" tone="red">
 *   <p>…</p>
 *   <div modal-footer><button class="btn btn-danger">Cancel appointment</button></div>
 * </me-modal>
 *
 * Put `data-autofocus` on the control that should receive focus; otherwise the
 * panel itself is focused so screen readers announce the title first.
 */
@Component({
  selector: 'me-modal',
  // `title` is an input; keep it from becoming a native hover tooltip on the host.
  host: { '[attr.title]': 'null' },
  imports: [Icon, TPipe],
  template: `
    @if (open()) {
      <dialog
        #dialog
        animate.leave="is-leaving"
        [class]="'kind-' + variant() + ' side-' + side() + ' size-' + size()"
        [class.sheet]="sheet()"
        [attr.aria-labelledby]="title() ? titleId : null"
        [attr.aria-label]="title() ? null : ariaLabel()"
        (cancel)="onCancel($event)"
        (close)="onNativeClose()"
        (pointerdown)="downOnBackdrop = $event.target === $event.currentTarget"
        (click)="onClick($event)"
      >
        <div class="panel" tabindex="-1" #panel>
          @if (sheet() && variant() === 'dialog') {
            <span class="grabber" aria-hidden="true"></span>
          }
          @if (title() || dismissible()) {
            <header class="head" [class.untitled]="!title()">
              @if (icon()) {
                <span class="icon-tile" [class]="tone()"><me-icon [name]="icon()!" [size]="22" /></span>
              }
              <div class="titles">
                @if (title()) {
                  <h2 [id]="titleId">{{ title() }}</h2>
                }
                @if (subtitle()) {
                  <p class="muted">{{ subtitle() }}</p>
                }
              </div>
              @if (dismissible()) {
                <button type="button" class="icon-btn close" (click)="close()" [attr.aria-label]="'dialog.close' | t">
                  <me-icon name="x" />
                </button>
              }
            </header>
          }
          <div class="body" [class.flush]="flush()"><ng-content /></div>
          <footer class="foot"><ng-content select="[modal-footer]" /></footer>
        </div>
      </dialog>
    }
  `,
  styles: `
    dialog {
      --w: 34rem;
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      max-width: none;
      max-height: none;
      margin: 0;
      padding: 1rem;
      border: 0;
      background: transparent;
      color: var(--text);
      display: grid;
      place-items: center;
      overflow: auto;
      overscroll-behavior: contain;
    }
    dialog::backdrop {
      background: var(--overlay);
      backdrop-filter: blur(3px);
      animation: me-fade-in var(--dur-3) var(--ease-out) both;
    }
    dialog.is-leaving {
      animation: me-fade-out var(--dur-2) var(--ease-out) both;
    }
    dialog.is-leaving::backdrop {
      animation: me-fade-out var(--dur-2) var(--ease-out) both;
    }
    .size-sm { --w: 25rem; }
    .size-md { --w: 34rem; }
    .size-lg { --w: 46rem; }
    .size-xl { --w: 60rem; }

    .panel {
      position: relative;
      display: flex;
      flex-direction: column;
      width: 100%;
      max-width: var(--w);
      max-height: calc(100dvh - 2rem);
      border: 1px solid var(--border);
      border-radius: var(--radius-xl);
      background: var(--surface-raised);
      box-shadow: var(--shadow-xl);
      outline: none;
      animation: me-scale-in var(--dur-3) var(--ease-spring) both;
    }
    .is-leaving .panel {
      animation: me-scale-out var(--dur-2) var(--ease-out) both;
    }
    .head {
      display: flex;
      align-items: flex-start;
      gap: 0.9rem;
      padding: 1.25rem 1rem 0.75rem 1.5rem;
    }
    .head.untitled {
      position: absolute;
      inset: 0.5rem 0.5rem auto auto;
      padding: 0;
      z-index: 1;
    }
    .titles {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 0.25rem;
      padding-top: 0.15rem;
    }
    h2 {
      font-size: 1.2rem;
    }
    .titles p {
      font-size: 0.92rem;
    }
    .close {
      margin: -0.25rem 0 0 auto;
    }
    .body {
      flex: 1;
      min-height: 0;
      overflow: auto;
      padding: 0.25rem 1.5rem 1.4rem;
    }
    .body.flush {
      padding: 0;
    }
    .foot {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 0.6rem;
      padding: 1rem 1.5rem 1.25rem;
      border-top: 1px solid var(--border);
    }
    .foot:empty {
      display: none;
    }
    .grabber {
      display: none;
    }

    /* Drawer */
    dialog.kind-drawer {
      --w: 26rem;
      padding: 0;
      place-items: stretch end;
    }
    dialog.kind-drawer.side-left {
      place-items: stretch start;
    }
    .kind-drawer.size-sm { --w: 20rem; }
    .kind-drawer.size-lg { --w: 34rem; }
    .kind-drawer.size-xl { --w: 44rem; }
    .kind-drawer .panel {
      height: 100%;
      max-height: none;
      max-width: min(var(--w), 100vw);
      border-width: 0 0 0 1px;
      border-radius: var(--radius-xl) 0 0 var(--radius-xl);
      animation: me-slide-in-right var(--dur-4) var(--ease-out) both;
    }
    .kind-drawer.side-left .panel {
      border-width: 0 1px 0 0;
      border-radius: 0 var(--radius-xl) var(--radius-xl) 0;
      animation-name: me-slide-in-left;
    }
    dialog.kind-drawer.is-leaving {
      animation: me-hold var(--dur-3) linear both;
    }
    .kind-drawer.is-leaving .panel {
      animation: me-slide-out-right var(--dur-3) var(--ease-in-out) both;
    }
    .kind-drawer.side-left.is-leaving .panel {
      animation-name: me-slide-out-left;
    }
    .kind-drawer .foot {
      justify-content: stretch;
    }

    /* Phones: dialogs become bottom sheets */
    @media (max-width: 639.98px) {
      dialog.kind-dialog.sheet {
        padding: 0;
        place-items: end stretch;
      }
      .kind-dialog.sheet .panel {
        max-width: none;
        max-height: 92dvh;
        border-width: 1px 0 0;
        border-radius: 22px 22px 0 0;
        padding-bottom: env(safe-area-inset-bottom);
        animation: me-sheet-up var(--dur-4) var(--ease-out) both;
      }
      dialog.kind-dialog.sheet.is-leaving {
        animation: me-hold var(--dur-3) linear both;
      }
      .kind-dialog.sheet.is-leaving .panel {
        animation: me-sheet-down var(--dur-3) var(--ease-in-out) both;
      }
      .sheet .grabber {
        display: block;
        width: 2.5rem;
        height: 0.3rem;
        margin: 0.6rem auto 0;
        border-radius: 99px;
        background: var(--border-strong);
      }
      .head {
        padding: 0.9rem 0.75rem 0.6rem 1.25rem;
      }
      .body {
        padding: 0.25rem 1.25rem 1.25rem;
      }
      .foot {
        padding: 0.9rem 1.25rem 1.1rem;
      }
      .foot ::slotted(*),
      .foot > * {
        flex: 1;
      }
    }
    @keyframes me-hold {
      from { opacity: 1; }
      to { opacity: 1; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Modal {
  readonly open = model(false);
  readonly title = input('');
  readonly subtitle = input('');
  /** Accessible name when there is no visible title. */
  readonly ariaLabel = input('');
  readonly icon = input<string | null>(null);
  readonly tone = input<Tone>('teal');
  readonly size = input<'sm' | 'md' | 'lg' | 'xl'>('md');
  readonly variant = input<'dialog' | 'drawer'>('dialog');
  readonly side = input<'left' | 'right'>('right');
  /** Become a bottom sheet on phones (dialogs only). */
  readonly sheet = input(true, { transform: booleanAttribute });
  /** Close on Esc, backdrop click and the × button. */
  readonly dismissible = input(true, { transform: booleanAttribute });
  /** Remove body padding (for full-bleed content such as maps). */
  readonly flush = input(false, { transform: booleanAttribute });
  readonly closed = output<void>();

  protected readonly titleId = `me-modal-title-${++nextId}`;
  protected downOnBackdrop = false;

  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');
  private readonly scrollLock = inject(ScrollLock);
  private locked = false;
  private returnTo: HTMLElement | null = null;

  constructor() {
    afterRenderEffect(() => {
      const dialog = this.dialog()?.nativeElement;
      if (!dialog || dialog.open) return;
      untracked(() => this.present(dialog));
    });
    effect(() => {
      if (!this.open()) untracked(() => this.release());
    });
    inject(DestroyRef).onDestroy(() => this.release());
  }

  close(): void {
    if (!this.open()) return;
    this.open.set(false);
    this.closed.emit();
  }

  protected onCancel(e: Event): void {
    e.preventDefault();
    if (this.dismissible()) this.close();
  }

  /** The browser may force-close a dialog (e.g. repeated Esc); keep state in sync. */
  protected onNativeClose(): void {
    if (this.open()) this.close();
  }

  protected onClick(e: MouseEvent): void {
    const onBackdrop = e.target === e.currentTarget && this.downOnBackdrop;
    this.downOnBackdrop = false;
    if (onBackdrop && this.dismissible()) this.close();
  }

  private present(dialog: HTMLDialogElement): void {
    this.returnTo = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.showModal();
    if (!this.locked) {
      this.scrollLock.lock();
      this.locked = true;
    }
    const target = dialog.querySelector<HTMLElement>('[data-autofocus]') ?? this.panel()?.nativeElement;
    target?.focus({ preventScroll: true });
  }

  private release(): void {
    if (this.locked) {
      this.scrollLock.unlock();
      this.locked = false;
    }
    const target = this.returnTo;
    this.returnTo = null;
    if (!target) return;
    // A closing dialog stays modal while it animates out, and the page behind it stays
    // inert (unfocusable) until then: give focus back once the dialog has been removed.
    // Watch the whole document: a wrapper around the dialog (or the modal host itself)
    // may be what gets removed, not the dialog directly.
    const dialog = this.dialog()?.nativeElement;
    if (!dialog?.isConnected) {
      restoreFocus(target);
      return;
    }
    const done = (): void => {
      removal.disconnect();
      clearTimeout(fallback);
      restoreFocus(target);
    };
    const removal = new MutationObserver(() => {
      if (!dialog.isConnected) done();
    });
    removal.observe(document.body, { childList: true, subtree: true });
    // Never wait forever (e.g. a dialog kept in the DOM after closing).
    const fallback = setTimeout(done, 1500);
  }
}

/** Focuses `target` again, unless something else has taken focus in the meantime. */
function restoreFocus(target: HTMLElement): void {
  const active = document.activeElement;
  // Focus left on <body>, or on an element inside the removed dialog, counts as lost.
  if (active && active !== document.body && active.isConnected && !active.closest('dialog:not([open])')) return;
  if (target.isConnected) target.focus({ preventScroll: true });
}
