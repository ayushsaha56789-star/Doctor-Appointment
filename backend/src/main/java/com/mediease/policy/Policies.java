package com.mediease.policy;

import com.mediease.common.api.L10n;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;

/**
 * Booking rules, the same values as the prototype's {@code POLICIES} ({@code src/app/core/policies.ts})
 * and {@code COUPONS}. The server is the source of truth: clients read them from {@code GET /api/config}.
 * All payments are simulated.
 */
public final class Policies {

    /** Flat platform fee added to every booking (INR). */
    public static final int PLATFORM_FEE = 49;
    /** How far ahead patients can book. */
    public static final int BOOKING_WINDOW_DAYS = 30;
    /** Each appointment can be rescheduled at most this many times... */
    public static final int MAX_RESCHEDULES = 2;
    /** ...and no later than this many hours before it starts. */
    public static final int RESCHEDULE_CUTOFF_HOURS = 2;
    /** Cancel at least this many hours before for a full (simulated) refund. */
    public static final int FREE_CANCEL_HOURS = 4;
    /** Share of the consultation fee refunded for later cancellations. */
    public static final int LATE_CANCEL_REFUND_PERCENT = 0;
    /** Doctors who don't confirm instantly must respond within this many hours. */
    public static final int REQUEST_RESPONSE_HOURS = 24;
    /** A confirmed visit nobody completes is marked as missed this many hours after it ends. */
    public static final int MISSED_AFTER_HOURS = 24;
    /** Patients can join a video consultation this many minutes early. */
    public static final int VIDEO_JOIN_EARLY_MINUTES = 10;
    /** A video visit's room can be joined until this many minutes after its booked end. */
    public static final int VIDEO_ROOM_OPEN_AFTER_MINUTES = 15;
    /** Reviews can be written up to this many days after a completed visit. */
    public static final int REVIEW_WINDOW_DAYS = 30;
    /** A slot must start at least this many minutes from now to be bookable. */
    public static final int MIN_LEAD_MINUTES = 15;
    /** How many days of availability a slot search covers. */
    public static final int SLOT_SEARCH_DAYS = 30;
    /** Appointment statuses that hold the doctor's time. */
    public static final Set<String> HOLDS_SLOT = Set.of("pending", "confirmed");

    /** Demo coupon codes, shown on the payment step. */
    public static final List<Coupon> COUPONS = List.of(
            new Coupon("WELCOME50", L10n.of("₹50 off your first booking", "पहली बुकिंग पर ₹50 की छूट"), 50, null, null,
                    true),
            new Coupon("CARE10", L10n.of("10% off the consultation fee (up to ₹150)", "परामर्श शुल्क पर 10% छूट (₹150 तक)"),
                    null, 10, 150, false));

    private Policies() {
    }

    /**
     * A coupon: a flat amount, or a percentage of the fee with an optional cap.
     *
     * @param firstBookingOnly only for a patient with no booking yet; one that was cancelled or
     *                         declined does not count. The rule is checked when booking, not in
     *                         a price quote.
     */
    public record Coupon(String code, L10n label, Integer flat, Integer percent, Integer max,
                         boolean firstBookingOnly) {
    }

    /** What the patient pays. {@code coupon} is null when no valid coupon applies. */
    public record Price(int fee, int platformFee, int discount, int total, String coupon) {
    }

    public static Optional<Coupon> coupon(String code) {
        if (code == null || code.isBlank()) {
            return Optional.empty();
        }
        String normalized = code.trim().toUpperCase(Locale.ROOT);
        return COUPONS.stream().filter(c -> c.code().equals(normalized)).findFirst();
    }

    /**
     * The price of a consultation, as the prototype computes it: the discount is rounded to whole
     * rupees, capped by the coupon's maximum and never more than the fee.
     */
    public static Price price(int fee, String couponCode) {
        Optional<Coupon> coupon = coupon(couponCode);
        int discount = 0;
        if (coupon.isPresent()) {
            Coupon c = coupon.get();
            if (c.flat() != null) {
                discount = c.flat();
            }
            if (c.percent() != null) {
                discount = (int) Math.round(fee * c.percent() / 100.0);
            }
            if (c.max() != null) {
                discount = Math.min(discount, c.max());
            }
            discount = Math.min(discount, fee);
        }
        return new Price(fee, PLATFORM_FEE, discount, fee + PLATFORM_FEE - discount, coupon.map(Coupon::code).orElse(null));
    }
}
