import type {
  AssistantAction,
  AssistantContext,
  AssistantIcon,
  AssistantLang,
  AssistantReply,
  AssistantRole,
  AssistantSeverity,
} from './assistant.types';
import { ASSISTANT_ROUTES } from './assistant.types';

/** A string in both UI languages. */
export interface Text {
  en: string;
  hi: string;
}

export const T = (en: string, hi: string): Text => ({ en, hi });

/**
 * Folds Devanagari spelling variants: drops the nukta (ज़ → ज) and treats
 * chandrabindu as anusvara (आँख → आंख). Applied to both input and patterns.
 */
const foldHindi = (s: string): string => s.replace(/़/g, '').replace(/ँ/g, 'ं');

/**
 * Lower-cases, folds Hindi variants, unifies apostrophes, strips punctuation and
 * squeezes letters repeated 3+ times ("hiii" → "hi", "plzzz" → "plz").
 * The result is padded with single spaces so patterns can anchor on " word ".
 *
 * Combining marks are where this engine and the server's differ, so marks
 * still left on a plain letter after NFC are dropped ("chest́ pain", or the dot
 * "İ" keeps in lower case), other runs are cut to two (real text has at most
 * two; the server's regex engine slows down on long runs), and the long s is
 * folded (ſ → s). Kept in step with the server's Rx.normalize.
 */
export function normalize(input: string): string {
  const s = foldHindi(input.normalize('NFC').toLowerCase().replace(/ſ/g, 's'))
    .replace(/([a-z])\p{M}+/gu, '$1')
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .replace(/[’‘`´]/g, "'")
    .replace(/[^\p{L}\p{M}\p{N}'\s]/gu, ' ')
    .replace(/([a-z])\1{2,}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return ` ${s} `;
}

export const hasDevanagari = (s: string): boolean => /[ऀ-ॿ]/.test(s);

/**
 * Compiles pattern sources into one case-insensitive regex. Sources are regex
 * syntax; Hindi parts are folded the same way as the input.
 */
export const R = (...parts: string[]): RegExp => new RegExp(parts.map(foldHindi).join('|'), 'iu');

/** Number of the given patterns that match. */
export const score = (text: string, patterns: RegExp[]): number => patterns.reduce((n, p) => n + (p.test(text) ? 1 : 0), 0);

// ---------------------------------------------------------------------------
// Reply drafts: written once in both languages, resolved to ctx.lang at the end.

export interface ActionDraft {
  label: Text;
  icon?: AssistantIcon;
  kind: AssistantAction['kind'];
  value: string | Text;
  tone?: AssistantAction['tone'];
}

export interface Draft {
  intent: string;
  severity?: AssistantSeverity;
  p: Text[];
  bullets?: Text[];
  actions?: ActionDraft[];
  suggestions?: Text[];
  disclaimer?: boolean;
}

export function resolveAction(a: ActionDraft, lang: AssistantLang): AssistantAction {
  const action: AssistantAction = { label: a.label[lang], kind: a.kind, value: typeof a.value === 'string' ? a.value : a.value[lang] };
  if (a.icon) action.icon = a.icon;
  if (a.tone) action.tone = a.tone;
  return action;
}

export function resolve(d: Draft, lang: AssistantLang): AssistantReply {
  const pick = (t: Text) => t[lang];
  const reply: AssistantReply = {
    intent: d.intent,
    severity: d.severity ?? 'normal',
    paragraphs: d.p.map(pick),
  };
  if (d.bullets?.length) reply.bullets = d.bullets.map(pick);
  if (d.actions?.length) {
    // The same button twice (e.g. two "Find a doctor" links) is noise.
    const seen = new Set<string>();
    reply.actions = d.actions
      .map((a) => resolveAction(a, lang))
      .filter((a) => {
        const key = `${a.kind} ${a.value}`;
        return seen.has(key) ? false : (seen.add(key), true);
      });
  }
  if (d.suggestions?.length) reply.suggestions = d.suggestions.map(pick);
  if (d.disclaimer) reply.showDisclaimer = true;
  return reply;
}

/** A title the name may already carry: "Dr. ", "Dr ", "Doctor ", "डॉ. ". Not "Drew". */
const DR_TITLE = /^\s*(?:dr\.|dr\s|doctor\s|डॉ\.?)\s*/iu;

/** "Ananya" or "Dr. Ananya" → "Dr. Ananya" (Hindi "डॉ. Ananya"). */
export const drName = (name: string, lang: AssistantLang = 'en'): string => `${lang === 'hi' ? 'डॉ.' : 'Dr.'} ${name.replace(DR_TITLE, '').trim()}`;

/** English count with a noun: "1 request", "3 requests". */
export const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

// ---------------------------------------------------------------------------
// Role-aware routes.

export const isGuest = (ctx: AssistantContext): boolean => ctx.role === 'guest';

/** Doctor search for the role; patients get their own shell, everyone else the public list. */
export function doctorsRoute(role: AssistantRole, query = ''): string {
  const base = role === 'patient' ? ASSISTANT_ROUTES.patient.doctors : ASSISTANT_ROUTES.guest.doctors;
  return query ? `${base}?${query}` : base;
}

export const hospitalsRoute = (role: AssistantRole): string =>
  role === 'patient' ? ASSISTANT_ROUTES.patient.hospitals : ASSISTANT_ROUTES.guest.hospitals;

export const helpRoute = (role: AssistantRole): string => (role === 'patient' ? ASSISTANT_ROUTES.patient.help : ASSISTANT_ROUTES.guest.help);

export const settingsRoute = (role: AssistantRole): string | undefined =>
  role === 'patient'
    ? ASSISTANT_ROUTES.patient.settings
    : role === 'doctor'
      ? ASSISTANT_ROUTES.doctor.settings
      : role === 'admin'
        ? ASSISTANT_ROUTES.admin.settings
        : undefined;

// Common actions.
export const A = {
  call112: (): ActionDraft => ({ label: T('Call 112 (Emergency)', '112 पर कॉल करें (आपातकाल)'), icon: 'siren', kind: 'call', value: '112', tone: 'danger' }),
  call108: (): ActionDraft => ({ label: T('Call 108 (Ambulance)', '108 पर कॉल करें (एम्बुलेंस)'), icon: 'ambulance', kind: 'call', value: '108' }),
  hospitals: (role: AssistantRole): ActionDraft => ({ label: T('Find hospitals', 'अस्पताल देखें'), icon: 'hospital', kind: 'navigate', value: hospitalsRoute(role) }),
  findDoctor: (role: AssistantRole, query = '', label = T('Find a doctor', 'डॉक्टर खोजें')): ActionDraft => ({
    label,
    icon: 'search',
    kind: 'navigate',
    value: doctorsRoute(role, query),
    tone: 'primary',
  }),
  login: (): ActionDraft => ({ label: T('Log in', 'लॉग इन करें'), icon: 'user-round', kind: 'navigate', value: ASSISTANT_ROUTES.guest.login, tone: 'primary' }),
  register: (): ActionDraft => ({ label: T('Create an account', 'खाता बनाएँ'), icon: 'user-plus', kind: 'navigate', value: ASSISTANT_ROUTES.guest.register }),
  help: (role: AssistantRole): ActionDraft => ({ label: T('Help center', 'सहायता केंद्र'), icon: 'circle-help', kind: 'navigate', value: helpRoute(role) }),
  tour: (): ActionDraft => ({ label: T('Take the tour', 'टूर शुरू करें'), icon: 'route', kind: 'tour', value: 'main' }),
  go: (label: Text, icon: AssistantIcon, value: string, tone?: AssistantAction['tone']): ActionDraft =>
    tone ? { label, icon, kind: 'navigate', value, tone } : { label, icon, kind: 'navigate', value },
  ask: (label: Text, icon: AssistantIcon, prompt: Text = label, tone?: AssistantAction['tone']): ActionDraft =>
    tone ? { label, icon, kind: 'prompt', value: prompt, tone } : { label, icon, kind: 'prompt', value: prompt },
};
