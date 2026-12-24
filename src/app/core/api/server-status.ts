import { Injectable, signal } from '@angular/core';

/** The first wait between checks while the server can't be reached; it doubles up to `PROBE_MOST_MS`. */
const PROBE_FIRST_MS = 2000;
const PROBE_MOST_MS = 30_000;
/** A check that hangs this long counts as a miss. */
const PROBE_TIMEOUT_MS = 8000;

/**
 * Whether the MediEase server can be reached, with the server (`?api=1`).
 *
 * The API client reports every call. A call that didn't reach the server (no network, or a
 * proxy's or host's own error page) starts a check of `GET /api/config`. If that fails too,
 * the server is `down` and is checked again after a growing wait, and at once when the
 * browser is back online or the tab is shown again. When any call or check gets an answer,
 * the server is back: `back` counts up, and the parts of the app that read from it read again.
 */
@Injectable({ providedIn: 'root' })
export class ServerStatus {
  /** True from a confirmed miss until the server answers again. */
  readonly down = signal(false);
  /** True while a check is under way. */
  readonly checking = signal(false);
  /** Counts the times the server came back after being down. */
  readonly back = signal(0);

  private probing: Promise<boolean> | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private wait = PROBE_FIRST_MS;
  private readonly backListeners = new Set<() => void>();
  private watching = false;

  /** A call got an answer from the server. */
  reached(): void {
    if (!this.down()) return;
    this.down.set(false);
    this.stopTimer();
    this.wait = PROBE_FIRST_MS;
    this.back.update((n) => n + 1);
    for (const listener of [...this.backListeners]) listener();
  }

  /** A call didn't reach the server: check whether it is down. */
  missed(): void {
    if (this.down() && this.timer) return;
    void this.check();
  }

  /** Checks now (the banner's "Try again"); resolves to whether the server answered. */
  check(): Promise<boolean> {
    this.probing ??= this.probe().finally(() => (this.probing = null));
    return this.probing;
  }

  /** Calls `listener` each time the server comes back; returns the way to stop. */
  onBack(listener: () => void): () => void {
    this.backListeners.add(listener);
    return () => this.backListeners.delete(listener);
  }

  private async probe(): Promise<boolean> {
    this.stopTimer();
    this.checking.set(true);
    let ok = false;
    try {
      const res = await fetch('/api/config', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        credentials: 'same-origin',
        signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      });
      ok = res.ok && (res.headers.get('Content-Type') ?? '').includes('json');
    } catch {
      ok = false;
    } finally {
      this.checking.set(false);
    }
    if (ok) {
      this.reached();
      return true;
    }
    if (!this.down()) this.down.set(true);
    this.watch();
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.check();
    }, this.wait);
    this.wait = Math.min(this.wait * 2, PROBE_MOST_MS);
    return false;
  }

  /** While down: check at once when the browser is back online or the tab is shown again. */
  private watch(): void {
    if (this.watching || typeof window === 'undefined') return;
    this.watching = true;
    const soon = () => {
      if (this.down() && document.visibilityState === 'visible') {
        this.wait = PROBE_FIRST_MS;
        void this.check();
      }
    };
    window.addEventListener('online', soon);
    document.addEventListener('visibilitychange', soon);
  }

  private stopTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

/**
 * Whether an answer came from something in front of the server (a proxy or the host),
 * not from MediEase itself, whose errors are always JSON.
 */
export function notFromServer(res: Response): boolean {
  return res.status >= 500 && !(res.headers.get('Content-Type') ?? '').includes('json');
}
