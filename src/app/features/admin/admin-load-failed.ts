import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { EmptyState } from '@shared/ui/empty-state';
import './admin.i18n';

/** With the server: a list's first read failed. Offers to read it again. */
@Component({
  selector: 'me-admin-load-failed',
  imports: [TPipe, EmptyState],
  template: `
    <div class="card" role="alert">
      <me-empty-state icon="triangle-alert" tone="amber" [title]="'adm.loadFailed' | t" [message]="'adm.loadFailedMsg' | t">
        <button type="button" class="btn btn-secondary" (click)="retry.emit()">{{ 'common.retry' | t }}</button>
      </me-empty-state>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminLoadFailed {
  readonly retry = output();
}
