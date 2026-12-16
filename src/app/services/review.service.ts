import { Injectable, computed, inject } from '@angular/core';
import type { ID, Review, ReviewStatus } from '@models';
import { toISODate } from '@shared/utils/dates';
import { uid } from '@shared/utils/ids';
import { AuthService } from './auth.service';
import { ApiError, DbService, latency } from './db.service';
import { NotificationService } from './notification.service';

export interface ReviewInput {
  rating: Review['rating'];
  title?: string;
  comment: string;
  tags: string[];
}

export const REVIEW_TAGS = ['Explains clearly', 'On time', 'Friendly', 'Patient listener', 'Thorough', 'Good follow-up', 'Clean clinic', 'Value for money'];

/** Patient reviews. Each change keeps the doctor's rating and count in step. */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly notifications = inject(NotificationService);

  readonly all = computed(() => [...this.db.select('reviews')()].sort((a, b) => b.date.localeCompare(a.date)));
  readonly mine = computed(() => {
    const id = this.auth.patient()?.id;
    return id ? this.all().filter((r) => r.patientId === id) : [];
  });
  /** Reviews of the signed-in doctor. */
  readonly aboutMe = computed(() => {
    const id = this.auth.doctor()?.id;
    return id ? this.all().filter((r) => r.doctorId === id && r.status !== 'hidden') : [];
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

  async add(appointmentId: ID, input: ReviewInput): Promise<Review> {
    await latency();
    const me = this.auth.patient();
    const a = this.db.snapshot('appointments').find((x) => x.id === appointmentId);
    if (!me || !a || a.patientId !== me.id) throw new ApiError('not-found', { en: 'Appointment not found.', hi: 'अपॉइंटमेंट नहीं मिला।' });
    if (a.reviewId) throw new ApiError('already-reviewed', { en: 'You have already reviewed this visit.', hi: 'आप इस विज़िट की समीक्षा पहले ही कर चुके हैं।' });
    const parts = me.name.trim().split(/\s+/);
    const review: Review = {
      id: uid('rv'),
      doctorId: a.doctorId,
      patientId: me.id,
      patientName: parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0],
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
    await latency();
    const old = this.must(id);
    this.db.patch('reviews', id, { ...input, title: input.title?.trim() || undefined, comment: input.comment.trim() });
    if (old.status === 'published') this.adjust(old.doctorId, input.rating - old.rating, 0);
  }

  async remove(id: ID): Promise<void> {
    await latency();
    const old = this.must(id);
    this.db.remove('reviews', id);
    if (old.appointmentId) this.db.patch('appointments', old.appointmentId, { reviewId: undefined });
    if (old.status === 'published') this.adjust(old.doctorId, -old.rating, -1);
  }

  async reply(id: ID, text: string): Promise<void> {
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

  markHelpful(id: ID): void {
    this.db.patch('reviews', id, (r) => ({ helpfulCount: r.helpfulCount + 1 }));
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
}

function truncate(text: string, n = 90): string {
  return text.length > n ? `${text.slice(0, n - 1)}…` : text;
}
