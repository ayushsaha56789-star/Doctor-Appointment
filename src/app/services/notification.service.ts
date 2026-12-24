import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import type { NotificationPageView, NotificationView, UnreadCountView } from '@core/api/api-types';
import { BackendService } from '@core/api/backend.service';
import { ServerStatus } from '@core/api/server-status';
import { toNotification } from '@core/api/mappers';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { AppNotification, ID, L10n, NotificationType } from '@models';
import { uid } from '@shared/utils/ids';
import { AuthService } from './auth.service';
import { DbService, isApiError } from './db.service';

export interface NotifyInput {
  type: NotificationType;
  title: L10n;
  body: L10n;
  link?: string;
  priority?: 'normal' | 'high';
}

/** Notifications read per call, and the most pages read (the server lists at most 1,000 pages). */
const PAGE_SIZE = 50;
const MAX_PAGES = 20;
/** After a failure the stream is opened again after this long, doubling up to the most. */
const RETRY_FIRST_MS = 1_000;
const RETRY_MOST_MS = 30_000;
/** A stream that closes sooner than this counts as a failure, so it is not reopened in a tight loop. */
const STEADY_MS = 10_000;

const NOT_SAVED: L10n = {
  en: 'Couldn’t update your notifications.',
  hi: 'आपकी सूचनाएँ अपडेट नहीं हो सकीं।',
};

/** Why the server ended the stream; `closed` when it closed without saying. */
type EndReason = 'expired' | 'signed-out' | 'replaced' | 'shutdown' | 'closed';

const warn = (err: unknown) => console.warn('[MediEase] Could not load the notifications', err);

/**
 * In-app notifications only. Nothing is sent by SMS or email in this prototype.
 *
 * With the server, the signed-in account's notifications are read on sign-in and kept up to date
 * by a live stream (Server-Sent Events, read with `fetch` so the access token goes in a header).
 * The server creates notifications itself, so `push` does nothing then. Changes are shown at once
 * and sent to the server; if it refuses one, the list is read again.
 */
@Injectable({ providedIn: 'root' })
export class NotificationService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly backend = inject(BackendService);
  private readonly api = inject(ApiClient);
  private readonly server = inject(ServerStatus);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  private readonly userId = computed(() => this.auth.user()?.id);
  private listLoad: { userId: ID; done: Promise<void>; again: boolean } | null = null;
  /** The list holds every notification of the account (fewer than the most read). */
  private complete = false;
  /** The unread count the stream last sent. */
  private serverUnread: number | null = null;

  /** With the server: whether the live stream is connected. */
  readonly live = signal(false);
  /** With the server: the last notification the live stream brought, as it arrives. */
  readonly arrived = signal<AppNotification | null>(null);

  /** The signed-in user's notifications, newest first. */
  readonly mine = computed<AppNotification[]>(() => {
    const userId = this.userId();
    if (!userId) return [];
    return this.db
      .select('notifications')()
      .filter((n) => n.userId === userId)
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  });
  readonly unreadCount = computed(() => this.mine().filter((n) => !n.read).length);

  /** With the server: read the list once per sign-in and listen for changes until sign-out. */
  private readonly liveOnSignIn = effect((onCleanup) => {
    if (!this.backend.isApi()) return;
    const userId = this.userId();
    if (!userId) return;
    const stop = new AbortController();
    onCleanup(() => stop.abort());
    untracked(() => {
      this.serverUnread = null;
      this.db.holdReady(this.loadMine().catch(warn));
      void this.listen(userId, stop.signal);
    });
  });

  /**
   * With the server: reads the signed-in account's notifications again and replaces the cached
   * ones. A call while a read is running makes it read once more when it ends.
   */
  loadMine(): Promise<void> {
    const userId = untracked(this.userId);
    if (!this.backend.isApi() || !userId) return Promise.resolve();
    const running = this.listLoad;
    if (running?.userId === userId) {
      running.again = true;
      return running.done;
    }
    const load = { userId, again: false, done: Promise.resolve() };
    load.done = (async () => {
      try {
        // A count from the stream that still disagrees is read again, twice at most.
        for (let tries = 0; tries < 3; tries++) {
          load.again = false;
          await this.fetchMine(userId);
          const disagrees = this.complete && this.serverUnread !== null && this.serverUnread !== untracked(this.unreadCount);
          if (!load.again && !disagrees) break;
        }
      } finally {
        if (this.listLoad === load) this.listLoad = null;
      }
    })();
    this.listLoad = load;
    return load.done;
  }

  /** Creates a notification for any user (used by the other services). With the server, the server does. */
  push(userId: ID | undefined | null, input: NotifyInput): void {
    if (!userId || untracked(this.backend.isApi)) return;
    this.db.insert('notifications', {
      id: uid('n'),
      userId,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link,
      priority: input.priority ?? 'normal',
      read: false,
      createdAt: new Date().toISOString(),
    });
  }

  /** Notifies the login that belongs to a patient or doctor record. */
  pushToPatient(patientId: ID, input: NotifyInput): void {
    this.push(this.auth.userIdFor({ patientId }), input);
  }

  pushToDoctor(doctorId: ID, input: NotifyInput): void {
    this.push(this.auth.userIdFor({ doctorId }), input);
  }

  /** Notifies every admin account. */
  pushToAdmins(input: NotifyInput): void {
    for (const u of this.db.snapshot('users')) if (u.role === 'admin') this.push(u.id, input);
  }

  markRead(id: ID, read = true): void {
    this.db.patch('notifications', id, { read });
    if (this.isApi()) this.sync(this.api.post<UnreadCountView>(`/api/notifications/${encodeURIComponent(id)}/${read ? 'read' : 'unread'}`));
  }

  markAllRead(): void {
    const userId = this.auth.user()?.id;
    this.db.update('notifications', (items) => items.map((n) => (n.userId === userId && !n.read ? { ...n, read: true } : n)));
    if (this.isApi()) this.sync(this.api.post<UnreadCountView>('/api/notifications/read-all'));
  }

  remove(id: ID): void {
    this.db.remove('notifications', id);
    if (this.isApi()) this.sync(this.api.delete<UnreadCountView>(`/api/notifications/${encodeURIComponent(id)}`));
  }

  clearAll(): void {
    const userId = this.auth.user()?.id;
    this.db.update('notifications', (items) => items.filter((n) => n.userId !== userId));
    if (this.isApi()) this.sync(this.api.delete<UnreadCountView>('/api/notifications'));
  }

  private isApi(): boolean {
    return untracked(this.backend.isApi);
  }

  /** Sends a change already shown. If the server refuses it, says so and reads the list again. */
  private sync(call: Promise<unknown>): void {
    call.catch((err: unknown) => {
      // Gone already (removed in another tab): reading the list again is enough.
      if (!isApiError(err) || err.code !== 'not-found') {
        this.toast.error(this.i18n.l(NOT_SAVED), isApiError(err) ? this.i18n.l(err.text) : undefined);
      }
      void this.loadMine().catch(warn);
    });
  }

  private async fetchMine(userId: ID): Promise<void> {
    // By id, as a notification added while paging moves the later ones down a place.
    const read = new Map<ID, AppNotification>();
    let total = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
      const res = await this.api.get<NotificationPageView>('/api/notifications', { query: { page, size: PAGE_SIZE } });
      for (const view of res.items) read.set(view.id, toNotification(view, userId));
      total = res.total;
      if (res.items.length < PAGE_SIZE || (page + 1) * PAGE_SIZE >= total) break;
    }
    // Signed out, or into another account, meanwhile.
    if (untracked(this.userId) !== userId) return;
    this.complete = read.size >= total;
    const fresh = [...read.values()];
    this.db.update('notifications', (items) => [...fresh, ...items.filter((n) => n.userId !== userId)]);
  }

  /**
   * Keeps the stream open until `stop`: opened again after it ends, at once when the access token
   * ran out or the sign-in changed (the next call renews it), after a growing wait when it failed,
   * and when the tab is next shown when a newer tab took its place. The list is read again on
   * each reconnection, as missed events are not sent again.
   */
  private async listen(userId: ID, stop: AbortSignal): Promise<void> {
    let wait = RETRY_FIRST_MS;
    let opened = false;
    while (!stop.aborted) {
      const started = Date.now();
      let reason: EndReason | 'failed' = 'failed';
      try {
        const res = await this.api.raw('GET', '/api/notifications/stream', { signal: stop, headers: { Accept: 'text/event-stream' } });
        this.live.set(true);
        if (opened) void this.loadMine().catch(warn);
        opened = true;
        reason = await this.read(res, userId, stop);
      } catch (err) {
        if (stop.aborted) return;
        // Refused: the sign-in has ended (the auth service signs out) or may not listen. Retried: offline, busy, server errors.
        if (isApiError(err) && err.details.status !== undefined && err.details.status >= 400 && err.details.status < 500 && err.details.status !== 429) return;
      } finally {
        this.live.set(false);
      }
      if (stop.aborted) return;
      if (reason === 'replaced') {
        await shownAgain(stop);
        wait = RETRY_FIRST_MS;
        continue;
      }
      const steady = Date.now() - started >= STEADY_MS;
      if (steady) wait = RETRY_FIRST_MS;
      if (steady && (reason === 'expired' || reason === 'signed-out')) continue;
      await pause(wait / 2 + Math.random() * (wait / 2), stop, this.server);
      wait = Math.min(wait * 2, RETRY_MOST_MS);
    }
  }

  /** Reads events until the stream ends. The server ends lines with `\n`; `\r\n` is accepted too. */
  private async read(res: Response, userId: ID, stop: AbortSignal): Promise<EndReason> {
    const reader = res.body?.getReader();
    if (!reader) return 'closed';
    const decoder = new TextDecoder();
    let buffer = '';
    let event = '';
    let data: string[] = [];
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done || stop.aborted) return 'closed';
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const raw of lines) {
          const line = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
          if (line === '') {
            const end = this.dispatch(event || 'message', data.join('\n'), userId);
            if (end) return end;
            event = '';
            data = [];
          } else if (!line.startsWith(':')) {
            const colon = line.indexOf(':');
            const field = colon < 0 ? line : line.slice(0, colon);
            const text = colon < 0 ? '' : line.slice(colon + 1).replace(/^ /, '');
            if (field === 'event') event = text;
            else if (field === 'data') data.push(text);
          }
        }
      }
    } finally {
      reader.cancel().catch(() => undefined);
    }
  }

  /** Handles one event; returns the reason when it is the last. */
  private dispatch(event: string, data: string, userId: ID): EndReason | null {
    let body: unknown;
    try {
      body = data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
    if (untracked(this.userId) !== userId) return null;
    if (event === 'unread') {
      const n = (body as UnreadCountView | null)?.unread;
      if (typeof n !== 'number') return null;
      this.serverUnread = n;
      // Changed elsewhere (another tab or device): read the list again.
      if (!this.listLoad && this.complete && n !== untracked(this.unreadCount)) void this.loadMine().catch(warn);
    } else if (event === 'notification' && body) {
      const notification = toNotification(body as NotificationView, userId);
      this.db.upsert('notifications', notification);
      this.arrived.set(notification);
    } else if (event === 'end') {
      const reason = (body as { reason?: string } | null)?.reason;
      return reason === 'expired' || reason === 'signed-out' || reason === 'replaced' || reason === 'shutdown' ? reason : 'closed';
    }
    return null;
  }
}

/** Resolves after `ms`, at once when the browser is back online or the server is back, or when stopped. */
function pause(ms: number, stop: AbortSignal, server: ServerStatus): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener('online', done);
      stop.removeEventListener('abort', done);
      offBack();
      resolve();
    };
    const timer = setTimeout(done, ms);
    const offBack = server.onBack(done);
    window.addEventListener('online', done);
    stop.addEventListener('abort', done);
  });
}

/** Resolves when the tab is next brought into view (after being hidden), or when stopped. */
function shownAgain(stop: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      document.removeEventListener('visibilitychange', changed);
      stop.removeEventListener('abort', done);
      resolve();
    };
    const changed = () => {
      if (document.visibilityState === 'visible') done();
    };
    document.addEventListener('visibilitychange', changed);
    stop.addEventListener('abort', done);
  });
}
