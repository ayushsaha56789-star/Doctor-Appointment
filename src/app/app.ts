import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AssistantLauncher } from '@features/ai-assistant';
import { TourHost } from '@features/onboarding';
import { ConfirmHost } from '@shared/ui/confirm-host';
import { RouteProgress } from '@shared/ui/route-progress';
import { ServerBanner } from '@shared/ui/server-banner';
import { ToastHost } from '@shared/ui/toast-host';

@Component({
  selector: 'me-root',
  imports: [RouterOutlet, RouteProgress, ServerBanner, AssistantLauncher, TourHost, ToastHost, ConfirmHost],
  template: `
    <me-route-progress />
    <router-outlet />
    <me-server-banner />
    <me-assistant-launcher />
    <me-tour-host />
    <me-toast-host />
    <me-confirm-host />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
