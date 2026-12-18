import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { TPipe } from '@core/i18n/i18n.pipes';
import '@features/auth/auth.i18n';
import '@layouts/shell/shell.i18n';
import type { PortraitSeed } from '@models';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { LangToggle, ThemeToggle } from '@shared/ui/header-toggles';
import { Icon } from '@shared/ui/icon';
import { Logo } from '@shared/ui/logo';
import { Tilt } from '@shared/directives/tilt';

const BENEFITS = [
  { icon: 'badge-check', title: 'auth.brand.b1', hint: 'auth.brand.b1Hint' },
  { icon: 'calendar-check', title: 'auth.brand.b2', hint: 'auth.brand.b2Hint' },
  { icon: 'video', title: 'auth.brand.b3', hint: 'auth.brand.b3Hint' },
  { icon: 'folder', title: 'auth.brand.b4', hint: 'auth.brand.b4Hint' },
];

const ART_DOCTOR: PortraitSeed = { skin: 3, hair: 'bun', hairColor: 'black', facialHair: 'none', glasses: true, bindi: true, bg: 'teal' };

/** Split-screen frame for log in, sign up and password reset. */
@Component({
  selector: 'me-auth-layout',
  imports: [RouterOutlet, RouterLink, TPipe, Icon, Logo, DoctorPortrait, LangToggle, ThemeToggle, Tilt],
  template: `
    <a class="skip-link" href="#auth-main" (click)="focusMain(main)">{{ 'shell.skip' | t }}</a>
    <div class="auth">
      <section class="brand" [attr.aria-label]="'auth.brand.title' | t">
        <div class="brand-glow decor" aria-hidden="true"></div>
        <div class="brand-inner">
          <a class="brand-logo" routerLink="/" [attr.aria-label]="'shell.homeLink' | t"><me-logo [size]="40" inverse /></a>

          <div class="brand-copy">
            <p class="eyebrow brand-eyebrow"><me-icon name="sparkles" [size]="15" />{{ 'auth.brand.eyebrow' | t }}</p>
            <h2 class="brand-title">{{ 'auth.brand.title' | t }}</h2>
            <p class="brand-lead">{{ 'auth.brand.lead' | t }}</p>
          </div>

          <div class="art decor" aria-hidden="true" meTilt="8" tiltArea=".brand">
            <svg class="art-ecg" viewBox="0 0 400 60" preserveAspectRatio="none">
              <path d="M0 30 H120 L135 30 L145 8 L158 52 L170 18 L180 30 H260 L272 30 L280 20 L290 40 L298 30 H400" />
            </svg>
            <div class="art-card main-card anim-float-slow">
              <me-doctor-portrait [seed]="doctorSeed" gender="female" [size]="56" />
              <div class="ac-text">
                <span class="ac-title"><me-icon name="circle-check" [size]="16" />{{ 'auth.brand.cardConfirmed' | t }}</span>
                <span class="ac-sub">{{ 'auth.brand.cardWhen' | t }}</span>
              </div>
            </div>
            <div class="art-card pill-card anim-float">
              <span class="ac-icon purple"><me-icon name="pill" [size]="18" /></span>
              <div class="ac-text">
                <span class="ac-title">{{ 'auth.brand.cardReminder' | t }}</span>
                <span class="ac-sub">{{ 'auth.brand.cardDose' | t }}</span>
              </div>
            </div>
            <div class="art-chip anim-float-slow">
              <me-icon name="star" [size]="15" />{{ 'auth.brand.cardRating' | t }}
            </div>
            <span class="art-heart anim-heartbeat"><me-icon name="heart-pulse" [size]="26" /></span>
          </div>

          <ul class="benefits list-plain">
            @for (b of benefits; track b.title) {
              <li>
                <span class="b-icon"><me-icon [name]="b.icon" [size]="18" /></span>
                <span class="b-text">
                  <strong>{{ b.title | t }}</strong>
                  <span>{{ b.hint | t }}</span>
                </span>
              </li>
            }
          </ul>

          <p class="brand-demo">
            <me-icon name="info" [size]="16" />
            <span><strong>{{ 'auth.brand.demoTitle' | t }}.</strong> {{ 'auth.brand.demoBody' | t }}</span>
          </p>
        </div>
      </section>

      <div class="panel">
        <header class="panel-top">
          <a class="back-link" routerLink="/">
            <me-icon name="arrow-left" [size]="18" /><span class="back-text">{{ 'auth.backHome' | t }}</span>
          </a>
          <a class="panel-logo" routerLink="/" [attr.aria-label]="'shell.homeLink' | t"><me-logo [size]="30" /></a>
          <span class="spacer"></span>
          <me-lang-toggle />
          <me-theme-toggle />
        </header>

        <main #main id="auth-main" class="panel-main" tabindex="-1">
          <div class="form-card">
            <router-outlet />
          </div>
          <p class="mobile-demo"><span class="sim-tag">{{ 'common.demo' | t }}</span>{{ 'auth.mobileDemo' | t }}</p>
        </main>

        <footer class="panel-foot">{{ 'auth.footer' | t: { year: year } }}</footer>
      </div>
    </div>
  `,
  styles: `
    @use 'mixins' as *;

    :host {
      display: block;
    }
    .auth {
      min-height: 100dvh;
      display: grid;
      grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
    }

    // ── Brand panel ──
    .brand {
      position: sticky;
      top: 0;
      height: 100dvh;
      overflow: hidden;
      color: #fff;
      background:
        radial-gradient(700px 420px at 0% 0%, rgba(52, 191, 178, 0.35), transparent 60%),
        radial-gradient(600px 500px at 100% 100%, rgba(43, 165, 108, 0.25), transparent 60%),
        linear-gradient(155deg, #0b7d76 0%, #0c514d 42%, #0b1f3a 100%);
    }
    .brand-glow {
      position: absolute;
      inset: auto -20% -30% auto;
      width: 70%;
      aspect-ratio: 1;
      border-radius: 50%;
      background: radial-gradient(circle, rgba(255, 255, 255, 0.12), transparent 65%);
      pointer-events: none;
    }
    .brand-inner {
      position: relative;
      height: 100%;
      display: flex;
      flex-direction: column;
      gap: 1.6rem;
      padding: 2.25rem clamp(2rem, 4vw, 3.5rem) 2rem;
      overflow-y: auto;
      scrollbar-width: none;
    }
    .brand-logo {
      align-self: flex-start;
      border-radius: var(--radius-sm);
      &:focus-visible {
        outline: 2px solid #fff;
        outline-offset: 4px;
      }
    }
    .brand-copy {
      max-width: 30rem;
    }
    .brand-eyebrow {
      color: #a7eae1;
      margin: 0 0 0.75rem;
    }
    .brand-title {
      margin: 0 0 0.75rem;
      font-family: var(--font-display);
      font-size: clamp(1.9rem, 1.2rem + 1.8vw, 2.75rem);
      font-weight: 800;
      line-height: 1.12;
      letter-spacing: -0.025em;
      color: #fff;
    }
    .brand-lead {
      margin: 0;
      color: rgba(255, 255, 255, 0.82);
      font-size: 1.02rem;
      line-height: 1.65;
    }

    // Floating-cards illustration
    .art {
      position: relative;
      flex: 1 1 auto;
      min-height: 12.5rem;
      max-height: 16rem;
    }
    .art-ecg {
      position: absolute;
      inset: 42% 0 auto;
      width: 100%;
      height: 3.5rem;
      path {
        fill: none;
        stroke: rgba(167, 234, 225, 0.55);
        stroke-width: 2.5;
        stroke-linecap: round;
        stroke-linejoin: round;
        stroke-dasharray: 520;
        --len: 520;
        animation: me-ecg 3.2s linear infinite;
      }
    }
    .art-card {
      position: absolute;
      display: flex;
      align-items: center;
      gap: 0.85rem;
      padding: 0.85rem 1.1rem 0.85rem 0.85rem;
      border-radius: var(--radius-lg);
      background: rgba(255, 255, 255, 0.96);
      color: var(--navy-900);
      box-shadow: 0 24px 48px -18px rgba(0, 0, 0, 0.45);
    }
    .main-card {
      top: 4%;
      left: 2%;
    }
    .pill-card {
      bottom: 6%;
      right: 4%;
      animation-delay: -2s;
    }
    .ac-text {
      display: grid;
      gap: 0.15rem;
      line-height: 1.25;
    }
    .ac-title {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      font-weight: 700;
      font-size: 0.92rem;
      me-icon {
        color: var(--green-600);
      }
    }
    .ac-sub {
      color: var(--navy-500);
      font-size: 0.8rem;
      font-weight: 550;
    }
    .ac-icon {
      display: grid;
      place-items: center;
      width: 2.5rem;
      height: 2.5rem;
      border-radius: var(--radius-sm);
      background: #f2ecfe;
      color: #7c3aed;
    }
    .art-chip {
      position: absolute;
      top: 58%;
      left: 8%;
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      padding: 0.45rem 0.85rem;
      border-radius: var(--radius-full);
      background: rgba(255, 255, 255, 0.14);
      border: 1px solid rgba(255, 255, 255, 0.28);
      backdrop-filter: blur(8px);
      color: #fff;
      font-size: 0.82rem;
      font-weight: 650;
      animation-delay: -4s;
      me-icon {
        color: #fbbf24;
      }
    }
    .art-heart {
      position: absolute;
      top: 8%;
      right: 10%;
      display: grid;
      place-items: center;
      width: 3.25rem;
      height: 3.25rem;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.14);
      color: #fff;
    }

    .benefits {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 1rem 1.25rem;
      li {
        display: flex;
        align-items: flex-start;
        gap: 0.7rem;
      }
    }
    .b-icon {
      flex-shrink: 0;
      display: grid;
      place-items: center;
      width: 2.25rem;
      height: 2.25rem;
      border-radius: var(--radius-sm);
      background: rgba(255, 255, 255, 0.14);
      color: #fff;
    }
    .b-text {
      display: grid;
      gap: 0.1rem;
      line-height: 1.35;
      strong {
        font-size: 0.92rem;
        color: #fff;
      }
      span {
        font-size: 0.8rem;
        color: rgba(255, 255, 255, 0.72);
      }
    }
    .brand-demo {
      display: flex;
      align-items: flex-start;
      gap: 0.6rem;
      margin: auto 0 0;
      padding: 0.85rem 1rem;
      border-radius: var(--radius);
      border: 1px dashed rgba(255, 255, 255, 0.38);
      background: rgba(6, 20, 39, 0.28);
      color: rgba(255, 255, 255, 0.85);
      font-size: 0.82rem;
      line-height: 1.5;
      me-icon {
        flex-shrink: 0;
        margin-top: 0.1rem;
        color: #a7eae1;
      }
      strong {
        color: #fff;
      }
    }
    @media (max-height: 760px) {
      .art {
        display: none;
      }
    }

    // ── Form panel ──
    .panel {
      min-width: 0;
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
    }
    .panel-top {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      padding: 1rem clamp(1rem, 3vw, 2rem);
    }
    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      min-height: 2.5rem;
      padding: 0.35rem 0.7rem 0.35rem 0.5rem;
      border-radius: var(--radius-sm);
      color: var(--text-2);
      font-weight: 600;
      font-size: 0.92rem;
      &:hover {
        background: var(--surface-2);
        color: var(--text);
        text-decoration: none;
      }
    }
    .panel-logo {
      display: none;
      border-radius: var(--radius-sm);
    }
    .panel-main {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 1rem;
      padding: 0.5rem clamp(1rem, 4vw, 3rem) 1.5rem;
      &:focus {
        outline: none;
      }
    }
    .form-card {
      width: 100%;
      max-width: 31rem;
      padding: clamp(1.4rem, 3vw, 2.4rem);
      @include card-surface;
      border-radius: var(--radius-xl);
      box-shadow: var(--shadow-lg);
      animation: me-fade-up var(--dur-4) var(--ease-out) both;
    }
    .form-card:has(me-register-page) {
      max-width: 38rem;
    }
    .mobile-demo {
      display: none;
      align-items: center;
      justify-content: center;
      flex-wrap: wrap;
      gap: 0.4rem;
      margin: 0;
      color: var(--text-muted);
      font-size: 0.8rem;
      text-align: center;
    }
    .panel-foot {
      padding: 0.75rem 1rem 1.25rem;
      text-align: center;
      color: var(--text-faint);
      font-size: 0.8rem;
    }

    @media (max-width: 1000px) {
      .auth {
        grid-template-columns: 1fr;
      }
      .brand {
        display: none;
      }
      .panel-logo {
        display: inline-flex;
      }
      .mobile-demo {
        display: flex;
      }
    }
    @media (max-width: 560px) {
      .back-text {
        @include visually-hidden;
      }
      .panel-top {
        padding-inline: 0.75rem;
      }
      .panel-main {
        justify-content: flex-start;
        padding-inline: 0.75rem;
      }
      .form-card {
        border-radius: var(--radius-lg);
        box-shadow: var(--shadow-md);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AuthLayout {
  protected readonly benefits = BENEFITS;
  protected readonly doctorSeed = ART_DOCTOR;
  protected readonly year = new Date().getFullYear();

  protected focusMain(main: HTMLElement): boolean {
    main.focus();
    return false;
  }
}
