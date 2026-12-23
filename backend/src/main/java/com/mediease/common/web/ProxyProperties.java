package com.mediease.common.web;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code mediease.proxy.hops}: how many proxies in front of the server add an entry to
 * {@code X-Forwarded-For}. The client's address is the entry that many places from the right,
 * the one the outermost of those proxies wrote; anything further left came from the client and
 * is ignored. 0 (local development) uses the connection's own address and ignores the header.
 */
@ConfigurationProperties("mediease.proxy")
public record ProxyProperties(int hops) {

    public ProxyProperties {
        if (hops < 0) {
            throw new IllegalArgumentException("mediease.proxy.hops must be 0 or more, not " + hops);
        }
    }
}
