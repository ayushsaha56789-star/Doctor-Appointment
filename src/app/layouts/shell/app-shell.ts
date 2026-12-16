import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  afterRenderEffect,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, Router, RouterLink } from '@angular/router';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { mediaSignal } from '@core/media';
import { ScrollLock } from '@core/scroll-lock.service';
import { SettingsService } from '@core/settings.service';
import { StorageService } from '@core/storage.service';
import { ToastService } from '@core/toast.service';
import { AuthService } from '@services/auth.service';
import { NotificationService } from '@services/notification.service';
import { LangToggle, ThemeToggle } from '@shared/ui/header-toggles';
import { Icon } from '@shared/ui/icon';
import { Logo } from '@shared/ui/logo';
import { Tooltip } from '@shared/ui/tooltip';
import { filter } from 'rxjs';
import { NotificationBell } from './notification-bell';
import './shell.i18n';
import type { ShellConfig, ShellNavItem } from './shell.types';
import { ShellUserAvatar, ShellUserMenu } from './user-menu';

const COLLAPSED_KEY = 'shell:collapsed';
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])';

function pathOf(url: string): string {
  return url.split(/[?#]/)[0] || '/';
}

function deepestTitle(root: ActivatedRouteSnapshot): string {
  let s = root;
  let title = s.title ?? '';
  while (s.firstChild) {
    s = s.firstChild;
    if (s.title) title = s.title;
  }
  return title;
}

/**
 * The frame shared by the Patient, Doctor and Admin areas: a collapsible sidebar
 * (an off-canvas drawer at ≤ 900 px), a top bar with the page title, toggles,
 * notification bell and profile menu, and a mobile bottom bar. Each layout
 * passes its own nav config and projects its <router-outlet>.
 */
@Component({
  selector: 'me-app-shell',
  imports: [RouterLink, Icon, Logo, Tooltip, TPipe, LangToggle, ThemeToggle, NotificationBell, ShellUserMenu, ShellUserAvatar],
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.scss',
  host: { class: 'me-shell' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppShell {
  readonly config = input.required<ShellConfig>();

  protected readonly auth = inject(AuthService);
  protected readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly storage = inject(StorageService);
  private readonly settings = inject(SettingsService);
  private readonly notifications = inject(NotificationService);
  private readonly toast = inject(ToastService);
  private readonly scrollLock = inject(ScrollLock);
  private readonly injector = inject(Injector);

  protected readonly isMobile = mediaSignal('(max-width: 900px)');
  protected readonly collapsed = signal(this.storage.get<boolean>(COLLAPSED_KEY, false));
  protected readonly drawerOpen = signal(false);
  private readonly simple = computed(() => this.settings.settings().simpleMode);
  /** Icon-only sidebar: desktop, collapsed and not in simple mode. */
  protected readonly railMode = computed(() => this.collapsed() && !this.isMobile() && !this.simple());

  private readonly url = signal(this.router.url);
  private readonly rawTitle = signal(deepestTitle(this.router.routerState.snapshot.root));
  protected readonly path = computed(() => pathOf(this.url()));

  protected readonly role = computed(() => this.config().role);
  protected readonly home = computed(() => this.auth.homeFor(this.role()));
  protected readonly userName = computed(() => this.auth.user()?.name ?? '');

  private readonly allItems = computed(() => this.config().groups.flatMap((g) => g.items));
  protected readonly bottomItems = computed(() => {
    const items = this.allItems();
    return this.config()
      .bottom.map((id) => items.find((i) => i.id === id))
      .filter((i): i is ShellNavItem => !!i)
      .slice(0, 4);
  });

  /** The nav item whose link (or extra prefix) is the longest match for the current path. */
  protected readonly activeId = computed(() => {
    const path = this.path();
    let best: string | null = null;
    let bestLen = -1;
    for (const item of this.allItems()) {
      for (const prefix of [item.link, ...(item.match ?? [])]) {
        if ((path === prefix || path.startsWith(prefix + '/')) && prefix.length > bestLen) {
          best = item.id;
          bestLen = prefix.length;
        }
      }
    }
    return best;
  });
  protected readonly moreActive = computed(() => {
    const id = this.activeId();
    return !!id && !this.config().bottom.includes(id);
  });
  /** Badges on items that are only reachable through "More". */
  protected readonly moreBadge = computed(() => {
    const bottom = this.config().bottom;
    return this.allItems().some((i) => !bottom.includes(i.id) && this.badgeOf(i) > 0);
  });

  protected readonly pageTitle = computed(() => {
    this.i18n.lang();
    const raw = this.rawTitle();
    const key = `shell.rt.${raw}`;
    if (this.i18n.has(key)) return this.i18n.t(key);
    return raw && this.i18n.has(raw) ? this.i18n.t(raw) : raw;
  });

  private readonly sidebar = viewChild.required<ElementRef<HTMLElement>>('sidebar');
  private readonly nav = viewChild.required<ElementRef<HTMLElement>>('nav');
  private readonly indicator = viewChild.required<ElementRef<HTMLElement>>('indicator');
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
  private readonly closeBtn = viewChild.required<ElementRef<HTMLButtonElement>>('closeBtn');
  private readonly titleEl = viewChild.required<ElementRef<HTMLElement>>('titleEl');
  private shownTitle: string | null = null;
  private lastFocus: HTMLElement | null = null;
  private locked = false;

  constructor() {
    effect(() => this.storage.set(COLLAPSED_KEY, this.collapsed()));

    // Leaving the mobile breakpoint closes the drawer.
    effect(() => {
      if (!this.isMobile()) untracked(() => this.drawerOpen.set(false));
    });

    // Lock page scroll while the drawer is open.
    effect(() => {
      const lock = this.drawerOpen() && this.isMobile();
      if (lock && !this.locked) this.scrollLock.lock();
      if (!lock && this.locked) this.scrollLock.unlock();
      this.locked = lock;
    });
    inject(DestroyRef).onDestroy(() => {
      if (this.locked) this.scrollLock.unlock();
    });

    // Track the route: title, active item, drawer, focus and scroll.
    this.router.events
      .pipe(
        filter((e): e is NavigationEnd => e instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe((e) => {
        const before = this.path();
        this.url.set(e.urlAfterRedirects);
        this.rawTitle.set(deepestTitle(this.router.routerState.snapshot.root));
        this.drawerOpen.set(false);
        const after = pathOf(e.urlAfterRedirects);
        if (after !== before) {
          // New page: start at the top and move focus to the content for screen readers.
          if (!e.urlAfterRedirects.includes('#')) window.scrollTo({ top: 0 });
          afterNextRender(() => this.main().nativeElement.focus({ preventScroll: true }), { injector: this.injector });
        }
      });

    // Slide the active-item highlight to the current link.
    afterRenderEffect(() => {
      this.activeId();
      this.railMode();
      this.isMobile();
      this.i18n.lang();
      this.positionIndicator();
    });
    afterNextRender(() => {
      void document.fonts?.ready.then(() => this.positionIndicator());
    });

    // Fade the top-bar title in when the page changes (not on first load).
    afterRenderEffect(() => {
      const title = this.pageTitle();
      const previous = this.shownTitle;
      this.shownTitle = title;
      if (previous === null || previous === title) return;
      const el = this.titleEl().nativeElement;
      if (typeof el.animate !== 'function' || untracked(() => this.settings.reducedMotion() || this.settings.settings().simpleMode)) return;
      el.animate(
        [
          { opacity: 0, transform: 'translateY(3px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 220, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
    });
  }

  protected badgeOf(item: ShellNavItem): number {
    if (item.badge) return item.badge();
    return item.id === 'notifications' ? this.notifications.unreadCount() : 0;
  }

  protected badgeText(n: number, max = 99): string {
    return n > max ? `${max}+` : String(n);
  }

  protected toggleCollapsed(): void {
    this.collapsed.update((c) => !c);
  }

  protected openDrawer(): void {
    this.lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.drawerOpen.set(true);
    afterNextRender(() => this.closeBtn().nativeElement.focus(), { injector: this.injector });
  }

  protected closeDrawer(restoreFocus = true): void {
    if (!this.drawerOpen()) return;
    this.drawerOpen.set(false);
    if (restoreFocus) this.lastFocus?.focus();
    this.lastFocus = null;
  }

  protected onSidebarKey(e: KeyboardEvent): void {
    if (!this.isMobile() || !this.drawerOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      this.closeDrawer();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = Array.from(this.sidebar().nativeElement.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  protected skipToMain(): boolean {
    this.main().nativeElement.focus();
    return false;
  }

  protected logout(): void {
    this.toast.info(this.i18n.t('shell.profile.loggedOut'), this.i18n.t('shell.profile.loggedOutHint'));
    this.auth.logout();
  }

  private positionIndicator(): void {
    const nav = this.nav().nativeElement;
    const bar = this.indicator().nativeElement;
    const link = nav.querySelector<HTMLElement>('.nav-link.active');
    if (!link) {
      bar.style.opacity = '0';
      return;
    }
    const first = !bar.classList.contains('ready');
    bar.style.opacity = '1';
    bar.style.height = `${link.offsetHeight}px`;
    bar.style.transform = `translateY(${link.offsetTop}px)`;
    if (first) requestAnimationFrame(() => bar.classList.add('ready'));
  }
}
