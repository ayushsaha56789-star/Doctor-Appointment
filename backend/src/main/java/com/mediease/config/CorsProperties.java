package com.mediease.config;

import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code mediease.cors.allowed-origins}: comma-separated browser origins allowed to call the API
 * from another origin. Only the Angular dev server needs this; production serves the app and the
 * API from one origin and leaves it empty.
 */
@ConfigurationProperties("mediease.cors")
public record CorsProperties(List<String> allowedOrigins) {

    public CorsProperties {
        allowedOrigins = allowedOrigins == null ? List.of() : allowedOrigins.stream()
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .toList();
    }
}
