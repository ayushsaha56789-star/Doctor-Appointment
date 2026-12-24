package com.mediease.review;

import com.mediease.activity.ActivityLog;
import com.mediease.activity.ActivityLog.Level;
import com.mediease.common.api.L10n;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.id.Ids;
import com.mediease.common.time.ClinicTime;
import com.mediease.doctor.DoctorRef;
import com.mediease.notification.Notifications;
import com.mediease.notification.Notifications.Type;
import com.mediease.patient.PatientRef;
import com.mediease.review.ReviewRepository.DoctorTotals;
import com.mediease.review.ReviewRepository.VisitToReview;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reviews, following the app's rules ({@code review.service.ts}): a patient reviews a completed
 * visit once, within 30 days, under a shortened name; the doctor's rating follows the published
 * reviews; the doctor can reply; anyone signed in can mark a review as helpful once.
 * <p>
 * A review whose text gives a phone number, an email address or a link is held as "flagged" for
 * an admin to check instead of being published.
 */
@Service
public class ReviewService {

    static final int PUBLIC_PAGE_SIZE = 5;
    static final int DOCTOR_PAGE_SIZE = 8;
    private static final int MAX_PAGE_SIZE = 50;

    private final ReviewRepository repo;
    private final Notifications notifications;
    private final ActivityLog activity;
    private final Clock clock;

    ReviewService(ReviewRepository repo, Notifications notifications, ActivityLog activity, Clock clock) {
        this.repo = repo;
        this.notifications = notifications;
        this.activity = activity;
        this.clock = clock;
    }

    // ---- Everyone ---------------------------------------------------------------------------------

    /** An active doctor's published reviews: newest first, or by highest or lowest rating. */
    @Transactional(readOnly = true)
    public PublicReviewPage published(String doctorId, String sort, int page, Integer size) {
        String order = sort == null || sort.isBlank() ? "newest" : sort.trim();
        if (!List.of("newest", "highest", "lowest").contains(order)) {
            throw ApiException.invalidFields(Map.of("sort", "Sort by newest, highest or lowest."));
        }
        DoctorTotals doctor = repo.doctor(doctorId, true)
                .orElseThrow(() -> ApiException.notFound("Doctor not found.", "डॉक्टर नहीं मिले।"));
        int pageSize = pageSize(size, PUBLIC_PAGE_SIZE);
        int pageNumber = Math.max(0, page);
        Map<String, Integer> distribution = repo.distribution(doctorId, false);
        List<PublicReview> items = repo.published(doctorId, order, pageSize, pageNumber * pageSize).stream()
                .map(PublicReview::of).toList();
        return new PublicReviewPage(items, pageNumber, pageSize, sum(distribution), doctor.rating(), doctor.reviewCount(),
                distribution);
    }

    /**
     * Marks a published review as helpful for the signed-in account, once: voting again changes
     * nothing. Its author and the doctor it is about cannot vote on it.
     */
    @Transactional
    public HelpfulVote markHelpful(String userId, String reviewId) {
        ReviewRow review = repo.find(reviewId).filter(ReviewRow::published).orElseThrow(ReviewService::reviewNotFound);
        if (repo.patientUser(review.patientId()).filter(userId::equals).isPresent()) {
            throw new ApiException(ErrorCode.FORBIDDEN, L10n.of("You can’t mark your own review as helpful.",
                    "आप अपनी समीक्षा को उपयोगी नहीं बता सकते।"));
        }
        if (repo.doctor(review.doctorId(), false).filter(d -> userId.equals(d.userId())).isPresent()) {
            throw new ApiException(ErrorCode.FORBIDDEN, L10n.of("You can’t vote on reviews of your own profile.",
                    "आप अपनी प्रोफ़ाइल की समीक्षाओं पर वोट नहीं कर सकते।"));
        }
        int count = repo.addVote(reviewId, userId, clock.instant())
                ? repo.countVote(reviewId)
                : repo.find(reviewId).map(ReviewRow::helpfulCount).orElse(review.helpfulCount());
        return new HelpfulVote(reviewId, count, true);
    }

    /** Which of a doctor's published reviews the signed-in account marked as helpful, and which it wrote. */
    @Transactional(readOnly = true)
    public VotedReviews voted(String userId, String doctorId) {
        return new VotedReviews(repo.votedReviews(userId, doctorId), repo.ownReviews(userId, doctorId));
    }

    // ---- Patients ---------------------------------------------------------------------------------

    /** The patient's reviews, the visits they can still review, and how many they missed. */
    @Transactional(readOnly = true)
    public PatientReviewPage mine(PatientRef me) {
        LocalDate today = today();
        LocalDate from = today.minusDays(ReviewRules.WINDOW_DAYS);
        List<PatientReview> reviews = repo.forPatient(me.id(), null);
        Double average = reviews.isEmpty() ? null
                : Math.round(reviews.stream().mapToInt(PatientReview::rating).average().orElse(0) * 10) / 10.0;
        return new PatientReviewPage(reviews, repo.awaiting(me.id(), from, today), repo.expired(me.id(), from), average);
    }

    /**
     * Reviews one of the patient's completed visits (theirs or a family member's), within 30 days
     * of it. It is shown under the account holder's shortened name and marked as verified.
     */
    @Transactional
    public PatientReview create(PatientRef me, ReviewRequest in) {
        VisitToReview visit = repo.visit(me.id(), in.appointmentId())
                .orElseThrow(() -> ApiException.notFound("Appointment not found.", "अपॉइंटमेंट नहीं मिला।"));
        LocalDate today = today();
        if (!"completed".equals(visit.status())) {
            throw new ApiException(ErrorCode.NOT_ACTIVE, L10n.of("You can review a visit once it is completed.",
                    "विज़िट पूरी होने के बाद ही आप उसकी समीक्षा कर सकते हैं।"));
        }
        if (visit.date().isBefore(today.minusDays(ReviewRules.WINDOW_DAYS))) {
            throw new ApiException(ErrorCode.NOT_ACTIVE, L10n.of(
                    "Reviews can be written up to " + ReviewRules.WINDOW_DAYS + " days after the visit.",
                    "विज़िट के " + ReviewRules.WINDOW_DAYS + " दिन बाद तक ही समीक्षा लिखी जा सकती है।"));
        }
        if (repo.reviewed(visit.id())) {
            throw new ApiException(ErrorCode.ALREADY_REVIEWED);
        }
        List<String> tags = ReviewRules.tags(in.tags());
        boolean held = ReviewRules.hasContactDetails(in.title(), in.comment());
        ReviewRow review = new ReviewRow(Ids.newId("rv"), visit.doctorId(), me.id(), ReviewRules.shortName(me.name()),
                visit.id(), in.rating(), in.title(), in.comment(), tags, today, held ? "flagged" : "published", 0, true,
                null, null, 0);
        repo.insert(review);
        activity.record(me.actor(), "review.created", review.patientName(), in.rating() + "★", Level.INFO);
        DoctorTotals doctor = repo.doctor(visit.doctorId(), false).orElseThrow();
        if (held) {
            hold(review, doctor);
        } else {
            repo.adjustRating(doctor.id(), review.rating(), 1);
            notifications.push(doctor.userId(), Type.REVIEW,
                    L10n.of("New " + review.rating() + "★ review", "नई " + review.rating() + "★ समीक्षा"),
                    sameText(review.patientName() + ": “" + ReviewRules.truncate(review.comment(), 90) + "”"),
                    "/doctor/reviews");
        }
        return own(me, review.id());
    }

    /**
     * Replaces what the patient wrote. The status stays as it is, except that a published review
     * whose new text gives contact details or a link is held for a check.
     */
    @Transactional
    public PatientReview edit(PatientRef me, String reviewId, ReviewEditRequest in) {
        ReviewRow old = lockOwn(me, reviewId);
        if (in.version() != null && in.version() != old.version()) {
            throw new ApiException(ErrorCode.CONFLICT);
        }
        List<String> tags = ReviewRules.tags(in.tags(), old.tags());
        boolean held = old.published() && ReviewRules.hasContactDetails(in.title(), in.comment());
        String status = held ? "flagged" : old.status();
        if (!repo.update(reviewId, in.rating(), in.title(), in.comment(), tags, status, old.version())) {
            throw new ApiException(ErrorCode.CONFLICT);
        }
        if (held) {
            repo.adjustRating(old.doctorId(), -old.rating(), -1);
        } else if (old.published() && in.rating() != old.rating()) {
            repo.adjustRating(old.doctorId(), in.rating() - old.rating(), 0);
        }
        activity.record(me.actor(), "review.updated", old.patientName(), in.rating() + "★", Level.INFO);
        if (held) {
            hold(repo.find(reviewId).orElseThrow(), repo.doctor(old.doctorId(), false).orElseThrow());
        }
        return own(me, reviewId);
    }

    /** Deletes the patient's review; the visit can then be reviewed again while the 30 days last. */
    @Transactional
    public void delete(PatientRef me, String reviewId) {
        ReviewRow review = lockOwn(me, reviewId);
        repo.delete(reviewId);
        if (review.published()) {
            repo.adjustRating(review.doctorId(), -review.rating(), -1);
        }
        activity.record(me.actor(), "review.deleted", review.patientName(), review.rating() + "★", Level.INFO);
    }

    // ---- Doctors ----------------------------------------------------------------------------------

    /**
     * The doctor's reviews, every one but those an admin hid, newest first. {@code filter} is all,
     * reply (no reply yet) or a star value from 1 to 5.
     */
    @Transactional(readOnly = true)
    public DoctorReviewPage forDoctor(DoctorRef me, String filter, int page, Integer size) {
        String value = filter == null || filter.isBlank() ? "all" : filter.trim();
        Integer rating = null;
        boolean unanswered = false;
        if ("reply".equals(value)) {
            unanswered = true;
        } else if (value.matches("[1-5]")) {
            rating = Integer.valueOf(value);
        } else if (!"all".equals(value)) {
            throw ApiException.invalidFields(Map.of("filter", "Filter by all, reply or a star value from 1 to 5."));
        }
        DoctorTotals doctor = repo.doctor(me.id(), false).orElseThrow();
        int pageSize = pageSize(size, DOCTOR_PAGE_SIZE);
        int pageNumber = Math.max(0, page);
        Map<String, Integer> distribution = repo.distribution(me.id(), true);
        int all = sum(distribution);
        int awaitingReply = repo.countForDoctor(me.id(), null, true);
        int replyRate = all == 0 ? 0 : (int) Math.round((all - awaitingReply) * 100.0 / all);
        List<DoctorReview> items = repo.forDoctor(me.id(), rating, unanswered, pageSize, pageNumber * pageSize).stream()
                .map(DoctorReview::of).toList();
        return new DoctorReviewPage(items, pageNumber, pageSize, repo.countForDoctor(me.id(), rating, unanswered), all,
                awaitingReply, replyRate, doctor.rating(), doctor.reviewCount(), distribution);
    }

    /** Writes the doctor's public reply, or replaces it. The patient is told about the first reply. */
    @Transactional
    public DoctorReview reply(DoctorRef me, String reviewId, ReplyRequest in) {
        ReviewRow review = repo.lock(reviewId)
                .filter(r -> r.doctorId().equals(me.id()) && !"hidden".equals(r.status()))
                .orElseThrow(ReviewService::reviewNotFound);
        repo.reply(reviewId, in.text(), today());
        if (review.replyText() == null) {
            repo.patientUser(review.patientId()).ifPresent(user -> notifications.push(user, Type.REVIEW,
                    L10n.of("The doctor replied to your review", "डॉक्टर ने आपकी समीक्षा का जवाब दिया"),
                    sameText(ReviewRules.truncate(in.text(), 90)), "/patient/reviews"));
        }
        activity.record(me.actor(), "review.replied", review.patientName());
        return DoctorReview.of(repo.find(reviewId).orElseThrow());
    }

    // ---- Shared -----------------------------------------------------------------------------------

    /** Tells the admins a review is held for a check, and logs it. */
    private void hold(ReviewRow review, DoctorTotals doctor) {
        for (String admin : repo.admins()) {
            notifications.push(admin, Type.SYSTEM,
                    L10n.of("Review held for a check", "समीक्षा जाँच के लिए रोकी गई"),
                    L10n.of("A review of " + doctor.name() + " by " + review.patientName()
                                    + " gives contact details or a link.",
                            review.patientName() + " की " + doctor.name() + " वाली समीक्षा में संपर्क जानकारी या लिंक है।"),
                    "/admin/activity");
        }
        activity.record(ActivityLog.Actor.SYSTEM, "review.flagged", review.patientName(),
                "Contains contact details or a link", Level.WARNING);
    }

    private ReviewRow lockOwn(PatientRef me, String reviewId) {
        return repo.lock(reviewId).filter(r -> r.patientId().equals(me.id())).orElseThrow(ReviewService::reviewNotFound);
    }

    private PatientReview own(PatientRef me, String reviewId) {
        return repo.forPatient(me.id(), reviewId).getFirst();
    }

    private LocalDate today() {
        return ClinicTime.today(clock, ClinicTime.INDIA);
    }

    static ApiException reviewNotFound() {
        return ApiException.notFound("Review not found.", "समीक्षा नहीं मिली।");
    }

    private static int pageSize(Integer size, int fallback) {
        return size == null ? fallback : Math.clamp(size, 1, MAX_PAGE_SIZE);
    }

    private static int sum(Map<String, Integer> distribution) {
        return distribution.values().stream().mapToInt(Integer::intValue).sum();
    }

    /** Names and review text are the same in both languages. */
    private static L10n sameText(String text) {
        return L10n.of(text, text);
    }
}
