package com.mediease.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code mediease.jwt.*}. {@code secret} must be at least 32 bytes. When it is blank and
 * {@code allow-generated-secret} is true (dev profile only), a random secret is generated at
 * startup, so sign-ins stop working after a restart.
 */
@ConfigurationProperties("mediease.jwt")
public record JwtProperties(String secret, Duration accessTokenTtl, String issuer, boolean allowGeneratedSecret) {

    public JwtProperties {
        accessTokenTtl = accessTokenTtl == null ? Duration.ofMinutes(15) : accessTokenTtl;
        issuer = issuer == null || issuer.isBlank() ? "mediease" : issuer;
    }
}
