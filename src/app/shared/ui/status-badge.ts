import { ChangeDetectionStrategy, Component, booleanAttribute, computed, input } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';

type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'primary' | 'purple' | '';

/** Colour for every status key in `status.*`; unknown statuses render neutral. */
const TONES: Record<string, BadgeTone> = {
  pending: 'warning',
  confirmed: 'info',
  completed: 'success',
  cancelled: 'danger',
  rejected: 'danger',
  'no-show': '',
  paid: 'success',
  success: 'success',
  refunded: 'purple',
  'pay-later': 'warning',
  failed: 'danger',
  active: 'success',
  inactive: '',
  suspended: 'danger',
  published: 'success',
  hidden: '',
  flagged: 'danger',
  open: 'warning',
  'in-progress': 'info',
  resolved: 'success',
  taken: 'success',
  skipped: '',
};

/** <me-status-badge status="confirmed" /> → a coloured, translated pill with a dot. */
@Component({
  selector: 'me-status-badge',
  imports: [TPipe],
  template: `{{ label() || ('status.' + status() | t) }}`,
  host: {
    '[class]': "'badge dot ' + tone()",
    '[class.solid-dot]': 'live()',
  },
  styles: `
    :host(.solid-dot)::before {
      animation: me-pulse-ring 2s var(--ease-out) infinite;
      --pulse-color: color-mix(in srgb, currentColor 45%, transparent);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusBadge {
  readonly status = input.required<string>();
  /** Override the translated text. */
  readonly label = input('');
  /** Pulse the dot (e.g. a consultation in progress). */
  readonly live = input(false, { transform: booleanAttribute });
  protected readonly tone = computed(() => TONES[this.status()] ?? '');
}
