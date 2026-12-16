import { DOCUMENT, Injectable, inject } from '@angular/core';
import { SettingsService } from './settings.service';

const RIPPLE_TARGETS = '.btn, .chip, .icon-btn, [data-ripple]';

/**
 * One document-level listener adds a ripple to buttons, chips and [data-ripple]
 * elements. Waves live in a `.ripple-clip` layer, so the host itself never needs
 * overflow: hidden (badges on icon buttons stay visible).
 */
@Injectable({ providedIn: 'root' })
export class RippleService {
  private readonly doc = inject(DOCUMENT);
  private readonly settings = inject(SettingsService);
  private started = false;

  init(): void {
    if (this.started) return;
    this.started = true;
    this.doc.addEventListener('pointerdown', (e) => this.spawn(e), { passive: true });
  }

  private spawn(e: PointerEvent): void {
    if (e.button !== 0 || this.settings.reducedMotion()) return;
    const host = (e.target as Element | null)?.closest<HTMLElement>(RIPPLE_TARGETS);
    if (!host || host.matches(':disabled, [aria-disabled="true"], [data-no-ripple]')) return;

    let clip = host.querySelector<HTMLElement>(':scope > .ripple-clip');
    if (!clip) {
      clip = this.doc.createElement('span');
      clip.className = 'ripple-clip';
      clip.setAttribute('aria-hidden', 'true');
      host.appendChild(clip);
    }
    const rect = host.getBoundingClientRect();
    const size = Math.max(rect.width, rect.height) * 1.15;
    const wave = this.doc.createElement('span');
    wave.className = 'ripple-wave';
    wave.style.width = wave.style.height = `${size}px`;
    wave.style.left = `${e.clientX - rect.left - size / 2}px`;
    wave.style.top = `${e.clientY - rect.top - size / 2}px`;
    clip.appendChild(wave);

    const layer = clip;
    const remove = () => {
      wave.remove();
      if (!layer.childElementCount) layer.remove();
    };
    wave.addEventListener('animationend', remove, { once: true });
    setTimeout(remove, 900);
  }
}
