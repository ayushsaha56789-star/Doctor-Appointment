import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { AppNotification, NotificationType } from '@models';
import { NotificationService } from '@services/notification.service';
import { TimeAgoPipe } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon';
import { Menu } from '@shared/ui/menu';
import './shell.i18n';

const TYPE_ICON: Record<NotificationType, { icon: string; tone: string }> = {
  appointment: { icon: 'calendar-check', tone: '' },
  request: { icon: 'inbox', tone: 'amber' },
  reminder: { icon: 'alarm-clock', tone: 'blue' },
  medicine: { icon: 'pill', tone: 'purple' },
  payment: { icon: 'credit-card', tone: 'green' },
  prescription: { icon: 'file-text', tone: 'blue' },
  record: { icon: 'folder', tone: 'navy' },
  review: { icon: 'star', tone: 'amber' },
  account: { icon: 'user-cog', tone: 'navy' },
  system: { icon: 'info', tone: 'navy' },
};

/** Top-bar bell: unread count and a dropdown with the latest five notifications. */
@Component({
  selector: 'me-shell-bell',
  imports: [Menu, Icon, RouterLink, TPipe, L10nPipe, TimeAgoPipe],
  template: `
    <me-menu
      [label]="unread() ? ('shell.bell.labelUnread' | t: { n: unread() }) : ('shell.bell.label' | t)"
      icon="bell"
      align="end"
      minWidth="20rem"
      triggerClass="icon-btn bell-btn"
    >
      @if (unread()) {
        <span menu-trigger class="bell-count" animate.enter="anim-pop" aria-hidden="true">{{ unread() > 9 ? '9+' : unread() }}</span>
      }
      <div class="nb-head">
        <div class="nb-title">
          <strong>{{ 'shell.bell.label' | t }}</strong>
          @if (unread()) {
            <span class="badge primary">{{ 'shell.bell.new' | t: { n: unread() } }}</span>
          }
        </div>
        <button type="button" class="me-menu-item nb-markall" data-keep-open [disabled]="!unread()" (click)="markAll()">
          <me-icon name="check-check" [size]="16" />{{ 'shell.bell.markAll' | t }}
        </button>
      </div>
      @if (latest().length) {
        <div class="nb-list" role="none">
          @for (n of latest(); track n.id; let i = $index) {
            <button type="button" class="me-menu-item nb-item" [class.unread]="!n.read" [style.--i]="i" (click)="open(n)">
              <span class="icon-tile sm" [class]="iconOf(n).tone"><me-icon [name]="iconOf(n).icon" [size]="17" /></span>
              <span class="nb-text">
                <span class="nb-item-title">{{ n.title | l10n }}</span>
                <span class="nb-body">{{ n.body | l10n }}</span>
                <span class="nb-time">{{ n.createdAt | timeAgo }}</span>
              </span>
              @if (!n.read) {
                <span class="nb-dot" aria-hidden="true"></span>
                <span class="sr-only">{{ 'shell.bell.unreadItem' | t }}</span>
              }
            </button>
          }
        </div>
      } @else {
        <div class="nb-empty">
          <span class="icon-tile green"><me-icon name="bell-off" [size]="20" /></span>
          <strong>{{ 'shell.bell.empty' | t }}</strong>
          <span>{{ 'shell.bell.emptyHint' | t }}</span>
        </div>
      }
      <hr class="me-menu-sep" />
      <a class="me-menu-item nb-all" [routerLink]="viewAllLink()">
        {{ 'shell.bell.viewAll' | t }}<me-icon class="me-menu-trail" name="arrow-right" [size]="16" />
      </a>
      <p class="nb-note"><me-icon name="info" [size]="14" />{{ 'shell.bell.note' | t }}</p>
    </me-menu>
  `,
  styles: `
    :host {
      display: inline-flex;
    }
    .bell-count {
      position: absolute;
      top: 0.1rem;
      right: 0.05rem;
      min-width: 1.15rem;
      height: 1.15rem;
      padding: 0 0.3rem;
      display: grid;
      place-items: center;
      border-radius: var(--radius-full);
      background: var(--danger);
      color: #fff;
      font-size: 0.66rem;
      font-weight: 750;
      line-height: 1;
      box-shadow: 0 0 0 2px var(--surface);
      pointer-events: none;
    }
    .nb-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      padding: 0.45rem 0.4rem 0.45rem 0.75rem;
    }
    .nb-title {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.95rem;
    }
    .me-menu-item.nb-markall {
      width: auto;
      min-height: 2rem;
      padding: 0.25rem 0.55rem;
      font-size: 0.8rem;
      color: var(--primary-strong);
      gap: 0.35rem;
    }
    .me-menu-item.nb-markall > me-icon {
      color: currentColor;
    }
    .nb-list {
      max-height: min(16.5rem, calc(100dvh - 13rem));
      overflow-y: auto;
      overscroll-behavior: contain;
      scrollbar-width: thin;
    }
    .me-menu-item.nb-item {
      position: relative;
      align-items: flex-start;
      gap: 0.7rem;
      padding: 0.6rem 1.6rem 0.6rem 0.65rem;
      white-space: normal;
      animation: me-fade-up var(--dur-3) var(--ease-out) both;
      animation-delay: calc(var(--i, 0) * 40ms);
    }
    .me-menu-item.nb-item.unread {
      background: color-mix(in srgb, var(--primary-soft) 55%, transparent);
    }
    .me-menu-item.nb-item.unread:hover,
    .me-menu-item.nb-item.unread:focus-visible {
      background: var(--primary-soft);
    }
    .nb-text {
      display: grid;
      gap: 0.1rem;
      min-width: 0;
    }
    .nb-item-title {
      color: var(--text);
      font-weight: 650;
      font-size: 0.87rem;
      line-height: 1.35;
      display: -webkit-box;
      -webkit-line-clamp: 1;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .nb-item:not(.unread) .nb-item-title {
      font-weight: 550;
      color: var(--text-2);
    }
    .nb-body {
      color: var(--text-muted);
      font-size: 0.8rem;
      font-weight: 450;
      line-height: 1.4;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .nb-time {
      color: var(--text-faint);
      font-size: 0.72rem;
      font-weight: 550;
    }
    .nb-dot {
      position: absolute;
      top: 1rem;
      right: 0.65rem;
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 50%;
      background: var(--primary);
      box-shadow: 0 0 0 3px var(--primary-soft);
    }
    .nb-empty {
      display: grid;
      justify-items: center;
      gap: 0.35rem;
      padding: 1.25rem 1rem;
      text-align: center;
      font-size: 0.85rem;
      color: var(--text-muted);
      white-space: normal;
    }
    .nb-empty strong {
      color: var(--text);
      font-size: 0.95rem;
    }
    .me-menu-item.nb-all {
      justify-content: space-between;
      color: var(--primary-strong);
      font-weight: 650;
    }
    .nb-note {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: 0.15rem 0.75rem 0.4rem;
      color: var(--text-muted);
      font-size: 0.72rem;
      white-space: normal;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationBell {
  readonly viewAllLink = input.required<string>();

  private readonly notifications = inject(NotificationService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);

  protected readonly unread = this.notifications.unreadCount;
  protected readonly latest = computed(() => this.notifications.mine().slice(0, 5));

  protected iconOf(n: AppNotification): { icon: string; tone: string } {
    return TYPE_ICON[n.type] ?? TYPE_ICON.system;
  }

  protected open(n: AppNotification): void {
    if (!n.read) this.notifications.markRead(n.id);
    void this.router.navigateByUrl(n.link && n.link.startsWith('/') ? n.link : this.viewAllLink());
  }

  protected markAll(): void {
    this.notifications.markAllRead();
    this.toast.success(this.i18n.t('shell.bell.markedAll'));
  }
}
