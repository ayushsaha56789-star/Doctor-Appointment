import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { Breakpoints, mediaSignal } from '@core/media';
import { ScrollLock } from '@core/scroll-lock.service';
import { SettingsService } from '@core/settings.service';
import { TourService } from '@features/onboarding';
import { Icon } from '@shared/ui/icon';
import { Tooltip } from '@shared/ui/tooltip';
import { toISODate } from '@shared/utils/dates';
import { formatDate } from '@shared/utils/format';
import { AssistantMessage } from './assistant-message';
import { AssistantState } from './assistant-state';
import { AssistantService, MESSAGE_MAX } from './assistant.service';
import type { AssistantAction } from './engine';

/** Within this many pixels of the end counts as "at the latest message". */
const BOTTOM_SLACK = 48;

/**
 * The MediAssist chat window: a card above the launcher on larger screens and a
 * full-screen sheet on phones. Rendered only while the chat is open.
 */
@Component({
  selector: 'me-assistant-panel',
  imports: [AssistantMessage, Icon, TPipe, Tooltip],
  template: `
    <section
      #panel
      class="panel"
      id="me-assistant-panel"
      role="dialog"
      tabindex="-1"
      aria-labelledby="me-assistant-title"
      aria-describedby="me-assistant-tagline"
      [attr.aria-modal]="compact() ? 'true' : null"
      (keydown)="onPanelKeydown($event)"
    >
      <header class="head">
        <span class="bot" aria-hidden="true">
          <me-icon name="bot" [size]="22" [stroke]="2" />
          <span class="online"></span>
        </span>
        <div class="titles">
          <h2 id="me-assistant-title">{{ 'assistant.name' | t }}</h2>
          <p id="me-assistant-tagline">
            <me-icon name="shield-check" [size]="13" [stroke]="2.2" />{{ 'assistant.tagline' | t }}
          </p>
        </div>
        <button
          type="button"
          class="head-btn"
          [attr.aria-disabled]="chat.entries().length ? null : 'true'"
          [attr.aria-label]="'assistant.clear' | t"
          [meTooltip]="'assistant.clear' | t"
          meTooltipPlacement="bottom"
          (click)="clear()"
        >
          <me-icon name="trash" [size]="18" />
        </button>
        <button type="button" class="head-btn" [attr.aria-label]="'assistant.closeChat' | t" (click)="close()">
          <me-icon [name]="compact() ? 'x' : 'chevron-down'" [size]="20" />
        </button>
      </header>

      <div class="body">
        <div #scroller class="scroller" (scroll)="onScroll()">
          <div #thread class="thread">
            <aside class="intro">
              <span class="intro-icon" aria-hidden="true"><me-icon name="heart-handshake" [size]="20" /></span>
              <div class="intro-text">
                <p class="intro-title">{{ 'assistant.intro.title' | t }}</p>
                <p>{{ 'assistant.intro.body' | t }}</p>
                <p class="intro-sos"><me-icon name="siren" [size]="14" [stroke]="2.2" />{{ 'assistant.intro.emergency' | t }}</p>
                <p class="intro-local">
                  <me-icon name="shield" [size]="14" />{{ (remote() ? 'assistant.server' : 'assistant.local') | t }}
                </p>
              </div>
            </aside>

            <div
              class="log"
              role="log"
              aria-live="polite"
              aria-relevant="additions"
              [attr.aria-label]="'assistant.log' | t"
              [attr.aria-busy]="chat.typing()"
            >
              <me-assistant-message from="bot" [reply]="chat.greeting()" (action)="run($event)" animate.enter="msg-in" />
              @for (item of items(); track item.entry.id) {
                @if (item.day) {
                  <p class="day"><span>{{ item.day }}</span></p>
                }
                <me-assistant-message
                  [from]="item.entry.from"
                  [text]="item.entry.text ?? ''"
                  [reply]="item.entry.reply ?? null"
                  [at]="item.entry.at"
                  [animate.enter]="settled() ? 'msg-in' : 'msg-still'"
                  (action)="run($event)"
                />
              }
              @if (chat.typing()) {
                <div class="typing" animate.enter="typing-in">
                  <span class="typing-avatar" aria-hidden="true"><me-icon name="bot" [size]="16" [stroke]="2" /></span>
                  <span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>
                  <span class="sr-only">{{ 'assistant.typing' | t }}</span>
                </div>
              }
            </div>

            @if (chat.suggestions().length) {
              <div class="suggestions" role="group" [attr.aria-label]="'assistant.suggestions' | t">
                @for (s of chat.suggestions(); track s; let i = $index) {
                  <button type="button" class="suggestion" [style.--i]="i" (click)="pick(s)">{{ s }}</button>
                }
              </div>
            }
          </div>
        </div>

        @if (!atBottom()) {
          <button
            type="button"
            class="to-latest"
            [attr.aria-label]="'assistant.latest' | t"
            animate.enter="anim-pop"
            animate.leave="anim-scale-out"
            (click)="scrollToBottom(true)"
          >
            <me-icon name="arrow-down" [size]="18" [stroke]="2.2" />
          </button>
        }
      </div>

      @if (chat.quickActions().length) {
        <div class="quick" role="group" [attr.aria-label]="'assistant.quick' | t">
          @for (a of chat.quickActions(); track $index) {
            @if (a.kind === 'call') {
              <a class="qa" [class.danger]="a.tone === 'danger'" [href]="'tel:' + a.value">
                <me-icon [name]="a.icon ?? 'phone'" [size]="15" />{{ a.label }}
              </a>
            } @else {
              <button
                type="button"
                class="qa"
                [class.primary]="a.tone === 'primary'"
                [class.danger]="a.tone === 'danger'"
                [disabled]="a.kind === 'prompt' && chat.typing()"
                (click)="run(a)"
              >
                <me-icon [name]="a.icon ?? 'sparkles'" [size]="15" />{{ a.label }}
              </button>
            }
          }
        </div>
      }

      <form class="composer" (submit)="submit($event)">
        <label class="sr-only" for="me-assistant-input">{{ 'assistant.input.label' | t }}</label>
        <textarea
          #input
          id="me-assistant-input"
          rows="1"
          enterkeyhint="send"
          aria-describedby="me-assistant-hint"
          [attr.maxlength]="max"
          [value]="chat.draft()"
          [placeholder]="'assistant.input.placeholder' | t"
          (input)="onInput($event)"
          (keydown)="onInputKeydown($event)"
        ></textarea>
        <!-- mousedown is cancelled so a tap keeps focus (and the phone keyboard) in the text box. -->
        <button
          type="submit"
          class="send"
          [disabled]="!canSend()"
          [attr.aria-label]="'common.send' | t"
          (mousedown)="$event.preventDefault()"
        >
          <me-icon name="send" [size]="18" [stroke]="2.2" />
        </button>
      </form>
      <p class="foot" id="me-assistant-hint">
        @if (nearLimit()) {
          <span class="count" [class.full]="chat.draft().length >= max">
            {{ 'assistant.chars' | t: { count: chat.draft().length, max: max } }}
          </span>
        } @else {
          <span class="hint">{{ 'assistant.hint' | t }}</span>
        }
      </p>
      <p class="sr-only" role="status">{{ status() }}</p>
    </section>
  `,
  host: { class: 'me-assistant-panel' },
  styles: `
    @use 'mixins' as *;

    :host {
      --edge: 1rem;
      --fab: 3.5rem;
      --gap: 0.75rem;
      /* Same lift as the launcher button: bottom navigation, then any sticky page bar. */
      --base: calc(
        var(--edge) + var(--me-bottom-nav-h, 0px) + var(--me-assistant-offset, 0px) + env(safe-area-inset-bottom, 0px)
      );
      position: fixed;
      z-index: var(--z-chat);
      right: calc(var(--edge) + env(safe-area-inset-right, 0px));
      bottom: calc(var(--base) + var(--fab) + var(--gap));
      display: flex;
      width: min(25rem, calc(100vw - 2 * var(--edge)));
      height: min(40rem, calc(100dvh - var(--base) - var(--fab) - var(--gap) - var(--edge)));
      transform-origin: calc(100% - 1.75rem) calc(100% + var(--gap) + 1.75rem);
    }
    :host(.assist-in) {
      animation: assist-in var(--dur-4) var(--ease-spring) both;
    }
    :host(.assist-out) {
      animation: assist-out var(--dur-2) var(--ease-out) both;
    }
    @keyframes assist-in {
      from {
        opacity: 0;
        transform: translateY(16px) scale(0.86);
      }
    }
    @keyframes assist-out {
      to {
        opacity: 0;
        transform: translateY(12px) scale(0.9);
      }
    }

    .panel {
      display: flex;
      flex-direction: column;
      width: 100%;
      min-height: 0;
      border: 1px solid var(--border);
      border-radius: var(--radius-xl);
      background: var(--surface-raised);
      box-shadow: var(--shadow-xl);
      overflow: hidden;
      outline: none;
    }

    /* Header */
    .head {
      position: relative;
      display: flex;
      align-items: center;
      gap: 0.7rem;
      padding: 0.85rem 0.75rem 0.85rem 1rem;
      background: var(--primary-gradient);
      color: #fff;
      isolation: isolate;
    }
    .head::after {
      content: '';
      position: absolute;
      inset: auto -10% -60% 45%;
      height: 140%;
      border-radius: 50%;
      background: radial-gradient(closest-side, rgba(255, 255, 255, 0.18), transparent);
      z-index: -1;
      pointer-events: none;
    }
    .bot {
      position: relative;
      flex: none;
      display: grid;
      place-items: center;
      width: 2.6rem;
      height: 2.6rem;
      border-radius: 50%;
      background: #fff;
      color: var(--teal-700, #0b7d76);
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.16);
    }
    .online {
      position: absolute;
      right: 0;
      bottom: 0.05rem;
      width: 0.7rem;
      height: 0.7rem;
      border: 2px solid #fff;
      border-radius: 50%;
      background: var(--green-500, #22c55e);
      --pulse-color: rgba(34, 197, 94, 0.55);
      animation: me-pulse-ring 2.4s var(--ease-out) infinite;
    }
    .titles {
      flex: 1;
      min-width: 0;
    }
    h2 {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.06rem;
      font-weight: 700;
      line-height: 1.2;
      color: inherit;
    }
    .titles p {
      display: flex;
      align-items: center;
      gap: 0.3rem;
      margin: 0.15rem 0 0;
      font-size: 0.78rem;
      line-height: 1.3;
      opacity: 0.92;
    }
    .head-btn {
      flex: none;
      display: grid;
      place-items: center;
      width: 2.4rem;
      height: 2.4rem;
      border: 0;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.14);
      color: #fff;
      cursor: pointer;
      transition:
        background-color var(--dur-2) var(--ease-out),
        transform var(--dur-1) var(--ease-out);
    }
    .head-btn:hover:not([aria-disabled='true']) {
      background: rgba(255, 255, 255, 0.26);
    }
    .head-btn:active:not([aria-disabled='true']) {
      transform: scale(0.92);
    }
    /* aria-disabled, not disabled: the button keeps focus after clearing, and its tooltip. */
    .head-btn[aria-disabled='true'] {
      opacity: 0.45;
      cursor: default;
    }
    .head-btn:focus-visible {
      outline: 2px solid #fff;
      outline-offset: 2px;
    }

    /* Messages */
    .body {
      position: relative;
      flex: 1;
      min-height: 0;
      display: flex;
    }
    .scroller {
      flex: 1;
      min-height: 0;
      padding: 1rem 0.9rem 0.75rem;
      overflow-y: auto;
      overscroll-behavior: contain;
      @include thin-scrollbar;
    }
    .thread {
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
    }
    .intro {
      display: flex;
      gap: 0.7rem;
      padding: 0.8rem 0.85rem;
      border: 1px dashed color-mix(in srgb, var(--primary) 35%, var(--border));
      border-radius: var(--radius-lg);
      background: color-mix(in srgb, var(--primary-soft) 55%, var(--surface));
      font-size: 0.82rem;
      line-height: 1.5;
      color: var(--text-2);
      animation: me-fade-in var(--dur-4) var(--ease-out) both;
    }
    .intro-icon {
      flex: none;
      display: grid;
      place-items: center;
      width: 2.1rem;
      height: 2.1rem;
      border-radius: var(--radius);
      background: var(--surface);
      color: var(--primary-strong);
      box-shadow: var(--shadow-xs);
    }
    .intro-text {
      display: grid;
      gap: 0.3rem;
      min-width: 0;
    }
    .intro p {
      margin: 0;
    }
    .intro-title {
      font-weight: 700;
      color: var(--text);
    }
    .intro-sos,
    .intro-local {
      display: flex;
      align-items: flex-start;
      gap: 0.35rem;
    }
    .intro-sos me-icon,
    .intro-local me-icon {
      flex: none;
      margin-top: 0.15rem;
    }
    .intro-sos {
      color: var(--danger);
      font-weight: 600;
    }
    .intro-local {
      color: var(--text-muted);
    }
    .log {
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
    }
    .day {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      margin: 0.15rem 0;
      color: var(--text-muted);
      font-size: 0.72rem;
      font-weight: 650;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .day::before,
    .day::after {
      content: '';
      flex: 1;
      height: 1px;
      background: var(--border);
    }
    .typing {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .typing-in {
      animation: me-fade-up var(--dur-3) var(--ease-out) both;
    }
    .typing-avatar {
      display: grid;
      place-items: center;
      width: 1.85rem;
      height: 1.85rem;
      border-radius: 50%;
      background: var(--primary-gradient);
      color: #fff;
    }
    .dots {
      display: inline-flex;
      gap: 0.3rem;
      padding: 0.8rem 0.95rem;
      border: 1px solid var(--border);
      border-radius: 0.4rem 1.15rem 1.15rem 1.15rem;
      background: var(--surface-2);
    }
    .dots i {
      width: 0.45rem;
      height: 0.45rem;
      border-radius: 50%;
      background: var(--primary);
      animation: me-typing 1.2s var(--ease-in-out) infinite;
    }
    .dots i:nth-child(2) {
      animation-delay: 0.15s;
    }
    .dots i:nth-child(3) {
      animation-delay: 0.3s;
    }
    .suggestions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      padding-left: 2.35rem;
    }
    .suggestion {
      min-height: 2.1rem;
      padding: 0.35rem 0.85rem;
      border: 1.5px solid color-mix(in srgb, var(--primary) 40%, var(--border));
      border-radius: var(--radius-full);
      background: var(--surface);
      color: var(--primary-strong);
      font: inherit;
      font-size: 0.84rem;
      font-weight: 600;
      line-height: 1.3;
      text-align: start;
      cursor: pointer;
      animation: me-fade-up var(--dur-3) var(--ease-out) both;
      animation-delay: calc(var(--i, 0) * 60ms + 80ms);
      transition:
        background-color var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out),
        transform var(--dur-1) var(--ease-out);
    }
    .suggestion:hover {
      border-color: var(--primary);
      background: var(--primary-soft);
    }
    .suggestion:active {
      transform: scale(0.96);
    }
    .suggestion:focus-visible,
    .qa:focus-visible,
    .send:focus-visible,
    .to-latest:focus-visible {
      outline: 2px solid var(--focus-color, var(--primary));
      outline-offset: 2px;
    }
    .to-latest {
      position: absolute;
      right: 0.9rem;
      bottom: 0.75rem;
      display: grid;
      place-items: center;
      width: 2.4rem;
      height: 2.4rem;
      border: 1px solid var(--border);
      border-radius: 50%;
      background: var(--surface-raised);
      color: var(--primary-strong);
      box-shadow: var(--shadow-md);
      cursor: pointer;
    }

    /* Quick actions */
    .quick {
      display: flex;
      gap: 0.4rem;
      padding: 0.55rem 0.9rem;
      border-top: 1px solid var(--border);
      overflow-x: auto;
      scrollbar-width: none;
      mask-image: linear-gradient(90deg, transparent 0, #000 0.9rem, #000 calc(100% - 1.4rem), transparent 100%);
    }
    .quick::-webkit-scrollbar {
      display: none;
    }
    .qa {
      flex: none;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      min-height: 2.15rem;
      padding: 0.3rem 0.75rem;
      border: 1px solid var(--border);
      border-radius: var(--radius-full);
      background: var(--surface);
      color: var(--text-2);
      font: inherit;
      font-size: 0.82rem;
      font-weight: 600;
      white-space: nowrap;
      text-decoration: none;
      cursor: pointer;
      transition:
        background-color var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out),
        color var(--dur-2) var(--ease-out),
        transform var(--dur-1) var(--ease-out);
    }
    .qa:hover:not(:disabled) {
      border-color: var(--primary);
      color: var(--primary-strong);
    }
    .qa:active:not(:disabled) {
      transform: scale(0.95);
    }
    .qa:disabled {
      opacity: 0.5;
      cursor: default;
    }
    .qa.primary {
      border-color: transparent;
      background: var(--primary-soft);
      color: var(--primary-strong);
    }
    .qa.danger {
      border-color: color-mix(in srgb, var(--danger) 40%, var(--border));
      background: var(--danger-soft);
      color: var(--danger);
    }

    /* Composer */
    .composer {
      display: flex;
      align-items: flex-end;
      gap: 0.5rem;
      padding: 0.6rem 0.9rem 0.3rem;
    }
    textarea {
      flex: 1;
      min-width: 0;
      min-height: 2.75rem;
      max-height: 8.5rem;
      padding: 0.68rem 0.95rem;
      border: 1.5px solid var(--border-strong);
      border-radius: 1.4rem;
      background: var(--surface-2);
      color: var(--text);
      font: inherit;
      /* 16px or more, or iOS zooms the page in when the box is focused. */
      font-size: 1rem;
      line-height: 1.4;
      resize: none;
      overflow-y: auto;
      transition:
        border-color var(--dur-2) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out),
        background-color var(--dur-2) var(--ease-out);
      @include thin-scrollbar;
    }
    textarea::placeholder {
      color: var(--text-faint);
    }
    textarea:focus {
      outline: none;
      border-color: var(--primary);
      background: var(--surface);
      box-shadow: var(--focus-ring);
    }
    .send {
      flex: none;
      display: grid;
      place-items: center;
      width: 2.75rem;
      height: 2.75rem;
      border: 0;
      border-radius: 50%;
      background: var(--primary-gradient);
      color: #fff;
      box-shadow: var(--shadow-primary);
      cursor: pointer;
      transition:
        transform var(--dur-2) var(--ease-spring),
        opacity var(--dur-2) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out);
    }
    .send:hover:not(:disabled) {
      transform: translateY(-1px) scale(1.05);
    }
    .send:active:not(:disabled) {
      transform: scale(0.92);
    }
    .send:disabled {
      opacity: 0.4;
      box-shadow: none;
      cursor: default;
    }
    .send me-icon {
      transform: translateX(-1px);
    }
    .foot {
      display: flex;
      justify-content: space-between;
      gap: 0.5rem;
      min-height: 1.1rem;
      margin: 0;
      padding: 0 1.1rem 0.6rem;
      color: var(--text-faint);
      font-size: 0.72rem;
    }
    .count {
      margin-left: auto;
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
    .count.full {
      color: var(--danger);
      font-weight: 650;
    }

    :host-context([data-contrast='high']) .panel {
      border-width: 2px;
      border-color: var(--text);
    }
    :host-context([data-contrast='high']) .foot,
    :host-context([data-contrast='high']) .intro-local {
      color: var(--text-2);
    }

    /* Phones: a full-screen sheet. */
    @include down(sm) {
      :host {
        inset: 0;
        width: auto;
        height: auto;
        transform-origin: 50% 100%;
      }
      :host(.assist-in) {
        animation: me-sheet-up var(--dur-4) var(--ease-out) both;
      }
      :host(.assist-out) {
        animation: me-sheet-down var(--dur-3) var(--ease-out) both;
      }
      .panel {
        border: 0;
        border-radius: 0;
      }
      .head {
        padding-top: calc(0.85rem + env(safe-area-inset-top, 0px));
      }
      .foot {
        padding-bottom: calc(0.6rem + env(safe-area-inset-bottom, 0px));
      }
      .hint {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantPanel {
  protected readonly chat = inject(AssistantService);
  private readonly state = inject(AssistantState);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  private readonly settings = inject(SettingsService);
  private readonly scrollLock = inject(ScrollLock);
  private readonly tour = inject(TourService);
  private readonly canHover = inject(Breakpoints).canHover;

  /** With the server, messages are answered there (and not stored); the history stays here either way. */
  protected readonly remote = inject(BackendService).isApi;
  protected readonly max = MESSAGE_MAX;
  /** Phones get a full-screen sheet (matches the `sm` breakpoint). */
  protected readonly compact = mediaSignal('(max-width: 639.98px)');

  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  private readonly thread = viewChild.required<ElementRef<HTMLElement>>('thread');
  private readonly input = viewChild.required<ElementRef<HTMLTextAreaElement>>('input');

  /** False during the first render, so saved history appears without replaying animations. */
  protected readonly settled = signal(false);
  protected readonly atBottom = signal(true);
  /** Screen-reader announcements that are not chat messages. */
  protected readonly status = signal('');

  /** Messages with a day label before the first message of each day. */
  protected readonly items = computed(() => {
    const lang = this.i18n.lang();
    let lastDay = '';
    return this.chat.entries().map((entry) => {
      const key = toISODate(new Date(entry.at));
      const day = key !== lastDay ? formatDate(key, 'relative', lang) : '';
      lastDay = key;
      return { entry, day };
    });
  });

  protected readonly canSend = computed(() => !this.chat.typing() && this.chat.draft().trim().length > 0);
  protected readonly nearLimit = computed(() => this.chat.draft().length >= MESSAGE_MAX - 100);

  /** Keep following new messages unless the person has scrolled up to read. */
  private follow = true;
  private locked = false;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      this.scrollToBottom(false);
      this.settled.set(true);
      this.keepFocus();

      // Stay on the latest message while the conversation grows (messages, typing dots,
      // suggestions) or the visible part shrinks (a longer draft, a rotated phone).
      const pin = new ResizeObserver(() => {
        if (this.follow) this.scrollToBottom(false);
      });
      pin.observe(this.scroller().nativeElement);
      pin.observe(this.thread().nativeElement);
      destroyRef.onDestroy(() => pin.disconnect());
    });

    // Grow the textarea with its text, up to its max height.
    afterRenderEffect(() => {
      const empty = !this.chat.draft();
      untracked(() => {
        const el = this.input().nativeElement;
        // Empty, it stays one line high, even if the placeholder wraps.
        el.style.height = empty ? '' : 'auto';
        if (!empty) el.style.height = `${el.scrollHeight + 3}px`;
      });
    });

    // The full-screen sheet stops the page behind it from scrolling.
    effect(() => {
      const lock = this.compact();
      untracked(() => this.setLock(lock));
    });
    destroyRef.onDestroy(() => this.setLock(false));
  }

  protected close(): void {
    this.state.close();
  }

  protected ask(text: string): void {
    this.follow = true;
    void this.chat.send(text);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    if (!this.canSend()) return;
    const text = this.chat.draft();
    this.chat.draft.set('');
    // Sent with the keyboard from the Send button, which is disabled next: go back to the text box.
    const fromButton = document.activeElement !== this.input().nativeElement;
    this.ask(text);
    if (fromButton) this.keepFocus();
  }

  /** A suggestion chip or a quick question. Both go away (or are disabled) while the reply is typed. */
  protected pick(text: string): void {
    this.ask(text);
    this.keepFocus();
  }

  protected run(action: AssistantAction): void {
    switch (action.kind) {
      case 'prompt':
        this.pick(action.value);
        break;
      case 'navigate':
        void this.router.navigateByUrl(action.value);
        // The sheet covers the whole screen on phones: close it to show the page.
        if (this.compact()) this.close();
        break;
      case 'call':
        window.location.href = `tel:${action.value}`;
        break;
      case 'tour':
        // The tour points at the page, which the chat would partly cover (all of it on phones).
        this.close();
        this.tour.start();
        break;
    }
  }

  protected async clear(): Promise<void> {
    // Nothing to clear: the button stays focusable (aria-disabled) but does nothing.
    if (!this.chat.entries().length) return;
    if (!(await this.chat.clear())) return;
    this.status.set(this.i18n.t('assistant.cleared'));
    this.atBottom.set(true);
    this.follow = true;
  }

  protected onInput(event: Event): void {
    this.chat.draft.set((event.target as HTMLTextAreaElement).value);
  }

  protected onInputKeydown(event: KeyboardEvent): void {
    // Enter sends; Shift+Enter adds a line. Never while an IME (e.g. Hindi typing) is composing.
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    this.submit(event);
  }

  protected onPanelKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && !event.defaultPrevented && !event.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      this.close();
    } else if (event.key === 'Tab' && this.compact()) {
      this.trapFocus(event);
    }
  }

  protected onScroll(): void {
    const el = this.scroller().nativeElement;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < BOTTOM_SLACK;
    this.follow = atBottom;
    if (atBottom !== this.atBottom()) this.atBottom.set(atBottom);
  }

  protected scrollToBottom(smooth: boolean): void {
    const el = this.scroller().nativeElement;
    this.follow = true;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && !this.settings.reducedMotion() ? 'smooth' : 'auto' });
  }

  /**
   * Moves focus into the chat: the text box where there is a keyboard and room, otherwise
   * the dialog itself, so a phone keyboard does not cover the conversation.
   */
  private keepFocus(): void {
    const target = this.canHover() && !this.compact() ? this.input() : this.panel();
    target.nativeElement.focus({ preventScroll: true });
  }

  /** On phones the sheet is modal: Tab cycles inside it. */
  private trapFocus(event: KeyboardEvent): void {
    const panel = this.panel().nativeElement;
    const focusable = Array.from(
      panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'),
    ).filter((el) => el.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable.at(-1);
    if (!first || !last) return;
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private setLock(lock: boolean): void {
    if (lock === this.locked) return;
    this.locked = lock;
    if (lock) this.scrollLock.lock();
    else this.scrollLock.unlock();
  }
}
