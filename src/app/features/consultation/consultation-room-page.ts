import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComingSoon } from '@shared/ui/coming-soon';

/** Placeholder until Phase 12 replaces it with the real page. */
@Component({
  selector: 'me-consultation-room-page',
  imports: [ComingSoon],
  template: `<me-coming-soon [phase]="12" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsultationRoomPage {}
