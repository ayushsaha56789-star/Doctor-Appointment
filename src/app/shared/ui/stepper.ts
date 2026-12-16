import { ChangeDetectionStrategy, Component, booleanAttribute, computed, inject, input, numberAttribute, output } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService, registerDict } from '@core/i18n/i18n.service';
import { Icon } from './icon';

registerDict({
  'stepper.label': ['Progress', 'प्रगति'],
  'stepper.completed': ['completed', 'पूरा हुआ'],
  'stepper.current': ['current step', 'मौजूदा चरण'],
  'stepper.goBack': ['Go back to: {label}', 'वापस जाएँ: {label}'],
});

export interface StepItem {
  id: string;
  label: string;
}

/**
 * Progress through a multi-step flow (booking has 11 steps). Wide containers show
 * every step with its label; narrow ones collapse to "Step 3 of 11" and a bar.
 * With `clickable`, finished steps become buttons that emit their index.
 */
@Component({
  selector: 'me-stepper',
  imports: [Icon, TPipe],
  template: `
    <div class="compact" aria-hidden="true">
      <div class="compact-row">
        <span class="compact-count">{{ 'stepper.progress' | t: { n: index() + 1, total: steps().length } }}</span>
        <span class="compact-pct">{{ percent() }}%</span>
      </div>
      <div class="compact-label">{{ steps()[index()]?.label }}</div>
      <div class="compact-bar"><span [style.width.%]="percent()"></span></div>
    </div>

    <ol class="track" [attr.aria-label]="'stepper.label' | t" [style.--count]="steps().length">
      @for (step of steps(); track step.id; let i = $index) {
        <li
          class="step"
          [class.done]="i < index()"
          [class.current]="i === index()"
          [attr.aria-current]="i === index() ? 'step' : null"
        >
          @if (clickable() && i < index()) {
            <button
              type="button"
              class="dot"
              data-no-ripple
              [attr.aria-label]="'stepper.goBack' | t: { label: step.label }"
              (click)="stepClick.emit(i)"
            >
              <me-icon class="check" name="check" [size]="15" [stroke]="3" />
            </button>
          } @else {
            <span class="dot" aria-hidden="true">
              @if (i < index()) {
                <me-icon class="check" name="check" [size]="15" [stroke]="3" />
              } @else {
                <span class="num">{{ i + 1 }}</span>
              }
            </span>
          }
          <span class="label">
            {{ step.label }}
            @if (i < index()) {
              <span class="sr-only">({{ 'stepper.completed' | t }})</span>
            } @else if (i === index()) {
              <span class="sr-only">({{ 'stepper.current' | t }})</span>
            }
          </span>
        </li>
      }
    </ol>
  `,
  host: { class: 'me-stepper' },
  styles: `
    :host {
      display: block;
      container: stepper / inline-size;
    }
    .compact {
      display: none;
    }
    .track {
      display: flex;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .step {
      position: relative;
      flex: 1 1 0;
      min-width: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
      text-align: center;
    }
    /* connector from the previous dot to this one */
    .step + .step::before,
    .step + .step::after {
      content: '';
      position: absolute;
      top: calc(var(--dot, 1.85rem) / 2 - 1px);
      right: calc(50% + var(--dot, 1.85rem) / 2 + 4px);
      left: calc(-50% + var(--dot, 1.85rem) / 2 + 4px);
      height: 2px;
      border-radius: 2px;
      background: var(--border);
    }
    .step + .step::after {
      background: var(--primary);
      transform: scaleX(0);
      transform-origin: left center;
      transition: transform var(--dur-4) var(--ease-out);
    }
    .step.done + .step::after,
    .step.done::after {
      transform: scaleX(1);
    }
    .step.current::after {
      transform: scaleX(1);
    }
    .dot {
      position: relative;
      z-index: 1;
      display: grid;
      place-items: center;
      width: var(--dot, 1.85rem);
      height: var(--dot, 1.85rem);
      border-radius: 50%;
      border: 2px solid var(--border-strong);
      background: var(--surface);
      color: var(--text-muted);
      font-size: 0.78rem;
      font-weight: 700;
      transition:
        background-color var(--dur-3) var(--ease-out),
        border-color var(--dur-3) var(--ease-out),
        color var(--dur-3) var(--ease-out),
        transform var(--dur-2) var(--ease-spring);
    }
    button.dot {
      cursor: pointer;
      &:hover {
        transform: scale(1.12);
      }
    }
    .done .dot {
      border-color: var(--primary);
      background: var(--primary);
      color: var(--on-primary);
    }
    .check {
      animation: me-pop var(--dur-4) var(--ease-spring) both;
    }
    .current .dot {
      border-color: var(--primary);
      color: var(--primary-strong);
      background: var(--primary-soft);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--primary) 16%, transparent);
      animation: me-pop var(--dur-4) var(--ease-spring) both;
    }
    .label {
      max-width: 7.5rem;
      padding: 0 0.15rem;
      font-size: 0.75rem;
      font-weight: 550;
      line-height: 1.3;
      color: var(--text-muted);
      overflow-wrap: anywhere;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .done .label {
      color: var(--text-2);
    }
    .current .label {
      color: var(--text);
      font-weight: 700;
    }

    /* Narrow: "Step 3 of 11" + label + bar; the list stays for screen readers. */
    @container stepper (max-width: 640px) {
      .compact {
        display: block;
      }
      .track {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0 0 0 0);
        clip-path: inset(50%);
        white-space: nowrap;
      }
    }
    .compact-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 1rem;
    }
    .compact-count {
      font-size: 0.78rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--primary-strong);
    }
    .compact-pct {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--text-muted);
    }
    .compact-label {
      margin: 0.15rem 0 0.6rem;
      font-family: var(--font-display);
      font-size: 1.05rem;
      font-weight: 700;
      color: var(--text);
      animation: me-fade-up var(--dur-3) var(--ease-out) both;
    }
    .compact-bar {
      height: 0.4rem;
      border-radius: var(--radius-full);
      background: var(--surface-3);
      overflow: hidden;
      span {
        display: block;
        height: 100%;
        border-radius: inherit;
        background: var(--primary-gradient);
        transition: width var(--dur-4) var(--ease-out);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Stepper {
  private readonly i18n = inject(I18nService);

  readonly steps = input.required<StepItem[]>();
  /** Zero-based index of the current step. */
  readonly current = input(0, { transform: numberAttribute });
  readonly clickable = input(false, { transform: booleanAttribute });
  readonly stepClick = output<number>();

  protected readonly index = computed(() => Math.max(0, Math.min(this.current(), this.steps().length - 1)));
  protected readonly percent = computed(() => {
    const total = this.steps().length;
    return total ? Math.round(((this.index() + 1) / total) * 100) : 0;
  });
  /** For callers that want to announce the step change. */
  readonly summary = computed(() =>
    this.i18n.t('stepper.progress', { n: this.index() + 1, total: this.steps().length }),
  );
}
