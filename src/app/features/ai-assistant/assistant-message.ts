import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { I18nService } from '@core/i18n/i18n.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { Icon } from '@shared/ui/icon';
import { formatTime12, timeOf } from '@shared/utils/format';
import type { AssistantAction, AssistantReply } from './engine';

/**
 * One chat message. The person's messages are plain text bubbles; the assistant's
 * render paragraphs, bullets, action buttons and, for health topics, the
 * "not a doctor" note. Emergency replies become a red alert card with call buttons.
 */
@Component({
  selector: 'me-assistant-message',
  imports: [Icon, TPipe],
  template: `
    @if (from() === 'user') {
      <div class="stack">
        <p class="bubble user"><span class="sr-only">{{ 'assistant.you' | t }}: </span>{{ text() }}</p>
        @if (time(); as stamp) {
          <time class="meta" [attr.datetime]="at()">{{ stamp }}</time>
        }
      </div>
    } @else if (reply(); as r) {
      <span class="avatar" aria-hidden="true"><me-icon name="bot" [size]="16" [stroke]="2" /></span>
      <div class="stack">
        <div
          class="bubble bot"
          [class.emergency]="r.severity === 'emergency'"
          [class.caution]="r.severity === 'caution'"
          [attr.role]="r.severity === 'emergency' ? 'alert' : null"
        >
          <span class="sr-only">{{ 'assistant.name' | t }}: </span>
          @if (r.severity === 'emergency') {
            <p class="sev-head">
              <span class="siren"><me-icon name="siren" [size]="18" [stroke]="2.2" /></span>
              {{ 'assistant.severity.emergency' | t }}
            </p>
          } @else if (r.severity === 'caution') {
            <p class="sev-head"><me-icon name="triangle-alert" [size]="16" [stroke]="2.2" />{{ 'assistant.severity.caution' | t }}</p>
          }
          @for (p of r.paragraphs; track $index) {
            <p class="para">{{ p }}</p>
          }
          @if (r.bullets?.length) {
            <ul>
              @for (b of r.bullets; track $index) {
                <li>{{ b }}</li>
              }
            </ul>
          }
          @if (r.actions?.length) {
            <div class="actions">
              @for (a of r.actions; track $index) {
                @if (a.kind === 'call') {
                  <a
                    class="btn btn-sm"
                    [class.btn-danger]="a.tone === 'danger'"
                    [class.btn-soft]="a.tone !== 'danger'"
                    [href]="'tel:' + a.value"
                  >
                    <me-icon [name]="a.icon ?? 'phone'" [size]="16" />{{ a.label }}
                  </a>
                } @else {
                  <button
                    type="button"
                    class="btn btn-sm"
                    [class.btn-primary]="a.tone === 'primary'"
                    [class.btn-danger]="a.tone === 'danger'"
                    [class.btn-soft]="!a.tone || a.tone === 'default'"
                    (click)="action.emit(a)"
                  >
                    @if (a.icon) {
                      <me-icon [name]="a.icon" [size]="16" />
                    }
                    {{ a.label }}
                  </button>
                }
              }
            </div>
          }
        </div>
        @if (r.showDisclaimer) {
          <p class="disclaimer"><me-icon name="info" [size]="14" />{{ 'assistant.disclaimer' | t }}</p>
        }
        @if (time(); as stamp) {
          <time class="meta" [attr.datetime]="at()">{{ stamp }}</time>
        }
      </div>
    }
  `,
  host: {
    class: 'me-assistant-message',
    '[class.from-user]': "from() === 'user'",
    '[class.from-bot]': "from() === 'bot'",
  },
  styles: `
    :host {
      display: flex;
      align-items: flex-start;
      gap: 0.5rem;
      min-width: 0;
    }
    :host(.from-user) {
      justify-content: flex-end;
    }
    .avatar {
      flex: none;
      display: grid;
      place-items: center;
      width: 1.85rem;
      height: 1.85rem;
      margin-top: 0.1rem;
      border-radius: 50%;
      background: var(--primary-gradient);
      color: #fff;
      box-shadow: var(--shadow-xs);
    }
    .stack {
      display: grid;
      gap: 0.3rem;
      min-width: 0;
      max-width: min(88%, 22rem);
    }
    :host(.from-user) .stack {
      justify-items: end;
    }
    :host(.from-bot) .stack {
      justify-items: start;
    }
    .bubble {
      margin: 0;
      min-width: 0;
      padding: 0.65rem 0.9rem;
      font-size: 0.94rem;
      line-height: 1.55;
      overflow-wrap: anywhere;
    }
    .bubble.user {
      border-radius: 1.15rem 1.15rem 0.4rem 1.15rem;
      background: var(--primary);
      color: var(--on-primary);
      white-space: pre-wrap;
      box-shadow: var(--shadow-xs);
    }
    .bubble.bot {
      display: grid;
      gap: 0.45rem;
      border: 1px solid var(--border);
      border-radius: 0.4rem 1.15rem 1.15rem 1.15rem;
      background: var(--surface-2);
      color: var(--text);
    }
    .para {
      margin: 0;
    }
    ul {
      display: grid;
      gap: 0.3rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    li {
      position: relative;
      padding-left: 1.05rem;
    }
    li::before {
      content: '';
      position: absolute;
      left: 0.2rem;
      top: 0.62em;
      width: 0.4rem;
      height: 0.4rem;
      border-radius: 50%;
      background: var(--primary);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
      margin-top: 0.2rem;
    }
    .actions .btn {
      gap: 0.35rem;
    }
    .bubble.caution {
      border-color: color-mix(in srgb, var(--warning) 45%, var(--border));
      border-left: 4px solid var(--warning-solid);
      background: color-mix(in srgb, var(--warning-soft) 65%, var(--surface));
    }
    .bubble.emergency {
      border: 1.5px solid color-mix(in srgb, var(--danger) 55%, transparent);
      background: var(--danger-soft);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--danger) 12%, transparent);
    }
    .sev-head {
      display: flex;
      align-items: center;
      gap: 0.45rem;
      margin: 0;
      font-size: 0.8rem;
      font-weight: 750;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .caution .sev-head {
      color: var(--warning);
    }
    .emergency .sev-head {
      color: var(--danger);
    }
    .siren {
      display: grid;
      place-items: center;
      width: 2rem;
      height: 2rem;
      border-radius: 50%;
      background: var(--danger);
      color: #fff;
      --pulse-color: color-mix(in srgb, var(--danger) 55%, transparent);
      animation: me-pulse-ring 1.6s var(--ease-out) infinite;
    }
    .emergency .actions .btn {
      flex: 1 1 9rem;
      min-height: 2.75rem;
      font-size: 0.95rem;
    }
    .disclaimer {
      display: flex;
      align-items: flex-start;
      gap: 0.35rem;
      margin: 0;
      padding-left: 0.15rem;
      color: var(--text-muted);
      font-size: 0.78rem;
      line-height: 1.45;
    }
    .disclaimer me-icon {
      flex: none;
      margin-top: 0.1rem;
    }
    .meta {
      padding-inline: 0.2rem;
      color: var(--text-faint);
      font-size: 0.72rem;
    }
    :host-context([data-contrast='high']) .bubble {
      border-width: 2px;
    }
    :host-context([data-contrast='high']) .meta,
    :host-context([data-contrast='high']) .disclaimer {
      color: var(--text-2);
    }

    /* Entry animation, added by the panel for new messages only. */
    :host(.msg-in.from-bot) {
      animation: msg-in-bot var(--dur-3) var(--ease-out) both;
    }
    :host(.msg-in.from-user) {
      animation: msg-in-user var(--dur-3) var(--ease-spring) both;
    }
    @keyframes msg-in-bot {
      from {
        opacity: 0;
        transform: translate(-10px, 8px) scale(0.97);
      }
    }
    @keyframes msg-in-user {
      from {
        opacity: 0;
        transform: translate(12px, 10px) scale(0.94);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AssistantMessage {
  private readonly i18n = inject(I18nService);

  readonly from = input.required<'user' | 'bot'>();
  /** The person's text (user messages). */
  readonly text = input('');
  /** The assistant's answer (bot messages). */
  readonly reply = input<AssistantReply | null>(null);
  /** ISO timestamp; the welcome message has none. */
  readonly at = input<string | null>(null);

  readonly action = output<AssistantAction>();

  protected readonly time = computed(() => {
    const at = this.at();
    return at ? formatTime12(timeOf(at), this.i18n.lang()) : '';
  });
}
