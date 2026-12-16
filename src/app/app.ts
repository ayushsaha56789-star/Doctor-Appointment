import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ConfirmHost } from '@shared/ui/confirm-host';
import { ToastHost } from '@shared/ui/toast-host';

@Component({
  selector: 'me-root',
  imports: [RouterOutlet, ToastHost, ConfirmHost],
  template: `
    <router-outlet />
    <me-toast-host />
    <me-confirm-host />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
