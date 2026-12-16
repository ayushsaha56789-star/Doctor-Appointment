import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { TPipe } from '@core/i18n/i18n.pipes';
import { AuthService } from '@services/auth.service';
import { Icon } from '@shared/ui/icon';
import { filter, map } from 'rxjs';
import './errors.i18n';
import { ErrorLink, errorLinksFor } from './error-links';

@Component({
  selector: 'me-not-found-page',
  imports: [RouterLink, Icon, TPipe],
  template: `
    <div class="container">
      <section class="err stagger" aria-labelledby="nf-title">
        <div class="err-art" role="img" [attr.aria-label]="'err.nf.art' | t">
          <svg viewBox="0 0 400 190" aria-hidden="true" focusable="false">
            <defs>
              <linearGradient id="nf-heart" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" class="stop-a" />
                <stop offset="1" class="stop-b" />
              </linearGradient>
            </defs>
            <circle class="backdrop" cx="200" cy="92" r="84" />
            <g class="decor">
              <g class="float-a"><path class="cross" d="M58 26h8v-8h8v8h8v8h-8v8h-8v-8h-8z" /></g>
              <g class="float-b"><rect class="pill" x="318" y="22" width="44" height="18" rx="9" transform="rotate(-28 340 31)" /></g>
              <g class="float-c"><circle class="dot" cx="346" cy="150" r="6" /><circle class="dot soft" cx="44" cy="150" r="9" /></g>
            </g>
            <text class="digit" x="92" y="140" text-anchor="middle">4</text>
            <text class="digit" x="308" y="140" text-anchor="middle">4</text>
            <circle class="ring decor" cx="200" cy="90" r="44" />
            <g class="beat">
              <path
                class="heart"
                transform="translate(150 36) scale(4.2)"
                d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"
              />
              <path class="ecg" d="M162 88H180L187 72L196 106L204 78L210 88H238" />
            </g>
            <path class="baseline" d="M20 178H380" />
          </svg>
        </div>

        <p class="eyebrow err-eyebrow">{{ 'err.nf.eyebrow' | t }}</p>
        <h1 id="nf-title" class="err-title">{{ 'err.nf.title' | t }}</h1>
        <p class="err-lead">{{ 'err.nf.body' | t }}</p>

        <dl class="err-facts">
          <div>
            <dt>{{ 'err.nf.path' | t }}</dt>
            <dd><code>{{ path() }}</code></dd>
          </div>
        </dl>

        <div class="err-actions">
          <a class="btn btn-primary btn-lg" [routerLink]="homeLink()">
            <me-icon [name]="auth.isLoggedIn() ? 'layout-dashboard' : 'home'" [size]="18" />
            {{ (auth.isLoggedIn() ? 'err.dashboard' : 'err.home') | t }}
          </a>
          <button type="button" class="btn btn-ghost btn-lg" (click)="back()">
            <me-icon name="arrow-left" [size]="18" />{{ 'err.back' | t }}
          </button>
        </div>

        <nav class="err-links" aria-labelledby="nf-links">
          <h2 id="nf-links" class="err-links-title">{{ 'err.helpful' | t }}</h2>
          <ul class="list-plain">
            @for (l of links(); track l.link) {
              <li>
                <a class="link-card" [routerLink]="l.link">
                  <span class="icon-tile sm" [class]="l.tone"><me-icon [name]="l.icon" [size]="18" /></span>
                  <span class="lc-text">
                    <strong>{{ l.label | t }}</strong>
                    <small>{{ l.hint | t }}</small>
                  </span>
                  <me-icon class="lc-go" name="arrow-right" [size]="16" />
                </a>
              </li>
            }
          </ul>
        </nav>
      </section>
    </div>
  `,
  styleUrls: ['./error-page.scss'],
  styles: `
    .backdrop {
      fill: var(--primary-soft);
    }
    .stop-a {
      stop-color: #ff7a93;
    }
    .stop-b {
      stop-color: var(--danger);
    }
    .digit {
      fill: var(--primary);
      font-family: var(--font-display);
      font-size: 150px;
      font-weight: 800;
      letter-spacing: -0.04em;
    }
    .heart {
      fill: url(#nf-heart);
      stroke: var(--surface);
      stroke-width: 0.5;
    }
    .ecg {
      fill: none;
      stroke: #fff;
      stroke-width: 4.5;
      stroke-linecap: round;
      stroke-linejoin: round;
      stroke-dasharray: 140;
      --len: 140;
      animation: me-ecg 2.6s linear infinite;
    }
    .beat {
      transform-box: fill-box;
      transform-origin: center;
      animation: me-heartbeat 1.6s var(--ease-in-out) infinite;
    }
    .ring {
      fill: none;
      stroke: var(--danger);
      stroke-width: 2;
      opacity: 0;
      transform-box: fill-box;
      transform-origin: center;
      animation: nf-ring 2.4s var(--ease-out) infinite;
    }
    .baseline {
      stroke: var(--border-strong);
      stroke-width: 2;
      stroke-linecap: round;
      stroke-dasharray: 2 9;
    }
    .cross {
      fill: var(--primary);
      opacity: 0.45;
    }
    .pill {
      fill: var(--accent-soft, var(--primary-soft-2));
      stroke: var(--accent, var(--primary));
      stroke-width: 2;
    }
    .dot {
      fill: var(--primary);
      opacity: 0.35;
      &.soft {
        opacity: 0.18;
      }
    }
    .float-a {
      animation: me-float 5s var(--ease-in-out) infinite;
    }
    .float-b {
      animation: me-float 6s var(--ease-in-out) 0.8s infinite;
    }
    .float-c {
      animation: me-float-slow 9s var(--ease-in-out) infinite;
    }
    @keyframes nf-ring {
      0% {
        opacity: 0.5;
        transform: scale(0.9);
      }
      80%,
      100% {
        opacity: 0;
        transform: scale(1.45);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotFoundPage {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /** The address that did not match (updates if the user tries another bad link). */
  protected readonly path = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly homeLink = computed(() => (this.auth.isLoggedIn() ? this.auth.homeFor(this.auth.role()) : '/'));
  protected readonly links = computed<ErrorLink[]>(() => errorLinksFor(this.auth.role()));

  protected back(): void {
    if (this.router.lastSuccessfulNavigation()?.previousNavigation) history.back();
    else void this.router.navigateByUrl(this.homeLink());
  }
}
