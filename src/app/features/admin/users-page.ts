import { ChangeDetectionStrategy, Component, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { isApiError } from '@core/api/api-error';
import { BackendService } from '@core/api/backend.service';
import { ConfirmService } from '@core/confirm.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { Role, User } from '@models';
import { type AdminUser, AdminService, adminQuery } from '@services/admin.service';
import { AuthService } from '@services/auth.service';
import { ApiError } from '@services/db.service';
import { UserService } from '@services/user.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { PageHeader } from '@shared/ui/page-header';
import { Pagination } from '@shared/ui/pagination';
import { SearchInput } from '@shared/ui/search-input';
import { Skeleton } from '@shared/ui/skeleton';
import { StatusBadge } from '@shared/ui/status-badge';
import { Tooltip } from '@shared/ui/tooltip';
import { AdminLoadFailed } from './admin-load-failed';
import { serverList } from './admin-server';
import { matches } from './admin-utils';
import './admin-users.i18n';

const PAGE_SIZE = 10;
const ROLE_TONE: Record<Role, string> = { patient: 'info', doctor: 'primary', admin: 'purple' };
const ROLE_ICON: Record<Role, string> = { patient: 'user-round', doctor: 'stethoscope', admin: 'shield-check' };

/** An account as the table shows it (from the server's page, or the browser's list). */
type UserRow = Pick<User | AdminUser, 'id' | 'role' | 'name' | 'email' | 'status' | 'createdAt' | 'lastLoginAt'>;

/**
 * Admin: every account with role and status, activate / suspend and password reset. With the
 * server, the list is filtered and paged by `/api/admin/users`; suspending signs the account out
 * everywhere, and a reset records a link in the email outbox instead of showing a password.
 */
@Component({
  selector: 'me-users-page',
  imports: [TPipe, FORMAT_PIPES, AdminLoadFailed, Avatar, EmptyState, Icon, Modal, PageHeader, Pagination, SearchInput, Skeleton, StatusBadge, Tooltip],
  template: `
    <div class="container">
      <me-page-header
        [title]="'adm.users.title' | t"
        [description]="(api() ? 'adm.users.descApi' : 'adm.users.desc') | t"
        [eyebrow]="'adm.eyebrow' | t"
        icon="user-cog"
        tone="purple"
        [crumbs]="crumbs()"
      />

      <div class="chips" role="group" [attr.aria-label]="'adm.col.role' | t">
        @for (c of roleChips(); track c.value; let i = $index) {
          <button
            type="button"
            class="chip"
            [attr.aria-pressed]="role() === c.value"
            (click)="role.set(c.value)"
            animate.enter="anim-fade-up"
            [style.--i]="i"
          >
            <me-icon [name]="c.icon" [size]="16" />
            {{ c.label }}
            @if (!waiting()) {
              <span class="chip-count">{{ c.count | num }}</span>
            }
          </button>
        }
      </div>

      <div class="card filter-card">
        <div class="filters">
          <div class="field wide">
            <span class="field-label" aria-hidden="true">{{ 'adm.search' | t }}</span>
            <me-search-input [(value)]="q" [label]="'adm.users.searchLabel' | t" [placeholder]="'adm.users.searchPh' | t" />
          </div>
          <div class="field">
            <label class="field-label" for="us-role">{{ 'adm.col.role' | t }}</label>
            <select id="us-role" class="select" (change)="role.set($any($event.target).value)">
              <option value="" [selected]="role() === ''">{{ 'adm.allRoles' | t }}</option>
              @for (r of roles; track r) {
                <option [value]="r" [selected]="role() === r">{{ 'role.' + r | t }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="us-status">{{ 'adm.col.status' | t }}</label>
            <select id="us-status" class="select" (change)="status.set($any($event.target).value)">
              <option value="" [selected]="status() === ''">{{ 'adm.allStatuses' | t }}</option>
              <option value="active" [selected]="status() === 'active'">{{ 'status.active' | t }}</option>
              <option value="suspended" [selected]="status() === 'suspended'">{{ 'status.suspended' | t }}</option>
            </select>
          </div>
        </div>
      </div>

      <div class="toolbar">
        <p class="result-line" aria-live="polite">
          @if (!waiting()) {
            {{ total() === 1 ? ('adm.resultOne' | t) : ('adm.resultCount' | t: { n: (total() | num) }) }}
          }
        </p>
        @if (hasFilters()) {
          <button type="button" class="btn btn-ghost btn-sm" (click)="clearFilters()">
            <me-icon name="x" [size]="16" />{{ 'adm.clearFilters' | t }}
          </button>
        }
      </div>

      @if (list.failed() && !list.value()) {
        <me-admin-load-failed (retry)="list.reload()" />
      } @else if (waiting()) {
        <div class="card" aria-busy="true"><me-skeleton variant="list" [count]="6" /></div>
      } @else if (pageRows().length) {
        <div class="table-wrap rtable" [attr.aria-busy]="list.loading()">
          <table class="table">
            <caption class="sr-only">{{ 'adm.users.title' | t }}</caption>
            <thead>
              <tr>
                <th scope="col">{{ 'adm.col.name' | t }}</th>
                <th scope="col">{{ 'adm.col.role' | t }}</th>
                <th scope="col">{{ 'adm.col.status' | t }}</th>
                <th scope="col">{{ 'adm.users.created' | t }}</th>
                <th scope="col">{{ 'adm.col.lastLogin' | t }}</th>
                <th scope="col"><span class="sr-only">{{ 'adm.col.actions' | t }}</span></th>
              </tr>
            </thead>
            <tbody>
              @for (u of pageRows(); track u.id; let i = $index) {
                <tr [style.--i]="i" [class.is-self]="u.id === meId()">
                  <td class="lead-cell">
                    <div class="person">
                      <me-avatar [name]="u.name" [size]="38" />
                      <span class="min0">
                        <span class="name">
                          {{ u.name }}
                          @if (u.id === meId()) {
                            <span class="badge solid you" [attr.title]="'adm.users.selfHint' | t">{{ 'adm.you' | t }}</span>
                          }
                        </span>
                        <span class="sub">{{ u.email }}</span>
                      </span>
                    </div>
                  </td>
                  <td [attr.data-label]="'adm.col.role' | t">
                    <span class="badge" [class]="roleTone(u.role)">
                      <me-icon [name]="roleIcon(u.role)" [size]="14" />{{ 'role.' + u.role | t }}
                    </span>
                  </td>
                  <td [attr.data-label]="'adm.col.status' | t"><me-status-badge [status]="u.status" /></td>
                  <td [attr.data-label]="'adm.users.created' | t"><span class="nowrap">{{ u.createdAt | dateLabel: 'medium' }}</span></td>
                  <td [attr.data-label]="'adm.col.lastLogin' | t">
                    @if (u.lastLoginAt) {
                      <time class="nowrap" [attr.datetime]="u.lastLoginAt" [attr.title]="u.lastLoginAt | dateTime">{{ u.lastLoginAt | timeAgo }}</time>
                    } @else {
                      <span class="muted">{{ 'adm.never' | t }}</span>
                    }
                  </td>
                  <td class="actions-cell">
                    <div class="row-actions">
                      <button
                        type="button"
                        class="btn btn-sm"
                        [class.btn-danger-soft]="u.status === 'active'"
                        [class.btn-soft]="u.status !== 'active'"
                        [disabled]="busy().has(u.id)"
                        [attr.aria-busy]="busy().has(u.id)"
                        [attr.aria-label]="(u.status === 'active' ? 'adm.users.suspendFor' : 'adm.users.activateFor') | t: { name: u.name }"
                        (click)="toggle(u)"
                      >
                        @if (busy().has(u.id)) {
                          <span class="spinner" aria-hidden="true"></span>
                        } @else {
                          <me-icon [name]="u.status === 'active' ? 'ban' : 'user-check'" [size]="16" />
                        }
                        {{ (u.status === 'active' ? 'adm.users.suspend' : 'adm.users.activate') | t }}
                      </button>
                      <button
                        type="button"
                        class="btn btn-ghost btn-sm compact-btn"
                        [disabled]="resetting().has(u.id)"
                        [attr.aria-busy]="resetting().has(u.id)"
                        [attr.aria-label]="'adm.users.resetFor' | t: { name: u.name }"
                        [meTooltip]="'adm.users.reset' | t"
                        (click)="reset(u)"
                      >
                        @if (resetting().has(u.id)) {
                          <span class="spinner" aria-hidden="true"></span>
                        } @else {
                          <me-icon name="key-round" [size]="16" />
                        }
                        <span class="m-only">{{ 'adm.users.reset' | t }}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        <me-pagination class="pager" [total]="total()" [pageSize]="pageSize" [(page)]="page" />
      } @else {
        <div class="card">
          <me-empty-state icon="search-x" [title]="(anyAccounts() ? 'adm.noMatch' : 'adm.users.empty') | t" [message]="'adm.noMatchHint' | t">
            @if (hasFilters()) {
              <button type="button" class="btn btn-secondary btn-sm" (click)="clearFilters()">{{ 'adm.clearFilters' | t }}</button>
            }
          </me-empty-state>
        </div>
      }
    </div>

    <me-modal
      [open]="!!revealed()"
      (openChange)="onModal($event)"
      size="sm"
      [title]="'adm.users.resetDone' | t"
      [subtitle]="'adm.users.resetModalSub' | t"
      icon="key-round"
      tone="amber"
    >
      @if (revealed(); as r) {
        <div class="pw-reveal">
          <p class="for">{{ 'adm.users.newPasswordFor' | t: { name: r.name } }}</p>
          <div class="pw-box">
            <code class="pw" data-testid="demo-password">{{ r.password }}</code>
            <button type="button" class="btn btn-secondary btn-sm" (click)="copy(r.password)" data-autofocus>
              <me-icon [name]="copied() ? 'check' : 'copy'" [size]="16" />
              {{ (copied() ? 'common.copied' : 'adm.users.copy') | t }}
            </button>
          </div>
          <div class="alert warning" role="note">
            <me-icon name="triangle-alert" [size]="20" />
            <div>
              <p class="strong">{{ 'adm.users.demoOnly' | t }}</p>
              <p class="small">{{ 'adm.users.inAppOnly' | t }}</p>
            </div>
          </div>
        </div>
      }
      <div modal-footer class="foot-row">
        <button type="button" class="btn btn-primary" (click)="revealed.set(null)">{{ 'common.done' | t }}</button>
      </div>
    </me-modal>
  `,
  styleUrl: './admin.scss',
  styles: `
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      margin-bottom: 1rem;
    }
    .chip-count {
      min-width: 1.6rem;
      padding: 0 0.4rem;
      border-radius: var(--radius-full);
      background: var(--surface-2);
      color: var(--text-muted);
      font-size: 0.78rem;
      font-weight: 700;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }
    .chip[aria-pressed='true'] .chip-count {
      background: color-mix(in srgb, currentColor 16%, transparent);
      color: inherit;
    }
    .min0 {
      min-width: 0;
    }
    .name .you {
      margin-left: 0.35rem;
      min-height: 1.3rem;
      padding: 0 0.5rem;
      font-size: 0.7rem;
      vertical-align: 0.1em;
    }
    // Desktop: "Reset password" is an icon button with a tooltip; phone cards keep the label.
    .compact-btn {
      width: 2.25rem;
      padding-inline: 0;
      justify-content: center;
    }
    @media (max-width: 47.99rem) {
      .compact-btn {
        width: auto;
        padding-inline: 0.75rem;
      }
    }
    @media (min-width: 48rem) {
      .m-only {
        display: none;
      }
    }
    @media (min-width: 64rem) {
      .rtable td.lead-cell {
        min-width: 19.5rem;
      }
      .row-actions {
        flex-wrap: nowrap;
      }
    }
    tr.is-self {
      background: color-mix(in srgb, var(--primary) 5%, transparent);
    }
    .pager {
      margin-top: 1rem;
    }
    .pw-reveal {
      display: grid;
      gap: 1rem;
    }
    .for {
      margin: 0;
      font-weight: 600;
    }
    .pw-box {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding: 0.85rem 1rem;
      border: 1.5px dashed var(--border-strong);
      border-radius: var(--radius);
      background: var(--surface-2);
      animation: me-pop var(--dur-4) var(--ease-spring) both;
    }
    .pw {
      font-family: var(--font-mono);
      font-size: 1.35rem;
      font-weight: 700;
      letter-spacing: 0.06em;
      color: var(--text);
      user-select: all;
    }
    .alert p {
      margin: 0;
    }
    .alert .small {
      margin-top: 0.25rem;
      color: var(--text-muted);
    }
    .foot-row {
      display: flex;
      justify-content: flex-end;
      width: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsersPage {
  private readonly users = inject(UserService);
  private readonly admin = inject(AdminService);
  private readonly auth = inject(AuthService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  protected readonly api = inject(BackendService).isApi;

  protected readonly pageSize = PAGE_SIZE;
  protected readonly roles: readonly Role[] = ['patient', 'doctor', 'admin'];
  protected readonly q = signal('');
  protected readonly role = signal<'' | Role>('');
  protected readonly status = signal<'' | User['status']>('');
  protected readonly page = linkedSignal({ source: () => `${this.q()}|${this.role()}|${this.status()}`, computation: () => 1 });
  protected readonly busy = signal<ReadonlySet<string>>(new Set());
  protected readonly resetting = signal<ReadonlySet<string>>(new Set());
  protected readonly revealed = signal<{ name: string; password: string } | null>(null);
  protected readonly copied = signal(false);
  protected readonly meId = computed(() => this.auth.user()?.id ?? null);

  /** With the server: this page of accounts, and how many of each role match the other filters. */
  protected readonly list = serverList(
    () =>
      this.api()
        ? { ...adminQuery({ role: this.role(), status: this.status(), q: this.q().trim() }), page: this.page() - 1, size: PAGE_SIZE }
        : null,
    (q, signal) => this.admin.users(q, signal),
  );
  protected readonly waiting = computed(() => this.api() && !this.list.value());

  protected readonly crumbs = computed(() => [
    { label: this.i18n.t('adm.crumb.dashboard'), link: '/admin/dashboard' },
    { label: this.i18n.t('adm.users.title') },
  ]);

  private readonly roleCounts = computed<Record<'all' | Role, number>>(() => {
    if (this.api()) return this.list.value()?.roles ?? { all: 0, patient: 0, doctor: 0, admin: 0 };
    const all = this.users.users();
    const count = (r: Role) => all.filter((u) => u.role === r).length;
    return { all: all.length, patient: count('patient'), doctor: count('doctor'), admin: count('admin') };
  });

  protected readonly roleChips = computed(() => {
    const n = this.roleCounts();
    return [
      { value: '' as const, label: this.i18n.t('adm.users.all'), icon: 'users', count: n.all },
      { value: 'patient' as const, label: this.i18n.t('adm.users.patients'), icon: ROLE_ICON.patient, count: n.patient },
      { value: 'doctor' as const, label: this.i18n.t('adm.users.doctors'), icon: ROLE_ICON.doctor, count: n.doctor },
      { value: 'admin' as const, label: this.i18n.t('adm.users.admins'), icon: ROLE_ICON.admin, count: n.admin },
    ];
  });

  /** Whether there are accounts at all (for the empty state's title). */
  protected readonly anyAccounts = computed(() => (this.api() ? this.roleCounts().all > 0 || this.hasFilters() : this.users.users().length > 0));

  private readonly filtered = computed(() => {
    if (this.api()) return [];
    const q = this.q();
    const role = this.role();
    const status = this.status();
    return this.users.users().filter((u) => (!role || u.role === role) && (!status || u.status === status) && matches(q, u.name, u.email, u.phone));
  });

  protected readonly total = computed(() => (this.api() ? (this.list.value()?.total ?? 0) : this.filtered().length));

  protected readonly pageRows = computed<readonly UserRow[]>(() => {
    if (this.api()) return this.list.value()?.items ?? [];
    const rows = this.filtered();
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    const page = Math.min(this.page(), pages);
    return rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  });

  protected readonly hasFilters = computed(() => !!(this.q() || this.role() || this.status()));

  constructor() {
    // With the server: a change can empty the last page (suspending its only match); show the one before.
    effect(() => {
      const v = this.list.value();
      if (v && !v.items.length && v.total > 0) this.page.set(Math.ceil(v.total / PAGE_SIZE));
    });
  }

  protected roleTone(role: Role): string {
    return ROLE_TONE[role];
  }

  protected roleIcon(role: Role): string {
    return ROLE_ICON[role];
  }

  protected clearFilters(): void {
    this.q.set('');
    this.role.set('');
    this.status.set('');
  }

  protected onModal(open: boolean): void {
    if (!open) this.revealed.set(null);
  }

  protected async toggle(u: UserRow): Promise<void> {
    const suspend = u.status === 'active';
    // Your own account: let the service answer, so the reason is shown.
    if (u.id !== this.meId()) {
      const ok = await this.confirm.confirm({
        title: this.i18n.t(suspend ? 'adm.users.confirmSuspendTitle' : 'adm.users.confirmActivateTitle', { name: u.name }),
        message: this.i18n.t(suspend ? (this.api() ? 'adm.users.confirmSuspendMsgApi' : 'adm.users.confirmSuspendMsg') : 'adm.users.confirmActivateMsg'),
        confirmText: this.i18n.t(suspend ? 'adm.users.suspend' : 'adm.users.activate'),
        cancelText: this.i18n.t('common.cancel'),
        tone: suspend ? 'danger' : 'primary',
        icon: suspend ? 'ban' : 'user-check',
      });
      if (!ok) return;
    }
    update(this.busy, u.id, true);
    try {
      if (this.api()) await this.admin.setUserStatus(u.id, suspend ? 'suspended' : 'active');
      else await this.users.setStatus(u.id, suspend ? 'suspended' : 'active');
      this.toast.success(this.i18n.t(suspend ? 'adm.users.suspended' : 'adm.users.activated'), u.name);
    } catch (err) {
      this.toast.error(this.i18n.t('adm.users.notAllowed'), this.reason(err));
    } finally {
      update(this.busy, u.id, false);
      if (this.api()) this.list.reload();
    }
  }

  protected async reset(u: UserRow): Promise<void> {
    const api = this.api();
    const ok = await this.confirm.confirm({
      title: this.i18n.t(api ? 'adm.users.confirmLinkTitle' : 'adm.users.confirmResetTitle', { name: u.name }),
      message: this.i18n.t(api ? 'adm.users.confirmLinkMsg' : 'adm.users.confirmResetMsg'),
      confirmText: this.i18n.t(api ? 'adm.users.sendLink' : 'adm.users.reset'),
      cancelText: this.i18n.t('common.cancel'),
      tone: 'primary',
      icon: 'key-round',
    });
    if (!ok) return;
    update(this.resetting, u.id, true);
    try {
      if (api) {
        await this.admin.sendPasswordReset(u.id);
        this.toast.success(this.i18n.t('adm.users.linkRecorded'), this.i18n.t('adm.users.linkRecordedMsg', { name: u.name }));
      } else {
        const password = await this.users.resetPassword(u.id);
        this.copied.set(false);
        this.revealed.set({ name: u.name, password });
      }
    } catch (err) {
      this.toast.error(this.reason(err));
    } finally {
      update(this.resetting, u.id, false);
    }
  }

  private reason(err: unknown): string {
    return err instanceof ApiError || isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic');
  }

  protected async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(true);
      this.toast.success(this.i18n.t('common.copied'));
    } catch {
      this.toast.warning(this.i18n.t('adm.users.copyFailed'));
    }
  }
}

function update(sig: ReturnType<typeof signal<ReadonlySet<string>>>, id: string, on: boolean): void {
  sig.update((s) => {
    const next = new Set(s);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  });
}
