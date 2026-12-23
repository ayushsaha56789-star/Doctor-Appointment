package com.mediease.video;

import com.mediease.policy.Policies;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;

/** An appointment as the video room sees it: who may join, and when. */
record Visit(String id, String code, String patientUserId, String patientName, String doctorUserId, String doctorName,
             Instant startsAt, Instant endsAt, String mode, String status) {

    /** The two sides of a call. The patient's account also joins for a family member's visit. */
    enum Side {
        DOCTOR("doctor"),
        PATIENT("patient");

        final String value;

        Side(String value) {
            this.value = value;
        }

        Side other() {
            return this == DOCTOR ? PATIENT : DOCTOR;
        }

        /**
         * In "perfect negotiation" the polite side gives way when both send an offer at once:
         * the patient is polite, the doctor is not.
         */
        boolean polite() {
            return this == PATIENT;
        }
    }

    /** Whether the room is open, as the app's {@code joinState} says it: open, soon, over or closed. */
    enum State {
        OPEN("open"),
        SOON("soon"),
        OVER("over"),
        CLOSED("closed");

        final String value;

        State(String value) {
            this.value = value;
        }
    }

    /** The side the account is on, if it is this visit's patient or doctor. */
    Optional<Side> sideOf(String userId, String role) {
        if ("patient".equals(role) && userId.equals(patientUserId)) {
            return Optional.of(Side.PATIENT);
        }
        if ("doctor".equals(role) && userId.equals(doctorUserId)) {
            return Optional.of(Side.DOCTOR);
        }
        return Optional.empty();
    }

    boolean video() {
        return "video".equals(mode);
    }

    /** {@value Policies#VIDEO_JOIN_EARLY_MINUTES} minutes before the start. */
    Instant opensAt() {
        return startsAt.minus(Duration.ofMinutes(Policies.VIDEO_JOIN_EARLY_MINUTES));
    }

    /** {@value Policies#VIDEO_ROOM_OPEN_AFTER_MINUTES} minutes after the booked end. */
    Instant closesAt() {
        return endsAt.plus(Duration.ofMinutes(Policies.VIDEO_ROOM_OPEN_AFTER_MINUTES));
    }

    /** Whether a new connection may join now: a confirmed video visit inside its window. */
    State state(Instant now) {
        if (!video() || !"confirmed".equals(status)) {
            return State.CLOSED;
        }
        if (now.isBefore(opensAt())) {
            return State.SOON;
        }
        return now.isBefore(closesAt()) ? State.OPEN : State.OVER;
    }

    /**
     * Whether a connection already in the room may stay: as for joining, but a visit the doctor
     * marks complete during the call keeps its room until the window ends.
     */
    boolean mayStay(Instant now) {
        boolean live = "confirmed".equals(status) || "completed".equals(status);
        return video() && live && !now.isBefore(opensAt()) && now.isBefore(closesAt());
    }

    /** The other side's name: the doctor's, or the patient's (a family member's when the visit is theirs). */
    String nameOf(Side side) {
        return side == Side.DOCTOR ? doctorName : patientName;
    }
}
