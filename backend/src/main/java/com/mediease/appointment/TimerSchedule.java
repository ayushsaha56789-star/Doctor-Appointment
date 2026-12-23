package com.mediease.appointment;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

/**
 * Runs {@link AppointmentTimers} on a fixed delay ({@code mediease.timers.interval}, a minute by
 * default). Off when {@code mediease.timers.enabled} is false, as in the tests, which run the
 * timers themselves.
 */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
@ConditionalOnProperty(name = "mediease.timers.enabled", havingValue = "true", matchIfMissing = true)
class TimerSchedule {

    private static final Logger log = LoggerFactory.getLogger(TimerSchedule.class);

    private final AppointmentTimers timers;

    TimerSchedule(AppointmentTimers timers) {
        this.timers = timers;
    }

    @Scheduled(initialDelayString = "${mediease.timers.initial-delay:PT30S}",
            fixedDelayString = "${mediease.timers.interval:PT1M}")
    void tick() {
        try {
            timers.run();
        } catch (RuntimeException e) {
            // The database may be waking up or briefly unreachable; the next run tries again.
            log.warn("Appointment timers could not run: {}", e.toString());
        }
    }
}
