package com.mediease.auth;

import java.time.Clock;
import java.time.Duration;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;

/**
 * The refresh-token cookie. JavaScript cannot read it (httpOnly), the browser sends it only to
 * {@code /api/auth} and never on requests started by another site (SameSite=Strict). With "keep
 * me signed in" it lasts as long as the token; otherwise it ends when the browser closes.
 */
@Component
class RefreshCookie {

    static final String NAME = "mediease_refresh";
    static final String PATH = "/api/auth";

    private final AuthProperties properties;
    private final Clock clock;

    RefreshCookie(AuthProperties properties, Clock clock) {
        this.properties = properties;
        this.clock = clock;
    }

    String issue(RefreshTokens.Issued token) {
        ResponseCookie.ResponseCookieBuilder cookie = base(token.token());
        if (token.remember()) {
            // Rounded up to whole seconds, so the cookie never ends before the token does.
            long millis = Duration.between(clock.instant(), token.expiresAt()).toMillis();
            cookie.maxAge(Math.max(0, (millis + 999) / 1000));
        }
        return cookie.build().toString();
    }

    String clear() {
        return base("").maxAge(Duration.ZERO).build().toString();
    }

    private ResponseCookie.ResponseCookieBuilder base(String value) {
        return ResponseCookie.from(NAME, value)
                .httpOnly(true)
                .secure(properties.secureCookie())
                .sameSite("Strict")
                .path(PATH);
    }
}
