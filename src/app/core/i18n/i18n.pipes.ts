import { Pipe, PipeTransform, inject } from '@angular/core';
import type { L10n } from '@models';
import { I18nParams, I18nService } from './i18n.service';

/**
 * {{ 'common.save' | t }} · {{ 'pagination.showing' | t: { from: 1, to: 10, total: 42 } }}
 * Impure so the text follows the language signal; the lookup itself is a Map read.
 */
@Pipe({ name: 't', pure: false })
export class TPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(key: string, params?: I18nParams): string {
    return this.i18n.t(key, params);
  }
}

/** {{ specialization.name | l10n }} picks the current language from `{ en, hi }` data. */
@Pipe({ name: 'l10n', pure: false })
export class L10nPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);
  transform(value: L10n | string | null | undefined): string {
    return this.i18n.l(value);
  }
}
