import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { BackendService } from '@core/api/backend.service';
import { ClockService } from '@core/clock.service';
import { ConfirmService } from '@core/confirm.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { ActivityLog, Role, Tone } from '@models';
import { AdminService, adminQuery } from '@services/admin.service';
import { UserService } from '@services/user.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { Pagination } from '@shared/ui/pagination';
import { SearchInput } from '@shared/ui/search-input';
import { Skeleton } from '@shared/ui/skeleton';
import { timeOf } from '@shared/utils/format';
import { AdminLoadFailed } from './admin-load-failed';
import { injectServerExport, serverList } from './admin-server';
import { actionLabel, injectCsvExport, localDate, matches } from './admin-utils';
import './admin-activity.i18n';

const PAGE_SIZE = 15;
type Level = ActivityLog['level'];
type ActorRole = ActivityLog['actorRole'];

const LEVELS: readonly Level[] = ['info', 'warning', 'critical'];
const ACTORS: readonly ActorRole[] = ['patient', 'doctor', 'admin', 'system'];
const LEVEL_ICON: Record<Level, string> = { info: 'info', warning: 'triangle-alert', critical: 'shield-alert' };
const LEVEL_TONE: Record<Level, Tone> = { info: 'blue', warning: 'amber', critical: 'red' };
const ROLE_BADGE: Record<ActorRole, string> = { patient: 'info', doctor: 'primary', admin: 'purple', system: 'outline' };

interface Row {
  e: ActivityLog;
  label: string;
  day: string;
}

/**
 * Admin: the platform activity log with level / actor / day filters and CSV export. In the
 * browser-only demo it can be cleared; the server's log can only be added to.
 */
@Component({
  selector: 'me-activity-page',
  imports: [TPipe, FORMAT_PIPES, AdminLoadFailed, Avatar, EmptyState, Icon, PageHeader, Pagination, SearchInput, Skeleton],
  template: `
    <div class="container">
      <me-page-header
        [title]="'adm.activity.title' | t"
        [description]="'adm.activity.desc' | t"
        [eyebrow]="'adm.eyebrow' | t"
        icon="activity"
        tone="blue"
        [crumbs]="crumbs()"
      >
        <button type="button" class="btn btn-secondary" (click)="exportCsv()">
          <me-icon name="download" />{{ 'adm.exportCsv' | t }}
        </button>
        @if (!api()) {
          <button type="button" class="btn btn-danger-soft" [disabled]="!users.activity().length" (click)="clearLog()">
            <me-icon name="trash" />{{ 'adm.activity.clear' | t }}
          </button>
        }
      </me-page-header>

      <div class="levels" role="group" [attr.aria-label]="'adm.activity.levels' | t">
        @for (c of levelTiles(); track c.value; let i = $index) {
          <button
            type="button"
            class="level-tile"
            [attr.data-tone]="c.tone"
            [attr.aria-pressed]="level() === c.value"
            (click)="level.set(c.value)"
            animate.enter="anim-fade-up"
            [style.--i]="i"
          >
            <span class="icon-tile sm" [class]="c.tone"><me-icon [name]="c.icon" [size]="18" /></span>
            <span class="lt-text">
              <span class="lt-count">{{ waiting() ? '—' : (c.count | num) }}</span>
              <span class="lt-label">{{ c.label }}</span>
            </span>
          </button>
        }
      </div>

      <div class="card filter-card">
        <div class="filters">
          <div class="field wide">
            <span class="field-label" aria-hidden="true">{{ 'adm.search' | t }}</span>
            <me-search-input [(value)]="q" [label]="'adm.activity.searchLabel' | t" [placeholder]="'adm.activity.searchPh' | t" />
          </div>
          <div class="field">
            <label class="field-label" for="act-level">{{ 'adm.col.level' | t }}</label>
            <select id="act-level" class="select" (change)="level.set($any($event.target).value)">
              <option value="" [selected]="level() === ''">{{ 'adm.allLevels' | t }}</option>
              @for (l of levels; track l) {
                <option [value]="l" [selected]="level() === l">{{ 'adm.level.' + l | t }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="act-actor">{{ 'adm.col.actor' | t }}</label>
            <select id="act-actor" class="select" (change)="actor.set($any($event.target).value)">
              <option value="" [selected]="actor() === ''">{{ 'adm.activity.allActors' | t }}</option>
              @for (r of actors; track r) {
                <option [value]="r" [selected]="actor() === r">{{ roleLabel(r) }}</option>
              }
            </select>
          </div>
          <div class="field">
            <label class="field-label" for="act-day">{{ 'adm.activity.day' | t }}</label>
            <input
              id="act-day"
              class="input"
              type="date"
              [value]="day()"
              [max]="clock.today()"
              (change)="day.set($any($event.target).value)"
            />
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
        <div class="card log-card"><me-skeleton variant="list" [count]="6" /></div>
      } @else if (groups().length) {
        <div class="card log-card">
          @for (g of groups(); track g.day) {
            <section class="day-group" [attr.aria-labelledby]="'day-' + g.day">
              <h2 class="day-head" [id]="'day-' + g.day">
                <span>{{ g.day | dateLabel: 'relative' }}</span>
                <span class="day-full">{{ g.day | dateLabel: 'long' }}</span>
              </h2>
              <ol class="log">
                @for (r of g.rows; track r.e.id; let i = $index) {
                  <li class="entry" [attr.data-level]="r.e.level" animate.enter="anim-fade-up" [style.--i]="i">
                    <span class="icon-tile sm lv" [class]="levelTone(r.e.level)" [attr.title]="'adm.level.' + r.e.level | t">
                      <me-icon [name]="levelIcon(r.e.level)" [size]="18" />
                      <span class="sr-only">{{ 'adm.level.' + r.e.level | t }}</span>
                    </span>
                    <div class="body">
                      <p class="line">
                        <span class="act">{{ r.label }}</span>
                        @if (r.e.target) {
                          <span class="target">{{ r.e.target }}</span>
                        }
                        @if (r.e.level !== 'info') {
                          <span class="badge" [class.warning]="r.e.level === 'warning'" [class.danger]="r.e.level === 'critical'" aria-hidden="true">
                            {{ 'adm.level.' + r.e.level | t }}
                          </span>
                        }
                      </p>
                      @if (r.e.details) {
                        <p class="details">{{ r.e.details }}</p>
                      }
                      <p class="meta">
                        @if (r.e.actorRole === 'system') {
                          <span class="sys-av" aria-hidden="true"><me-icon name="bot" [size]="14" /></span>
                        } @else {
                          <me-avatar [name]="r.e.actorName" [size]="22" />
                        }
                        <span class="actor">{{ r.e.actorName }}</span>
                        <span class="badge" [class]="roleBadge(r.e.actorRole)">{{ roleLabel(r.e.actorRole) }}</span>
                      </p>
                    </div>
                    <time class="when" [attr.datetime]="r.e.at" [attr.title]="r.e.at | dateTime">
                      <span class="ago">{{ r.e.at | timeAgo }}</span>
                      <span class="clock">{{ clockOf(r.e.at) | time12 }}</span>
                    </time>
                  </li>
                }
              </ol>
            </section>
          }
        </div>
        <me-pagination class="pager" [total]="total()" [pageSize]="pageSize" [(page)]="page" />
      } @else {
        <div class="card">
          @if (anyEntries()) {
            <me-empty-state icon="search-x" [title]="'adm.noMatch' | t" [message]="'adm.noMatchHint' | t">
              <button type="button" class="btn btn-secondary btn-sm" (click)="clearFilters()">{{ 'adm.clearFilters' | t }}</button>
            </me-empty-state>
          } @else {
            <me-empty-state icon="history" [title]="'adm.activity.empty' | t" [message]="'adm.activity.emptyMsg' | t" />
          }
        </div>
      }

      <p class="sim-line storage"><me-icon name="info" [size]="16" />{{ (api() ? 'adm.activity.storageServer' : 'adm.activity.storage') | t }}</p>
    </div>
  `,
  styleUrl: './admin.scss',
  styles: `
    .levels {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.65rem;
      margin-bottom: 1rem;
      @media (min-width: 48rem) {
        grid-template-columns: repeat(4, minmax(0, 1fr));
      }
    }
    .level-tile {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem 0.9rem;
      border: 1.5px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      color: var(--text);
      text-align: left;
      cursor: pointer;
      box-shadow: var(--shadow-xs);
      transition:
        border-color var(--dur-2) var(--ease-out),
        box-shadow var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-out),
        background-color var(--dur-2) var(--ease-out);
      &:hover {
        border-color: var(--border-strong);
        box-shadow: var(--shadow-sm);
        transform: translateY(-1px);
      }
      &:active {
        transform: translateY(0);
      }
      &[aria-pressed='true'] {
        border-color: var(--primary);
        background: color-mix(in srgb, var(--primary) 7%, var(--surface));
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 16%, transparent);
      }
      &[data-tone='amber'][aria-pressed='true'] {
        border-color: var(--warning);
        background: color-mix(in srgb, var(--warning) 8%, var(--surface));
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--warning) 18%, transparent);
      }
      &[data-tone='red'][aria-pressed='true'] {
        border-color: var(--danger);
        background: color-mix(in srgb, var(--danger) 7%, var(--surface));
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--danger) 16%, transparent);
      }
    }
    .lt-text {
      display: grid;
      min-width: 0;
    }
    .lt-count {
      font-size: 1.25rem;
      font-weight: 750;
      line-height: 1.15;
      font-variant-numeric: tabular-nums;
    }
    .lt-label {
      color: var(--text-muted);
      font-size: 0.82rem;
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .log-card {
      padding: 0;
      overflow: hidden;
    }
    .day-group + .day-group {
      border-top: 1px solid var(--border);
    }
    .day-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.25rem 0.6rem;
      margin: 0;
      padding: 0.65rem 1.1rem;
      background: var(--surface-2);
      border-bottom: 1px solid var(--border);
      font-size: 0.85rem;
      font-weight: 700;
      letter-spacing: 0.02em;
      color: var(--text);
    }
    .day-full {
      color: var(--text-muted);
      font-weight: 500;
    }
    .log {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .entry {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: start;
      gap: 0.85rem;
      padding: 0.85rem 1.1rem;
      border-left: 3px solid transparent;
      transition: background-color var(--dur-2) var(--ease-out);
      &:hover {
        background: var(--surface-2);
      }
      & + .entry {
        border-top: 1px dashed var(--border);
      }
      &[data-level='warning'] {
        border-left-color: var(--warning);
      }
      &[data-level='critical'] {
        border-left-color: var(--danger);
      }
    }
    .body {
      min-width: 0;
    }
    .line {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.3rem 0.5rem;
      margin: 0;
      line-height: 1.35;
    }
    .act {
      font-weight: 650;
      color: var(--text);
    }
    .target {
      color: var(--text-2, var(--text));
      overflow-wrap: anywhere;
      &::before {
        content: '·';
        margin-right: 0.5rem;
        color: var(--text-faint);
      }
    }
    .details {
      margin: 0.2rem 0 0;
      color: var(--text-muted);
      font-size: 0.86rem;
      overflow-wrap: anywhere;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
      margin: 0.45rem 0 0;
      font-size: 0.82rem;
      color: var(--text-muted);
      .badge {
        min-height: 1.3rem;
        padding: 0 0.5rem;
        font-size: 0.7rem;
      }
    }
    .actor {
      font-weight: 600;
      color: var(--text);
    }
    .sys-av {
      display: inline-grid;
      place-items: center;
      width: 22px;
      height: 22px;
      border-radius: 50%;
      background: var(--surface-3);
      color: var(--text-muted);
    }
    .when {
      display: grid;
      justify-items: end;
      gap: 0.1rem;
      white-space: nowrap;
      font-size: 0.82rem;
      cursor: help;
    }
    .ago {
      font-weight: 600;
      color: var(--text);
    }
    .clock {
      color: var(--text-muted);
      font-variant-numeric: tabular-nums;
    }
    @media (max-width: 35.99rem) {
      .entry {
        grid-template-columns: auto minmax(0, 1fr);
        padding: 0.8rem 0.9rem;
      }
      .when {
        grid-column: 2;
        grid-row: 2;
        display: flex;
        justify-content: flex-start;
        gap: 0.5rem;
      }
      .day-head {
        padding: 0.6rem 0.9rem;
      }
      .target {
        flex-basis: 100%;
        &::before {
          display: none;
        }
      }
    }
    #act-day {
      // Same box as the selects beside it (0.6rem padding, 1.5 line, 1.5px borders), never below the touch target.
      height: max(var(--control-h), calc(2.7rem + 3px));
      padding-block: 0;
    }
    .pager {
      margin-top: 1rem;
    }
    .storage {
      margin-top: 1.25rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ActivityPage {
  protected readonly users = inject(UserService);
  protected readonly clock = inject(ClockService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly exportRows = injectCsvExport();
  private readonly serverExport = injectServerExport();
  private readonly admin = inject(AdminService);
  protected readonly api = inject(BackendService).isApi;

  protected readonly pageSize = PAGE_SIZE;
  protected readonly levels = LEVELS;
  protected readonly actors = ACTORS;
  protected readonly q = signal('');
  protected readonly level = signal<'' | Level>('');
  protected readonly actor = signal<'' | ActorRole>('');
  protected readonly day = signal('');
  protected readonly page = linkedSignal({
    source: () => `${this.q()}|${this.level()}|${this.actor()}|${this.day()}`,
    computation: () => 1,
  });

  protected readonly crumbs = computed(() => [
    { label: this.i18n.t('adm.crumb.dashboard'), link: '/admin/dashboard' },
    { label: this.i18n.t('adm.activity.title') },
  ]);

  /** The filters as the server takes them. */
  private readonly filters = computed(() => adminQuery({ level: this.level(), role: this.actor(), day: this.day(), q: this.q().trim() }));

  /** With the server: the current page, filtered there. */
  protected readonly list = serverList(
    () => (this.api() ? { ...this.filters(), page: this.page() - 1, size: PAGE_SIZE } : null),
    (q, signal) => this.admin.activity(q, signal),
  );

  /** With the server, before its first answer. */
  protected readonly waiting = computed(() => this.api() && !this.list.value());

  /** Every entry with its translated label and local day, so search and grouping share one pass (with the server: this page). */
  private readonly rows = computed<Row[]>(() => {
    this.i18n.lang();
    const entries = this.api() ? (this.list.value()?.items ?? []) : this.users.activity();
    return entries.map((e) => ({ e, label: actionLabel(this.i18n, e.action), day: localDate(e.at) }));
  });

  protected readonly levelTiles = computed(() => {
    const server = this.api() ? this.list.value()?.levels : undefined;
    const all = this.users.activity();
    const count = (l: Level) => (this.api() ? (server?.[l] ?? 0) : all.filter((e) => e.level === l).length);
    const total = this.api() ? LEVELS.reduce((n, l) => n + count(l), 0) : all.length;
    return [
      { value: '' as const, label: this.i18n.t('adm.activity.all'), icon: 'activity', tone: 'teal' as Tone, count: total },
      ...LEVELS.map((l) => ({ value: l, label: this.i18n.t('adm.level.' + l), icon: LEVEL_ICON[l], tone: LEVEL_TONE[l], count: count(l) })),
    ];
  });

  protected readonly filtered = computed(() => {
    if (this.api()) return this.rows();
    const q = this.q();
    const level = this.level();
    const actor = this.actor();
    const day = this.day();
    return this.rows().filter(
      (r) =>
        (!level || r.e.level === level) &&
        (!actor || r.e.actorRole === actor) &&
        (!day || r.day === day) &&
        matches(q, r.label, r.e.target, r.e.details, r.e.actorName),
    );
  });

  /** How many entries match. */
  protected readonly total = computed(() => (this.api() ? (this.list.value()?.total ?? 0) : this.filtered().length));

  /** Whether there is any entry at all, so an empty list can say whether the filters hid them. */
  protected readonly anyEntries = computed(() => (this.api() ? this.hasFilters() : this.users.activity().length > 0));

  /** The current page, grouped by local day. */
  protected readonly groups = computed(() => {
    const rows = this.filtered();
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    const page = Math.min(this.page(), pages);
    const groups: { day: string; rows: Row[] }[] = [];
    for (const r of this.api() ? rows : rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)) {
      const last = groups.at(-1);
      if (last?.day === r.day) last.rows.push(r);
      else groups.push({ day: r.day, rows: [r] });
    }
    return groups;
  });

  protected readonly hasFilters = computed(() => !!(this.q() || this.level() || this.actor() || this.day()));

  protected levelIcon(l: Level): string {
    return LEVEL_ICON[l];
  }

  protected levelTone(l: Level): string {
    return LEVEL_TONE[l];
  }

  protected roleBadge(r: ActorRole): string {
    return ROLE_BADGE[r];
  }

  protected roleLabel(r: ActorRole): string {
    return this.i18n.t(r === 'system' ? 'adm.role.system' : 'role.' + (r satisfies Role));
  }

  protected clockOf(at: string) {
    return timeOf(at);
  }

  protected clearFilters(): void {
    this.q.set('');
    this.level.set('');
    this.actor.set('');
    this.day.set('');
  }

  protected exportCsv(): void {
    if (this.api()) {
      void this.serverExport('activity', this.filters(), this.total());
      return;
    }
    const t = (k: string) => this.i18n.t(k);
    this.exportRows(
      'activity',
      [t('adm.col.when'), t('adm.col.level'), t('adm.col.action'), t('adm.col.target'), t('adm.activity.details'), t('adm.col.actor'), t('adm.col.role')],
      this.filtered().map((r) => [r.e.at, t('adm.level.' + r.e.level), r.label, r.e.target, r.e.details, r.e.actorName, this.roleLabel(r.e.actorRole)]),
      t('adm.activity.csvName'),
    );
  }

  protected async clearLog(): Promise<void> {
    const n = this.users.activity().length;
    const ok = await this.confirm.confirm({
      title: this.i18n.t('adm.activity.confirmTitle'),
      message: this.i18n.t('adm.activity.confirmMsg', { n }),
      confirmText: this.i18n.t('adm.activity.clear'),
      cancelText: this.i18n.t('common.cancel'),
      tone: 'danger',
      icon: 'trash',
    });
    if (!ok) return;
    this.users.clearActivity();
    this.clearFilters();
    this.toast.success(this.i18n.t('adm.activity.cleared'), this.i18n.t('adm.activity.clearedMsg', { n }));
  }
}
