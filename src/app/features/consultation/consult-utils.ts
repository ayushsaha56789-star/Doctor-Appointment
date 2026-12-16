import { DestroyRef, Signal, inject, signal } from '@angular/core';
import type { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import type { Appointment } from '@models';
import { combine } from '@shared/utils/dates';

/** When the video room of an appointment opens and closes (same rule as AppointmentService.canJoin). */
export function joinWindow(a: Appointment): { opens: number; closes: number; start: number } {
  const start = combine(a.date, a.time).getTime();
  return {
    start,
    opens: start - POLICIES.videoJoinEarlyMinutes * 60_000,
    closes: start + (a.durationMin + 15) * 60_000,
  };
}

export type JoinState = 'open' | 'soon' | 'over' | 'closed';

/** open: can join now · soon: confirmed, opens later · over: window passed · closed: not a confirmed video visit. */
export function joinState(a: Appointment, now: number): JoinState {
  if (a.mode !== 'video' || a.status !== 'confirmed') return 'closed';
  const w = joinWindow(a);
  if (now < w.opens) return 'soon';
  if (now >= w.closes) return 'over';
  return 'open';
}

/** "2d 4h", "3h 05m", "12:09" (mm:ss under an hour). */
export function countdownText(i18n: I18nService, ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(total / 86_400);
  const h = Math.floor((total % 86_400) / 3_600);
  const m = Math.floor((total % 3_600) / 60);
  const s = total % 60;
  if (d > 0) return i18n.t('consult.cd.days', { d, h });
  if (h > 0) return i18n.t('consult.cd.hours', { h, m: String(m).padStart(2, '0') });
  return i18n.t('consult.cd.minutes', { m: String(m).padStart(2, '0'), s: String(s).padStart(2, '0') });
}

/** "04:32" or "1:04:32" for a call timer. */
export function clockText(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** A per-component "now" that ticks every `ms` milliseconds (cleaned up with the component). */
export function tickingNow(ms = 1000): Signal<number> {
  const now = signal(Date.now());
  const id = setInterval(() => now.set(Date.now()), ms);
  inject(DestroyRef).onDestroy(() => clearInterval(id));
  return now.asReadonly();
}
