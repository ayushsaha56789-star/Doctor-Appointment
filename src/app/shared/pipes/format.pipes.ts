import { Pipe, PipeTransform, inject } from '@angular/core';
import { ClockService } from '@core/clock.service';
import { I18nService } from '@core/i18n/i18n.service';
import type { ISODate, ISODateTime, TimeHM } from '@models';
import {
  DatePreset,
  formatCompact,
  formatDate,
  formatDateTime,
  formatDuration,
  formatINR,
  formatNumber,
  formatTime12,
  formatTimeAgo,
  initials,
} from '../utils/format';

/*
 * These pipes are impure so they follow the language signal (and, for timeAgo,
 * the shared clock). The work is cheap: formatters are cached in utils/format.ts.
 */

/** {{ 1200 | inr }} → ₹1,200 */
@Pipe({ name: 'inr', pure: false })
export class InrPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(value: number | null | undefined, decimals = false): string {
    return value == null ? '' : formatINR(value, this.i18n.lang(), decimals);
  }
}

/** {{ 1234 | num }} → 1,234 · {{ 15400 | num: 'compact' }} → 15.4K */
@Pipe({ name: 'num', pure: false })
export class NumPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(value: number | null | undefined, style: 'plain' | 'compact' = 'plain', digits = 0): string {
    if (value == null) return '';
    return style === 'compact' ? formatCompact(value, this.i18n.lang()) : formatNumber(value, this.i18n.lang(), digits);
  }
}

/** {{ '14:30' | time12 }} → 2:30 PM · दोपहर 2:30 */
@Pipe({ name: 'time12', pure: false })
export class Time12Pipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(value: TimeHM | null | undefined): string {
    return value ? formatTime12(value, this.i18n.lang()) : '';
  }
}

/** {{ appt.date | dateLabel: 'full' }} */
@Pipe({ name: 'dateLabel', pure: false })
export class DateLabelPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  private readonly clock = inject(ClockService);
  transform(value: ISODate | ISODateTime | Date | null | undefined, preset: DatePreset = 'medium'): string {
    if (!value) return '';
    if (preset === 'relative') this.clock.today();
    return formatDate(value, preset, this.i18n.lang());
  }
}

/** {{ createdAt | dateTime }} → Today · 10:30 AM */
@Pipe({ name: 'dateTime', pure: false })
export class DateTimePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  private readonly clock = inject(ClockService);
  transform(value: ISODateTime | Date | null | undefined): string {
    if (!value) return '';
    this.clock.today();
    return formatDateTime(value, this.i18n.lang());
  }
}

/** {{ notification.createdAt | timeAgo }} → 5 minutes ago (refreshes every 30 s) */
@Pipe({ name: 'timeAgo', pure: false })
export class TimeAgoPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  private readonly clock = inject(ClockService);
  transform(value: ISODateTime | Date | null | undefined): string {
    return value ? formatTimeAgo(value, this.i18n.lang(), this.clock.now()) : '';
  }
}

/** {{ 75 | duration }} → 1 hr 15 min */
@Pipe({ name: 'duration', pure: false })
export class DurationPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(minutes: number | null | undefined): string {
    return minutes == null ? '' : formatDuration(minutes, this.i18n.lang());
  }
}

/** {{ 'Dr. Ananya Rao' | initials }} → AR */
@Pipe({ name: 'initials' })
export class InitialsPipe implements PipeTransform {
  transform(name: string | null | undefined): string {
    return initials(name);
  }
}

export const FORMAT_PIPES = [
  InrPipe,
  NumPipe,
  Time12Pipe,
  DateLabelPipe,
  DateTimePipe,
  TimeAgoPipe,
  DurationPipe,
  InitialsPipe,
] as const;
