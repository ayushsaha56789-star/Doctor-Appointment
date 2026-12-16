import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComingSoon } from '@shared/ui/coming-soon';

/** Placeholder until Phase 13 replaces it with the real page. */
@Component({
  selector: 'me-settings-page',
  imports: [ComingSoon],
  template: `<me-coming-soon [phase]="13" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPage {}
