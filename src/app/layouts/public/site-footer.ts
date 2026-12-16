import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '@core/i18n/i18n.pipes';
import { AuthService } from '@services/auth.service';
import { Icon } from '@shared/ui/icon';
import { Logo } from '@shared/ui/logo';
import './public.i18n';

interface FooterLink {
  key: string;
  link: string;
  query?: Record<string, string>;
}

/** Public website footer: brand, links, contact details and honest prototype notes. */
@Component({
  selector: 'me-site-footer',
  imports: [RouterLink, TPipe, Icon, Logo],
  template: `
    <footer class="footer" [attr.aria-label]="'pub.footer.label' | t">
      <div class="glow decor" aria-hidden="true"></div>
      <div class="container">
        <div class="cols">
          <section class="brand">
            <a routerLink="/" class="logo-link" [attr.aria-label]="'pub.homeLink' | t"><me-logo inverse [size]="38" /></a>
            <p class="blurb">{{ 'pub.footer.blurb' | t }}</p>
            <div class="emergency" role="note">
              <span class="em-icon" aria-hidden="true"><me-icon name="siren" [size]="20" /></span>
              <div>
                <strong>{{ 'pub.footer.emergencyTitle' | t }}</strong>
                <p>{{ 'pub.footer.emergency' | t }}</p>
              </div>
            </div>
          </section>

          <nav class="col" aria-labelledby="ft-quick">
            <h2 id="ft-quick">{{ 'pub.footer.quick' | t }}</h2>
            <ul>
              @for (l of quick(); track l.key) {
                <li>
                  <a [routerLink]="l.link" [queryParams]="l.query">{{ l.key | t }}</a>
                </li>
              }
            </ul>
          </nav>

          <nav class="col" aria-labelledby="ft-patients">
            <h2 id="ft-patients">{{ 'pub.footer.patients' | t }}</h2>
            <ul>
              @for (l of patients(); track l.key) {
                <li>
                  <a [routerLink]="l.link" [queryParams]="l.query">{{ l.key | t }}</a>
                </li>
              }
            </ul>
          </nav>

          <section class="col" aria-labelledby="ft-doctors">
            <h2 id="ft-doctors">{{ 'pub.footer.doctors' | t }}</h2>
            <p class="text">{{ 'pub.footer.doctorsText' | t }}</p>
            <a routerLink="/login" class="btn btn-outline-white btn-sm">
              <me-icon name="stethoscope" [size]="16" />{{ 'pub.footer.doctorLogin' | t }}
            </a>
          </section>

          <section class="col contact" aria-labelledby="ft-contact">
            <h2 id="ft-contact">{{ 'pub.footer.contact' | t }}</h2>
            <ul class="contact-list">
              <li>
                <me-icon name="mail" [size]="17" />
                <span><span class="sr-only">{{ 'pub.footer.email' | t }}: </span>support&#64;mediease.demo</span>
              </li>
              <li>
                <me-icon name="phone" [size]="17" />
                <span><span class="sr-only">{{ 'pub.footer.phone' | t }}: </span><span class="tabular">+91 00000 10000</span></span>
              </li>
              <li>
                <me-icon name="clock" [size]="17" />
                <span>{{ 'pub.footer.hours' | t }}</span>
              </li>
            </ul>
            <p class="tiny faint">{{ 'pub.footer.demoContact' | t }}</p>
            <a routerLink="/help" class="help-link">
              <me-icon name="life-buoy" [size]="16" />{{ 'pub.footer.helpCenter' | t }}<me-icon name="arrow-right" [size]="15" class="arr" />
            </a>
          </section>
        </div>

        <div class="disclaimer" role="note">
          <me-icon name="info" [size]="18" />
          <p>{{ 'pub.footer.disclaimer' | t }}</p>
        </div>

        <div class="bottom">
          <p>{{ 'pub.footer.copyright' | t: { year: year } }}</p>
          <p class="made"><me-icon name="heart" [size]="14" fill /> {{ 'pub.footer.madeWith' | t }}</p>
          <button type="button" class="top-btn" (click)="toTop()">
            <me-icon name="arrow-up" [size]="16" />{{ 'pub.footer.backToTop' | t }}
          </button>
        </div>
      </div>
    </footer>
  `,
  styles: `
    @use 'mixins' as *;

    :host {
      display: block;
    }
    .footer {
      position: relative;
      overflow: hidden;
      margin-top: 2rem;
      // The bottom padding also clears the MediAssist button (--me-toast-lift is set by
      // its launcher while the button shows), so "Back to top" is never under it. WCAG 2.4.11.
      padding: 4rem 0 max(1.5rem, calc(var(--me-toast-lift, 0px) + 1rem));
      background: linear-gradient(180deg, #0b1f3a 0%, #071628 100%);
      color: #c3d1df;
      font-size: 0.93rem;
    }
    :host-context([data-theme='dark']) .footer {
      background: linear-gradient(180deg, #071526 0%, #040d18 100%);
      border-top: 1px solid var(--border);
    }
    .glow {
      position: absolute;
      inset: -40% auto auto -10%;
      width: 40rem;
      height: 40rem;
      border-radius: 50%;
      background: radial-gradient(closest-side, rgba(20, 163, 152, 0.22), transparent);
      pointer-events: none;
    }
    .container {
      position: relative;
    }
    .cols {
      display: grid;
      gap: 2.25rem 2rem;
      grid-template-columns: 1fr;
      @include up(sm) {
        grid-template-columns: repeat(2, 1fr);
      }
      @include up(lg) {
        grid-template-columns: 1.6fr 1fr 1fr 1.15fr 1.3fr;
      }
    }
    .brand {
      display: grid;
      gap: 1rem;
      align-content: start;
      @include up(sm) {
        grid-column: 1 / -1;
      }
      @include up(lg) {
        grid-column: auto;
      }
    }
    .logo-link {
      justify-self: start;
      border-radius: var(--radius-sm);
    }
    .blurb {
      margin: 0;
      max-width: 26rem;
      line-height: 1.65;
    }
    .emergency {
      display: flex;
      gap: 0.75rem;
      max-width: 26rem;
      padding: 0.85rem 1rem;
      border-radius: var(--radius);
      border: 1px solid rgba(242, 123, 123, 0.35);
      background: rgba(198, 40, 40, 0.14);
      color: #fde2e2;
      strong {
        color: #fff;
      }
      p {
        margin: 0.15rem 0 0;
        font-size: 0.86rem;
        line-height: 1.5;
      }
    }
    .em-icon {
      display: grid;
      place-items: center;
      flex-shrink: 0;
      width: 2.25rem;
      height: 2.25rem;
      border-radius: 50%;
      background: rgba(242, 123, 123, 0.2);
      color: #ff9d9d;
      animation: me-heartbeat 2.4s var(--ease-in-out) infinite;
    }
    h2 {
      margin-bottom: 1rem;
      font-size: 0.95rem;
      letter-spacing: 0.02em;
      color: #fff;
    }
    ul {
      display: grid;
      gap: 0.6rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .col a:not(.btn) {
      position: relative;
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      color: #c3d1df;
      text-decoration: none;
      transition:
        color var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-out);
    }
    .col ul a {
      gap: 0;
    }
    .col ul a::before {
      content: '';
      width: 0;
      height: 2px;
      margin-right: 0;
      border-radius: 2px;
      background: #5fd8cb;
      transition:
        width var(--dur-2) var(--ease-out),
        margin var(--dur-2) var(--ease-out);
    }
    .col a:not(.btn):hover,
    .col a:not(.btn):focus-visible {
      color: #fff;
    }
    .col ul a:hover::before,
    .col ul a:focus-visible::before {
      width: 0.75rem;
      margin-right: 0.4rem;
    }
    .text {
      margin: 0 0 1rem;
      line-height: 1.6;
    }
    .contact-list li {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      me-icon {
        color: #5fd8cb;
      }
    }
    .faint {
      margin: 0.75rem 0;
      color: #8ea3bb;
    }
    .help-link {
      font-weight: 600;
      color: #7fe3d6 !important;
      .arr {
        transition: transform var(--dur-2) var(--ease-out);
      }
      &:hover .arr {
        transform: translateX(3px);
      }
    }
    .disclaimer {
      display: flex;
      gap: 0.65rem;
      margin-top: 2.75rem;
      padding: 1rem 1.15rem;
      border-radius: var(--radius);
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 0.86rem;
      line-height: 1.55;
      me-icon {
        flex-shrink: 0;
        margin-top: 0.1rem;
        color: #7fe3d6;
      }
      p {
        margin: 0;
      }
    }
    .bottom {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem 1.5rem;
      margin-top: 1.5rem;
      padding-top: 1.25rem;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 0.85rem;
      color: #8ea3bb;
      p {
        margin: 0;
      }
    }
    .made {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      me-icon {
        color: #f27b7b;
      }
    }
    .top-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      min-height: 2.25rem;
      padding: 0 0.9rem;
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: var(--radius-full);
      background: transparent;
      color: #e8f0f7;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      transition:
        background-color var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-out);
      &:hover {
        background: rgba(255, 255, 255, 0.08);
        transform: translateY(-2px);
      }
    }
    a:focus-visible,
    button:focus-visible {
      outline: 2px solid #7fe3d6;
      outline-offset: 3px;
      box-shadow: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SiteFooter {
  private readonly auth = inject(AuthService);
  protected readonly year = new Date().getFullYear();

  private readonly doctorBase = computed(() => (this.auth.role() === 'patient' ? '/patient/doctors' : '/doctors'));

  protected readonly quick = computed<FooterLink[]>(() => [
    { key: 'nav.home', link: '/' },
    { key: 'nav.findDoctors', link: this.doctorBase() },
    { key: 'nav.specializations', link: '/specializations' },
    { key: 'nav.hospitals', link: '/hospitals' },
    { key: 'nav.help', link: '/help' },
  ]);

  protected readonly patients = computed<FooterLink[]>(() => [
    { key: 'pub.footer.bookVisit', link: this.doctorBase() },
    { key: 'pub.footer.video', link: this.doctorBase(), query: { mode: 'video' } },
    { key: 'pub.footer.appointments', link: '/patient/appointments' },
    { key: 'pub.footer.records', link: '/patient/records' },
    { key: 'pub.footer.family', link: '/patient/family' },
    { key: 'pub.footer.reminders', link: '/patient/reminders' },
  ]);

  protected toTop(): void {
    window.scrollTo({ top: 0 });
    document.getElementById('main')?.focus({ preventScroll: true });
  }
}
