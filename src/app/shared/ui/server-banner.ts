import { ChangeDetectionStrategy, Component, effect, inject, untracked } from '@angular/core';
import { BackendService } from '@core/api/backend.service';
import { ServerStatus } from '@core/api/server-status';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import { Icon } from './icon';

/**
 * With the server: a bar at the top of every page while the server can't be reached, with a
 * way to check again now (it is also checked on its own). A toast says when it is back.
 */
@Component({
  selector: 'me-server-banner',
  imports: [TPipe, Icon],
  template: `
    @if (backend.isApi() && status.down()) {
      <div class="alert danger server-banner" role="alert" animate.enter="anim-fade-in" animate.leave="anim-fade-out">
        <me-icon name="wifi-off" [size]="18" />
        <span>{{ 'common.serverDown' | t }}</span>
        <button type="button" class="btn btn-ghost btn-sm alert-action" [disabled]="status.checking()" (click)="status.check()">
          <me-icon name="refresh-cw" [size]="15" [class.spin]="status.checking()" />{{ (status.checking() ? 'common.serverChecking' : 'common.retry') | t }}
        </button>
      </div>
    }
  `,
  styles: `
    .server-banner {
      position: fixed;
      z-index: var(--z-toast);
      top: calc(0.6rem + env(safe-area-inset-top, 0px));
      left: 50%;
      transform: translateX(-50%);
      width: max-content;
      max-width: min(40rem, calc(100vw - 1.5rem));
      align-items: center;
      background: linear-gradient(var(--a-bg), var(--a-bg)), var(--surface-raised);
      box-shadow: var(--shadow-lg);
    }
    .server-banner > me-icon:first-child {
      margin-top: 0;
    }
    .spin {
      animation: server-banner-spin 0.9s linear infinite;
    }
    @keyframes server-banner-spin {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .spin {
        animation: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServerBanner {
  protected readonly backend = inject(BackendService);
  protected readonly status = inject(ServerStatus);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  constructor() {
    effect(() => {
      if (this.status.back()) untracked(() => this.toast.success(this.i18n.t('common.serverBack')));
    });
  }
}
