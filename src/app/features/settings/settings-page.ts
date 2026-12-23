import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { ConfirmService } from '@core/confirm.service';
import { I18nService } from '@core/i18n/i18n.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { AppSettings, MotionPref, SettingsService, TextSize, ThemePref } from '@core/settings.service';
import { ToastService } from '@core/toast.service';
import type { Lang } from '@models';
import { AuthService } from '@services/auth.service';
import { DbService } from '@services/db.service';
import { DateTimePipe } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { SegmentOption, Segmented } from '@shared/ui/segmented';
import './settings.i18n';

const TEXT_KEY: Record<TextSize, string> = { normal: 'pref.textNormal', large: 'pref.textLarge', xlarge: 'pref.textXLarge' };
const MOTION_KEY: Record<MotionPref, string> = { system: 'pref.motionSystem', reduced: 'pref.motionReduced', full: 'pref.motionFull' };
const THEME_KEY: Record<ThemePref, string> = { light: 'pref.light', dark: 'pref.dark', system: 'pref.system' };

/** Display & accessibility preferences, demo-data reset and the accessibility statement. */
@Component({
  selector: 'me-settings-page',
  imports: [RouterLink, TPipe, DateTimePipe, Icon, PageHeader, Segmented],
  templateUrl: './settings-page.html',
  styleUrl: './settings-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage {
  private readonly prefs = inject(SettingsService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  protected readonly i18n = inject(I18nService);

  protected readonly s = this.prefs.settings;
  protected readonly reducedMotion = this.prefs.reducedMotion;
  protected readonly seededAt = this.db.seededAt;
  private readonly backend = inject(BackendService);
  /** With the server, the data is the server's: it is not kept in, or reset from, this browser. */
  protected readonly onServer = this.backend.isApi;
  protected readonly serverDemo = computed(() => this.backend.config()?.demo ?? null);
  protected readonly helpLink = computed(() => {
    const role = this.auth.role();
    return role ? `/${role}/help` : '/help';
  });
  protected readonly isDefault = computed(() => {
    const s = this.s();
    return s.theme === 'system' && s.textSize === 'normal' && !s.highContrast && s.motion === 'system' && !s.simpleMode;
  });

  protected readonly themeOptions = computed<SegmentOption[]>(() => [
    { value: 'light', label: this.i18n.t('pref.light'), icon: 'sun' },
    { value: 'dark', label: this.i18n.t('pref.dark'), icon: 'moon' },
    { value: 'system', label: this.i18n.t('pref.system'), icon: 'monitor' },
  ]);
  protected readonly langOptions: SegmentOption[] = [
    { value: 'en', label: 'English' },
    { value: 'hi', label: 'हिंदी' },
  ];
  protected readonly textOptions = computed<SegmentOption[]>(() =>
    (['normal', 'large', 'xlarge'] as TextSize[]).map((v) => ({ value: v, label: this.i18n.t(TEXT_KEY[v]) })),
  );
  protected readonly motionOptions = computed<SegmentOption[]>(() =>
    (['system', 'reduced', 'full'] as MotionPref[]).map((v) => ({ value: v, label: this.i18n.t(MOTION_KEY[v]) })),
  );

  /** One-line summary for the preview card, e.g. "Dark · Large · High contrast". */
  protected readonly summary = computed(() => {
    const s = this.s();
    const bits = [this.i18n.t(THEME_KEY[s.theme]), s.lang === 'hi' ? 'हिंदी' : 'English', this.i18n.t(TEXT_KEY[s.textSize])];
    if (s.highContrast) bits.push(this.i18n.t('pref.highContrast'));
    if (this.reducedMotion()) bits.push(this.i18n.t('settings.reducedMotion'));
    if (s.simpleMode) bits.push(this.i18n.t('pref.simpleMode'));
    return bits.join(' · ');
  });

  protected setTheme(v: string | null): void {
    if (v === 'light' || v === 'dark' || v === 'system') this.prefs.update({ theme: v });
  }

  protected setLang(v: string | null): void {
    if (v === 'en' || v === 'hi') this.prefs.setLang(v as Lang);
  }

  protected setText(v: string | null): void {
    if (v === 'normal' || v === 'large' || v === 'xlarge') this.prefs.update({ textSize: v });
  }

  protected setMotion(v: string | null): void {
    if (v === 'system' || v === 'reduced' || v === 'full') this.prefs.update({ motion: v });
  }

  protected setFlag(key: 'highContrast' | 'simpleMode', e: Event): void {
    this.prefs.update({ [key]: (e.target as HTMLInputElement).checked });
  }

  /** Back to defaults, keeping the language; offers Undo. */
  protected resetSettings(): void {
    const before: AppSettings = { ...this.s() };
    this.prefs.reset();
    this.prefs.setLang(before.lang);
    this.toast.success(this.i18n.t('settings.resetDone'), undefined, {
      label: this.i18n.t('common.undo'),
      run: () => this.prefs.settings.set(before),
    });
  }

  protected async resetData(): Promise<void> {
    const ok = await this.confirm.confirm({
      title: this.i18n.t('settings.data.confirmTitle'),
      message: this.i18n.t('settings.data.confirmMsg'),
      confirmText: this.i18n.t('settings.data.confirm'),
      cancelText: this.i18n.t('common.cancel'),
      tone: 'danger',
      icon: 'database',
    });
    if (!ok) return;
    const hadSession = this.auth.session() !== null;
    this.db.reset();
    // An account created after seeding no longer exists: end that session cleanly.
    if (hadSession && !this.auth.user()) {
      this.auth.logout();
      this.toast.warning(this.i18n.t('settings.data.done'), this.i18n.t('settings.data.signedOut'));
      return;
    }
    this.toast.success(this.i18n.t('settings.data.done'), this.i18n.t('settings.data.doneMsg'));
  }
}
