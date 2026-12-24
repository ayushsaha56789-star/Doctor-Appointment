import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, linkedSignal, signal } from '@angular/core';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import { BackendService } from '@core/api/backend.service';
import { ServerStatus } from '@core/api/server-status';
import { ID, Review } from '@models';
import { AuthService } from '@services/auth.service';
import { isApiError } from '@services/db.service';
import { ReviewService } from '@services/review.service';
import { DateLabelPipe, NumPipe } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { Pagination, pageSlice } from '@shared/ui/pagination';
import { Rating } from '@shared/ui/rating';
import { Skeleton } from '@shared/ui/skeleton';
import { formatPercent } from '@shared/utils/format';
import './portal-schedule.i18n';

type Filter = 'all' | 'reply' | '5' | '4' | '3' | '2' | '1';
const PAGE_SIZE = 8;
const REPLY_MIN = 5;
const REPLY_MAX = 600;

/** Reviews about the signed-in doctor: summary, distribution, filters and replies. */
@Component({
  selector: 'me-doctor-reviews-page',
  imports: [TPipe, DateLabelPipe, NumPipe, Avatar, EmptyState, Icon, PageHeader, Pagination, Rating, Skeleton],
  template: `
    <div class="container">
      <me-page-header [title]="'drs.rv.title' | t" [description]="'drs.rv.desc' | t" icon="star" />

      @if (shown(); as d) {
        <div class="summary">
          <section class="card avg" aria-labelledby="rv-avg" animate.enter="anim-fade-up">
            <h2 id="rv-avg" class="label">{{ 'drs.rv.average' | t }}</h2>
            @if (d.reviewCount === 0) {
              <p class="big"><span class="badge primary solid">{{ 'common.new' | t }}</span></p>
              <p class="small muted">{{ 'drs.rv.empty' | t }}</p>
            } @else {
              <p class="big tabular">{{ d.rating | num: 'plain' : 1 }}<span class="out">/5</span></p>
              <me-rating [value]="d.rating" [size]="20" />
              <p class="small muted">{{ 'drs.rv.basedOn' | t: { n: (d.reviewCount | num) } }}</p>
            }
            <p class="small muted">{{ 'drs.rv.written' | t: { n: all().length } }}</p>
          </section>

          <section class="card dist" aria-labelledby="rv-dist" animate.enter="anim-fade-up" style="--i: 1">
            <h2 id="rv-dist" class="label">{{ 'drs.rv.distribution' | t }}</h2>
            <ul class="list-plain bars">
              @for (row of distribution(); track row.stars) {
                <li>
                  <button
                    type="button"
                    class="bar-row"
                    [attr.aria-pressed]="filter() === '' + row.stars"
                    [disabled]="!row.count"
                    (click)="toggleStars(row.stars)"
                  >
                    <span class="stars tabular">{{ row.stars }} <me-icon name="star" [size]="13" /></span>
                    <span class="track" aria-hidden="true"><span class="fill" [style.width.%]="row.pct"></span></span>
                    <span class="n tabular">{{ row.count }}</span>
                    <span class="sr-only">{{ (row.stars === 1 ? 'drs.rv.stars1' : 'drs.rv.starsN') | t: { n: row.stars } }}: {{ row.count }}</span>
                  </button>
                </li>
              }
            </ul>
          </section>

          <section class="card rate" aria-labelledby="rv-rate" animate.enter="anim-fade-up" style="--i: 2">
            <h2 id="rv-rate" class="label">{{ 'drs.rv.replyRate' | t }}</h2>
            <p class="big tabular">{{ replyRateLabel() }}</p>
            <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="replyRatePct()" [attr.aria-label]="'drs.rv.replyRate' | t">
              <span [style.width.%]="replyRatePct()"></span>
            </div>
            @if (needsReply().length) {
              <button type="button" class="btn btn-sm btn-secondary" (click)="setFilter('reply')">
                <me-icon name="message-square" [size]="16" />
                {{ 'drs.rv.replyRateHint' | t: { n: needsReply().length } }}
              </button>
            } @else if (all().length) {
              <p class="small good"><me-icon name="check-check" [size]="16" />{{ 'drs.dash.replied' | t }}</p>
            }
          </section>
        </div>

        @if (all().length) {
          <div class="filters" role="group" [attr.aria-label]="'drs.rv.filter' | t">
            @for (f of filters(); track f.value) {
              <button type="button" class="chip" [attr.aria-pressed]="filter() === f.value" (click)="setFilter(f.value)">
                @if (f.star) {
                  <me-icon name="star" [size]="14" />
                }
                {{ f.label }}
                <span class="cnt tabular">{{ f.count }}</span>
              </button>
            }
          </div>

          <p class="sr-only" aria-live="polite">{{ 'drs.rv.written' | t: { n: filtered().length } }}</p>

          @if (filtered().length) {
            <ul class="list-plain reviews">
              @for (r of visible(); track r.id; let i = $index) {
                <li class="card review" animate.enter="anim-fade-up" [style.--i]="i">
                  <div class="r-head">
                    <me-avatar [name]="r.patientName" [size]="44" />
                    <div class="who">
                      <p class="name">
                        <span class="strong">{{ r.patientName }}</span>
                        @if (r.verified) {
                          <span class="badge success"><me-icon name="badge-check" [size]="13" />{{ 'drs.rv.verified' | t }}</span>
                        }
                        @if (r.status !== 'published') {
                          <span class="badge warning"><me-icon name="shield-check" [size]="13" />{{ 'drs.rv.moderation' | t }}</span>
                        }
                      </p>
                      <p class="meta-row">
                        <me-rating [value]="r.rating" [size]="15" />
                        <span class="small muted">{{ r.date | dateLabel: 'medium' }}</span>
                      </p>
                    </div>
                  </div>
                  @if (r.title) {
                    <h3 class="r-title">{{ r.title }}</h3>
                  }
                  <p class="comment">{{ r.comment }}</p>
                  @if (r.tags.length || r.helpfulCount) {
                    <div class="tags">
                      @for (tag of r.tags; track tag) {
                        <span class="badge outline">{{ tag }}</span>
                      }
                      @if (r.helpfulCount) {
                        <span class="small muted helpful"><me-icon name="thumbs-up" [size]="14" />{{ 'drs.rv.helpful' | t: { n: r.helpfulCount } }}</span>
                      }
                    </div>
                  }

                  @if (editing() === r.id) {
                    <div class="reply-form" animate.enter="anim-fade-up">
                      <label class="field-label" [for]="'reply-' + r.id">{{ 'drs.rv.replyLabel' | t: { name: r.patientName } }}</label>
                      <textarea
                        class="textarea"
                        rows="3"
                        [id]="'reply-' + r.id"
                        [attr.maxlength]="replyMax"
                        [placeholder]="'drs.rv.replyPh' | t"
                        [value]="draft()"
                        [attr.aria-describedby]="'reply-count-' + r.id"
                        (input)="draft.set($any($event.target).value)"
                        (keydown.escape)="cancelEdit()"
                      ></textarea>
                      <div class="reply-actions">
                        <span class="tiny muted tabular" [id]="'reply-count-' + r.id">{{ 'drs.pf.chars' | t: { n: draft().trim().length, max: replyMax } }}</span>
                        <button type="button" class="btn btn-ghost btn-sm" [disabled]="busy() === r.id" (click)="cancelEdit()">{{ 'common.cancel' | t }}</button>
                        <button type="button" class="btn btn-primary btn-sm" [disabled]="!canPost() || busy() === r.id" (click)="post(r)">
                          @if (busy() === r.id) {
                            <span class="spinner" aria-hidden="true"></span>
                          } @else {
                            <me-icon name="send" [size]="16" />
                          }
                          {{ (r.doctorReply ? 'drs.rv.saveReply' : 'drs.rv.post') | t }}
                        </button>
                      </div>
                    </div>
                  } @else if (r.doctorReply; as rep) {
                    <div class="reply" animate.enter="anim-fade-in">
                      <p class="reply-head">
                        <me-icon name="message-square-text" [size]="16" />
                        <span class="strong">{{ 'drs.rv.yourReply' | t }}</span>
                        <span class="tiny muted">{{ rep.date | dateLabel: 'medium' }}</span>
                        <button type="button" class="btn btn-ghost btn-sm edit" [attr.data-review]="r.id" (click)="startEdit(r)">
                          <me-icon name="pencil" [size]="15" />{{ 'drs.rv.editReply' | t }}
                        </button>
                      </p>
                      <p class="reply-text">{{ rep.text }}</p>
                    </div>
                  } @else {
                    <div class="r-foot">
                      <span class="badge warning dot">{{ 'drs.dash.needsReply' | t }}</span>
                      <button type="button" class="btn btn-secondary btn-sm" [attr.data-review]="r.id" (click)="startEdit(r)">
                        <me-icon name="message-square" [size]="16" />{{ 'drs.rv.reply' | t }}
                      </button>
                    </div>
                  }
                </li>
              }
            </ul>
            @if (filtered().length > pageSize) {
              <me-pagination [total]="filtered().length" [pageSize]="pageSize" [(page)]="page" />
            }
          } @else {
            <me-empty-state icon="filter" [title]="'drs.rv.noMatch' | t" [message]="'drs.rv.noMatchMsg' | t" compact>
              <button type="button" class="btn btn-secondary" (click)="setFilter('all')">{{ 'drs.rv.showAll' | t }}</button>
            </me-empty-state>
          }
        } @else {
          <me-empty-state icon="star" [title]="'drs.rv.empty' | t" [message]="'drs.rv.emptyMsg' | t: { n: windowDays }" />
        }
      } @else {
        <div class="summary">
          <me-skeleton variant="stat" [count]="3" />
        </div>
        <me-skeleton variant="list" [count]="4" />
      }
    </div>
  `,
  styles: `
    @use 'mixins' as *;
    .summary {
      display: grid;
      gap: 1rem;
      margin-bottom: 1.25rem;
      @include up(md) {
        grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.4fr) minmax(0, 0.9fr);
      }
    }
    .summary > .card {
      display: grid;
      align-content: start;
      gap: 0.4rem;
    }
    .label {
      margin: 0 0 0.25rem;
      font-size: 0.85rem;
      font-weight: 650;
      color: var(--text-muted);
      text-transform: none;
    }
    .big {
      margin: 0;
      font-size: 2.25rem;
      font-weight: 750;
      line-height: 1.1;
      letter-spacing: -0.02em;
      .out {
        font-size: 1rem;
        color: var(--text-muted);
        font-weight: 600;
        margin-left: 0.15rem;
      }
    }
    .avg p,
    .rate p {
      margin: 0;
    }
    .good {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      color: var(--success);
      font-weight: 600;
    }
    .rate .btn {
      justify-self: start;
      margin-top: 0.4rem;
    }
    .bars {
      display: grid;
      gap: 0.2rem;
    }
    .bar-row {
      display: grid;
      grid-template-columns: 2.6rem minmax(0, 1fr) 2.2rem;
      align-items: center;
      gap: 0.6rem;
      width: 100%;
      padding: 0.3rem 0.4rem;
      border: 0;
      border-radius: var(--radius-sm);
      background: transparent;
      color: var(--text);
      font: inherit;
      cursor: pointer;
      transition: background-color var(--dur-2) var(--ease-out);
      &:hover:not(:disabled) {
        background: var(--surface-2);
      }
      &[aria-pressed='true'] {
        background: var(--primary-soft);
      }
      &:disabled {
        cursor: default;
        opacity: 0.55;
      }
    }
    .stars {
      display: inline-flex;
      align-items: center;
      gap: 0.2rem;
      font-weight: 650;
      font-size: 0.88rem;
      me-icon {
        color: var(--warning);
      }
    }
    .track {
      height: 0.6rem;
      border-radius: var(--radius-full);
      background: var(--surface-2);
      overflow: hidden;
    }
    .fill {
      display: block;
      height: 100%;
      border-radius: inherit;
      background: var(--warning);
      transition: width var(--dur-3) var(--ease-out);
    }
    .n {
      text-align: right;
      font-size: 0.85rem;
      color: var(--text-muted);
      font-weight: 600;
    }
    .filters {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      margin-bottom: 1rem;
    }
    .cnt {
      font-size: 0.78rem;
      opacity: 0.75;
    }
    .reviews {
      display: grid;
      gap: 0.85rem;
      margin-bottom: 1rem;
    }
    .review {
      display: grid;
      gap: 0.6rem;
    }
    .r-head {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .who {
      min-width: 0;
      p {
        margin: 0;
      }
    }
    .name {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem 0.5rem;
    }
    .meta-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
      margin-top: 0.15rem !important;
    }
    .r-title {
      margin: 0;
      font-size: 1rem;
    }
    .comment {
      margin: 0;
      color: var(--text-2);
      line-height: 1.6;
      overflow-wrap: anywhere;
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem;
    }
    .helpful {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      margin-left: auto;
    }
    .reply {
      padding: 0.75rem 0.9rem;
      border-left: 3px solid var(--primary);
      border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
      background: var(--surface-2);
    }
    .reply-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
      margin: 0;
      me-icon {
        color: var(--primary);
      }
      .edit {
        margin-left: auto;
      }
    }
    .reply-text {
      margin: 0.35rem 0 0;
      line-height: 1.55;
      overflow-wrap: anywhere;
    }
    .reply-form {
      display: grid;
      gap: 0.45rem;
      padding-top: 0.25rem;
    }
    .reply-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 0.5rem;
      > .tiny {
        margin-right: auto;
      }
    }
    .r-foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      padding-top: 0.6rem;
      border-top: 1px solid var(--border);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorReviewsPage {
  private readonly reviews = inject(ReviewService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly backend = inject(BackendService);
  protected readonly doctor = inject(AuthService).doctor;
  /** With the server, until the reviews have been read. */
  private readonly loaded = signal(!this.backend.isApi());
  protected readonly shown = computed(() => (this.loaded() ? this.doctor() : undefined));
  protected readonly windowDays = this.backend.config()?.policies.reviewWindowDays ?? POLICIES.reviewWindowDays;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly replyMax = REPLY_MAX;

  protected readonly all = this.reviews.aboutMe;
  protected readonly filter = signal<Filter>('all');
  protected readonly page = linkedSignal({ source: this.filter, computation: () => 1 });
  protected readonly editing = signal<ID | null>(null);
  protected readonly draft = signal('');
  protected readonly busy = signal<ID | null>(null);

  constructor() {
    void this.load();
    // With the server: read again when it answers after it couldn't be reached.
    inject(DestroyRef).onDestroy(inject(ServerStatus).onBack(() => void this.reviews.loadAboutMe().catch(() => undefined)));
  }

  private async load(): Promise<void> {
    if (this.loaded()) return;
    try {
      await this.reviews.loadAboutMe();
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.loaded.set(true);
    }
  }

  protected readonly needsReply = computed(() => this.all().filter((r) => !r.doctorReply));
  protected readonly replyRate = computed(() => {
    const n = this.all().length;
    return n ? (n - this.needsReply().length) / n : 0;
  });
  protected readonly replyRatePct = computed(() => Math.round(this.replyRate() * 100));
  protected readonly replyRateLabel = computed(() => formatPercent(this.replyRatePct(), this.i18n.lang()));

  protected readonly distribution = computed(() => {
    const list = this.all();
    const max = Math.max(1, ...[5, 4, 3, 2, 1].map((s) => list.filter((r) => r.rating === s).length));
    return [5, 4, 3, 2, 1].map((stars) => {
      const count = list.filter((r) => r.rating === stars).length;
      return { stars, count, pct: (count / max) * 100 };
    });
  });

  protected readonly filters = computed(() => {
    this.i18n.lang();
    const dist = this.distribution();
    return [
      { value: 'all' as Filter, label: this.i18n.t('common.all'), count: this.all().length, star: false },
      { value: 'reply' as Filter, label: this.i18n.t('drs.rv.needsReply'), count: this.needsReply().length, star: false },
      ...dist.map((d) => ({ value: String(d.stars) as Filter, label: String(d.stars), count: d.count, star: true })),
    ];
  });

  protected readonly filtered = computed<Review[]>(() => {
    const f = this.filter();
    const list = this.all();
    if (f === 'all') return list;
    if (f === 'reply') return list.filter((r) => !r.doctorReply);
    return list.filter((r) => r.rating === Number(f));
  });
  protected readonly visible = computed(() => pageSlice(this.filtered(), this.page(), PAGE_SIZE));

  protected readonly canPost = computed(() => {
    const len = this.draft().trim().length;
    return len >= REPLY_MIN && len <= REPLY_MAX;
  });

  protected setFilter(f: Filter): void {
    this.filter.set(f);
  }

  protected toggleStars(stars: number): void {
    const f = String(stars) as Filter;
    this.filter.update((cur) => (cur === f ? 'all' : f));
  }

  protected startEdit(r: Review): void {
    this.editing.set(r.id);
    this.draft.set(r.doctorReply?.text ?? '');
    queueMicrotask(() => document.getElementById('reply-' + r.id)?.focus());
  }

  protected cancelEdit(): void {
    const id = this.editing();
    this.editing.set(null);
    this.draft.set('');
    if (id) queueMicrotask(() => document.querySelector<HTMLElement>(`[data-review="${id}"]`)?.focus());
  }

  protected async post(r: Review): Promise<void> {
    if (!this.canPost() || this.busy()) return;
    this.busy.set(r.id);
    try {
      await this.reviews.reply(r.id, this.draft());
      this.editing.set(null);
      this.draft.set('');
      this.toast.success(this.i18n.t('drs.rv.posted'), this.i18n.t('drs.rv.postedMsg'));
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.busy.set(null);
    }
  }
}
