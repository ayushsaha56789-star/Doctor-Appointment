import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComingSoon } from '@shared/ui/coming-soon';

/** Placeholder until Phase 11 replaces it with the real page. */
@Component({
  selector: 'me-notifications-page',
  imports: [ComingSoon],
  template: `<me-coming-soon [phase]="11" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationsPage {}
