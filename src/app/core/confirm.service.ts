import { Injectable, signal } from '@angular/core';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  tone?: 'primary' | 'danger';
  /** Icon name from the shared registry. */
  icon?: string;
}

export interface PromptOptions extends ConfirmOptions {
  label: string;
  placeholder?: string;
  /** Preset answers shown as chips (e.g. common cancellation reasons). */
  choices?: string[];
  required?: boolean;
  initial?: string;
}

export type DialogRequest =
  | ({ kind: 'confirm'; resolve: (ok: boolean) => void } & ConfirmOptions)
  | ({ kind: 'prompt'; resolve: (value: string | null) => void } & PromptOptions);

/** Promise-based confirm / prompt dialogs, rendered by <me-confirm-host>. Text is pre-translated. */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly current = signal<DialogRequest | null>(null);

  confirm(options: ConfirmOptions): Promise<boolean> {
    this.cancelOpen();
    return new Promise((resolve) => this.current.set({ kind: 'confirm', ...options, resolve }));
  }

  prompt(options: PromptOptions): Promise<string | null> {
    this.cancelOpen();
    return new Promise((resolve) => this.current.set({ kind: 'prompt', ...options, resolve }));
  }

  /** Called by the host. */
  settle(value: boolean | string | null): void {
    const req = this.current();
    if (!req) return;
    this.current.set(null);
    if (req.kind === 'confirm') req.resolve(value === true || typeof value === 'string');
    else req.resolve(typeof value === 'string' ? value : null);
  }

  private cancelOpen(): void {
    if (this.current()) this.settle(null);
  }
}
