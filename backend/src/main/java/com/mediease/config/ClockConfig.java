package com.mediease.config;

import java.time.Clock;
import java.time.Duration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * A single UTC clock, so time-dependent code can be tested with a fixed clock. It ticks in
 * microseconds, the precision PostgreSQL stores, so a time in a response is the same as when it
 * is read back later.
 */
@Configuration(proxyBeanMethods = false)
class ClockConfig {

    @Bean
    Clock clock() {
        return Clock.tick(Clock.systemUTC(), Duration.ofNanos(1_000));
    }
}
