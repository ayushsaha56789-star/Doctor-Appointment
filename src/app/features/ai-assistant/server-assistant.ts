import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import { isApiError } from '@core/api/api-error';
import type { AssistAnswerView, AssistGreetingView } from '@core/api/api-types';
import { BackendService } from '@core/api/backend.service';
import { I18nService } from '@core/i18n/i18n.service';
import { AuthService } from '@services/auth.service';
import { AssistantState } from './assistant-state';
import {
  ASSISTANT_ICONS,
  type AssistantAction,
  type AssistantContext,
  type AssistantIcon,
  type AssistantProvider,
  type AssistantReply,
  type AssistantSeverity,
  RuleBasedAssistant,
} from './engine';

/** The server's opening state, for the account and language it was asked for. */
interface Opening {
  key: string;
  greeting: AssistantReply;
  quickActions: AssistantAction[];
}

/**
 * MediAssist's provider. Without the server it is the built-in rule-based engine. With the server
 * (`?api=1`) the server's engine answers, at `/api/assist`, using the account's own facts, and
 * the built-in engine stays on hand:
 *
 * - the greeting and quick actions show the built-in ones until the server's arrive (asked for
 *   each time the chat opens, and when the account or language changes);
 * - emergency advice never depends on the server: when the built-in safety rules find an
 *   emergency the server's answer missed, or the server can't answer, the built-in reply is shown;
 * - when the server can't be reached or fails, the built-in engine answers instead.
 *
 * Everything the server sends is checked before it is shown: plain text only, known icons and
 * button kinds, and links that stay inside the app.
 */
@Injectable({ providedIn: 'root' })
export class ServerAssistant implements AssistantProvider {
  private readonly backend = inject(BackendService);
  private readonly api = inject(ApiClient);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  private readonly state = inject(AssistantState);
  private readonly local = new RuleBasedAssistant();

  private readonly opening = signal<Opening | null>(null);
  /** The server's engine, once it has said. */
  private readonly serverId = signal<string | null>(null);
  /** Who is asking and in which language: a greeting for another account or language is not used. */
  private readonly key = computed(() => `${this.auth.user()?.id ?? 'guest'}|${this.i18n.lang()}`);
  /** Bumped per greeting request, so only the latest one is kept. */
  private openingSeq = 0;

  get id(): string {
    return this.backend.isApi() ? (this.serverId() ?? 'server') : this.local.id;
  }

  constructor() {
    effect(() => {
      if (!this.backend.isApi() || !this.state.isOpen()) return;
      const key = this.key();
      const signedIn = this.auth.user() !== null;
      const lang = this.i18n.lang();
      untracked(() => void this.loadOpening(key, signedIn, lang));
    });
  }

  greeting(ctx: AssistantContext): AssistantReply {
    const opening = this.current();
    return opening ? opening.greeting : this.local.greeting(ctx);
  }

  quickActions(ctx: AssistantContext): AssistantAction[] {
    const opening = this.current();
    return opening ? opening.quickActions : this.local.quickActions(ctx);
  }

  async reply(message: string, ctx: AssistantContext): Promise<AssistantReply> {
    if (!this.backend.isApi()) return this.local.reply(message, ctx);
    // The built-in rules are quick and need no network: they are the safety net below.
    const own = await this.local.reply(message, ctx);
    const signedIn = ctx.role !== 'guest';
    try {
      const answer = await this.api.post<AssistAnswerView>(
        signedIn ? '/api/assist/messages' : '/api/assist/guest/messages',
        { message, lang: ctx.lang },
        { auth: signedIn },
      );
      if (typeof answer?.provider === 'string') this.serverId.set(answer.provider);
      const reply = toReply(answer?.reply);
      if (reply) return own.severity === 'emergency' && reply.severity !== 'emergency' ? own : reply;
      console.warn('[MediAssist] the server’s answer could not be read; answering here');
    } catch (err) {
      // Too many messages in a minute, or a message the server refused: say why, unless it is an emergency.
      if (isApiError(err) && (err.code === 'rate-limited' || err.details.status === 400)) {
        if (own.severity === 'emergency') return own;
        return { intent: `error.${err.code}`, severity: 'normal', paragraphs: [this.i18n.l(err.text)] };
      }
      console.warn('[MediAssist] the server couldn’t answer; answering here', err);
    }
    return own;
  }

  private current(): Opening | null {
    if (!this.backend.isApi()) return null;
    const opening = this.opening();
    return opening && opening.key === this.key() ? opening : null;
  }

  private async loadOpening(key: string, signedIn: boolean, lang: string): Promise<void> {
    const seq = ++this.openingSeq;
    try {
      const view = await this.api.get<AssistGreetingView>(
        signedIn ? '/api/assist/greeting' : '/api/assist/guest/greeting',
        { query: { lang }, auth: signedIn },
      );
      if (seq !== this.openingSeq) return;
      const greeting = toReply(view?.greeting);
      if (!greeting) {
        console.warn('[MediAssist] the server’s greeting could not be read; using the built-in one');
        return;
      }
      if (typeof view.provider === 'string') this.serverId.set(view.provider);
      this.opening.set({ key, greeting, quickActions: toActions(view.quickActions) });
    } catch (err) {
      // The built-in greeting stays.
      if (seq === this.openingSeq) console.warn('[MediAssist] couldn’t load the greeting from the server', err);
    }
  }
}

// --- Checking what the server sends ------------------------------------------------

const SEVERITIES: ReadonlySet<string> = new Set<AssistantSeverity>(['normal', 'caution', 'emergency']);
const KINDS: ReadonlySet<string> = new Set<AssistantAction['kind']>(['navigate', 'prompt', 'call', 'tour']);
const TONES: ReadonlySet<string> = new Set<NonNullable<AssistantAction['tone']>>(['primary', 'default', 'danger']);
const ICONS: ReadonlySet<string> = new Set<string>(ASSISTANT_ICONS);
/** More than a reply ever needs; anything longer is cut. */
const MAX_TEXT = 2000;
const MAX_ITEMS = 12;

/** A reply the chat can show, or null when it has nothing to show. */
function toReply(value: unknown): AssistantReply | null {
  if (!value || typeof value !== 'object') return null;
  const r = value as Record<string, unknown>;
  const paragraphs = texts(r['paragraphs']);
  if (!paragraphs.length) return null;
  const severity = r['severity'];
  const reply: AssistantReply = {
    intent: typeof r['intent'] === 'string' && r['intent'] ? r['intent'].slice(0, 80) : 'reply',
    severity: typeof severity === 'string' && SEVERITIES.has(severity) ? (severity as AssistantSeverity) : 'normal',
    paragraphs,
  };
  const bullets = texts(r['bullets']);
  if (bullets.length) reply.bullets = bullets;
  const actions = toActions(r['actions']);
  if (actions.length) reply.actions = actions;
  const suggestions = texts(r['suggestions']).map((s) => s.slice(0, 500));
  if (suggestions.length) reply.suggestions = suggestions;
  if (r['showDisclaimer'] === true) reply.showDisclaimer = true;
  return reply;
}

function toActions(value: unknown): AssistantAction[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(toAction)
    .filter((a): a is AssistantAction => a !== null)
    .slice(0, MAX_ITEMS);
}

function toAction(value: unknown): AssistantAction | null {
  if (!value || typeof value !== 'object') return null;
  const a = value as Record<string, unknown>;
  const { label, kind, value: target, icon, tone } = a;
  if (typeof label !== 'string' || !label.trim() || typeof kind !== 'string' || !KINDS.has(kind)) return null;
  if (typeof target !== 'string' || !validTarget(kind as AssistantAction['kind'], target)) return null;
  const action: AssistantAction = { label: label.trim().slice(0, 120), kind: kind as AssistantAction['kind'], value: target };
  if (typeof icon === 'string' && ICONS.has(icon)) action.icon = icon as AssistantIcon;
  if (typeof tone === 'string' && TONES.has(tone)) action.tone = tone as AssistantAction['tone'];
  return action;
}

/** Links stay inside the app, calls go to a phone number, prompts are plain text. */
function validTarget(kind: AssistantAction['kind'], value: string): boolean {
  switch (kind) {
    case 'navigate':
      return /^\/(?![/\\])[^\s]*$/.test(value) && value.length <= 300;
    case 'call':
      return /^\+?\d[\d -]{1,19}$/.test(value);
    case 'tour':
      return /^[a-z0-9-]{1,40}$/.test(value);
    case 'prompt':
      return value.trim().length > 0 && value.length <= 500;
  }
}

/** Non-empty strings only, each cut to a sane length. */
function texts(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .map((s) => s.slice(0, MAX_TEXT))
    .slice(0, MAX_ITEMS);
}
