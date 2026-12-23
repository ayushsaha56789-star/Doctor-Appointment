package com.mediease.auth;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code mediease.auth.*}: how long sign-ins last and how sign-in attempts are limited.
 *
 * @param rememberTtl      how long "keep me signed in" lasts without use (each refresh restarts it)
 * @param sessionTtl       how long a sign-in without "keep me signed in" lasts without use; its cookie
 *                         also ends when the browser closes
 * @param reuseGrace       how long a just-rotated refresh token is still accepted, so two tabs that
 *                         refresh at the same moment do not sign each other out
 * @param secureCookie     send the refresh cookie over HTTPS only (off in the dev profile)
 * @param maxFailedLogins  failed sign-ins for one email within {@code failureWindow} before it is locked
 * @param failureWindow    the window in which failed sign-ins are counted
 * @param lockout          how long an email stays locked
 * @param maxAttemptsPerIp sign-in and registration attempts allowed from one address per {@code ipWindow}
 * @param ipWindow         the window for {@code maxAttemptsPerIp}
 */
@ConfigurationProperties("mediease.auth")
public record AuthProperties(Duration rememberTtl, Duration sessionTtl, Duration reuseGrace, boolean secureCookie,
                             int maxFailedLogins, Duration failureWindow, Duration lockout,
                             int maxAttemptsPerIp, Duration ipWindow) {

    public AuthProperties {
        rememberTtl = rememberTtl == null ? Duration.ofDays(30) : rememberTtl;
        sessionTtl = sessionTtl == null ? Duration.ofHours(12) : sessionTtl;
        reuseGrace = reuseGrace == null ? Duration.ofSeconds(30) : reuseGrace;
        maxFailedLogins = maxFailedLogins <= 0 ? 5 : maxFailedLogins;
        failureWindow = failureWindow == null ? Duration.ofMinutes(10) : failureWindow;
        lockout = lockout == null ? Duration.ofMinutes(15) : lockout;
        maxAttemptsPerIp = maxAttemptsPerIp <= 0 ? 30 : maxAttemptsPerIp;
        ipWindow = ipWindow == null ? Duration.ofMinutes(5) : ipWindow;
    }

    /** How long a refresh token issued now stays valid. */
    public Duration refreshTtl(boolean remember) {
        return remember ? rememberTtl : sessionTtl;
    }
}
