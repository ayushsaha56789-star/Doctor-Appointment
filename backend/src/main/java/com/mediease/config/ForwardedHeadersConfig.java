package com.mediease.config;

import com.mediease.common.web.ClientAddressFilter;
import com.mediease.common.web.ProxyProperties;
import jakarta.servlet.DispatcherType;
import java.util.EnumSet;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.web.filter.ForwardedHeaderFilter;

/**
 * Behind a proxy (Render), the request's client address, scheme and host come from the proxy's
 * {@code X-Forwarded-*} headers. Spring Boot's own handling ({@code server.forward-headers-strategy})
 * stays off, because it takes the client address from the leftmost {@code X-Forwarded-For} entry,
 * which the client writes. Instead, two filters run before everything else, in this order:
 * <ol>
 *   <li>{@link ClientAddressFilter} settles the client address from the entry the proxy wrote;</li>
 *   <li>Spring's {@link ForwardedHeaderFilter} applies the scheme and host, so same-origin checks
 *       (CORS, the video WebSocket) see the address the browser used.</li>
 * </ol>
 */
@Configuration(proxyBeanMethods = false)
class ForwardedHeadersConfig {

    /** Live streams (async) and error pages see the same client as the request that started them. */
    private static final EnumSet<DispatcherType> EVERY_DISPATCH =
            EnumSet.of(DispatcherType.REQUEST, DispatcherType.ASYNC, DispatcherType.ERROR);

    @Bean
    FilterRegistrationBean<ClientAddressFilter> clientAddressFilter(ProxyProperties properties) {
        FilterRegistrationBean<ClientAddressFilter> registration =
                new FilterRegistrationBean<>(new ClientAddressFilter(properties));
        registration.setDispatcherTypes(EVERY_DISPATCH);
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
        return registration;
    }

    @Bean
    FilterRegistrationBean<ForwardedHeaderFilter> forwardedHeaderFilter() {
        FilterRegistrationBean<ForwardedHeaderFilter> registration = new FilterRegistrationBean<>(new ForwardedHeaderFilter());
        registration.setDispatcherTypes(EVERY_DISPATCH);
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE + 1);
        return registration;
    }
}
