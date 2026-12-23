import { Injectable, Signal, computed, inject, signal, untracked } from '@angular/core';
import { BackendService } from '@core/api/backend.service';
import { StorageService } from '@core/storage.service';
import { createSeed } from '@mock-data/index';
import type { ActivityLog, CollectionName, DbCollections, ID, Role } from '@models';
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

function emptyCollections(): DbCollections {
  return {
    users: [],
    patients: [],
    family: [],
    doctors: [],
    specializations: [],
    hospitals: [],
    appointments: [],
    prescriptions: [],
    consultationNotes: [],
    records: [],
    reviews: [],
    notifications: [],
    reminders: [],
    medicines: [],
    payments: [],
    activity: [],
    tickets: [],
  };
}

export { ApiError, isApiError } from '@core/api/api-error';
export type { ApiErrorDetails } from '@core/api/api-error';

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
 *
 * When the app runs with the server (`BackendService`), it becomes a cache
 * instead (`useCache`): it starts empty, services fill it with what the API
 * returns (`upsert`, `replace`), and nothing is saved to localStorage, so the
 * browser-only demo data is left as it was.
 */
@Injectable({ providedIn: 'root' })
export class DbService {
  private readonly storage = inject(StorageService);
  /**
   * With the server (known before this service is first used: see app.config), the
   * browser-only demo data is neither loaded nor created.
   */
  private cache = inject(BackendService).isApi();
  private readonly state = signal<DbCollections>(this.cache ? emptyCollections() : this.load());
  private readonly selectors = new Map<CollectionName, Signal<unknown>>();
  private saveQueued = false;

  private readonly warmedUp = signal(false);
  private readonly holding = signal(0);
  /**
   * False for a moment after start-up, so first renders show their skeletons, and
   * while what every page lists first loads from the server (`holdReady`).
   */
  readonly ready = computed(() => this.warmedUp() && this.holding() === 0);
  readonly seededAt = signal(this.storage.get<StoredDb | null>(DB_KEY, null)?.seededAt ?? new Date().toISOString());

  constructor() {
    setTimeout(() => this.warmedUp.set(true), 500);
    // Keep several open tabs in step.
    window.addEventListener('storage', (e) => {
      if (!this.cache && e.key === `mediease:${DB_KEY}` && e.newValue) this.state.set(this.load());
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

  /** Replaces the item with the same id, or adds it to the front. */
  upsert<K extends CollectionName>(name: K, item: Item<K>): Item<K> {
    this.upsertMany(name, [item]);
    return item;
  }

  /** `upsert` for several items in one change; new ones go to the front in the given order. */
  upsertMany<K extends CollectionName>(name: K, items: readonly Item<K>[]): void {
    if (!items.length) return;
    const byId = new Map(items.map((x) => [(x as { id: ID }).id, x]));
    this.update(name, (current) => {
      const kept = (current as Item<K>[]).map((x) => {
        const id = (x as { id: ID }).id;
        const next = byId.get(id);
        if (next === undefined) return x;
        byId.delete(id);
        return next;
      });
      return [...byId.values(), ...kept] as DbCollections[K];
    });
  }

  /** Replaces a whole collection, such as a list just loaded from the API. */
  replace<K extends CollectionName>(name: K, items: DbCollections[K]): void {
    this.update(name, () => items);
  }

  /** True when the data comes from the server and is not saved in the browser. */
  get isCache(): boolean {
    return this.cache;
  }

  /**
   * From now on, a cache of the server's data: empty to begin with and never
   * saved. Also empties it on every sign-in and sign-out, so no account sees
   * what the one before it loaded; only the public catalogue stays (the
   * specializations, hospitals and bookable doctors, without leave dates).
   */
  useCache(): void {
    const before = this.cache ? untracked(this.state) : null;
    this.cache = true;
    const next = emptyCollections();
    if (before) {
      next.specializations = before.specializations;
      next.hospitals = before.hospitals;
      next.doctors = before.doctors
        .filter((d) => d.status === 'active')
        .map(({ userId: _userId, ...d }) => ({ ...d, blockedDates: [] }));
    }
    this.state.set(next);
  }

  /** Keeps `ready` false until `work` settles: for the first load of what every page lists. */
  holdReady(work: Promise<unknown>): void {
    this.holding.update((n) => n + 1);
    void work.then(
      () => this.holding.update((n) => n - 1),
      () => this.holding.update((n) => n - 1),
    );
  }

  /** Writes an entry to the activity log (shown to admins). */
  log(entry: {
    actor?: { id: ID; name: string; role: Role } | null;
    action: string;
    target?: string;
    details?: string;
    level?: ActivityLog['level'];
  }): void {
    // The server keeps its own activity log.
    if (this.cache) return;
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
    if (this.cache) return;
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
    if (this.cache) return true;
    return this.storage.set(DB_KEY, { v: DB_VERSION, seededAt: this.seededAt(), data: untracked(this.state) } satisfies StoredDb);
  }
}
