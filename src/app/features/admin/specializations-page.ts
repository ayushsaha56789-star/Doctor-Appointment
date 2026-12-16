import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComingSoon } from '@shared/ui/coming-soon';

/** Placeholder until Phase 9 replaces it with the real page. */
@Component({
  selector: 'me-admin-specializations-page',
  imports: [ComingSoon],
  template: `<me-coming-soon [phase]="9" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminSpecializationsPage {}
