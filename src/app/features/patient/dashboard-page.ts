import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComingSoon } from '@shared/ui/coming-soon';

/** Placeholder until Phase 5 replaces it with the real page. */
@Component({
  selector: 'me-patient-dashboard-page',
  imports: [ComingSoon],
  template: `<me-coming-soon [phase]="5" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PatientDashboardPage {}
