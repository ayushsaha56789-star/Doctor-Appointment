package com.mediease.outbox;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code mediease.mail.*}: the emails MediEase would send. None is sent; each is kept in the
 * outbox ({@link EmailOutbox}).
 *
 * @param appUrl  where the app is opened, for links in emails, e.g. {@code https://mediease.example}.
 *                It is configured, never taken from the request's Host header, so a forged
 *                request cannot point a reset link at another site.
 * @param logFull also write each email in full, links included, to the log. For local development
 *                only, where the log is the only way to open a reset link.
 */
@ConfigurationProperties("mediease.mail")
public record MailProperties(String appUrl, boolean logFull) {

    public MailProperties {
        appUrl = appUrl == null || appUrl.isBlank() ? "http://localhost:4200" : appUrl.strip().replaceAll("/+$", "");
        if (!appUrl.startsWith("https://") && !appUrl.startsWith("http://")) {
            throw new IllegalArgumentException("mediease.mail.app-url must start with https:// or http://");
        }
    }

    /** An absolute link to a page of the app, e.g. {@code link("/reset-password")}. */
    public String link(String path) {
        return appUrl + path;
    }
}
