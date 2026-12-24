import { Injectable, computed, inject, signal } from '@angular/core';
import { StorageService } from '@core/storage.service';
import type { ServerConfig } from './api-types';

export type BackendMode = 'local' | 'api';
/**
 * What start-up found: the server (`api`), no server (`local`), or a server that was chosen
 * but didn't answer (`unreachable`), which start-up waits for rather than show the
 * browser-only demo data in place of the user's own.
 */
export type Detected = BackendMode | 'unreachable';

/**
 * With the server: set while this browser may hold a sign-in cookie, which scripts
 * can't see. Without it, start-up skips a renewal that could only be refused.
 */
export const SIGNED_IN_HINT = 'api-signed-in';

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
 * When the server was chosen but doesn't answer, start-up waits for it (`waitForServer`).
 */
@Injectable({ providedIn: 'root' })
export class BackendService {
  private readonly storage = inject(StorageService);

  readonly mode = signal<BackendMode>('local');
  readonly isApi = computed(() => this.mode() === 'api');
  /** The server's rules and demo sign-ins (API mode only). */
  readonly config = signal<ServerConfig | null>(null);

  /**
   * Asks the server for its config and switches to API mode when it answers. When the server
   * was chosen (`?api=1`), or this browser was signed in to it, and it can't be reached or
   * answers with an error, the answer is `unreachable`: call again to check again. Anything
   * else that answers (a static host's own page) means there is no server: `local`.
   * `stop` gives up asking, and the mode stays as it was.
   */
  async detect(stop?: AbortSignal): Promise<Detected> {
    const wanted = this.wanted();
    if (!wanted) return 'local';
    const expected = wanted === 'expected';
    const timeout = AbortSignal.timeout(DETECT_TIMEOUT_MS);
    try {
      const res = await fetch('/api/config', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin',
        signal: stop ? AbortSignal.any([stop, timeout]) : timeout,
      });
      const type = res.headers.get('Content-Type') ?? '';
      if (expected && res.status >= 500) return this.unreachable(`answered ${res.status}`);
      if (!res.ok || !type.includes('json')) return this.noServer(`answered ${res.status} ${type}`);
      const body: unknown = await res.json();
      if (!isConfig(body)) return this.noServer('did not send a MediEase config');
      if (stop?.aborted) return 'local';
      this.config.set(body);
      this.mode.set('api');
      return 'api';
    } catch (err) {
      const why = `could not be reached (${err instanceof Error ? err.message : String(err)})`;
      return expected ? this.unreachable(why) : this.noServer(why);
    }
  }

  /**
   * Applies `?api=1` / `?api=0` from the address (then removes it), or the remembered choice:
   * `expected` when the server was chosen, or when by default it is used and this browser
   * was signed in to it; `try` when it is used if it answers; false for the browser-only demo.
   */
  private wanted(): 'expected' | 'try' | false {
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
    if (choice === 'on') return 'expected';
    if (choice === 'off' || !API_BY_DEFAULT) return false;
    return this.storage.get<boolean>(SIGNED_IN_HINT, false) ? 'expected' : 'try';
  }

  private noServer(why: string): 'local' {
    console.info(`[MediEase] Using the browser-only demo data: the server ${why}.`);
    return 'local';
  }

  private unreachable(why: string): 'unreachable' {
    console.info(`[MediEase] Waiting for the server, which ${why}.`);
    return 'unreachable';
  }
}

function isConfig(body: unknown): body is ServerConfig {
  const c = body as Partial<ServerConfig> | null;
  return !!c && c.simulatedPayments === true && typeof c.policies === 'object' && typeof c.demo === 'object';
}
