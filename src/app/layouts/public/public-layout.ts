import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
  viewChildren,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { Breakpoints } from '@core/media';
import { ToastService } from '@core/toast.service';
import { AuthService } from '@services/auth.service';
import { Avatar } from '@shared/ui/avatar';
import { LangToggle, ThemeToggle } from '@shared/ui/header-toggles';
import { Icon } from '@shared/ui/icon';
import { Logo } from '@shared/ui/logo';
import { Menu } from '@shared/ui/menu';
import { Modal } from '@shared/ui/modal';
import './public.i18n';
import { SiteFooter } from './site-footer';

interface NavLink {
  path: string;
  key: string;
  icon: string;
  exact?: boolean;
}

const LINKS: readonly NavLink[] = [
  { path: '/', key: 'nav.home', icon: 'home', exact: true },
  { path: '/doctors', key: 'nav.findDoctors', icon: 'stethoscope' },
  { path: '/specializations', key: 'nav.specializations', icon: 'layout-grid' },
  { path: '/hospitals', key: 'nav.hospitals', icon: 'hospital' },
  { path: '/help', key: 'nav.help', icon: 'life-buoy' },
];

/** Public website shell: sticky header, mobile menu sheet and footer. */
@Component({
  selector: 'me-public-layout',
  imports: [RouterOutlet, RouterLink, TPipe, Icon, Logo, LangToggle, ThemeToggle, Menu, Modal, Avatar, SiteFooter],
  template: `
    <a class="skip-link" href="#main" (click)="skipToMain($event)">{{ 'app.skipToContent' | t }}</a>

    <header class="site-header" [class.scrolled]="scrolled()">
      <div class="container bar">
        <a routerLink="/" class="brand" [attr.aria-label]="'pub.homeLink' | t"><me-logo [size]="36" /></a>

        <nav class="nav" [attr.aria-label]="'pub.nav.label' | t">
          <div class="track" #navList (mouseleave)="hovered.set(-1)">
            <span #indicator class="indicator" aria-hidden="true"></span>
            <ul>
            @for (link of links; track link.path; let i = $index) {
              <li>
                <a
                  #navLink
                  class="nav-link"
                  [class.active]="activeIndex() === i"
                  [routerLink]="linkFor(link)"
                  [attr.aria-current]="activeIndex() === i ? 'page' : null"
                  (mouseenter)="hovered.set(i)"
                  (focus)="hovered.set(i)"
                  (blur)="hovered.set(-1)"
                  >{{ link.key | t }}</a
                >
              </li>
            }
            </ul>
          </div>
        </nav>

        <div class="actions">
          <div class="toggles">
            <me-lang-toggle />
            <me-theme-toggle />
          </div>
          @if (auth.user(); as user) {
            <a class="btn btn-gradient btn-sm dash-btn" [routerLink]="dashboard()">
              <me-icon name="layout-dashboard" [size]="16" /><span>{{ 'pub.goDashboard' | t }}</span>
            </a>
            <me-menu class="account" [label]="'pub.accountMenu' | t" triggerClass="icon-btn avatar-trigger" align="end" minWidth="15rem">
              <me-avatar menu-trigger [name]="user.name" [size]="36" />
              <div class="who">
                <me-avatar [name]="user.name" [size]="40" />
                <div class="who-text">
                  <strong class="truncate">{{ user.name }}</strong>
                  <span class="tiny muted">{{ 'pub.signedInAs' | t: { role: ('role.' + user.role | t) } }}</span>
                </div>
              </div>
              <hr class="me-menu-sep" />
              <a class="me-menu-item" [routerLink]="dashboard()"><me-icon name="layout-dashboard" />{{ 'nav.dashboard' | t }}</a>
              <hr class="me-menu-sep" />
              <button type="button" class="me-menu-item danger" (click)="logout()"><me-icon name="log-out" />{{ 'nav.logout' | t }}</button>
            </me-menu>
          } @else {
            <a class="btn btn-ghost btn-sm guest-btn" routerLink="/login">{{ 'nav.login' | t }}</a>
            <a class="btn btn-gradient btn-sm guest-btn" routerLink="/register">{{ 'nav.register' | t }}</a>
          }
          <button
            #burger
            type="button"
            class="icon-btn burger"
            [attr.aria-label]="'nav.openMenu' | t"
            [attr.aria-expanded]="menuOpen()"
            aria-haspopup="dialog"
            (click)="menuOpen.set(true)"
          >
            <span class="burger-lines" aria-hidden="true"><span></span><span></span><span></span></span>
          </button>
        </div>
      </div>
    </header>

    <me-modal variant="drawer" size="sm" [(open)]="menuOpen" [ariaLabel]="'nav.menu' | t">
      <div class="sheet">
        <a routerLink="/" class="sheet-brand" [attr.aria-label]="'pub.homeLink' | t"><me-logo [size]="34" /></a>

        <nav [attr.aria-label]="'pub.nav.label' | t">
          <ul class="sheet-links">
            @for (link of links; track link.path; let i = $index) {
              <li class="sheet-item" [style.--i]="i">
                <a class="sheet-link" [class.active]="activeIndex() === i" [routerLink]="linkFor(link)" [attr.aria-current]="activeIndex() === i ? 'page' : null">
                  <span class="icon-tile sm" aria-hidden="true"><me-icon [name]="link.icon" [size]="18" /></span>
                  <span class="sheet-label">{{ link.key | t }}</span>
                  <me-icon name="chevron-right" [size]="18" class="chev" />
                </a>
              </li>
            }
          </ul>
        </nav>

        <div class="sheet-prefs sheet-item" [style.--i]="links.length">
          <span class="tiny strong muted">{{ 'pub.menu.prefs' | t }}</span>
          <div class="row">
            <me-lang-toggle />
            <me-theme-toggle />
          </div>
        </div>

        <div class="sheet-account sheet-item" [style.--i]="links.length + 1">
          @if (auth.user(); as user) {
            <div class="who card-like">
              <me-avatar [name]="user.name" [size]="44" />
              <div class="who-text">
                <strong class="truncate">{{ user.name }}</strong>
                <span class="tiny muted">{{ 'pub.signedInAs' | t: { role: ('role.' + user.role | t) } }}</span>
              </div>
            </div>
            <a class="btn btn-gradient btn-block" [routerLink]="dashboard()"><me-icon name="layout-dashboard" [size]="18" />{{ 'pub.goDashboard' | t }}</a>
            <button type="button" class="btn btn-danger-soft btn-block" (click)="logout()"><me-icon name="log-out" [size]="18" />{{ 'nav.logout' | t }}</button>
          } @else {
            <p class="small muted">{{ 'pub.menu.newHere' | t }}</p>
            <a class="btn btn-gradient btn-block" routerLink="/register"><me-icon name="user-plus" [size]="18" />{{ 'nav.register' | t }}</a>
            <a class="btn btn-secondary btn-block" routerLink="/login"><me-icon name="log-in" [size]="18" />{{ 'nav.login' | t }}</a>
          }
        </div>

        <p class="sheet-emergency tiny sheet-item" [style.--i]="links.length + 2">
          <me-icon name="siren" [size]="15" />{{ 'pub.footer.emergency' | t }}
        </p>
      </div>
    </me-modal>

    <main id="main" tabindex="-1" class="page-transition">
      <router-outlet />
    </main>

    <me-site-footer />
  `,
  styles: `
    @use 'mixins' as *;

    :host {
      display: flex;
      flex-direction: column;
      min-height: 100dvh;
    }
    main {
      flex: 1;
      outline: none;
    }

    /* ── Header ─────────────────────────────────────────── */
    .site-header {
      position: sticky;
      top: 0;
      z-index: var(--z-header);
      border-bottom: 1px solid transparent;
      background: transparent;
      transition:
        background-color var(--dur-3) var(--ease-out),
        box-shadow var(--dur-3) var(--ease-out),
        border-color var(--dur-3) var(--ease-out),
        backdrop-filter var(--dur-3) var(--ease-out);
    }
    .site-header.scrolled {
      background: color-mix(in srgb, var(--surface) 78%, transparent);
      border-bottom-color: color-mix(in srgb, var(--border) 80%, transparent);
      box-shadow: 0 10px 30px -18px rgba(11, 31, 58, 0.35);
      -webkit-backdrop-filter: blur(16px) saturate(1.5);
      backdrop-filter: blur(16px) saturate(1.5);
    }
    :host-context([data-contrast='high']) .site-header.scrolled {
      background: var(--surface);
      backdrop-filter: none;
      border-bottom-color: var(--border);
    }
    /* Reading progress: a thin line under the header fills as the page scrolls. */
    @supports (animation-timeline: scroll()) {
      .site-header::after {
        content: '';
        position: absolute;
        inset: auto 0 -1px;
        height: 2px;
        background: var(--brand-gradient);
        transform-origin: 0 50%;
        opacity: 0;
        pointer-events: none;
        transition: opacity var(--dur-3) var(--ease-out);
        animation: me-grow-x linear both;
        animation-timeline: scroll(root block);
      }
      .site-header.scrolled::after {
        opacity: 1;
      }
    }
    :host-context([data-contrast='high']) .site-header::after,
    :host-context([data-motion='reduced']) .site-header::after {
      display: none;
    }
    .bar {
      display: flex;
      align-items: center;
      gap: 1rem;
      height: var(--header-h);
      transition: height var(--dur-3) var(--ease-out);
    }
    .scrolled .bar {
      @include up(lg) {
        height: 4rem;
      }
    }
    .brand {
      display: inline-flex;
      flex-shrink: 0;
      border-radius: var(--radius-sm);
      text-decoration: none;
    }

    /* Desktop nav with a sliding pill */
    .nav {
      display: none;
      margin-inline: auto;
      @include up(lg) {
        display: block;
      }
    }
    .nav ul {
      position: relative;
      display: flex;
      align-items: center;
      gap: 0.15rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .track {
      position: relative;
      padding: 0.3rem;
      border: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
      border-radius: var(--radius-full);
      background: color-mix(in srgb, var(--surface) 55%, transparent);
    }
    .indicator {
      position: absolute;
      top: 0.3rem;
      bottom: 0.3rem;
      left: 0;
      width: 0;
      border-radius: var(--radius-full);
      background: var(--primary-soft);
      box-shadow: inset 0 0 0 1px var(--primary-soft-2);
      opacity: 0;
      pointer-events: none;
      transition:
        transform 420ms var(--ease-spring),
        width 420ms var(--ease-spring),
        opacity var(--dur-2) var(--ease-out);
    }
    .indicator.no-anim {
      transition: none;
    }
    .nav li {
      position: relative;
    }
    .nav-link {
      position: relative;
      display: inline-flex;
      align-items: center;
      min-height: 2.35rem;
      padding: 0 0.95rem;
      border-radius: var(--radius-full);
      color: var(--text-2);
      font-weight: 600;
      font-size: 0.92rem;
      white-space: nowrap;
      text-decoration: none !important;
      transition: color var(--dur-2) var(--ease-out);
    }
    .nav-link:hover {
      color: var(--text);
    }
    .nav-link.active {
      color: var(--primary-strong);
    }
    .nav-link.active::after {
      content: '';
      position: absolute;
      left: 50%;
      bottom: 0.2rem;
      width: 4px;
      height: 4px;
      margin-left: -2px;
      border-radius: 50%;
      background: var(--primary);
      animation: me-pop var(--dur-4) var(--ease-spring) both;
    }
    @include up(xl) {
      .nav-link {
        padding: 0 1.1rem;
      }
    }

    .actions {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin-left: auto;
      @include up(lg) {
        margin-left: 0;
      }
    }
    .toggles {
      display: none;
      align-items: center;
      gap: 0.35rem;
      @include up(sm) {
        display: flex;
      }
    }
    .guest-btn,
    .dash-btn {
      display: none;
      @include up(sm) {
        display: inline-flex;
      }
    }
    .dash-btn span {
      @include down(xl) {
        @include visually-hidden;
      }
    }
    .dash-btn {
      @include down(xl) {
        width: var(--control-h-sm);
        padding: 0;
      }
    }
    .account {
      display: none;
      @include up(sm) {
        display: inline-flex;
      }
    }
    :host ::ng-deep .avatar-trigger {
      width: 2.6rem;
      height: 2.6rem;
      border-radius: 50%;
      padding: 0;
      transition: box-shadow var(--dur-2) var(--ease-out);
    }
    :host ::ng-deep .avatar-trigger:hover,
    :host ::ng-deep .avatar-trigger[aria-expanded='true'] {
      background: transparent;
      box-shadow: 0 0 0 3px var(--primary-soft-2);
    }
    .who {
      display: flex;
      align-items: center;
      gap: 0.7rem;
      padding: 0.55rem 0.6rem 0.4rem;
      min-width: 0;
    }
    .who-text {
      display: grid;
      min-width: 0;
      line-height: 1.3;
    }

    .burger {
      @include up(lg) {
        display: none;
      }
      border: 1px solid var(--border);
      background: var(--surface);
    }
    .burger-lines {
      display: grid;
      gap: 4px;
      width: 18px;
    }
    .burger-lines span {
      display: block;
      height: 2px;
      border-radius: 2px;
      background: currentColor;
      transition:
        transform var(--dur-3) var(--ease-spring),
        width var(--dur-3) var(--ease-out);
    }
    .burger-lines span:nth-child(2) {
      width: 70%;
      justify-self: end;
    }
    .burger:hover .burger-lines span:nth-child(2) {
      width: 100%;
    }
    .burger[aria-expanded='true'] .burger-lines span:nth-child(1) {
      transform: translateY(6px) rotate(45deg);
    }
    .burger[aria-expanded='true'] .burger-lines span:nth-child(2) {
      transform: scaleX(0);
    }
    .burger[aria-expanded='true'] .burger-lines span:nth-child(3) {
      transform: translateY(-6px) rotate(-45deg);
    }

    /* ── Mobile sheet ───────────────────────────────────── */
    .sheet {
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
      padding-top: 0.6rem;
      min-height: 100%;
    }
    .sheet-brand {
      align-self: flex-start;
      border-radius: var(--radius-sm);
    }
    .sheet-links {
      display: grid;
      gap: 0.35rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .sheet-item {
      animation: me-slide-x-in var(--dur-4) var(--ease-out) both;
      animation-delay: calc(120ms + var(--i, 0) * 45ms);
    }
    .sheet-link {
      display: flex;
      align-items: center;
      gap: 0.8rem;
      min-height: 3.25rem;
      padding: 0.4rem 0.75rem 0.4rem 0.45rem;
      border-radius: var(--radius);
      border: 1px solid transparent;
      color: var(--text);
      font-weight: 600;
      text-decoration: none !important;
      transition:
        background-color var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-out);
    }
    .sheet-link:hover {
      background: var(--surface-2);
      transform: translateX(3px);
    }
    .sheet-link.active {
      background: var(--primary-soft);
      border-color: var(--primary-soft-2);
      color: var(--primary-strong);
    }
    .sheet-link.active .icon-tile {
      background: var(--primary);
      color: var(--on-primary);
    }
    .sheet-label {
      flex: 1;
    }
    .chev {
      color: var(--text-faint);
    }
    .sheet-prefs {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.75rem 0.9rem;
      border-radius: var(--radius);
      background: var(--surface-2);
    }
    .sheet-account {
      display: grid;
      gap: 0.6rem;
      margin-top: auto;
    }
    .sheet-account p {
      margin: 0 0 0.15rem;
    }
    .card-like {
      padding: 0.6rem 0.75rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
    }
    .sheet-emergency {
      display: flex;
      gap: 0.45rem;
      margin: 0;
      color: var(--danger);
      line-height: 1.45;
    }
    .sheet-emergency me-icon {
      margin-top: 0.1rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PublicLayout {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly breakpoints = inject(Breakpoints);

  protected readonly links = LINKS;
  protected readonly scrolled = signal(false);
  protected readonly menuOpen = signal(false);
  protected readonly hovered = signal(-1);

  protected readonly dashboard = computed(() => this.auth.homeFor(this.auth.role()));

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );

  protected readonly activeIndex = computed(() => {
    const path = this.url().split(/[?#]/)[0] || '/';
    return LINKS.findIndex((l) =>
      l.exact ? path === l.path : path === l.path || path.startsWith(l.path + '/') || path === '/patient' + l.path || path.startsWith('/patient' + l.path + '/'),
    );
  });

  private readonly navList = viewChild<ElementRef<HTMLElement>>('navList');
  private readonly indicator = viewChild<ElementRef<HTMLElement>>('indicator');
  private readonly navLinks = viewChildren<ElementRef<HTMLElement>>('navLink');
  private readonly burger = viewChild<ElementRef<HTMLButtonElement>>('burger');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private placedOnce = false;
  private sheetWasOpen = false;

  constructor() {
    const destroyRef = inject(DestroyRef);

    // Close the sheet after navigating, and when the window grows past the mobile layout.
    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(() => this.menuOpen.set(false));
    effect(() => {
      if (this.breakpoints.desktop()) this.menuOpen.set(false);
    });
    // When the sheet closes, focus goes back to the menu button (fallback: only if focus was left on <body>).
    effect(() => {
      const open = this.menuOpen();
      if (open || !this.sheetWasOpen) {
        this.sheetWasOpen = open;
        return;
      }
      this.sheetWasOpen = false;
      untracked(() => this.returnFocusToBurger());
    });

    // Scroll state for the glass header (a plain listener, so scrolling doesn't run change detection).
    afterNextRender(() => {
      const onScroll = () => this.scrolled.set(window.scrollY > 8);
      onScroll();
      window.addEventListener('scroll', onScroll, { passive: true });
      const list = this.navList()?.nativeElement;
      const ro = typeof ResizeObserver !== 'undefined' && list ? new ResizeObserver(() => this.placeIndicator()) : null;
      if (ro && list) ro.observe(list);
      destroyRef.onDestroy(() => {
        window.removeEventListener('scroll', onScroll);
        ro?.disconnect();
      });
    });

    // Slide the pill to the hovered (or else the active) link; re-measure when the language changes.
    afterRenderEffect(() => {
      this.hovered();
      this.activeIndex();
      this.i18n.lang();
      this.navLinks();
      this.placeIndicator();
    });
  }

  /** Doctor links are role-aware: patients stay inside their own area. */
  protected linkFor(link: NavLink): string {
    if (this.auth.role() === 'patient' && (link.path === '/doctors' || link.path === '/specializations')) return '/patient' + link.path;
    return link.path;
  }

  protected skipToMain(e: Event): void {
    e.preventDefault();
    const main = document.getElementById('main');
    main?.focus({ preventScroll: true });
    main?.scrollIntoView({ block: 'start' });
  }

  protected logout(): void {
    this.menuOpen.set(false);
    this.auth.logout(false);
    this.toast.success(this.i18n.t('pub.loggedOut'), this.i18n.t('pub.loggedOutHint'));
  }

  /** Waits until the closing sheet has left the page (it keeps the page inert until then). */
  private returnFocusToBurger(tries = 30): void {
    setTimeout(() => {
      if (this.host.nativeElement.querySelector('dialog')) {
        if (tries > 0) this.returnFocusToBurger(tries - 1);
        return;
      }
      const active = document.activeElement;
      if (active && active !== document.body) return;
      this.burger()?.nativeElement.focus({ preventScroll: true });
    }, 30);
  }

  private placeIndicator(): void {
    const el = this.indicator()?.nativeElement;
    const list = this.navList()?.nativeElement;
    if (!el || !list) return;
    const index = this.hovered() >= 0 ? this.hovered() : this.activeIndex();
    const target = index >= 0 ? this.navLinks()[index]?.nativeElement : undefined;
    if (!target || list.offsetWidth === 0) {
      el.style.opacity = '0';
      return;
    }
    const listBox = list.getBoundingClientRect();
    const box = target.getBoundingClientRect();
    if (!this.placedOnce) el.classList.add('no-anim');
    el.style.width = `${box.width}px`;
    el.style.transform = `translateX(${box.left - listBox.left - list.clientLeft}px)`;
    el.style.opacity = '1';
    if (!this.placedOnce) {
      this.placedOnce = true;
      void el.offsetWidth;
      el.classList.remove('no-anim');
    }
  }
}
