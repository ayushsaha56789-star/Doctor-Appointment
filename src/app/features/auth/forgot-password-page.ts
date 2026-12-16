import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComingSoon } from '@shared/ui/coming-soon';

/** Placeholder until Phase 4 replaces it with the real page. */
@Component({
  selector: 'me-forgot-password-page',
  imports: [ComingSoon],
  template: `<me-coming-soon [phase]="4" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPasswordPage {}
