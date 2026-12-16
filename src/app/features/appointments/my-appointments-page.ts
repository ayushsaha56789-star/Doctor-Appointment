import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComingSoon } from '@shared/ui/coming-soon';

/** Placeholder until Phase 7 replaces it with the real page. */
@Component({
  selector: 'me-my-appointments-page',
  imports: [ComingSoon],
  template: `<me-coming-soon [phase]="7" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyAppointmentsPage {}
