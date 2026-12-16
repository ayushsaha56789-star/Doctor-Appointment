import { Injectable, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { I18nService } from './i18n/i18n.service';

const DEFAULT_TITLE = 'MediEase · Smart Healthcare & Doctor Appointments';

/**
 * Route titles may be i18n keys (or plain text). The tab title is
 * "<page> · MediEase" and follows language changes.
 */
@Injectable({ providedIn: 'root' })
export class MeTitleStrategy extends TitleStrategy {
  private readonly i18n = inject(I18nService);
  private readonly title = inject(Title);
  private readonly current = signal<string | undefined>(undefined);

  constructor() {
    super();
    effect(() => {
      const key = this.current();
      const text = key ? (this.i18n.has(key) ? this.i18n.t(key) : key) : '';
      this.title.setTitle(text ? `${text} · MediEase` : DEFAULT_TITLE);
    });
  }

  override updateTitle(snapshot: RouterStateSnapshot): void {
    this.current.set(this.buildTitle(snapshot));
  }
}
