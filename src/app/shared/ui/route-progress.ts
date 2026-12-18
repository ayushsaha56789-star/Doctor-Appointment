import { ChangeDetectionStrategy, Component, ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router } from '@angular/router';
import { SettingsService } from '@core/settings.service';

const pathOf = (url: string) => url.split(/[?#]/)[0];

/**
 * A thin bar that sweeps across the top of the window while a page opens
 * (styles: .route-progress in _refresh.scss). Changes to the query string only,
 * such as search filters, do not show it. Off with reduced motion.
 */
@Component({
  selector: 'me-route-progress',
  template: '',
  host: { class: 'route-progress', 'aria-hidden': 'true' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RouteProgress {
  constructor() {
    const el = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const router = inject(Router);
    const settings = inject(SettingsService);
    let active = false;

    router.events.pipe(takeUntilDestroyed()).subscribe((e) => {
      if (e instanceof NavigationStart) {
        if (settings.reducedMotion() || pathOf(e.url) === pathOf(router.url)) return;
        active = true;
        el.classList.remove('loading', 'done');
        void el.offsetWidth; // restart from zero width
        el.classList.add('loading');
      } else if (active && (e instanceof NavigationEnd || e instanceof NavigationCancel || e instanceof NavigationError)) {
        active = false;
        el.classList.replace('loading', 'done');
      }
    });
  }
}
