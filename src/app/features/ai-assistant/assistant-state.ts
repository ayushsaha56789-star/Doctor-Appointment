import { Injectable, signal } from '@angular/core';

/**
 * The always-loaded part of MediAssist: whether the chat is open. The chat itself
 * (panel, history and the rule-based engine) is a separate chunk that loads the
 * first time the chat opens, or earlier when the browser is idle.
 *
 * Any page can open the chat, optionally with a question to send:
 *   inject(AssistantState).open('How do I reschedule?');
 */
@Injectable({ providedIn: 'root' })
export class AssistantState {
  readonly isOpen = signal(false);
  /** Becomes true on first open and stays true: it loads the chat code. */
  readonly loaded = signal(false);
  /** A question waiting to be sent once the chat is ready. */
  readonly pendingPrompt = signal<string | null>(null);

  open(prompt?: string): void {
    const text = prompt?.trim();
    if (text) this.pendingPrompt.set(text);
    this.loaded.set(true);
    this.isOpen.set(true);
  }

  close(): void {
    this.isOpen.set(false);
  }

  toggle(): void {
    if (this.isOpen()) this.close();
    else this.open();
  }
}
