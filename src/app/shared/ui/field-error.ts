import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
import { AbstractControl, ValidationErrors } from '@angular/forms';
import { I18nService } from '@core/i18n/i18n.service';
import { Icon } from './icon';

/** Order in which errors are reported when a control has several. */
const PRIORITY = ['required', 'email', 'phone', 'minlength', 'maxlength', 'min', 'max', 'pattern'];

/**
 * Shows the first validation error of a control once it is touched (or the form
 * was submitted), translated via `validation.*`. Give it the id referenced by the
 * input's aria-describedby:
 *
 * <input formControlName="email" aria-describedby="email-err" />
 * <me-field-error id="email-err" [control]="form.controls.email" />
 *
 * Custom validators may return `{ key: { message: 'Already translated' } }`, or
 * `{ key: true }` with a matching `validation.<key>` entry.
 */
@Component({
  selector: 'me-field-error',
  imports: [Icon],
  template: `
    @if (message(); as msg) {
      <span class="msg" animate.enter="anim-fade-down"><me-icon name="circle-alert" [size]="15" />{{ msg }}</span>
    }
  `,
  host: { class: 'field-error', 'aria-live': 'polite' },
  styles: `
    :host {
      display: block;
      min-height: 0;
    }
    .msg {
      display: flex;
      align-items: flex-start;
      gap: 0.35rem;
      margin-top: 0.35rem;
      color: var(--danger);
      font-size: 0.84rem;
      font-weight: 550;
    }
    me-icon {
      margin-top: 0.12rem;
      flex-shrink: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FieldError {
  readonly control = input.required<AbstractControl | null | undefined>();
  /** Show even if untouched (e.g. after a submit attempt). */
  readonly force = input(false);
  /** Per-field overrides, already translated: { required: 'Please choose a date' }. */
  readonly messages = input<Partial<Record<string, string>>>({});

  private readonly i18n = inject(I18nService);
  /** Bumped on every control event so `message` recomputes. */
  private readonly tick = signal(0);

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect((onCleanup) => {
      const ctrl = this.control();
      if (!ctrl) return;
      const sub = ctrl.events.subscribe(() => this.tick.update((n) => n + 1));
      this.tick.update((n) => n + 1);
      onCleanup(() => sub.unsubscribe());
    });
    destroyRef.onDestroy(() => this.tick.set(0));
  }

  protected readonly message = computed(() => {
    this.tick();
    this.i18n.lang();
    const ctrl = this.control();
    if (!ctrl || !ctrl.errors || !(ctrl.touched || ctrl.dirty || this.force())) return null;
    if (!ctrl.touched && !this.force()) return null;
    return this.describe(ctrl.errors);
  });

  private describe(errors: ValidationErrors): string {
    const keys = Object.keys(errors).sort((a, b) => rank(a) - rank(b));
    const key = keys[0];
    const detail = errors[key];
    const override = this.messages()[key];
    if (override) return override;
    if (detail && typeof detail === 'object' && typeof detail.message === 'string') return detail.message;
    switch (key) {
      case 'minlength':
      case 'maxlength':
        return this.i18n.t(`validation.${key}`, { n: detail.requiredLength });
      case 'min':
        return this.i18n.t('validation.min', { n: detail.min });
      case 'max':
        return this.i18n.t('validation.max', { n: detail.max });
    }
    const k = `validation.${key}`;
    return this.i18n.has(k) ? this.i18n.t(k) : this.i18n.t('validation.invalid');
  }
}

function rank(key: string): number {
  const i = PRIORITY.indexOf(key);
  return i < 0 ? PRIORITY.length : i;
}
