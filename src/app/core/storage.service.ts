import { Injectable } from '@angular/core';

const PREFIX = 'mediease:';

/**
 * Namespaced JSON wrapper around localStorage. Falls back to memory when storage
 * is unavailable (private mode, blocked cookies), so the app keeps working.
 */
@Injectable({ providedIn: 'root' })
export class StorageService {
  private readonly memory = new Map<string, string>();
  readonly persistent = StorageService.probe();

  private static probe(): boolean {
    try {
      const key = `${PREFIX}__probe__`;
      localStorage.setItem(key, '1');
      localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  get<T>(key: string, fallback: T): T {
    const raw = this.read(PREFIX + key);
    if (raw == null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  /** Returns false when the browser refused the write (e.g. storage full). */
  set(key: string, value: unknown): boolean {
    const raw = JSON.stringify(value);
    if (!this.persistent) {
      this.memory.set(PREFIX + key, raw);
      return true;
    }
    try {
      localStorage.setItem(PREFIX + key, raw);
      return true;
    } catch (err) {
      console.warn(`[MediEase] Could not save "${key}" to localStorage`, err);
      return false;
    }
  }

  remove(key: string): void {
    this.memory.delete(PREFIX + key);
    if (this.persistent) localStorage.removeItem(PREFIX + key);
  }

  /** Removes every MediEase key (sign-in, settings and data alike). */
  clearAll(): void {
    this.memory.clear();
    if (!this.persistent) return;
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  }

  /** Approximate bytes used by MediEase keys. */
  usage(): number {
    if (!this.persistent) return [...this.memory.values()].reduce((n, v) => n + v.length * 2, 0);
    let bytes = 0;
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) bytes += (key.length + (localStorage.getItem(key)?.length ?? 0)) * 2;
    }
    return bytes;
  }

  private read(fullKey: string): string | null {
    if (!this.persistent) return this.memory.get(fullKey) ?? null;
    try {
      return localStorage.getItem(fullKey);
    } catch {
      return null;
    }
  }
}
