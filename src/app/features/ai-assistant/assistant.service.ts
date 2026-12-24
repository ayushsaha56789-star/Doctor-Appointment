import { Injectable, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { ConfirmService } from '@core/confirm.service';
import { I18nService } from '@core/i18n/i18n.service';
import { StorageService } from '@core/storage.service';
import { AppointmentService } from '@services/appointment.service';
import { AuthService } from '@services/auth.service';
import { DoctorService } from '@services/doctor.service';
import { NotificationService } from '@services/notification.service';
import { ReminderService } from '@services/reminder.service';
import { formatDate, formatTime12 } from '@shared/utils/format';
import { uid } from '@shared/utils/ids';
import { AssistantState } from './assistant-state';
import { ASSISTANT_PROVIDER } from './assistant.provider';
import type { AssistantContext, AssistantFacts, AssistantReply } from './engine';
import './assistant.i18n';

/** One message in the saved conversation. */
export interface ChatEntry {
  id: string;
  from: 'user' | 'bot';
  /** When it was sent (ISO timestamp). */
  at: string;
  /** What the person typed. */
  text?: string;
  /** The assistant's answer. */
  reply?: AssistantReply;
}

/** The oldest messages drop off past this many. */
export const HISTORY_LIMIT = 60;
/** Longest message the person can send. */
export const MESSAGE_MAX = 500;

/**
 * MediAssist conversation state: history saved per account on this device, the
 * simulated "typing" pause, and the context the engine personalises replies with.
 * Loaded with the chat panel, so the engine stays out of the main bundle.
 */
@Injectable({ providedIn: 'root' })
export class AssistantService {
  private readonly provider = inject(ASSISTANT_PROVIDER);
  private readonly state = inject(AssistantState);
  private readonly auth = inject(AuthService);
  private readonly i18n = inject(I18nService);
  private readonly storage = inject(StorageService);
  private readonly router = inject(Router);
  private readonly confirmDialog = inject(ConfirmService);
  private readonly appointments = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly notifications = inject(NotificationService);
  private readonly reminders = inject(ReminderService);
  private readonly backend = inject(BackendService);

  /** Each account has its own history; guests share one. */
  private readonly storageKey = computed(() => `assistant.history.${this.auth.user()?.id ?? 'guest'}`);

  readonly entries = linkedSignal<string, ChatEntry[]>({
    source: this.storageKey,
    computation: (key) => this.load(key),
  });
  readonly typing = signal(false);
  /** Unsent text, kept while the chat is closed. */
  readonly draft = signal('');

  /** Facts from the person's own data, so replies can be specific. Unknown facts are left out, never guessed. */
  private readonly facts = computed<AssistantFacts | undefined>(() => {
    const role = this.auth.role();
    if (!role) return undefined;
    const lang = this.i18n.lang();
    const facts: AssistantFacts = { unreadNotifications: this.notifications.unreadCount() };
    switch (role) {
      case 'patient': {
        // An explicit empty list tells the engine "no upcoming visits".
        facts.upcomingAppointments = this.appointments
          .myUpcoming()
          .slice(0, 4)
          .map((a) => {
            const doctor = this.doctors.byId(a.doctorId);
            return {
              id: a.id,
              doctorName: doctor?.name ?? '',
              specialization: this.i18n.l(this.doctors.specialization(doctor?.specializationId)?.name),
              dateLabel: formatDate(a.date, 'relative', lang),
              timeLabel: formatTime12(a.time, lang),
              mode: a.mode,
              status: a.status === 'pending' ? ('pending' as const) : ('confirmed' as const),
            };
          });
        // The account holder's own next dose today (family members' doses are theirs).
        const dose = this.reminders.todayDoses().find((d) => d.status === 'upcoming' && !d.schedule.memberId);
        if (dose) facts.nextDose = { medicine: dose.schedule.medicine, timeLabel: formatTime12(dose.time, lang) };
        break;
      }
      case 'doctor':
        facts.todaysAppointments = this.appointments.doctorToday().filter((a) => a.status !== 'cancelled').length;
        facts.pendingRequests = this.appointments.doctorRequests().length;
        break;
      case 'admin':
        facts.pendingDoctorApprovals = this.doctors.all().filter((d) => d.status === 'pending').length;
        break;
    }
    return facts;
  });

  readonly context = computed<AssistantContext>(() => ({
    lang: this.i18n.lang(),
    role: this.auth.role() ?? 'guest',
    userName: firstName(this.auth.user()?.name),
    facts: this.facts(),
    server: this.backend.isApi(),
  }));

  /** The welcome message. Not saved: it follows the language and the latest facts. */
  readonly greeting = computed<AssistantReply>(() => {
    const ctx = this.context();
    try {
      return this.provider.greeting(ctx);
    } catch (err) {
      console.error('[MediAssist] greeting failed', err);
      return { intent: 'greeting', severity: 'normal', paragraphs: [this.i18n.t('assistant.intro.body')] };
    }
  });

  readonly quickActions = computed(() => {
    const ctx = this.context();
    try {
      return this.provider.quickActions(ctx);
    } catch (err) {
      console.error('[MediAssist] quick actions failed', err);
      return [];
    }
  });

  /** Follow-up chips for the latest assistant message (hidden while it is typing or after the person's message). */
  readonly suggestions = computed<string[]>(() => {
    if (this.typing()) return [];
    const list = this.entries();
    const last = list.at(-1);
    if (!last) return this.greeting().suggestions ?? [];
    return last.from === 'bot' ? (last.reply?.suggestions ?? []) : [];
  });

  /** Bumped when pending replies must be dropped (chat cleared, account switched). */
  private generation = 0;
  /** Messages sent while a reply was still being typed. */
  private readonly queue: string[] = [];

  constructor() {
    let savedKey = '';
    effect(() => {
      const key = this.storageKey();
      const list = this.entries();
      untracked(() => {
        // Another account signed in: a reply still "typing" belonged to the previous one.
        if (savedKey && key !== savedKey) this.dropPending();
        savedKey = key;
        if (list.length) this.storage.set(key, list);
        else this.storage.remove(key);
      });
    });

    // Questions sent from elsewhere with AssistantState.open(prompt).
    effect(() => {
      const prompt = this.state.pendingPrompt();
      if (!prompt) return;
      untracked(() => {
        this.state.pendingPrompt.set(null);
        void this.send(prompt);
      });
    });
  }

  /** Sends the person's message and adds the reply after a short, simulated typing pause. */
  async send(raw: string): Promise<void> {
    const text = raw.trim().slice(0, MESSAGE_MAX);
    if (!text) return;
    if (this.typing()) {
      this.queue.push(text);
      return;
    }
    const generation = this.generation;
    this.push({ id: uid('m'), from: 'user', at: new Date().toISOString(), text });
    this.typing.set(true);
    const started = Date.now();
    const reply = await this.answer(text);
    // Emergency advice is never held back by the typing animation.
    if (reply.severity !== 'emergency') {
      const wait = typingDelay(reply) - (Date.now() - started);
      if (wait > 0) await sleep(wait);
    }
    if (generation !== this.generation) return;
    this.typing.set(false);
    this.push({ id: uid('m'), from: 'bot', at: new Date().toISOString(), reply });
    const next = this.queue.shift();
    if (next) void this.send(next);
  }

  /** Asks to confirm, then deletes the saved conversation. Resolves true when cleared. */
  async clear(): Promise<boolean> {
    const ok = await this.confirmDialog.confirm({
      title: this.i18n.t('assistant.clear.title'),
      message: this.i18n.t('assistant.clear.message'),
      confirmText: this.i18n.t('assistant.clear'),
      tone: 'danger',
      icon: 'trash',
    });
    if (!ok) return false;
    this.dropPending();
    this.entries.set([]);
    return true;
  }

  private async answer(text: string): Promise<AssistantReply> {
    try {
      return await this.provider.reply(text, { ...this.context(), route: this.router.url });
    } catch (err) {
      console.error('[MediAssist] reply failed', err);
      return { intent: 'error', severity: 'normal', paragraphs: [this.i18n.t('assistant.error')] };
    }
  }

  private push(entry: ChatEntry): void {
    this.entries.update((list) => [...list, entry].slice(-HISTORY_LIMIT));
  }

  private dropPending(): void {
    this.generation++;
    this.queue.length = 0;
    this.typing.set(false);
  }

  private load(key: string): ChatEntry[] {
    const saved = this.storage.get<unknown>(key, []);
    return Array.isArray(saved) ? saved.filter(isEntry).slice(-HISTORY_LIMIT) : [];
  }
}

/** "Kavya" from "Kavya Sharma", "Arjun" from "Dr. Arjun Mehta" (the engine adds "Dr." itself). */
function firstName(name: string | null | undefined): string | undefined {
  const first = name
    ?.replace(/^\s*(dr\.?|डॉ\.?)\s+/i, '')
    .trim()
    .split(/\s+/)[0];
  return first || undefined;
}

/** Longer answers "type" a little longer, within limits. */
function typingDelay(reply: AssistantReply): number {
  const chars = reply.paragraphs.join(' ').length + (reply.bullets ?? []).join(' ').length;
  return Math.min(1500, 550 + chars * 3);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Saved history comes from storage, so check its shape before showing it. */
function isEntry(value: unknown): value is ChatEntry {
  if (!value || typeof value !== 'object') return false;
  const e = value as Partial<ChatEntry>;
  if (typeof e.id !== 'string' || typeof e.at !== 'string') return false;
  if (e.from === 'user') return typeof e.text === 'string';
  if (e.from === 'bot') {
    const r = e.reply;
    return !!r && Array.isArray(r.paragraphs) && r.paragraphs.every((p) => typeof p === 'string');
  }
  return false;
}
