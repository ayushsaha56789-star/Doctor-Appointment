import { Injectable, computed, inject, signal } from '@angular/core';
import { StorageService } from '@core/storage.service';
import type { ServerConfig } from './api-types';

export type BackendMode = 'local' | 'api';

/** Remembers `?api=1` or `?api=0` for this browser. */
const CHOICE_KEY = 'api';
/**
 * Whether the app uses the server when one answers and no choice was made.
 * Off while the app's areas are being switched to the API (B13): open the app
 * with `?api=1` to try it with the server, `?api=0` to go back.
 */
const API_BY_DEFAULT = false;
/** The server answers at once when it serves the app; this only guards against a hung proxy. */
const DETECT_TIMEOUT_MS = 8000;

/**
 * Decides once, at start-up, where the app's data comes from:
 * - `api`: the MediEase server answered `GET /api/config`, so services call the API.
 * - `local`: no server (a static host, or `ng serve` without the backend), so the
 *   app works from its sample data in localStorage, as the prototype always has.
 */
@Injectable({ providedIn: 'root' })
export class BackendService {
  private readonly storage = inject(StorageService);

  readonly mode = signal<BackendMode>('local');
  readonly isApi = computed(() => this.mode() === 'api');
  /** The server's rules and demo sign-ins (API mode only). */
  readonly config = signal<ServerConfig | null>(null);

  /** Asks the server for its config and switches to API mode when it answers. */
  async detect(): Promise<boolean> {
    if (!this.wanted()) return false;
    try {
      const res = await fetch('/api/config', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(DETECT_TIMEOUT_MS),
      });
      const type = res.headers.get('Content-Type') ?? '';
      if (!res.ok || !type.includes('json')) return this.noServer(`answered ${res.status} ${type}`);
      const body: unknown = await res.json();
      if (!isConfig(body)) return this.noServer('did not send a MediEase config');
      this.config.set(body);
      this.mode.set('api');
      return true;
    } catch (err) {
      return this.noServer(`could not be reached (${err instanceof Error ? err.message : String(err)})`);
    }
  }

  /** Applies `?api=1` / `?api=0` from the address (then removes it), or the remembered choice. */
  private wanted(): boolean {
    let choice = this.storage.get<'on' | 'off' | null>(CHOICE_KEY, null);
    try {
      const url = new URL(location.href);
      const asked = url.searchParams.get('api');
      if (asked !== null) {
        choice = asked === '0' || asked === 'off' ? 'off' : 'on';
        this.storage.set(CHOICE_KEY, choice);
        url.searchParams.delete('api');
        history.replaceState(history.state, '', url.pathname + url.search + url.hash);
      }
    } catch {
      /* no usable location: keep the remembered choice */
    }
    return choice === null ? API_BY_DEFAULT : choice === 'on';
  }

  private noServer(why: string): false {
    console.info(`[MediEase] Using the browser-only demo data: the server ${why}.`);
    return false;
  }
}

function isConfig(body: unknown): body is ServerConfig {
  const c = body as Partial<ServerConfig> | null;
  return !!c && c.simulatedPayments === true && typeof c.policies === 'object' && typeof c.demo === 'object';
}
