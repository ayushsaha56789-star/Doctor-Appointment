import { Injectable, computed, signal } from '@angular/core';
import { toISODate } from '@shared/utils/dates';

/**
 * A shared "now" that ticks every 30 seconds, so relative times ("5 min ago"),
 * countdowns and "Join call" buttons refresh without each component running a timer.
 */
@Injectable({ providedIn: 'root' })
export class ClockService {
  readonly now = signal(Date.now());
  readonly today = computed(() => toISODate(new Date(this.now())));

  constructor() {
    setInterval(() => this.now.set(Date.now()), 30_000);
  }
}
