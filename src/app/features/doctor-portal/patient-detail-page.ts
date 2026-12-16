import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComingSoon } from '@shared/ui/coming-soon';

/** Placeholder until Phase 8 replaces it with the real page. */
@Component({
  selector: 'me-doctor-patient-detail-page',
  imports: [ComingSoon],
  template: `<me-coming-soon [phase]="8" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorPatientDetailPage {}
