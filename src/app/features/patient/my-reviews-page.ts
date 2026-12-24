import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ConfirmService } from '@core/confirm.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import { BackendService } from '@core/api/backend.service';
import { ServerStatus } from '@core/api/server-status';
import type { Review } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { DbService, isApiError } from '@services/db.service';
import { ReviewService, type ReviewDoctorInfo, type ReviewTarget } from '@services/review.service';
import { Reveal } from '@shared/directives/reveal';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Menu } from '@shared/ui/menu';
import { PageHeader } from '@shared/ui/page-header';
import { Rating } from '@shared/ui/rating';
import { Skeleton } from '@shared/ui/skeleton';
import { StatusBadge } from '@shared/ui/status-badge';
import { map } from 'rxjs';
import { reviewTagLabel } from './patient-health.i18n';
import { ReviewsForm } from './reviews-form';

/** /patient/reviews: visits waiting for a review, and the reviews you wrote. */
@Component({
  selector: 'me-my-reviews-page',
  imports: [RouterLink, TPipe, ...FORMAT_PIPES, Reveal, DoctorPortrait, EmptyState, Icon, Menu, PageHeader, Rating, Skeleton, StatusBadge, ReviewsForm],
  template: `
    <div class="container">
      <me-page-header [title]="'myrev.title' | t" [description]="'myrev.subtitle' | t" icon="star" tone="amber">
        <p header-meta class="small muted window"><me-icon name="hourglass" [size]="15" /> {{ 'myrev.window' | t: { n: windowDays } }}</p>
      </me-page-header>

      @if (!ready()) {
        <me-skeleton variant="stat" [count]="3" />
        <me-skeleton variant="card" [count]="3" />
      } @else {
        <ul class="stats list-plain" role="list">
          <li meReveal [revealIndex]="0">
            <span class="icon-tile sm amber"><me-icon name="star" [size]="18" /></span>
            <span><strong class="tabular">{{ reviews().length }}</strong><span class="small muted">{{ 'myrev.stat.written' | t }}</span></span>
          </li>
          <li meReveal [revealIndex]="1">
            <span class="icon-tile sm green"><me-icon name="thumbs-up" [size]="18" /></span>
            <span>
              <strong class="tabular">{{ average() === null ? '–' : (average()! | num: 'plain' : 1) }}</strong>
              <span class="small muted">{{ 'myrev.stat.avg' | t }}</span>
            </span>
          </li>
          <li meReveal [revealIndex]="2" [class.pulse]="awaiting().length > 0">
            <span class="icon-tile sm"><me-icon name="notebook-pen" [size]="18" /></span>
            <span><strong class="tabular">{{ awaiting().length }}</strong><span class="small muted">{{ 'myrev.stat.awaiting' | t }}</span></span>
          </li>
        </ul>

        <section class="block" aria-labelledby="myrev-awaiting">
          <h2 class="section-title" id="myrev-awaiting">
            <span class="icon-tile sm"><me-icon name="notebook-pen" [size]="16" /></span>
            {{ 'myrev.awaiting' | t }}
            @if (awaiting().length) {<span class="count-pill">{{ awaiting().length }}</span>}
          </h2>
          @if (awaiting().length) {
            <ul class="list-plain awaiting" role="list">
              @for (w of awaiting(); track w.visit.appointmentId; let i = $index) {
                <li class="card await" meReveal [revealIndex]="i" animate.leave="anim-fade-out">
                  @if (w.doctor; as d) {
                    <me-doctor-portrait [seed]="d.portrait" [gender]="d.gender" [size]="56" />
                  }
                  <div class="await-body">
                    <strong>{{ w.doctor?.name }}</strong>
                    <span class="small muted">{{ specialty(w.doctor) }}</span>
                    <span class="small meta">
                      <span><me-icon name="calendar-check" [size]="14" /> {{ 'myrev.visited' | t: { date: (w.visit.date | dateLabel) } }}</span>
                      <span><me-icon [name]="w.visit.mode === 'video' ? 'video' : 'hospital'" [size]="14" /> {{ 'mode.' + w.visit.mode | t }}</span>
                      @if (w.visit.forMember) {
                        <span class="badge primary">{{ 'myrev.forMember' | t: { name: w.visit.patientName } }}</span>
                      }
                    </span>
                    <span class="tiny left" [class.urgent]="w.daysLeft <= 3">
                      <me-icon name="hourglass" [size]="13" />
                      {{
                        w.daysLeft <= 0
                          ? ('myrev.lastDay' | t)
                          : w.daysLeft === 1
                            ? ('myrev.oneDayLeft' | t)
                            : ('myrev.daysLeft' | t: { n: w.daysLeft })
                      }}
                    </span>
                  </div>
                  <button type="button" class="btn btn-primary" (click)="write(w)" [attr.aria-label]="'myrev.writeFor' | t: { name: w.doctor?.name ?? '' }">
                    <me-icon name="pencil" [size]="17" /> {{ 'myrev.write' | t }}
                  </button>
                </li>
              }
            </ul>
          } @else {
            <p class="caught-up small muted"><me-icon name="circle-check" [size]="18" /> {{ 'myrev.awaitingEmpty' | t }}</p>
          }
          @if (expired() > 0) {
            <p class="tiny muted expired">
              <me-icon name="info" [size]="14" />
              {{ expired() === 1 ? ('myrev.expiredOne' | t: { days: windowDays }) : ('myrev.expired' | t: { n: expired(), days: windowDays }) }}
            </p>
          }
        </section>

        <section class="block" aria-labelledby="myrev-yours">
          <h2 class="section-title" id="myrev-yours">
            <span class="icon-tile sm amber"><me-icon name="star" [size]="16" /></span>
            {{ 'myrev.yours' | t }}
            @if (reviews().length) {<span class="count-pill">{{ reviews().length }}</span>}
          </h2>
          @if (reviews().length) {
            <ul class="list-plain reviews" role="list">
              @for (v of reviews(); track v.r.id; let i = $index) {
                <li class="card review" [class.fresh]="fresh() === v.r.id" meReveal [revealIndex]="i % 6" animate.leave="anim-fade-out">
                  <header class="rev-head">
                    @if (v.doctor; as d) {
                      <me-doctor-portrait [seed]="d.portrait" [gender]="d.gender" [size]="44" />
                    }
                    <div class="rev-who">
                      @if (v.doctor; as d) {
                        <a class="doc-link" [routerLink]="['/doctors', d.id]">{{ d.name }}</a>
                      }
                      <span class="small muted">{{ specialty(v.doctor) }}</span>
                    </div>
                    <me-menu [label]="'common.actions' | t" icon="more-vertical" align="end">
                      <button type="button" class="me-menu-item" (click)="edit(v.r)" [attr.aria-label]="'myrev.editAria' | t: { name: v.doctor?.name ?? '' }">
                        <me-icon name="pencil" [size]="16" /> {{ 'common.edit' | t }}
                      </button>
                      @if (v.doctor; as d) {
                        <a class="me-menu-item" [routerLink]="['/doctors', d.id]"><me-icon name="external-link" [size]="16" /> {{ 'myrev.viewDoctor' | t }}</a>
                      }
                      <button type="button" class="me-menu-item danger" (click)="remove(v)" [attr.aria-label]="'myrev.deleteAria' | t: { name: v.doctor?.name ?? '' }">
                        <me-icon name="trash" [size]="16" /> {{ 'common.delete' | t }}
                      </button>
                    </me-menu>
                  </header>

                  <div class="rev-rating">
                    <me-rating [value]="v.r.rating" [size]="18" />
                    <span class="small strong">{{ 'rating.' + v.r.rating | t }}</span>
                    @if (v.r.status !== 'published') {
                      <me-status-badge [status]="v.r.status" />
                    }
                  </div>
                  @if (v.r.status === 'hidden' || v.r.status === 'flagged') {
                    <p class="tiny muted">{{ 'myrev.hiddenNote' | t }}</p>
                  }

                  @if (v.r.title) {
                    <h3 class="rev-title">{{ v.r.title }}</h3>
                  }
                  <p class="rev-text">{{ v.r.comment }}</p>

                  @if (v.r.tags.length) {
                    <ul class="list-plain rev-tags" role="list">
                      @for (tag of v.r.tags; track tag) {
                        <li class="badge outline"><me-icon name="check" [size]="12" /> {{ tagLabel(tag) }}</li>
                      }
                    </ul>
                  }

                  @if (v.r.doctorReply; as reply) {
                    <div class="reply">
                      <p class="small strong"><me-icon name="message-square-text" [size]="15" /> {{ 'myrev.reply' | t: { name: v.doctor?.name ?? '' } }}</p>
                      <p class="small">{{ reply.text }}</p>
                      <p class="tiny muted">{{ reply.date | dateLabel }}</p>
                    </div>
                  }

                  <footer class="rev-foot tiny muted">
                    <span>{{ 'myrev.written' | t: { date: (v.r.date | dateLabel) } }}</span>
                    @if (v.visit) {
                      <span>· {{ 'myrev.forVisit' | t: { date: (v.visit.date | dateLabel) } }}</span>
                      @if (v.visit.forMember) {
                        <span>· {{ 'myrev.forMember' | t: { name: v.visit.patientName } }}</span>
                      }
                    }
                    @if (v.r.verified) {
                      <span class="verified"><me-icon name="badge-check" [size]="14" /> {{ 'myrev.verified' | t }}</span>
                    }
                    @if (v.r.helpfulCount > 0) {
                      <span class="helpful"><me-icon name="thumbs-up" [size]="13" /> {{ 'myrev.helpful' | t: { n: v.r.helpfulCount } }}</span>
                    }
                  </footer>
                </li>
              }
            </ul>
          } @else {
            <me-empty-state icon="star" tone="amber" [title]="'myrev.empty.title' | t" [message]="'myrev.empty.body' | t" compact>
              <a class="btn btn-secondary" routerLink="/patient/appointments"><me-icon name="calendar-check" [size]="17" /> {{ 'shell.nav.appointments' | t }}</a>
            </me-empty-state>
          }
        </section>
      }
    </div>

    <me-reviews-form [open]="formOpen()" (openChange)="onFormOpen($event)" [target]="target()" [review]="editing()" (saved)="onSaved($event)" />
  `,
  styles: `
    :host {
      display: block;
    }
    .window {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      margin: 0.5rem 0 0;
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 0.75rem;
      margin-bottom: 1.5rem;
      li {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        padding: 0.85rem 1rem;
        border: 1px solid var(--border);
        border-radius: var(--radius-lg);
        background: var(--surface);
        box-shadow: var(--shadow-xs);
        > span:last-child {
          display: grid;
          line-height: 1.2;
        }
        strong {
          font-size: 1.35rem;
        }
        &.pulse {
          border-color: color-mix(in srgb, var(--primary) 35%, var(--border));
        }
      }
    }
    .block + .block {
      margin-top: 2rem;
    }
    .section-title {
      display: flex;
      align-items: center;
      gap: 0.6rem;
      margin: 0 0 0.85rem;
      font-size: 1.1rem;
    }
    .awaiting {
      display: grid;
      gap: 0.7rem;
    }
    .await {
      display: flex;
      align-items: center;
      gap: 1rem;
      padding: 0.95rem 1.1rem;
      border-left: 4px solid var(--warning);
    }
    .await-body {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 0.15rem;
      justify-items: start;
    }
    .meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.3rem 0.85rem;
      color: var(--text-2);
      margin-top: 0.15rem;
      > span {
        display: inline-flex;
        align-items: center;
        gap: 0.3rem;
      }
    }
    .left {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      margin-top: 0.2rem;
      font-weight: 600;
      color: var(--text-muted);
      &.urgent {
        color: var(--danger);
      }
    }
    .caught-up {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.9rem 1rem;
      margin: 0;
      border: 1px dashed var(--border-strong);
      border-radius: var(--radius-lg);
      me-icon {
        color: var(--success);
      }
    }
    .expired {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: 0.75rem 0 0;
    }
    .reviews {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
      gap: 0.9rem;
      align-items: start;
    }
    .review {
      display: grid;
      gap: 0.6rem;
      padding: 1rem 1.1rem;
      &.fresh {
        animation: fresh 1.6s var(--ease-out);
      }
    }
    @keyframes fresh {
      0%,
      40% {
        box-shadow: 0 0 0 3px var(--warning-soft), var(--shadow-md);
        border-color: var(--warning);
      }
    }
    .rev-head {
      display: flex;
      align-items: center;
      gap: 0.7rem;
    }
    .rev-who {
      flex: 1;
      min-width: 0;
      display: grid;
    }
    .doc-link {
      font-weight: 700;
      color: var(--text);
      text-decoration: none;
      &:hover {
        color: var(--primary);
        text-decoration: underline;
      }
    }
    .rev-rating {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .rev-title {
      margin: 0;
      font-size: 1rem;
      overflow-wrap: anywhere;
    }
    .rev-text {
      margin: 0;
      color: var(--text-2);
      line-height: 1.6;
      overflow-wrap: anywhere;
      white-space: pre-line;
    }
    .rev-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    .reply {
      padding: 0.7rem 0.85rem;
      border-left: 3px solid var(--primary);
      border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
      background: var(--primary-soft);
      p {
        margin: 0;
      }
      p + p {
        margin-top: 0.25rem;
      }
      .strong {
        display: flex;
        align-items: center;
        gap: 0.35rem;
        color: var(--primary-strong);
      }
    }
    .rev-foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem 0.5rem;
      padding-top: 0.55rem;
      border-top: 1px solid var(--border);
      .verified,
      .helpful {
        display: inline-flex;
        align-items: center;
        gap: 0.25rem;
      }
      .verified {
        color: var(--success);
        font-weight: 600;
      }
    }
    @media (max-width: 599.98px) {
      .stats {
        gap: 0.5rem;
        li {
          flex-direction: column;
          align-items: flex-start;
          gap: 0.4rem;
          padding: 0.7rem;
          strong {
            font-size: 1.15rem;
          }
        }
      }
      .await {
        flex-wrap: wrap;
        align-items: flex-start;
        .btn {
          width: 100%;
        }
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyReviewsPage {
  private readonly db = inject(DbService);
  private readonly svc = inject(ReviewService);
  private readonly appts = inject(AppointmentService);
  private readonly backend = inject(BackendService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  /** With the server, until the reviews have been read. */
  private readonly loaded = signal(!this.backend.isApi());
  protected readonly ready = computed(() => this.db.ready() && this.loaded());
  protected readonly windowDays = this.backend.config()?.policies.reviewWindowDays ?? POLICIES.reviewWindowDays;

  protected tagLabel(tag: string): string {
    return reviewTagLabel(this.i18n, tag);
  }

  protected specialty(d: ReviewDoctorInfo | undefined): string {
    return d?.specialist ? this.i18n.l(d.specialist) : '';
  }

  protected readonly awaiting = this.svc.awaiting;
  protected readonly expired = this.svc.expired;
  protected readonly average = this.svc.myAverage;
  protected readonly reviews = computed(() => this.svc.myReviews().map((m) => ({ r: m.review, doctor: m.doctor, visit: m.visit })));

  // ── Form ───────────────────────────────────────────────────
  protected readonly formOpen = signal(false);
  protected readonly target = signal<ReviewTarget | null>(null);
  protected readonly editing = signal<Review | null>(null);
  protected readonly fresh = signal<string | null>(null);

  private readonly writeParam = toSignal(this.route.queryParamMap.pipe(map((p) => p.get('write'))), {
    initialValue: this.route.snapshot.queryParamMap.get('write'),
  });

  constructor() {
    void this.load();
    // With the server: read again when it answers after it couldn't be reached.
    inject(DestroyRef).onDestroy(inject(ServerStatus).onBack(() => void this.svc.loadMine().catch(() => undefined)));
    effect(() => {
      const id = this.writeParam();
      if (!id || !this.ready()) return;
      untracked(() => this.openFromLink(id));
    });
  }

  private async load(): Promise<void> {
    if (this.loaded()) return;
    try {
      await this.svc.loadMine();
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.loaded.set(true);
    }
  }

  /** `?write=<appointmentId>` from a visit or notification. */
  private openFromLink(id: string): void {
    if (this.formOpen()) return;
    const existing = this.svc.myReviews().find((m) => (m.visit?.appointmentId ?? m.review.appointmentId) === id);
    if (existing) {
      this.edit(existing.review);
      return;
    }
    const target = this.awaiting().find((w) => w.visit.appointmentId === id);
    if (target) {
      this.write(target);
      return;
    }
    // Why it can't be reviewed, when the visit is at hand (the server only lists those that can).
    const a = this.appts.mine().find((x) => x.id === id);
    if (!a) {
      this.toast.error(this.i18n.t(this.backend.isApi() ? 'myrev.invalid.unavailable' : 'myrev.invalid.notFound', { n: this.windowDays }));
    } else if (a.status !== 'completed') {
      this.toast.warning(this.i18n.t('myrev.invalid.notCompleted'));
    } else {
      this.toast.warning(this.i18n.t('myrev.invalid.expired', { n: this.windowDays }));
    }
    this.clearParam();
  }

  private clearParam(): void {
    if (!this.route.snapshot.queryParamMap.has('write')) return;
    void this.router.navigate([], { relativeTo: this.route, queryParams: { write: null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected write(t: ReviewTarget): void {
    this.editing.set(null);
    this.target.set(t);
    this.formOpen.set(true);
  }

  protected edit(r: Review): void {
    this.target.set(null);
    this.editing.set(r);
    this.formOpen.set(true);
  }

  protected onFormOpen(open: boolean): void {
    this.formOpen.set(open);
    if (!open) this.clearParam();
  }

  protected onSaved(r: Review | null): void {
    if (!r) return;
    this.fresh.set(r.id);
    setTimeout(() => this.fresh.set(null), 1800);
  }

  protected async remove(v: { r: Review; doctor?: ReviewDoctorInfo }): Promise<void> {
    const ok = await this.confirm.confirm({
      title: this.i18n.t('myrev.del.title'),
      message: this.i18n.t('myrev.del.body', { doctor: v.doctor?.name ?? '' }),
      confirmText: this.i18n.t('common.delete'),
      tone: 'danger',
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await this.svc.remove(v.r.id);
      this.toast.success(this.i18n.t('myrev.toast.deleted'));
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    }
  }
}
