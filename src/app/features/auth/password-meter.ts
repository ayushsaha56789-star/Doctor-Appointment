import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { Icon } from '@shared/ui/icon';
import { passwordChecks, passwordStrength } from './auth-validators';
import './auth.i18n';

/** Live strength bar and rule checklist under a "create password" field. */
@Component({
  selector: 'me-password-meter',
  imports: [Icon, TPipe],
  template: `
    <div class="pm-bar" [attr.data-level]="level()" aria-hidden="true">
      @for (i of segments; track i) {
        <span [class.on]="level() >= i"></span>
      }
    </div>
    <p class="pm-level" aria-live="polite">
      {{ 'auth.strength.label' | t }}: <strong>{{ 'auth.strength.' + level() | t }}</strong>
    </p>
    <ul class="pm-rules list-plain">
      @for (r of rules(); track r.key) {
        <li [class.met]="r.met">
          <me-icon [name]="r.met ? 'circle-check' : 'circle'" [size]="15" />
          {{ 'auth.rule.' + r.key | t }}
          <span class="sr-only">({{ (r.met ? 'auth.rule.met' : 'auth.rule.unmet') | t }})</span>
        </li>
      }
    </ul>
  `,
  styles: `
    :host {
      display: grid;
      gap: 0.45rem;
      margin-top: 0.15rem;
    }
    .pm-bar {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 0.3rem;
      --pm-color: var(--border-strong);
    }
    .pm-bar[data-level='1'] {
      --pm-color: var(--danger);
    }
    .pm-bar[data-level='2'] {
      --pm-color: var(--warning-solid);
    }
    .pm-bar[data-level='3'] {
      --pm-color: var(--primary);
    }
    .pm-bar[data-level='4'] {
      --pm-color: var(--success);
    }
    .pm-bar span {
      height: 0.35rem;
      border-radius: var(--radius-full);
      background: var(--surface-3);
      transition: background-color var(--dur-3) var(--ease-out);
    }
    .pm-bar span.on {
      background: var(--pm-color);
    }
    .pm-level {
      margin: 0;
      font-size: 0.8rem;
      color: var(--text-muted);
    }
    .pm-level strong {
      color: var(--text-2);
    }
    .pm-rules {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem 0.9rem;
      font-size: 0.8rem;
      color: var(--text-muted);
    }
    .pm-rules li {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      transition: color var(--dur-2) var(--ease-out);
    }
    .pm-rules li.met {
      color: var(--success);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PasswordMeter {
  readonly value = input('');

  protected readonly segments = [1, 2, 3, 4];
  protected readonly level = computed(() => passwordStrength(this.value() ?? ''));
  protected readonly rules = computed(() => {
    const c = passwordChecks(this.value() ?? '');
    return [
      { key: 'length', met: c.length },
      { key: 'letter', met: c.letter },
      { key: 'number', met: c.number },
      { key: 'extra', met: c.extra },
    ];
  });
}
