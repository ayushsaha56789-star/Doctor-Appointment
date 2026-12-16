import { Injectable, signal } from '@angular/core';

export type ToastKind = 'success' | 'error' | 'info' | 'warning';

export interface ToastAction {
  label: string;
  run: () => void;
}

export interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
  action?: ToastAction;
  /** ms; 0 = stays until dismissed. */
  duration: number;
}

export type ToastInput = Omit<Toast, 'id' | 'duration' | 'kind'> & { kind?: ToastKind; duration?: number };

interface Timer {
  /** null while paused. */
  handle: ReturnType<typeof setTimeout> | null;
  started: number;
  remaining: number;
}

/** Short-lived, non-blocking messages. Callers pass already-translated text. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private seq = 0;
  private readonly timers = new Map<number, Timer>();
  readonly toasts = signal<Toast[]>([]);

  show(input: ToastInput): number {
    const toast: Toast = { kind: 'info', duration: 4500, ...input, id: ++this.seq };
    this.toasts.update((list) => [...list.slice(-3), toast]);
    if (toast.duration > 0) this.startTimer(toast.id, toast.duration);
    return toast.id;
  }

  success(title: string, message?: string, action?: ToastAction): number {
    return this.show({ kind: 'success', title, message, action });
  }
  error(title: string, message?: string, action?: ToastAction): number {
    return this.show({ kind: 'error', title, message, action, duration: 6500 });
  }
  info(title: string, message?: string, action?: ToastAction): number {
    return this.show({ kind: 'info', title, message, action });
  }
  warning(title: string, message?: string, action?: ToastAction): number {
    return this.show({ kind: 'warning', title, message, action, duration: 6000 });
  }

  dismiss(id: number): void {
    const timer = this.timers.get(id);
    if (timer?.handle) clearTimeout(timer.handle);
    this.timers.delete(id);
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  /** Hover/focus pauses the countdown… */
  pause(id: number): void {
    const timer = this.timers.get(id);
    if (!timer?.handle) return;
    clearTimeout(timer.handle);
    timer.handle = null;
    timer.remaining -= Date.now() - timer.started;
  }

  /** …and leaving resumes it. */
  resume(id: number): void {
    const timer = this.timers.get(id);
    if (timer && timer.handle === null) this.startTimer(id, Math.max(timer.remaining, 1200));
  }

  private startTimer(id: number, ms: number): void {
    const handle = setTimeout(() => this.dismiss(id), ms);
    this.timers.set(id, { handle, started: Date.now(), remaining: ms });
  }
}
