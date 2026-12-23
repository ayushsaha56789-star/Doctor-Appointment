package com.mediease.appointment;

import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.function.Predicate;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * The appointment timers:
 * <ul>
 *   <li>a request the doctor has not answered within 24 hours, or before its time, expires: it is
 *       cancelled by the system and anything paid is refunded in full (simulated);</li>
 *   <li>a confirmed visit nobody completed is marked as missed 24 hours after it ends;</li>
 *   <li>a visit's reminder is shown in the app at the time the patient chose. Nothing is sent by
 *       SMS or email.</li>
 * </ul>
 * {@link TimerSchedule} runs them every minute while the server is up. A server that was asleep
 * (as on a free host) catches up on its next run. Each action locks the appointment and checks it
 * again ({@link AppointmentService#expireRequest} and the others), so a run never clashes with a
 * doctor or patient acting at the same moment, and two runs never act twice.
 */
@Component
public class AppointmentTimers {

    private static final Logger log = LoggerFactory.getLogger(AppointmentTimers.class);

    /** Appointments each timer handles per run; any more wait for the next run. */
    static final int BATCH = 100;

    /** What one run did. */
    public record Result(int expired, int missed, int reminded) {

        int total() {
            return expired + missed + reminded;
        }
    }

    private final AppointmentRepository repository;
    private final AppointmentService appointments;
    private final Clock clock;

    AppointmentTimers(AppointmentRepository repository, AppointmentService appointments, Clock clock) {
        this.repository = repository;
        this.appointments = appointments;
        this.clock = clock;
    }

    /** Runs every timer over every doctor's appointments. */
    public Result run() {
        return run(null);
    }

    /** Runs every timer over the appointments of {@code doctorIds}; null means every doctor. */
    public Result run(Collection<String> doctorIds) {
        Instant now = clock.instant();
        Result result = new Result(
                each("expire request", repository.unansweredRequests(now, doctorIds, BATCH), appointments::expireRequest),
                each("mark missed", repository.unclosedVisits(now, doctorIds, BATCH), appointments::closeMissed),
                each("remind", repository.dueReminders(now, doctorIds, BATCH), appointments::remind));
        if (result.total() > 0) {
            log.info("Appointment timers: {} requests expired, {} visits marked missed, {} reminders shown",
                    result.expired(), result.missed(), result.reminded());
        }
        return result;
    }

    /** Applies {@code action} to each id in its own transaction; one failure does not stop the rest. */
    private static int each(String what, List<String> ids, Predicate<String> action) {
        int done = 0;
        for (String id : ids) {
            try {
                if (action.test(id)) {
                    done++;
                }
            } catch (RuntimeException e) {
                log.warn("Appointment timer could not {} for {}", what, id, e);
            }
        }
        return done;
    }
}
