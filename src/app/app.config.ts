import { ApplicationConfig, Injector, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  provideRouter,
  TitleStrategy,
  withComponentInputBinding,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { waitForServer } from '@core/api/server-wait';
import { I18nService } from '@core/i18n/i18n.service';
import { PointerGlowService } from '@core/pointer-glow.service';
import { RippleService } from '@core/ripple.service';
import { SettingsService } from '@core/settings.service';
import { MeTitleStrategy } from '@core/title-strategy';
import { AuthService } from '@services/auth.service';
import { DbService } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { routes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withViewTransitions({ skipInitialTransition: true }),
      withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' }),
    ),
    { provide: TitleStrategy, useClass: MeTitleStrategy },
    // Apply saved theme, language, text size and motion settings before first paint.
    provideAppInitializer(() => {
      inject(SettingsService);
      inject(RippleService).init();
      inject(PointerGlowService).init();
    }),
    // Where the data comes from: the server when it answers, else the browser-only demo.
    // A server that was chosen but can't be reached is waited for (`waitForServer`).
    // With the server, the sign-in kept in the cookie is resumed before the first guard runs.
    provideAppInitializer(async () => {
      const backend = inject(BackendService);
      const injector = inject(Injector);
      let found = await backend.detect();
      if (found === 'unreachable') found = await waitForServer(backend, injector.get(I18nService));
      if (found !== 'api') return;
      // Created only now, so the data store starts as the server's cache and never
      // loads or writes the browser-only demo data.
      const db = injector.get(DbService);
      db.useCache();
      // What every page lists: pages show their skeletons until it has loaded.
      const catalogue = injector.get(DoctorService).loadCatalogue();
      db.holdReady(catalogue.catch((err: unknown) => console.warn('[MediEase] Could not load the doctors', err)));
      await injector.get(AuthService).resume();
    }),
  ],
};
