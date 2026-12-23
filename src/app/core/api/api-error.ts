import type { L10n } from '@models';

/** What the server added to an error, when the app runs with it (see `ApiClient`). */
export interface ApiErrorDetails {
  /** HTTP status; 0 when the server could not be reached. */
  status?: number;
  /** A request field and what is wrong with it, in plain English (from `validation-failed`). */
  fields?: Record<string, string>;
  /** Matches the server log, for support. */
  requestId?: string;
  /** Seconds to wait before trying again (`rate-limited`). */
  retryAfter?: number;
}

/**
 * A business-rule failure from a service call (slot taken, wrong password …).
 * `message` is bilingual so pages can show it directly with `i18n.l(err.text)`.
 * The codes are the server's codes too, so pages handle both modes the same way.
 */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly text: L10n,
    readonly details: ApiErrorDetails = {},
  ) {
    super(text.en);
    this.name = 'ApiError';
  }

  /** Field messages from the server, or an empty object. */
  get fields(): Record<string, string> {
    return this.details.fields ?? {};
  }
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError;
}
