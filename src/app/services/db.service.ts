import { Injectable, Signal, computed, inject, signal, untracked } from '@angular/core';
import { StorageService } from '@core/storage.service';
import { createSeed } from '@mock-data/index';
import type { ActivityLog, CollectionName, DbCollections, ID, L10n, Role } from '@models';
import { uid } from '@shared/utils/ids';

/** Bump when the stored shape changes; older data is replaced by a fresh seed. */
const DB_VERSION = 1;
const DB_KEY = 'db';

interface StoredDb {
  v: number;
  seededAt: string;
  data: DbCollections;
}

export type Item<K extends CollectionName> = DbCollections[K][number];

/**
 * A business-rule failure from a service call (slot taken, wrong password …).
 * `message` is bilingual so pages can show it directly with `i18n.l(err.text)`.
 */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly text: L10n,
  ) {
    super(text.en);
    this.name = 'ApiError';
  }
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError;
}

/**
 * Simulated network round-trip, so loading and error states are real.
 * Every write method in the services awaits this before changing data;
 * swapping to HttpClient later keeps the same Promise-based signatures.
 */
export function latency(min = 250, max = 650): Promise<void> {
  const ms = min + Math.random() * (max - min);
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * The mock database: every collection lives in one signal and is saved to
 * localStorage (namespaced, versioned). Reads are signals; writes go through
 * `update`, `insert`, `patch` and `remove`.
 */
@Injectable({ providedIn: 'root' })
export class DbService {
  private readonly storage = inject(StorageService);
  private readonly state = signal<DbCollections>(this.load());
  private readonly selectors = new Map<CollectionName, Signal<unknown>>();
  private saveQueued = false;

  /** False for a moment after start-up, so first renders show their skeletons. */
  readonly ready = signal(false);
  readonly seededAt = signal(this.storage.get<StoredDb | null>(DB_KEY, null)?.seededAt ?? new Date().toISOString());

  constructor() {
    setTimeout(() => this.ready.set(true), 500);
    // Keep several open tabs in step.
    window.addEventListener('storage', (e) => {
      if (e.key === `mediease:${DB_KEY}` && e.newValue) this.state.set(this.load());
    });
  }

  /** A read-only signal of one collection. */
  select<K extends CollectionName>(name: K): Signal<DbCollections[K]> {
    let sel = this.selectors.get(name);
    if (!sel) {
      sel = computed(() => this.state()[name]);
      this.selectors.set(name, sel);
    }
    return sel as Signal<DbCollections[K]>;
  }

  /** Current items without creating a reactive dependency. */
  snapshot<K extends CollectionName>(name: K): DbCollections[K] {
    return untracked(() => this.state()[name]);
  }

  find<K extends CollectionName>(name: K, id: ID): Item<K> | undefined {
    return (this.state()[name] as Item<K>[]).find((x) => (x as { id: ID }).id === id);
  }

  update<K extends CollectionName>(name: K, fn: (items: DbCollections[K]) => DbCollections[K]): void {
    this.state.update((s) => ({ ...s, [name]: fn(s[name]) }));
    this.queueSave();
  }

  /** Adds to the front (collections are kept newest-first where order matters). */
  insert<K extends CollectionName>(name: K, item: Item<K>): Item<K> {
    this.update(name, (items) => [item, ...items] as DbCollections[K]);
    return item;
  }

  patch<K extends CollectionName>(name: K, id: ID, changes: Partial<Item<K>> | ((item: Item<K>) => Partial<Item<K>>)): Item<K> | undefined {
    let result: Item<K> | undefined;
    this.update(
      name,
      (items) =>
        (items as Item<K>[]).map((x) => {
          if ((x as { id: ID }).id !== id) return x;
          const diff = typeof changes === 'function' ? changes(x) : changes;
          result = { ...x, ...diff } as Item<K>;
          return result;
        }) as DbCollections[K],
    );
    return result;
  }

  remove<K extends CollectionName>(name: K, id: ID): void {
    this.update(name, (items) => (items as Item<K>[]).filter((x) => (x as { id: ID }).id !== id) as DbCollections[K]);
  }

  /** Writes an entry to the activity log (shown to admins). */
  log(entry: {
    actor?: { id: ID; name: string; role: Role } | null;
    action: string;
    target?: string;
    details?: string;
    level?: ActivityLog['level'];
  }): void {
    const actor = entry.actor;
    this.insert('activity', {
      id: uid('act'),
      at: new Date().toISOString(),
      actorId: actor?.id ?? 'system',
      actorName: actor?.name ?? 'System',
      actorRole: actor?.role ?? 'system',
      action: entry.action,
      target: entry.target,
      details: entry.details,
      level: entry.level ?? 'info',
    });
  }

  /** "Reset demo data": a fresh seed, with every date relative to today. */
  reset(): void {
    this.state.set(createSeed());
    this.seededAt.set(new Date().toISOString());
    this.save();
  }

  private load(): DbCollections {
    const stored = this.storage.get<StoredDb | null>(DB_KEY, null);
    if (stored?.v === DB_VERSION && stored.data?.doctors?.length) return stored.data;
    const data = createSeed();
    this.storage.set(DB_KEY, { v: DB_VERSION, seededAt: new Date().toISOString(), data } satisfies StoredDb);
    return data;
  }

  private queueSave(): void {
    if (this.saveQueued) return;
    this.saveQueued = true;
    queueMicrotask(() => {
      this.saveQueued = false;
      this.save();
    });
  }

  /**
   * Saves now instead of at the end of the task, and reports whether the browser
   * accepted the write. Use it after a large change (an uploaded file) to catch
   * full storage before telling the user it worked.
   */
  flush(): boolean {
    return this.save();
  }

  private save(): boolean {
    return this.storage.set(DB_KEY, { v: DB_VERSION, seededAt: this.seededAt(), data: untracked(this.state) } satisfies StoredDb);
  }
}
