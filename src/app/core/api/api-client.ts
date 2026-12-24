import { Injectable, inject } from '@angular/core';
import type { L10n } from '@models';
import { ApiError } from './api-error';
import type { ApiErrorBody, SessionResponse } from './api-types';
import { ServerStatus, notFromServer } from './server-status';

export type QueryValue = string | number | boolean | null | undefined;

export interface RequestOptions {
  /** Sent as JSON, or as it is for `FormData` (file uploads). */
  body?: unknown;
  /** Added to the address; `null` and `undefined` are left out, arrays repeat the name. */
  query?: Record<string, QueryValue | readonly QueryValue[]>;
  headers?: Record<string, string>;
  /** Send the access token (default). Sign-in, registration and the password-reset calls don't. */
  auth?: boolean;
  /** For bookings: the same key only when retrying the same booking unchanged. */
  idempotencyKey?: string;
  signal?: AbortSignal;
  /** Let the request finish after the page closes (sign-out). */
  keepalive?: boolean;
}

/** Called with each new session (sign-in, renewal) and with `null` when the sign-in has ended. */
export type SessionListener = (session: SessionResponse | null, reason?: ApiError) => void;

/** Renew the access token this long before it expires, so a request never carries a stale one. */
const RENEW_EARLY_MS = 30_000;
/** 401 codes after which a renewed token may succeed. */
const RENEWABLE = new Set(['token-invalid', 'signed-out', 'unauthenticated']);

const OFFLINE: L10n = {
  en: 'Couldn’t reach MediEase. Check your internet connection and try again.',
  hi: 'MediEase से संपर्क नहीं हो सका। अपना इंटरनेट कनेक्शन जाँचें और फिर कोशिश करें।',
};
const UNEXPECTED: L10n = {
  en: 'Something went wrong on our side. Please try again in a moment.',
  hi: 'हमारी ओर से कुछ गड़बड़ हुई। कृपया थोड़ी देर में फिर कोशिश करें।',
};

/**
 * Calls the MediEase API (same origin; `ng serve` proxies `/api` to the server).
 *
 * - Answers are Promises of the parsed JSON, like the app's services always returned.
 * - Failures are the app's `ApiError`, with the server's code and bilingual message;
 *   `offline` when the server could not be reached.
 * - The access token is kept in memory only. It is renewed with the httpOnly refresh
 *   cookie shortly before it expires, and once more if the server refuses it; one
 *   renewal at a time, shared by every request waiting for it.
 * - Every call tells `ServerStatus` whether the server answered, for the banner shown
 *   while it can't be reached.
 */
@Injectable({ providedIn: 'root' })
export class ApiClient {
  private token: { value: string; expiresAt: number } | null = null;
  private renewing: Promise<SessionResponse | null> | null = null;
  private listener: SessionListener | null = null;
  private readonly status = inject(ServerStatus);

  /** Registers the one listener for session changes (the `AuthService`). */
  onSession(listener: SessionListener): void {
    this.listener = listener;
  }

  get hasToken(): boolean {
    return this.token !== null;
  }

  /** Starts using a session from a sign-in, registration or password change. */
  useSession(session: SessionResponse): void {
    this.token = { value: session.accessToken, expiresAt: Date.now() + session.expiresIn * 1000 };
  }

  /** Forgets the access token (sign-out). */
  clear(): void {
    this.token = null;
  }

  get<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>('GET', path, options);
  }

  post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('POST', path, { ...options, body });
  }

  put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('PUT', path, { ...options, body });
  }

  patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>('PATCH', path, { ...options, body });
  }

  delete<T = void>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>('DELETE', path, options);
  }

  async request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    const res = await this.fetch(method, path, options);
    if (!res.ok) throw await toApiError(res);
    return read<T>(res);
  }

  /**
   * The response itself, for what is not plain JSON: the live stream, a file download.
   * Signed in, renewed and retried like `request`; an error status is thrown as `ApiError`.
   */
  async raw(method: string, path: string, options: RequestOptions = {}): Promise<Response> {
    const res = await this.fetch(method, path, options);
    if (!res.ok) throw await toApiError(res);
    return res;
  }

  /**
   * A new access token from the refresh cookie, or `null` when there is no sign-in
   * to renew (the listener hears of it). Throws `offline` when the server can't be reached.
   */
  renew(): Promise<SessionResponse | null> {
    this.renewing ??= this.doRenew().finally(() => (this.renewing = null));
    return this.renewing;
  }

  private async doRenew(): Promise<SessionResponse | null> {
    const res = await this.send('POST', '/api/auth/refresh', { auth: false });
    if (res.ok) {
      const session = await read<SessionResponse>(res);
      this.useSession(session);
      this.listener?.(session);
      return session;
    }
    const error = await toApiError(res);
    if (res.status === 401 || res.status === 403) {
      // signed-out or suspended: the cookie is gone, so is this sign-in.
      const hadToken = this.token !== null;
      this.token = null;
      if (hadToken) this.listener?.(null, error);
      return null;
    }
    throw error;
  }

  private async fetch(method: string, path: string, options: RequestOptions): Promise<Response> {
    const auth = options.auth !== false;
    if (auth && this.token && this.token.expiresAt - Date.now() < RENEW_EARLY_MS) {
      // A failed renewal still sends the request: the server's answer says what happened.
      await this.renew().catch(() => null);
    }
    const sentToken = auth ? this.token?.value : undefined;
    const res = await this.send(method, path, options, sentToken);
    if (res.status !== 401 || !sentToken) return res;
    // Refused before it was handled, so it is safe to send again with a renewed token.
    const code = await errorCode(res.clone());
    if (!code || !RENEWABLE.has(code)) return res;
    // Another request may have renewed the token meanwhile; otherwise renew it now.
    const renewedMeanwhile = this.token !== null && this.token.value !== sentToken;
    if (!renewedMeanwhile && (await this.renew().catch(() => null)) === null) return res;
    if (!this.token) return res;
    return this.send(method, path, options, this.token.value);
  }

  private async send(method: string, path: string, options: RequestOptions, token?: string): Promise<Response> {
    const headers = new Headers(options.headers);
    // The live stream asks for `text/event-stream` instead.
    if (!headers.has('Accept')) headers.set('Accept', 'application/json');
    headers.set('X-Request-Id', randomId());
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (options.idempotencyKey) headers.set('Idempotency-Key', options.idempotencyKey);
    let body: BodyInit | undefined;
    if (options.body instanceof FormData) {
      body = options.body;
    } else if (options.body !== undefined) {
      headers.set('Content-Type', 'application/json');
      body = JSON.stringify(options.body);
    }
    let res: Response;
    try {
      res = await fetch(withQuery(path, options.query), {
        method,
        headers,
        body,
        credentials: 'same-origin',
        cache: 'no-store',
        signal: options.signal,
        keepalive: options.keepalive,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      this.status.missed();
      throw new ApiError('offline', OFFLINE, { status: 0 });
    }
    if (notFromServer(res)) this.status.missed();
    else this.status.reached();
    return res;
  }
}

/** A fresh value for `X-Request-Id` or `Idempotency-Key` (works without HTTPS, unlike `randomUUID`). */
export function randomId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}

function withQuery(path: string, query: RequestOptions['query']): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    for (const v of Array.isArray(value) ? value : [value]) {
      if (v !== null && v !== undefined) params.append(name, String(v));
    }
  }
  const qs = params.toString();
  return qs ? `${path}${path.includes('?') ? '&' : '?'}${qs}` : path;
}

async function read<T>(res: Response): Promise<T> {
  if (res.status === 204 || !(res.headers.get('Content-Type') ?? '').includes('json')) return undefined as T;
  return (await res.json()) as T;
}

async function errorCode(res: Response): Promise<string | null> {
  try {
    const body = (await res.json()) as Partial<ApiErrorBody>;
    return typeof body.error?.code === 'string' ? body.error.code : null;
  } catch {
    return null;
  }
}

/** The server's error envelope as an `ApiError`; anything else as a generic one. */
export async function toApiError(res: Response): Promise<ApiError> {
  let body: Partial<ApiErrorBody> | null = null;
  try {
    body = (await res.json()) as Partial<ApiErrorBody>;
  } catch {
    /* not JSON: a proxy's or a host's own error page */
  }
  const retryAfter = Number(res.headers.get('Retry-After')) || undefined;
  const requestId = body?.requestId ?? res.headers.get('X-Request-Id') ?? undefined;
  const error = body?.error;
  if (error && typeof error.code === 'string' && error.message?.en) {
    return new ApiError(error.code, error.message, { status: res.status, fields: error.fields, requestId, retryAfter });
  }
  return new ApiError(res.status >= 500 ? 'internal' : 'unexpected', UNEXPECTED, { status: res.status, requestId, retryAfter });
}
