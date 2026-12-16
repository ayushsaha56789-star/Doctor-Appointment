import { ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { ConfirmService, DialogRequest } from '@core/confirm.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { registerDict } from '@core/i18n/i18n.service';
import { Modal } from './modal';

registerDict({
  'confirm.chars': ['{n} of {max} characters', '{max} में से {n} अक्षर'],
  'confirm.choices': ['Quick answers', 'तुरंत चुनें'],
});

const MAX = 300;
let nextId = 0;

/**
 * Renders ConfirmService requests: a small confirm dialog, or a prompt with an
 * optional set of quick-answer chips. Danger dialogs focus Cancel first, so a
 * stray Enter never deletes anything.
 */
@Component({
  selector: 'me-confirm-host',
  imports: [Modal, TPipe],
  template: `
    @let r = shown();
    <me-modal
      [open]="open()"
      size="sm"
      [title]="r?.title ?? ''"
      [icon]="icon()"
      [tone]="r?.tone === 'danger' ? 'red' : 'teal'"
      (closed)="service.settle(null)"
    >
      @if (r) {
        @if (r.message) {
          <p class="message">{{ r.message }}</p>
        }
        @if (r.kind === 'prompt') {
          <form [id]="formId" class="field" novalidate (submit)="$event.preventDefault(); accept()">
            <label class="field-label" [for]="formId + '-text'">
              {{ r.label }}
              @if (r.required) {
                <span class="req" aria-hidden="true">*</span>
              }
            </label>
            @if (r.choices?.length) {
              <div class="choices" role="group" [attr.aria-label]="'confirm.choices' | t">
                @for (c of r.choices; track c) {
                  <button type="button" class="chip" [attr.aria-pressed]="text() === c" (click)="pick(c)">{{ c }}</button>
                }
              </div>
            }
            <textarea
              #box
              class="textarea"
              rows="3"
              data-autofocus
              [id]="formId + '-text'"
              [maxLength]="max"
              [placeholder]="r.placeholder ?? ''"
              [value]="text()"
              [attr.aria-invalid]="showError() || null"
              [attr.aria-describedby]="formId + '-count' + (showError() ? ' ' + formId + '-err' : '')"
              [attr.aria-required]="r.required || null"
              (input)="text.set(box.value); touched.set(true)"
              (keydown.control.enter)="accept()"
              (keydown.meta.enter)="accept()"
            ></textarea>
            <div class="meta">
              @if (showError()) {
                <p class="field-error" [id]="formId + '-err'" role="alert">{{ 'validation.required' | t }}</p>
              }
              <span class="count" [id]="formId + '-count'">{{ 'confirm.chars' | t: { n: text().length, max: max } }}</span>
            </div>
          </form>
        }
      }
      <div modal-footer class="actions">
        <button
          type="button"
          class="btn btn-secondary"
          [attr.data-autofocus]="r?.kind === 'confirm' && r?.tone === 'danger' ? '' : null"
          (click)="service.settle(null)"
        >
          {{ r?.cancelText ?? ('common.cancel' | t) }}
        </button>
        <button
          [type]="r?.kind === 'prompt' ? 'submit' : 'button'"
          class="btn"
          [class.btn-danger]="r?.tone === 'danger'"
          [class.btn-primary]="r?.tone !== 'danger'"
          [attr.form]="r?.kind === 'prompt' ? formId : null"
          [attr.data-autofocus]="r?.kind === 'confirm' && r?.tone !== 'danger' ? '' : null"
          (click)="onPrimary()"
        >
          {{ r?.confirmText ?? ('common.confirm' | t) }}
        </button>
      </div>
    </me-modal>
  `,
  styles: `
    .message {
      margin: 0 0 0.25rem;
      color: var(--text-2);
      line-height: 1.55;
    }
    .field {
      margin-top: 0.85rem;
    }
    .choices {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      margin-bottom: 0.25rem;
    }
    .choices .chip {
      min-height: 2.1rem;
      font-size: 0.86rem;
    }
    .textarea {
      resize: vertical;
      min-height: 5.5rem;
    }
    .meta {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
    }
    .meta .field-error {
      margin: 0;
      animation: me-shake 0.4s var(--ease-out);
    }
    .count {
      margin-left: auto;
      font-size: 0.78rem;
      color: var(--text-muted);
      white-space: nowrap;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 0.6rem;
      width: 100%;
    }
    @media (max-width: 639.98px) {
      .actions {
        flex-direction: column-reverse;
      }
      .actions .btn {
        width: 100%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfirmHost {
  protected readonly service = inject(ConfirmService);

  protected readonly max = MAX;
  protected readonly formId = `me-confirm-${++nextId}`;
  protected readonly open = computed(() => this.service.current() !== null);

  /** The last request stays rendered while the dialog animates out. */
  protected readonly shown = linkedSignal<DialogRequest | null, DialogRequest | null>({
    source: this.service.current,
    computation: (next, prev) => next ?? prev?.value ?? null,
  });

  protected readonly text = signal('');
  protected readonly touched = signal(false);
  protected readonly showError = computed(() => {
    const r = this.shown();
    return r?.kind === 'prompt' && !!r.required && this.touched() && !this.text().trim();
  });

  protected readonly icon = computed(() => {
    const r = this.shown();
    if (!r) return null;
    return r.icon ?? (r.tone === 'danger' ? 'triangle-alert' : 'info');
  });

  constructor() {
    // Fresh form state for every new request.
    effect(() => {
      const r = this.service.current();
      untracked(() => {
        this.text.set(r?.kind === 'prompt' ? (r.initial ?? '').slice(0, MAX) : '');
        this.touched.set(false);
      });
    });
  }

  protected pick(choice: string): void {
    this.text.set(choice);
    this.touched.set(true);
  }

  /** Confirm dialogs accept on click; prompts submit their form instead (validation runs there). */
  protected onPrimary(): void {
    if (this.service.current()?.kind === 'confirm') this.accept();
  }

  protected accept(): void {
    const r = this.service.current();
    if (!r) return;
    if (r.kind === 'confirm') {
      this.service.settle(true);
      return;
    }
    const value = this.text().trim();
    if (r.required && !value) {
      this.touched.set(true);
      return;
    }
    this.service.settle(value);
  }
}
