import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AssistantLauncher } from '@features/ai-assistant';
import { ConfirmHost } from '@shared/ui/confirm-host';
import { ToastHost } from '@shared/ui/toast-host';

@Component({
  selector: 'me-root',
  imports: [RouterOutlet, AssistantLauncher, ToastHost, ConfirmHost],
  template: `
    <router-outlet />
    <me-assistant-launcher />
    <me-toast-host />
    <me-confirm-host />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
