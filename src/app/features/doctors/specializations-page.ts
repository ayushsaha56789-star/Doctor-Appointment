import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComingSoon } from '@shared/ui/coming-soon';

/** Placeholder until Phase 6 replaces it with the real page. */
@Component({
  selector: 'me-specializations-page',
  imports: [ComingSoon],
  template: `<me-coming-soon [phase]="6" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpecializationsPage {}
