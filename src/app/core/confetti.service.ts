import { DOCUMENT, Injectable, inject } from '@angular/core';
import { SettingsService } from './settings.service';

const COLORS = ['#13a89e', '#2ec4b6', '#3b82f6', '#f59e0b', '#ec4899', '#8b5cf6', '#22c55e'];

export interface ConfettiOptions {
  /** Burst origin in viewport pixels; defaults to the top centre. */
  x?: number;
  y?: number;
  count?: number;
}

/**
 * A short, lightweight celebration (booking confirmed, review posted). Plain DOM
 * pieces animated by the `me-confetti` keyframes; skipped entirely with reduced
 * motion. Decorative only, so it is hidden from assistive technology.
 */
@Injectable({ providedIn: 'root' })
export class ConfettiService {
  private readonly doc = inject(DOCUMENT);
  private readonly settings = inject(SettingsService);

  burst(options: ConfettiOptions = {}): void {
    if (this.settings.reducedMotion() || typeof window === 'undefined') return;
    const count = Math.min(options.count ?? 70, 140);
    const x = options.x ?? window.innerWidth / 2;
    const y = options.y ?? window.innerHeight * 0.28;

    const layer = this.doc.createElement('div');
    layer.setAttribute('aria-hidden', 'true');
    Object.assign(layer.style, {
      position: 'fixed',
      inset: '0',
      pointerEvents: 'none',
      overflow: 'hidden',
      zIndex: '2147483000',
    });

    let longest = 0;
    for (let i = 0; i < count; i++) {
      const piece = this.doc.createElement('span');
      const angle = Math.random() * Math.PI * 2;
      const spread = 120 + Math.random() * 260;
      const dx = Math.cos(angle) * spread;
      const dy = Math.sin(angle) * spread * 0.6 + 260 + Math.random() * 280;
      const size = 6 + Math.random() * 7;
      const duration = 1100 + Math.random() * 900;
      const delay = Math.random() * 120;
      longest = Math.max(longest, duration + delay);
      const round = Math.random() < 0.3;
      Object.assign(piece.style, {
        position: 'absolute',
        left: `${x}px`,
        top: `${y}px`,
        width: `${size}px`,
        height: `${round ? size : size * 0.45}px`,
        borderRadius: round ? '50%' : '2px',
        background: COLORS[i % COLORS.length],
        animation: `me-confetti ${duration}ms cubic-bezier(0.2, 0.7, 0.4, 1) ${delay}ms both`,
      });
      piece.style.setProperty('--x', `${dx}px`);
      piece.style.setProperty('--y', `${dy}px`);
      piece.style.setProperty('--r', `${(Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 540)}deg`);
      layer.appendChild(piece);
    }

    this.doc.body.appendChild(layer);
    setTimeout(() => layer.remove(), longest + 200);
  }

  /** Burst from the centre of an element (e.g. the confirm button). */
  fromElement(el: Element | null | undefined, count?: number): void {
    if (!el) return this.burst({ count });
    const r = el.getBoundingClientRect();
    this.burst({ x: r.left + r.width / 2, y: r.top + r.height / 2, count });
  }
}
