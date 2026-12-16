import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService, registerDict } from '@core/i18n/i18n.service';
import { SettingsService } from '@core/settings.service';
import { Icon } from './icon';
import { Tooltip } from './tooltip';

registerDict({
  'toggle.theme.toDark': ['Switch to dark mode', 'डार्क मोड चालू करें'],
  'toggle.theme.toLight': ['Switch to light mode', 'लाइट मोड चालू करें'],
});

/** Header button that switches English ⇄ Hindi. Shows the language you'll switch to. */
@Component({
  selector: 'me-lang-toggle',
  imports: [Icon, Tooltip],
  template: `
    <button
      type="button"
      class="toggle"
      [attr.aria-label]="i18n.lang() === 'hi' ? 'Switch to English' : 'हिंदी में देखें (Switch to Hindi)'"
      [meTooltip]="i18n.lang() === 'hi' ? 'English' : 'हिंदी'"
      (click)="i18n.toggleLang()"
    >
      <me-icon name="languages" [size]="18" />
      <span class="label" [attr.lang]="i18n.lang() === 'hi' ? 'en' : 'hi'">{{ i18n.lang() === 'hi' ? 'EN' : 'हिं' }}</span>
    </button>
  `,
  styles: `
    .toggle {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      min-height: 2.5rem;
      padding: 0 0.7rem;
      border: 1px solid var(--border);
      border-radius: 999px;
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-weight: 700;
      font-size: 0.85rem;
      cursor: pointer;
      transition:
        background-color 0.2s,
        border-color 0.2s;
    }
    .toggle:hover {
      border-color: var(--primary);
      background: var(--primary-soft);
    }
    .label {
      min-width: 1.4em;
      text-align: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LangToggle {
  protected readonly i18n = inject(I18nService);
}

/** Header button that switches light ⇄ dark (with the circular reveal). */
@Component({
  selector: 'me-theme-toggle',
  imports: [Icon, Tooltip, TPipe],
  template: `
    <button
      type="button"
      class="icon-btn"
      [attr.aria-label]="(settings.theme() === 'dark' ? 'toggle.theme.toLight' : 'toggle.theme.toDark') | t"
      [meTooltip]="(settings.theme() === 'dark' ? 'toggle.theme.toLight' : 'toggle.theme.toDark') | t"
      (click)="settings.toggleTheme({ x: $event.clientX, y: $event.clientY })"
    >
      @if (settings.theme() === 'dark') {
        <me-icon name="sun" [size]="18" />
      } @else {
        <me-icon name="moon" [size]="18" />
      }
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ThemeToggle {
  protected readonly settings = inject(SettingsService);
}
