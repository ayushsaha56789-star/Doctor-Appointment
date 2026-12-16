import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComingSoon } from '@shared/ui/coming-soon';

/** Placeholder until Phase 3 replaces it with the real page. */
@Component({
  selector: 'me-home-page',
  imports: [ComingSoon],
  template: `<me-coming-soon [phase]="3" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {}
