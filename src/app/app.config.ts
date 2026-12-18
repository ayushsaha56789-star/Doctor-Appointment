import { ApplicationConfig, inject, provideAppInitializer, provideBrowserGlobalErrorListeners } from '@angular/core';
import {
  provideRouter,
  TitleStrategy,
  withComponentInputBinding,
  withInMemoryScrolling,
  withViewTransitions,
} from '@angular/router';
import { PointerGlowService } from '@core/pointer-glow.service';
import { RippleService } from '@core/ripple.service';
import { SettingsService } from '@core/settings.service';
import { MeTitleStrategy } from '@core/title-strategy';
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
  ],
};
