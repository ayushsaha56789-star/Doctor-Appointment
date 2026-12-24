import { DestroyRef, type Signal, effect, inject, signal, untracked } from '@angular/core';
import { isApiError } from '@core/api/api-error';
import { ServerStatus } from '@core/api/server-status';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import { type AdminQuery, AdminService } from '@services/admin.service';
import './admin.i18n';

/** How long a search waits for a pause in typing before asking the server. */
const SEARCH_PAUSE_MS = 300;

export interface ServerList<T> {
  /** The latest answer; the one before stays while the next loads. */
  readonly value: Signal<T | undefined>;
  readonly loading: Signal<boolean>;
  /** The last read failed (the banner says when the server can't be reached). */
  readonly failed: Signal<boolean>;
  /** Why the last read failed, until a read succeeds. */
  readonly error: Signal<unknown>;
  /** Reads the same query again (after a change). */
  reload(): void;
}

/**
 * With the server: what `load` answers for `query`, read again whenever the query changes
 * and when the server is back. A change to the search (`q`) waits for a pause in typing;
 * a read still under way when the query changes is dropped. `query` gives `null` to read
 * nothing (the browser-only demo). Call in an injection context.
 */
export function serverList<T>(query: () => AdminQuery | null, load: (q: AdminQuery, signal: AbortSignal) => Promise<T>): ServerList<T> {
  const value = signal<T | undefined>(undefined);
  const loading = signal(false);
  const failed = signal(false);
  const error = signal<unknown>(undefined);
  const again = signal(0);
  let lastSearch: unknown;

  effect((onCleanup) => {
    const q = query();
    again();
    if (!q) return;
    const stop = new AbortController();
    const wait = lastSearch !== undefined && q['q'] !== lastSearch ? SEARCH_PAUSE_MS : 0;
    lastSearch = q['q'] ?? '';
    untracked(() => loading.set(true));
    const timer = setTimeout(() => {
      load(q, stop.signal).then(
        (v) => {
          if (stop.signal.aborted) return;
          value.set(v);
          failed.set(false);
          error.set(undefined);
          loading.set(false);
        },
        (err: unknown) => {
          if (stop.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) return;
          failed.set(true);
          error.set(err);
          loading.set(false);
        },
      );
    }, wait);
    onCleanup(() => {
      clearTimeout(timer);
      stop.abort();
    });
  });

  inject(DestroyRef).onDestroy(inject(ServerStatus).onBack(() => again.update((n) => n + 1)));
  return {
    value: value.asReadonly(),
    loading: loading.asReadonly(),
    failed: failed.asReadonly(),
    error: error.asReadonly(),
    reload: () => again.update((n) => n + 1),
  };
}

/**
 * With the server: downloads its CSV of a list with the page's filters (the server writes
 * the `report.exported` entry) and shows a toast. `rows` is how many match; with none,
 * nothing is downloaded. Call in an injection context.
 */
export function injectServerExport(): (list: Parameters<AdminService['exportCsv']>[0], query: AdminQuery, rows: number) => Promise<void> {
  const admin = inject(AdminService);
  const toast = inject(ToastService);
  const i18n = inject(I18nService);
  return async (list, query, rows) => {
    if (!rows) {
      toast.info(i18n.t('adm.nothingToExport'), i18n.t('adm.nothingToExportMsg'));
      return;
    }
    try {
      const file = await admin.exportCsv(list, query);
      toast.success(i18n.t('adm.exported'), i18n.t('adm.exportedMsg', { n: Math.min(rows, EXPORT_MAX_ROWS), file }));
    } catch (err) {
      toast.error(isApiError(err) ? i18n.l(err.text) : i18n.t('error.generic'));
    }
  };
}

/** The most rows the server puts in one CSV. */
export const EXPORT_MAX_ROWS = 10_000;
