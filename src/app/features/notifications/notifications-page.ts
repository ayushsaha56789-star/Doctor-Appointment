import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ClockService } from '@core/clock.service';
import { ConfirmService } from '@core/confirm.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { AppNotification, NotificationType } from '@models';
import { AuthService } from '@services/auth.service';
import { DbService } from '@services/db.service';
import { NotificationService } from '@services/notification.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { SegmentOption, Segmented } from '@shared/ui/segmented';
import { Skeleton } from '@shared/ui/skeleton';
import { addDays, toISODate } from '@shared/utils/dates';
import './notifications.i18n';

/** Same icons and tones as the top-bar bell, so a notification looks the same in both places. */
const TYPE_META: Record<NotificationType, { icon: string; tone: string }> = {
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
const TYPE_ORDER = Object.keys(TYPE_META) as NotificationType[];

type GroupId = 'today' | 'yesterday' | 'earlier';
const PAGE = 20;

/** /patient, /doctor and /admin notifications: in-app only, nothing is sent by SMS or email. */
@Component({
  selector: 'me-notifications-page',
  imports: [TPipe, L10nPipe, ...FORMAT_PIPES, EmptyState, Icon, PageHeader, Segmented, Skeleton],
  template: `
    <div class="container narrow">
      <me-page-header [title]="'notif.title' | t" [description]="'notif.subtitle.' + role() | t" icon="bell">
        <p header-meta class="meta-line">
          @if (unread() > 0) {
            <span class="badge primary dot" animate.enter="anim-pop">{{ 'notif.unread' | t: { n: unread() } }}</span>
          } @else if (all().length) {
            <span class="badge success"><me-icon name="check-check" [size]="13" /> {{ 'notif.caughtUp' | t }}</span>
          }
        </p>
        <button type="button" class="btn btn-secondary" [disabled]="!unread()" (click)="markAll()">
          <me-icon name="check-check" [size]="18" /> {{ 'notif.markAll' | t }}
        </button>
        <button type="button" class="btn btn-ghost danger-text" [disabled]="!all().length" (click)="clearAll()">
          <me-icon name="trash" [size]="18" /> {{ 'notif.clearAll' | t }}
        </button>
      </me-page-header>

      <p class="alert neutral in-app" role="note">
        <me-icon name="bell-off" />
        <span>{{ 'notif.inApp' | t }}</span>
      </p>

      @if (!ready()) {
        <me-skeleton variant="list" [count]="6" />
      } @else {
        <div class="toolbar">
          <me-segmented [options]="readOptions()" [value]="show()" (valueChange)="setShow($event)" [label]="'notif.filterLabel' | t" size="sm" />
          @if (typeChips().length > 1) {
            <div class="chips scroll-x" role="group" [attr.aria-label]="'notif.typeLabel' | t">
              <button type="button" class="chip" [attr.aria-pressed]="type() === 'all'" (click)="setType('all')">
                {{ 'notif.type.all' | t }}
              </button>
              @for (c of typeChips(); track c.id) {
                <button type="button" class="chip" [attr.aria-pressed]="type() === c.id" (click)="setType(c.id)">
                  <me-icon [name]="c.icon" [size]="15" /> {{ 'notif.type.' + c.id | t }}
                  <span class="count-pill">{{ c.count }}</span>
                </button>
              }
            </div>
          }
        </div>

        @if (groups().length) {
          @for (g of groups(); track g.id) {
            <section class="group" [attr.aria-labelledby]="'notif-g-' + g.id">
              <h2 class="group-title" [id]="'notif-g-' + g.id">
                {{ 'notif.group.' + g.id | t }}
                <span class="count-pill">{{ g.items.length }}</span>
              </h2>
              <ul class="list-plain items" role="list">
                @for (n of g.items; track n.id; let i = $index) {
                  <li
                    class="item"
                    [class.unread]="!n.read"
                    [class.high]="n.priority === 'high'"
                    animate.enter="anim-fade-up"
                    animate.leave="anim-fade-out"
                    [style.--i]="i % 10"
                  >
                    <button type="button" class="main" (click)="open(n)" [attr.aria-label]="'notif.openAria' | t: { title: (n.title | l10n) }">
                      <span class="icon-tile" [class]="meta(n).tone"><me-icon [name]="meta(n).icon" [size]="20" /></span>
                      <span class="text">
                        <span class="title-row">
                          <span class="title">{{ n.title | l10n }}</span>
                          @if (!n.read) {
                            <span class="sr-only">{{ 'notif.new' | t }}</span>
                            <span class="new-dot" aria-hidden="true"></span>
                          }
                        </span>
                        <span class="body">{{ n.body | l10n }}</span>
                        <span class="tiny muted when">
                          <time [attr.datetime]="n.createdAt" [title]="n.createdAt | dateTime">{{ n.createdAt | timeAgo }}</time>
                          <span aria-hidden="true">·</span>
                          <span>{{ 'notif.type.' + n.type | t }}</span>
                          @if (n.priority === 'high') {
                            <span class="badge danger"><me-icon name="triangle-alert" [size]="12" /> {{ 'notif.important' | t }}</span>
                          }
                        </span>
                      </span>
                      @if (n.link) {
                        <me-icon class="go" name="chevron-right" [size]="18" />
                      }
                    </button>
                    <div class="side">
                      <button
                        type="button"
                        class="icon-btn sm"
                        (click)="toggleRead(n)"
                        [attr.aria-label]="(n.read ? 'notif.markUnreadAria' : 'notif.markReadAria') | t: { title: (n.title | l10n) }"
                        [title]="(n.read ? 'notif.markUnread' : 'notif.markRead') | t"
                      >
                        <me-icon [name]="n.read ? 'circle-dot' : 'check'" [size]="17" />
                      </button>
                      <button
                        type="button"
                        class="icon-btn sm del"
                        (click)="remove(n)"
                        [attr.aria-label]="'notif.deleteAria' | t: { title: (n.title | l10n) }"
                        [title]="'common.delete' | t"
                      >
                        <me-icon name="trash" [size]="17" />
                      </button>
                    </div>
                  </li>
                }
              </ul>
            </section>
          }
          <div class="more">
            <span class="tiny muted">{{ 'notif.showing' | t: { shown: shownCount(), total: filtered().length } }}</span>
            @if (remaining() > 0) {
              <button type="button" class="btn btn-secondary btn-sm" (click)="limit.set(limit() + page)">
                <me-icon name="chevron-down" [size]="16" /> {{ 'notif.showMore' | t: { n: remaining() < page ? remaining() : page } }}
              </button>
            }
          </div>
        } @else if (!all().length) {
          <me-empty-state icon="bell" [title]="'notif.empty.title' | t" [message]="'notif.empty.body' | t" />
        } @else if (show() === 'unread' && type() === 'all') {
          <me-empty-state icon="check-check" tone="green" [title]="'notif.noUnread.title' | t" [message]="'notif.noUnread.body' | t">
            <button type="button" class="btn btn-secondary" (click)="setShow('all')">{{ 'notif.showAll' | t }}</button>
          </me-empty-state>
        } @else {
          <me-empty-state icon="inbox" [title]="'notif.noMatch.title' | t" [message]="'notif.noMatch.body' | t" compact>
            <button type="button" class="btn btn-secondary" (click)="resetFilters()">{{ 'notif.showAll' | t }}</button>
          </me-empty-state>
        }
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .narrow {
      max-width: 60rem;
    }
    .meta-line {
      margin: 0.5rem 0 0;
      min-height: 1.4rem;
    }
    .danger-text:not(:disabled):hover {
      color: var(--danger);
      background: var(--danger-soft);
    }
    .in-app {
      margin: 0 0 1.25rem;
      align-items: center;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.75rem 1rem;
      margin-bottom: 0.5rem;
    }
    .chips {
      display: flex;
      gap: 0.4rem;
      min-width: 0;
      flex: 1;
      padding-bottom: 0.15rem;
      .chip {
        white-space: nowrap;
      }
    }
    .group {
      margin-top: 1.25rem;
    }
    .group-title {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      margin: 0 0 0.6rem;
      font-size: 0.82rem;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--text-muted);
    }
    .items {
      display: grid;
      border: 1px solid var(--border);
      border-radius: var(--radius-lg);
      background: var(--surface);
      overflow: hidden;
      box-shadow: var(--shadow-xs);
    }
    .item {
      position: relative;
      display: flex;
      align-items: stretch;
      animation-delay: calc(var(--i, 0) * 30ms);
      & + .item {
        border-top: 1px solid var(--border);
      }
      &.unread {
        background: color-mix(in srgb, var(--primary-soft) 55%, var(--surface));
        &::before {
          content: '';
          position: absolute;
          inset: 0 auto 0 0;
          width: 3px;
          background: var(--primary);
        }
      }
      &.high.unread::before {
        background: var(--danger);
      }
    }
    .main {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: flex-start;
      gap: 0.85rem;
      padding: 0.9rem 0.5rem 0.9rem 1.1rem;
      text-align: left;
      color: inherit;
      background: none;
      border: 0;
      font: inherit;
      cursor: pointer;
      transition: background-color var(--dur-2) var(--ease-out);
      &:hover {
        background: color-mix(in srgb, var(--surface-2) 70%, transparent);
      }
      &:focus-visible {
        outline: none;
        box-shadow: inset var(--focus-ring);
      }
      .go {
        align-self: center;
        color: var(--text-faint);
        flex-shrink: 0;
        transition: transform var(--dur-2) var(--ease-out);
      }
      &:hover .go {
        transform: translateX(3px);
        color: var(--primary);
      }
    }
    .text {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 0.2rem;
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 0.45rem;
    }
    .title {
      font-weight: 600;
      overflow-wrap: anywhere;
      .unread & {
        font-weight: 750;
      }
    }
    .new-dot {
      flex-shrink: 0;
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 50%;
      background: var(--primary);
    }
    .body {
      color: var(--text-2);
      font-size: 0.92rem;
      line-height: 1.5;
      overflow-wrap: anywhere;
    }
    .when {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem 0.4rem;
      margin-top: 0.1rem;
    }
    .side {
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 0.15rem;
      padding: 0.5rem 0.6rem 0.5rem 0;
    }
    .del:hover {
      color: var(--danger);
      background: var(--danger-soft);
    }
    .more {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-top: 1rem;
    }
    @media (max-width: 599.98px) {
      .main {
        gap: 0.65rem;
        padding: 0.8rem 0.25rem 0.8rem 0.85rem;
        .icon-tile {
          width: 2.25rem;
          height: 2.25rem;
        }
        .go {
          display: none;
        }
      }
      .side {
        padding-right: 0.35rem;
      }
      .toolbar me-segmented {
        width: 100%;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotificationsPage {
  private readonly db = inject(DbService);
  private readonly svc = inject(NotificationService);
  private readonly auth = inject(AuthService);
  private readonly clock = inject(ClockService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);

  protected readonly ready = this.db.ready;
  protected readonly page = PAGE;
  protected readonly role = computed(() => this.auth.role() ?? 'patient');
  protected readonly all = this.svc.mine;
  protected readonly unread = this.svc.unreadCount;

  protected readonly show = signal<'all' | 'unread'>('all');
  protected readonly type = signal<NotificationType | 'all'>('all');
  protected readonly limit = signal(PAGE);

  protected readonly readOptions = computed<SegmentOption[]>(() => [
    { value: 'all', label: `${this.i18n.t('notif.filter.all')} (${this.all().length})`, icon: 'list' },
    { value: 'unread', label: `${this.i18n.t('notif.filter.unread')} (${this.unread()})`, icon: 'bell-ring' },
  ]);

  protected readonly typeChips = computed(() => {
    const base = this.show() === 'unread' ? this.all().filter((n) => !n.read) : this.all();
    return TYPE_ORDER.map((id) => ({ id, icon: TYPE_META[id].icon, count: base.filter((n) => n.type === id).length })).filter((c) => c.count > 0);
  });

  protected readonly filtered = computed(() => {
    const show = this.show();
    const type = this.type();
    return this.all().filter((n) => (show === 'all' || !n.read) && (type === 'all' || n.type === type));
  });

  protected readonly shownCount = computed(() => Math.min(this.limit(), this.filtered().length));
  protected readonly remaining = computed(() => Math.max(0, this.filtered().length - this.limit()));

  protected readonly groups = computed(() => {
    const today = this.clock.today();
    const yesterday = addDays(today, -1);
    const out: Record<GroupId, AppNotification[]> = { today: [], yesterday: [], earlier: [] };
    for (const n of this.filtered().slice(0, this.limit())) {
      const d = toISODate(new Date(n.createdAt));
      out[d >= today ? 'today' : d === yesterday ? 'yesterday' : 'earlier'].push(n);
    }
    return (['today', 'yesterday', 'earlier'] as GroupId[]).map((id) => ({ id, items: out[id] })).filter((g) => g.items.length > 0);
  });

  protected meta(n: AppNotification): { icon: string; tone: string } {
    return TYPE_META[n.type] ?? TYPE_META.system;
  }

  protected setShow(v: string | null): void {
    this.show.set(v === 'unread' ? 'unread' : 'all');
    this.limit.set(PAGE);
    const t = this.type();
    if (t !== 'all' && !this.typeChips().some((c) => c.id === t)) this.type.set('all');
  }

  protected setType(t: NotificationType | 'all'): void {
    this.type.set(t);
    this.limit.set(PAGE);
  }

  protected resetFilters(): void {
    this.show.set('all');
    this.type.set('all');
    this.limit.set(PAGE);
  }

  protected open(n: AppNotification): void {
    if (!n.read) this.svc.markRead(n.id);
    if (n.link && n.link.startsWith('/')) void this.router.navigateByUrl(n.link);
  }

  protected toggleRead(n: AppNotification): void {
    this.svc.markRead(n.id, !n.read);
    this.toast.info(this.i18n.t(n.read ? 'notif.toast.unread' : 'notif.toast.read'));
  }

  protected remove(n: AppNotification): void {
    this.svc.remove(n.id);
    this.toast.success(this.i18n.t('notif.toast.deleted'), this.i18n.l(n.title));
  }

  protected markAll(): void {
    this.svc.markAllRead();
    this.toast.success(this.i18n.t('notif.toast.markedAll'));
  }

  protected async clearAll(): Promise<void> {
    const n = this.all().length;
    if (!n) return;
    const ok = await this.confirm.confirm({
      title: this.i18n.t('notif.clear.title'),
      message: n === 1 ? this.i18n.t('notif.clear.bodyOne') : this.i18n.t('notif.clear.body', { n }),
      confirmText: this.i18n.t('notif.clearAll'),
      tone: 'danger',
      icon: 'trash',
    });
    if (!ok) return;
    this.svc.clearAll();
    this.resetFilters();
    this.toast.success(this.i18n.t('notif.toast.cleared'));
  }
}
