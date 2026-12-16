import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { Role } from '@models';
import { AuthService } from '@services/auth.service';
import { Icon } from '@shared/ui/icon';
import { errorLinksFor } from './error-links';
import './errors.i18n';

const AREAS: readonly Role[] = ['patient', 'doctor', 'admin'];

@Component({
  selector: 'me-access-denied-page',
  imports: [RouterLink, Icon, TPipe],
  template: `
    <div class="container">
      <section class="err stagger" aria-labelledby="ad-title">
        <div class="err-art ad-art" role="img" [attr.aria-label]="'err.ad.art' | t">
          <svg viewBox="0 0 260 200" aria-hidden="true" focusable="false">
            <defs>
              <linearGradient id="ad-shield" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" class="stop-a" />
                <stop offset="1" class="stop-b" />
              </linearGradient>
            </defs>
            <circle class="backdrop" cx="130" cy="100" r="86" />
            <circle class="ring decor" cx="130" cy="100" r="62" />
            <g class="decor">
              <g class="float-a"><circle class="dot" cx="34" cy="48" r="7" /></g>
              <g class="float-b"><path class="spark" d="M222 34l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" /></g>
              <g class="float-c"><circle class="dot soft" cx="224" cy="160" r="10" /></g>
            </g>
            <g class="bob">
              <path
                class="shield"
                transform="translate(52 22) scale(6.5)"
                d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"
              />
              <g class="lock">
                <path class="shackle" d="M116 98V88a14 14 0 0 1 28 0v10" />
                <rect class="body" x="106" y="96" width="48" height="38" rx="8" />
                <circle class="hole" cx="130" cy="112" r="5" />
                <path class="hole" d="M127.5 114h5l1.5 10h-8z" />
              </g>
            </g>
          </svg>
        </div>

        <p class="eyebrow err-eyebrow">{{ 'err.ad.eyebrow' | t }}</p>
        <h1 id="ad-title" class="err-title">{{ (auth.isLoggedIn() ? 'err.ad.title' : 'err.ad.titleGuest') | t }}</h1>
        <p class="err-lead">{{ (auth.isLoggedIn() ? 'err.ad.body' : 'err.ad.bodyGuest') | t }}</p>

        @if (target() || auth.user()) {
          <dl class="err-facts">
            @if (target(); as t) {
              <div>
                <dt>{{ 'err.ad.from' | t }}</dt>
                <dd><code>{{ t }}</code></dd>
              </div>
            }
            @if (area(); as a) {
              <div>
                <dt>{{ 'err.ad.for' | t }}</dt>
                <dd>{{ 'err.ad.forValue' | t: { area: 'role.' + a | t } }}</dd>
              </div>
            }
            @if (auth.user(); as u) {
              <div>
                <dt>{{ 'err.ad.signedIn' | t }}</dt>
                <dd>{{ 'err.ad.signedInValue' | t: { name: u.name, role: 'role.' + u.role | t } }}</dd>
              </div>
            }
          </dl>
        }

        <div class="err-actions">
          @if (auth.user(); as u) {
            <a class="btn btn-primary btn-lg" [routerLink]="auth.homeFor(u.role)">
              <me-icon name="layout-dashboard" [size]="18" />{{ 'err.dashboard' | t }}
            </a>
            <button type="button" class="btn btn-outline btn-lg" (click)="switchAccount()">
              <me-icon name="log-out" [size]="18" />{{ 'err.ad.switch' | t }}
            </button>
            <button type="button" class="btn btn-ghost btn-lg" (click)="back()">
              <me-icon name="arrow-left" [size]="18" />{{ 'err.back' | t }}
            </button>
          } @else {
            <a class="btn btn-primary btn-lg" routerLink="/login" [queryParams]="{ returnUrl: target() }">
              <me-icon name="log-in" [size]="18" />{{ 'err.ad.login' | t }}
            </a>
            <a class="btn btn-ghost btn-lg" routerLink="/">
              <me-icon name="home" [size]="18" />{{ 'err.home' | t }}
            </a>
          }
        </div>

        @if (area(); as a) {
          @if (a !== auth.role()) {
            <p class="err-tip"><me-icon name="lightbulb" [size]="16" />{{ 'err.ad.demoTip' | t: { area: 'role.' + a | t } }}</p>
          }
        }

        <nav class="err-links" aria-labelledby="ad-links">
          <h2 id="ad-links" class="err-links-title">{{ 'err.helpful' | t }}</h2>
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
      fill: var(--warning-soft);
    }
    .ring {
      fill: none;
      stroke: var(--warning-solid);
      stroke-width: 2;
      opacity: 0;
      transform-box: fill-box;
      transform-origin: center;
      animation: ad-ring 2.8s var(--ease-out) infinite;
    }
    .stop-a {
      stop-color: var(--teal-500);
    }
    .stop-b {
      stop-color: var(--navy-700);
    }
    .shield {
      fill: url(#ad-shield);
    }
    .bob {
      animation: me-float 6s var(--ease-in-out) infinite;
    }
    .lock {
      transform-box: fill-box;
      transform-origin: 50% 0;
      animation: ad-jiggle 4s var(--ease-in-out) 1s infinite;
    }
    .shackle {
      fill: none;
      stroke: #fff;
      stroke-width: 7;
      stroke-linecap: round;
    }
    .body {
      fill: #fff;
    }
    .hole {
      fill: var(--navy-700);
    }
    .dot {
      fill: var(--primary);
      opacity: 0.35;
      &.soft {
        fill: var(--warning-solid);
        opacity: 0.25;
      }
    }
    .spark {
      fill: var(--warning-solid);
      opacity: 0.7;
    }
    .float-a {
      animation: me-float 5s var(--ease-in-out) infinite;
    }
    .float-b {
      animation: me-float 6s var(--ease-in-out) 0.7s infinite;
    }
    .float-c {
      animation: me-float-slow 9s var(--ease-in-out) infinite;
    }
    @keyframes ad-ring {
      0% {
        opacity: 0.55;
        transform: scale(0.92);
      }
      80%,
      100% {
        opacity: 0;
        transform: scale(1.35);
      }
    }
    @keyframes ad-jiggle {
      0%,
      70%,
      100% {
        transform: rotate(0);
      }
      74% {
        transform: rotate(-7deg);
      }
      80% {
        transform: rotate(6deg);
      }
      86% {
        transform: rotate(-3deg);
      }
      92% {
        transform: rotate(1deg);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccessDeniedPage {
  /** Query param set by roleGuard: the page that was refused. */
  readonly from = input<string | undefined>();

  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  /** Only in-app paths are shown or reused. */
  protected readonly target = computed(() => {
    const f = this.from();
    return f && f.startsWith('/') && !f.startsWith('//') && !f.includes('\\') ? f : null;
  });

  /** The role area the refused page belongs to, if any. */
  protected readonly area = computed<Role | null>(() => {
    const seg = this.target()?.split(/[/?#]/)[1] as Role | undefined;
    return seg && AREAS.includes(seg) ? seg : null;
  });

  protected readonly links = computed(() => errorLinksFor(this.auth.role()));

  protected switchAccount(): void {
    const returnUrl = this.target();
    this.auth.logout(false);
    this.toast.info(this.i18n.t('err.ad.signedOut'), this.i18n.t('err.ad.signedOutHint'));
    void this.router.navigate(['/login'], { queryParams: returnUrl ? { returnUrl } : {} });
  }

  protected back(): void {
    if (this.router.lastSuccessfulNavigation()?.previousNavigation) history.back();
    else void this.router.navigateByUrl(this.auth.homeFor(this.auth.role()));
  }
}
