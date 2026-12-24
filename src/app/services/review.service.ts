import { Injectable, computed, inject, signal } from '@angular/core';
import { ApiClient, type QueryValue } from '@core/api/api-client';
import type { Page } from '@core/api/api-types';
import { BackendService } from '@core/api/backend.service';
import { ClockService } from '@core/clock.service';
import { POLICIES } from '@core/policies';
import type { Appointment, ConsultMode, Doctor, ID, ISODate, L10n, PortraitSeed, Review, ReviewStatus } from '@models';
import { daysBetween, toISODate } from '@shared/utils/dates';
import { uid } from '@shared/utils/ids';
import { AppointmentService } from './appointment.service';
import { AuthService } from './auth.service';
import { ApiError, DbService, isApiError, latency } from './db.service';
import { DoctorService } from './doctor.service';
import { NotificationService } from './notification.service';

export interface ReviewInput {
  rating: Review['rating'];
  title?: string;
  comment: string;
  tags: string[];
}

export const REVIEW_TAGS = ['Explains clearly', 'On time', 'Friendly', 'Patient listener', 'Thorough', 'Good follow-up', 'Clean clinic', 'Value for money'];

/** A doctor as the review lists show them. */
export interface ReviewDoctorInfo {
  id: ID;
  name: string;
  gender: Doctor['gender'];
  portrait: PortraitSeed;
  /** "Cardiologist" …, when known. */
  specialist?: L10n;
}

/** The visit a review is about, or one waiting for a review. */
export interface ReviewVisitInfo {
  appointmentId: ID;
  date: ISODate;
  mode: ConsultMode;
  /** Who the visit was for. */
  patientName: string;
  /** For a family member rather than the account holder. */
  forMember: boolean;
}

/** A completed visit that can still be reviewed. */
export interface ReviewTarget {
  visit: ReviewVisitInfo;
  doctor?: ReviewDoctorInfo;
  /** Days left to write it; 0 on the last day. */
  daysLeft: number;
}

/** One of the signed-in patient's reviews, with its doctor and visit. */
export interface MyReview {
  review: Review;
  doctor?: ReviewDoctorInfo;
  visit?: ReviewVisitInfo;
}

// ---- The server's shapes (see the backend's review package) ---------------------------

interface ServerDoctor {
  id: ID;
  name: string;
  gender: Doctor['gender'];
  portrait: PortraitSeed;
  specialist?: L10n;
}

interface ServerVisit {
  appointmentId: ID;
  code: string;
  date: ISODate;
  time: string;
  mode: ConsultMode;
  patientName: string;
  forMember: boolean;
}

interface ServerReviewText {
  id: ID;
  rating: Review['rating'];
  title?: string;
  comment: string;
  tags?: string[];
  date: ISODate;
  helpfulCount: number;
  verified: boolean;
  doctorReply?: { text: string; date: ISODate };
}

interface PatientReviewView extends ServerReviewText {
  doctor: ServerDoctor;
  status: ReviewStatus;
  visit: ServerVisit;
  version: number;
}

interface PatientReviewPage {
  reviews: PatientReviewView[];
  awaiting: { visit: ServerVisit; doctor: ServerDoctor; daysLeft: number }[];
  expired: number;
  average?: number;
}

interface PublicReviewView extends ServerReviewText {
  doctorId: ID;
  patientName: string;
}

interface PublicReviewPage extends Page<PublicReviewView> {
  rating: number;
  reviewCount: number;
}

interface DoctorReviewView extends ServerReviewText {
  appointmentId?: ID;
  patientName: string;
  status: ReviewStatus;
  version: number;
}

interface DoctorReviewPage extends Page<DoctorReviewView> {
  rating: number;
  reviewCount: number;
}

interface HelpfulVote {
  reviewId: ID;
  helpfulCount: number;
  voted: boolean;
}

/** The largest page the server sends; lists are read whole, a page at a time. */
const API_PAGE_SIZE = 50;
/** A guard: a doctor has far fewer reviews than this many pages. */
const MAX_PAGES = 40;

/** The patient's reviews as the server last sent them, for the account that asked. */
interface MineState {
  owner: ID;
  awaiting: ReviewTarget[];
  expired: number;
  info: ReadonlyMap<ID, { doctor: ReviewDoctorInfo; visit: ReviewVisitInfo }>;
}

const NO_VOTES: ReadonlySet<ID> = new Set();

/**
 * Patient reviews. Each change keeps the doctor's rating and count in step.
 *
 * With the server, lists are loaded into the cache (`loadMine`, `loadAboutMe`,
 * `loadForDoctor`) and every change goes through the API. The server keeps the
 * ratings, tells the doctor and the patient, and holds texts with contact details
 * for an admin to check.
 */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationService);
  private readonly backend = inject(BackendService);
  private readonly api = inject(ApiClient);
  private readonly appts = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly clock = inject(ClockService);

  /** API mode: the version of each review last read, sent back when editing it. */
  private readonly versions = new Map<ID, number>();
  private readonly mineState = signal<MineState | null>(null);
  private readonly votes = signal<{ owner: ID; ids: ReadonlySet<ID> } | null>(null);
  /** API mode: the shown reviews the signed-in account wrote (the server's list has no author ids). */
  private readonly written = signal<{ owner: ID; ids: ReadonlySet<ID> } | null>(null);
  /** API mode: each doctor's rating and count from the server's last answer. */
  private readonly ratings = signal<Readonly<Record<ID, { rating: number; reviewCount: number }>>>({});

  readonly all = computed(() => [...this.db.select('reviews')()].sort((a, b) => b.date.localeCompare(a.date)));
  readonly mine = computed(() => {
    if (this.backend.isApi()) {
      const state = this.mineLoaded();
      return state ? this.all().filter((r) => state.info.has(r.id)) : [];
    }
    const id = this.auth.patient()?.id;
    return id ? this.all().filter((r) => r.patientId === id) : [];
  });
  /** Reviews of the signed-in doctor. */
  readonly aboutMe = computed(() => {
    const id = this.auth.doctor()?.id;
    return id ? this.all().filter((r) => r.doctorId === id && r.status !== 'hidden') : [];
  });

  /** The patient's reviews with the doctor and the visit each is about. */
  readonly myReviews = computed<MyReview[]>(() => {
    if (this.backend.isApi()) {
      const info = this.mineLoaded()?.info;
      return this.mine().map((review) => ({ review, ...info?.get(review.id) }));
    }
    return this.mine().map((review) => ({
      review,
      doctor: this.doctorInfo(review.doctorId),
      visit: this.visitOf(review.appointmentId ? this.appts.byId(review.appointmentId) : undefined),
    }));
  });

  /** The patient's completed visits that can still be reviewed, newest first. */
  readonly awaiting = computed<ReviewTarget[]>(() => {
    if (this.backend.isApi()) return this.mineLoaded()?.awaiting ?? [];
    const today = this.clock.today();
    return this.appts
      .mine()
      .filter((a) => this.appts.canReview(a))
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((a) => ({
        visit: this.visitOf(a)!,
        doctor: this.doctorInfo(a.doctorId),
        daysLeft: POLICIES.reviewWindowDays - daysBetween(a.date, today),
      }));
  });

  /** Completed visits whose time to write a review has run out. */
  readonly expired = computed(() => {
    if (this.backend.isApi()) return this.mineLoaded()?.expired ?? 0;
    return this.appts.mine().filter((a) => a.status === 'completed' && !a.reviewId && !this.appts.canReview(a)).length;
  });

  /** The average of the stars the patient gave, or `null` before the first review. */
  readonly myAverage = computed(() => {
    const list = this.mine();
    return list.length ? Math.round((list.reduce((s, r) => s + r.rating, 0) / list.length) * 10) / 10 : null;
  });

  /** Reviews the signed-in account marked as helpful (one vote each). */
  readonly voted = computed(() => {
    const v = this.votes();
    return v && v.owner === this.owner() ? v.ids : NO_VOTES;
  });

  /** Whether the signed-in account can mark a review as helpful: not its own review, nor one of its own profile. */
  canVote(r: Review): boolean {
    const user = this.auth.user();
    if (user?.doctorId && user.doctorId === r.doctorId) return false;
    if (user?.patientId && user.patientId === r.patientId) return false;
    const w = this.written();
    return !(w && w.owner === this.owner() && w.ids.has(r.id));
  }

  /** What the server sent for the account now signed in (another account's answer is ignored). */
  private readonly mineLoaded = computed(() => {
    const state = this.mineState();
    return state && state.owner === this.auth.user()?.id ? state : null;
  });

  forDoctor(doctorId: ID): Review[] {
    return this.all().filter((r) => r.doctorId === doctorId && r.status === 'published');
  }

  byId(id: ID | null | undefined): Review | undefined {
    return id ? this.all().find((r) => r.id === id) : undefined;
  }

  /** Count of each star value, 5 → 1. */
  distribution(doctorId: ID): { stars: number; count: number }[] {
    const list = this.forDoctor(doctorId);
    return [5, 4, 3, 2, 1].map((stars) => ({ stars, count: list.filter((r) => r.rating === stars).length }));
  }

  /** The doctor's rating as last known (the server's, with it). */
  ratingOf(doctorId: ID): number | undefined {
    return this.ratings()[doctorId]?.rating ?? this.doctors.byId(doctorId)?.rating;
  }

  // ---- Loading (API mode; the browser-only demo has everything already) -----------------

  /** The signed-in patient's reviews, the visits waiting for one and how many were missed. */
  async loadMine(): Promise<void> {
    if (!this.backend.isApi()) return;
    const owner = this.auth.user()?.id;
    if (!owner) return;
    const page = await this.api.get<PatientReviewPage>('/api/patient/reviews');
    if (this.auth.user()?.id !== owner) return;
    const info = new Map(page.reviews.map((r) => [r.id, { doctor: toDoctorInfo(r.doctor), visit: toVisitInfo(r.visit) }]));
    const before = this.mineLoaded()?.info;
    if (before) this.db.update('reviews', (list) => list.filter((r) => !before.has(r.id) || info.has(r.id)));
    this.keep(page.reviews.map((r) => this.fromPatientView(r)));
    for (const r of page.reviews) this.versions.set(r.id, r.version);
    this.mineState.set({
      owner,
      awaiting: page.awaiting.map((w) => ({ visit: toVisitInfo(w.visit), doctor: toDoctorInfo(w.doctor), daysLeft: w.daysLeft })),
      expired: page.expired,
      info,
    });
  }

  /** Reviews of the signed-in doctor (all but those an admin hid). */
  async loadAboutMe(): Promise<void> {
    if (!this.backend.isApi()) return;
    const doctorId = this.auth.doctor()?.id;
    if (!doctorId) return;
    const { first, items } = await this.everyPage<DoctorReviewView, DoctorReviewPage>('/api/doctor/reviews');
    if (this.auth.doctor()?.id !== doctorId) return;
    const ids = new Set(items.map((r) => r.id));
    this.db.update('reviews', (list) => list.filter((r) => r.doctorId !== doctorId || ids.has(r.id)));
    this.keep(items.map((r) => this.fromDoctorView(r, doctorId)));
    for (const r of items) this.versions.set(r.id, r.version);
    this.keepRating(doctorId, first.rating, first.reviewCount);
  }

  /** A doctor's published reviews, and which of them the signed-in account marked as helpful or wrote. */
  async loadForDoctor(doctorId: ID): Promise<void> {
    if (!this.backend.isApi()) return;
    const path = `/api/doctors/${encodeURIComponent(doctorId)}/reviews`;
    const { first, items } = await this.everyPage<PublicReviewView, PublicReviewPage>(path, { sort: 'newest' });
    const ids = new Set(items.map((r) => r.id));
    this.db.update('reviews', (list) => list.filter((r) => r.doctorId !== doctorId || r.status !== 'published' || ids.has(r.id)));
    this.keep(items.map((r) => this.fromPublicView(r)));
    this.keepRating(doctorId, first.rating, first.reviewCount);
    const owner = this.auth.user()?.id;
    if (!owner) return;
    const voted = await this.api.get<{ reviewIds: ID[]; ownReviewIds?: ID[] }>('/api/reviews/helpful', { query: { doctorId } });
    if (this.auth.user()?.id !== owner) return;
    this.votes.update((v) => ({ owner, ids: new Set([...(v?.owner === owner ? v.ids : []), ...voted.reviewIds]) }));
    this.written.update((w) => ({ owner, ids: new Set([...(w?.owner === owner ? w.ids : []), ...(voted.ownReviewIds ?? [])]) }));
  }

  // ---- Changes -------------------------------------------------------------------------

  async add(appointmentId: ID, input: ReviewInput): Promise<Review> {
    if (this.backend.isApi()) {
      const view = await this.api.post<PatientReviewView>('/api/patient/reviews', { appointmentId, ...body(input) });
      const review = this.fromPatientView(view);
      this.versions.set(view.id, view.version);
      this.db.upsert('reviews', review);
      this.db.patch('appointments', appointmentId, { reviewId: review.id });
      const owner = this.owner();
      const entry = { doctor: toDoctorInfo(view.doctor), visit: toVisitInfo(view.visit) };
      this.mineState.update((s) =>
        s && s.owner === owner
          ? { ...s, awaiting: s.awaiting.filter((w) => w.visit.appointmentId !== appointmentId), info: new Map(s.info).set(view.id, entry) }
          : { owner, awaiting: [], expired: 0, info: new Map([[view.id, entry]]) },
      );
      await this.refreshRating(review.doctorId);
      return review;
    }
    await latency();
    const me = this.auth.patient();
    const a = this.db.snapshot('appointments').find((x) => x.id === appointmentId);
    if (!me || !a || a.patientId !== me.id) throw new ApiError('not-found', { en: 'Appointment not found.', hi: 'अपॉइंटमेंट नहीं मिला।' });
    if (a.reviewId) throw new ApiError('already-reviewed', { en: 'You have already reviewed this visit.', hi: 'आप इस विज़िट की समीक्षा पहले ही कर चुके हैं।' });
    const review: Review = {
      id: uid('rv'),
      doctorId: a.doctorId,
      patientId: me.id,
      patientName: shortName(me.name),
      appointmentId,
      rating: input.rating,
      title: input.title?.trim() || undefined,
      comment: input.comment.trim(),
      tags: input.tags,
      date: toISODate(new Date()),
      status: 'published',
      helpfulCount: 0,
      verified: true,
    };
    this.db.insert('reviews', review);
    this.db.patch('appointments', a.id, { reviewId: review.id });
    this.adjust(a.doctorId, +input.rating, +1);
    this.notifications.pushToDoctor(a.doctorId, {
      type: 'review',
      title: { en: `New ${input.rating}★ review`, hi: `नई ${input.rating}★ समीक्षा` },
      body: { en: `${review.patientName}: “${truncate(review.comment)}”`, hi: `${review.patientName}: “${truncate(review.comment)}”` },
      link: '/doctor/reviews',
    });
    this.db.log({ actor: this.auth.actor(), action: 'review.created', target: review.patientName, details: `${input.rating}★` });
    return review;
  }

  async update(id: ID, input: ReviewInput): Promise<void> {
    if (this.backend.isApi()) {
      let view: PatientReviewView;
      try {
        view = await this.api.put<PatientReviewView>(`/api/patient/reviews/${encodeURIComponent(id)}`, {
          ...body(input),
          version: this.versions.get(id),
        });
      } catch (err) {
        // Changed in another tab: read it again, so the next try starts from what was saved.
        if (isApiError(err) && err.code === 'conflict') await this.loadMine().catch(() => undefined);
        throw err;
      }
      this.versions.set(view.id, view.version);
      this.db.upsert('reviews', this.fromPatientView(view));
      await this.refreshRating(view.doctor.id);
      return;
    }
    await latency();
    const old = this.must(id);
    this.db.patch('reviews', id, { ...input, title: input.title?.trim() || undefined, comment: input.comment.trim() });
    if (old.status === 'published') this.adjust(old.doctorId, input.rating - old.rating, 0);
  }

  async remove(id: ID): Promise<void> {
    if (this.backend.isApi()) {
      const old = this.db.find('reviews', id);
      await this.api.delete(`/api/patient/reviews/${encodeURIComponent(id)}`);
      this.db.remove('reviews', id);
      this.versions.delete(id);
      if (old?.appointmentId) this.db.patch('appointments', old.appointmentId, { reviewId: undefined });
      // The visit may be back among those waiting for a review. The deletion stands either way.
      await this.loadMine().catch(() => undefined);
      if (old) await this.refreshRating(old.doctorId);
      return;
    }
    await latency();
    const old = this.must(id);
    this.db.remove('reviews', id);
    if (old.appointmentId) this.db.patch('appointments', old.appointmentId, { reviewId: undefined });
    if (old.status === 'published') this.adjust(old.doctorId, -old.rating, -1);
  }

  async reply(id: ID, text: string): Promise<void> {
    if (this.backend.isApi()) {
      const doctorId = this.auth.doctor()?.id ?? this.db.find('reviews', id)?.doctorId ?? '';
      const view = await this.api.put<DoctorReviewView>(`/api/doctor/reviews/${encodeURIComponent(id)}/reply`, { text: text.trim() });
      this.versions.set(view.id, view.version);
      this.keep([this.fromDoctorView(view, doctorId)]);
      return;
    }
    await latency();
    const r = this.db.patch('reviews', id, { doctorReply: { text: text.trim(), date: toISODate(new Date()) } });
    if (r) {
      this.notifications.pushToPatient(r.patientId, {
        type: 'review',
        title: { en: 'The doctor replied to your review', hi: 'डॉक्टर ने आपकी समीक्षा का जवाब दिया' },
        body: { en: truncate(text), hi: truncate(text) },
        link: '/patient/reviews',
      });
    }
  }

  /** One vote per account; voting again changes nothing. */
  async markHelpful(id: ID): Promise<void> {
    if (this.voted().has(id)) return;
    if (this.backend.isApi()) {
      const vote = await this.api.post<HelpfulVote>(`/api/reviews/${encodeURIComponent(id)}/helpful`);
      this.db.patch('reviews', id, { helpfulCount: vote.helpfulCount });
    } else {
      this.db.patch('reviews', id, (r) => ({ helpfulCount: r.helpfulCount + 1 }));
    }
    const owner = this.owner();
    this.votes.update((v) => ({ owner, ids: new Set([...(v?.owner === owner ? v.ids : []), id]) }));
  }

  /** Admin moderation; only published reviews count toward the rating. */
  async setStatus(id: ID, status: ReviewStatus): Promise<void> {
    await latency();
    const old = this.must(id);
    if (old.status === status) return;
    this.db.patch('reviews', id, { status });
    if (old.status === 'published') this.adjust(old.doctorId, -old.rating, -1);
    if (status === 'published') this.adjust(old.doctorId, +old.rating, +1);
    this.db.log({ actor: this.auth.actor(), action: `review.${status}`, target: old.patientName, level: status === 'hidden' ? 'warning' : 'info' });
  }

  // ---- Helpers -------------------------------------------------------------------------

  private owner(): ID {
    return this.auth.user()?.id ?? '';
  }

  private must(id: ID): Review {
    const r = this.db.snapshot('reviews').find((x) => x.id === id);
    if (!r) throw new ApiError('not-found', { en: 'Review not found.', hi: 'समीक्षा नहीं मिली।' });
    return r;
  }

  /** Incremental update of the stored average: the seed holds historical aggregates, not every review. */
  private adjust(doctorId: ID, ratingDelta: number, countDelta: number): void {
    this.db.patch('doctors', doctorId, (d) => {
      const count = Math.max(0, d.reviewCount + countDelta);
      const sum = d.rating * d.reviewCount + ratingDelta;
      const rating = count ? Math.min(5, Math.max(1, Math.round((sum / count) * 10) / 10)) : 0;
      return { reviewCount: count, rating };
    });
  }

  private doctorInfo(doctorId: ID): ReviewDoctorInfo | undefined {
    const d = this.doctors.byId(doctorId);
    if (!d) return undefined;
    const spec = this.doctors.specialization(d.specializationId);
    return { id: d.id, name: d.name, gender: d.gender, portrait: d.portrait, specialist: spec?.specialist };
  }

  private visitOf(a: Appointment | undefined): ReviewVisitInfo | undefined {
    return a && { appointmentId: a.id, date: a.date, mode: a.mode, patientName: a.patientName, forMember: !!a.memberId };
  }

  /** Every page of a list, read with the largest page size. */
  private async everyPage<T, P extends Page<T> = Page<T>>(path: string, query: Record<string, QueryValue> = {}): Promise<{ first: P; items: T[] }> {
    const first = await this.api.get<P>(path, { query: { ...query, page: 0, size: API_PAGE_SIZE } });
    const items = [...first.items];
    for (let page = 1; items.length < first.total && page < MAX_PAGES; page++) {
      const next = await this.api.get<P>(path, { query: { ...query, page, size: API_PAGE_SIZE } });
      if (!next.items.length) break;
      items.push(...next.items);
    }
    return { first, items };
  }

  /** Reads a doctor's rating again after a change to one of their reviews (the change itself stands). */
  private async refreshRating(doctorId: ID): Promise<void> {
    try {
      const page = await this.api.get<PublicReviewPage>(`/api/doctors/${encodeURIComponent(doctorId)}/reviews`, { query: { size: 1 } });
      this.keepRating(doctorId, page.rating, page.reviewCount);
    } catch {
      /* the older rating shows until the doctor's reviews are next read */
    }
  }

  /** Remembers the server's rating, and keeps a doctor already in the cache in step with it. */
  private keepRating(doctorId: ID, rating: number, reviewCount: number): void {
    this.ratings.update((all) => ({ ...all, [doctorId]: { rating, reviewCount } }));
    const d = this.db.find('doctors', doctorId);
    if (d && (d.rating !== rating || d.reviewCount !== reviewCount)) this.db.patch('doctors', doctorId, { rating, reviewCount });
  }

  /**
   * Puts reviews from the server in the cache. One list may know what another doesn't
   * (the public list has no visit), so what a cached copy knows is kept.
   */
  private keep(reviews: Review[]): void {
    this.db.upsertMany(
      'reviews',
      reviews.map((r) => {
        const old = this.db.find('reviews', r.id);
        return old ? { ...r, patientId: r.patientId || old.patientId, appointmentId: r.appointmentId ?? old.appointmentId } : r;
      }),
    );
  }

  private fromPatientView(v: PatientReviewView): Review {
    const me = this.auth.patient();
    const old = this.db.find('reviews', v.id);
    return {
      ...text(v),
      doctorId: v.doctor.id,
      patientId: me?.id ?? old?.patientId ?? '',
      patientName: old?.patientName ?? shortName(me?.name ?? ''),
      appointmentId: v.visit.appointmentId,
      status: v.status,
    };
  }

  private fromDoctorView(v: DoctorReviewView, doctorId: ID): Review {
    return { ...text(v), doctorId, patientId: '', patientName: v.patientName, appointmentId: v.appointmentId, status: v.status };
  }

  private fromPublicView(v: PublicReviewView): Review {
    return { ...text(v), doctorId: v.doctorId, patientId: '', patientName: v.patientName, status: 'published' };
  }
}

/** What every server review has in common, as the app's fields. */
function text(v: ServerReviewText): Pick<Review, 'id' | 'rating' | 'title' | 'comment' | 'tags' | 'date' | 'helpfulCount' | 'verified' | 'doctorReply'> {
  return {
    id: v.id,
    rating: v.rating,
    title: v.title || undefined,
    comment: v.comment,
    tags: v.tags ?? [],
    date: v.date,
    helpfulCount: v.helpfulCount,
    verified: v.verified,
    doctorReply: v.doctorReply,
  };
}

function body(input: ReviewInput): { rating: number; title?: string; comment: string; tags: string[] } {
  return { rating: input.rating, title: input.title?.trim() || undefined, comment: input.comment.trim(), tags: input.tags };
}

function toDoctorInfo(d: ServerDoctor): ReviewDoctorInfo {
  return { id: d.id, name: d.name, gender: d.gender, portrait: d.portrait, specialist: d.specialist };
}

function toVisitInfo(v: ServerVisit): ReviewVisitInfo {
  return { appointmentId: v.appointmentId, date: v.date, mode: v.mode, patientName: v.patientName, forMember: v.forMember };
}

/** "Rohan Mehta" → "Rohan M.", as reviews show their author. */
function shortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : (parts[0] ?? '');
}

function truncate(text: string, n = 90): string {
  return text.length > n ? `${text.slice(0, n - 1)}…` : text;
}
