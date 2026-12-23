package com.mediease.config;

import com.mediease.auth.AccountStatusCache;
import com.mediease.auth.Role;
import com.mediease.common.error.ErrorCode;
import com.mediease.common.error.ErrorResponses;
import com.mediease.common.web.ContentSecurityPolicy;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.annotation.web.configurers.HeadersConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.factory.PasswordEncoderFactories;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.server.resource.InvalidBearerTokenException;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.AccessDeniedHandler;
import org.springframework.security.web.header.writers.CrossOriginOpenerPolicyHeaderWriter.CrossOriginOpenerPolicy;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter.ReferrerPolicy;
import org.springframework.security.web.servlet.util.matcher.PathPatternRequestMatcher;
import org.springframework.security.web.util.matcher.OrRequestMatcher;
import org.springframework.security.web.util.matcher.RequestMatcher;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import tools.jackson.databind.json.JsonMapper;

/**
 * Stateless security with short-lived bearer access tokens (HS256 JWT, {@code role} claim).
 * <ul>
 *   <li>Public: {@code GET /api/config}, {@code GET /api/content/**}, the catalogue
 *       ({@code GET /api/specializations/**}, {@code /api/hospitals/**} and {@code /api/doctors/**},
 *       plural), register, login, refresh, logout, forgot-password and reset-password under
 *       {@code /api/auth}, a guest's support ticket ({@code POST /api/support/guest-tickets}),
 *       the video call's WebSocket ({@code /ws/video}, which checks its own one-time ticket), health and info, API
 *       docs, and the Angular app's own files (everything outside {@code /api}). A token sent to a public endpoint is ignored, so an
 *       expired one does not get in the way of signing in again.</li>
 *   <li>Role areas: {@code /api/patient/**}, {@code /api/doctor/**} (singular) and
 *       {@code /api/admin/**} need that role. Endpoints shared by roles check access per record.</li>
 *   <li>Everything else under {@code /api} needs a valid token of an account that still exists
 *       and is not suspended ({@link AccountStatusFilter}).</li>
 * </ul>
 * CSRF protection is off because API calls authenticate with a bearer header, not a cookie. The
 * refresh-token cookie is limited to {@code /api/auth}, is SameSite=Strict, and the endpoints that
 * act on it alone check the Origin header.
 */
@Configuration(proxyBeanMethods = false)
@EnableMethodSecurity
class SecurityConfig {

    /** Endpoints anyone may call, signed in or not. */
    static final RequestMatcher PUBLIC_API = new OrRequestMatcher(
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/api/config"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/api/content/**"),
            // "/**" also matches the path itself, e.g. /api/doctors.
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/api/specializations/**"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/api/hospitals/**"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/api/doctors/**"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, "/api/support/guest-tickets"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.GET, "/api/assist/guest/greeting"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, "/api/assist/guest/messages"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, "/api/auth/register"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, "/api/auth/login"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, "/api/auth/refresh"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, "/api/auth/logout"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, "/api/auth/forgot-password"),
            PathPatternRequestMatcher.withDefaults().matcher(HttpMethod.POST, "/api/auth/reset-password"));

    /**
     * Browser features the app may use: the camera and microphone for video visits, location for
     * nearby hospitals, the clipboard for copy buttons, and full screen. Nothing else, and never
     * for other sites in a frame.
     */
    static final String PERMISSIONS_POLICY = "camera=(self), microphone=(self), geolocation=(self), "
            + "clipboard-write=(self), fullscreen=(self), display-capture=(), payment=(), usb=(), serial=(), "
            + "bluetooth=(), hid=(), midi=(), magnetometer=(), gyroscope=(), accelerometer=(), browsing-topics=()";

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http, JsonMapper jsonMapper, AccountStatusCache accountStatus,
                                            ContentSecurityPolicy csp) throws Exception {
        AuthenticationEntryPoint entryPoint = (request, response, ex) -> {
            boolean badToken = ex instanceof InvalidBearerTokenException;
            response.setHeader(HttpHeaders.WWW_AUTHENTICATE, badToken ? "Bearer error=\"invalid_token\"" : "Bearer");
            write(jsonMapper, request, response, badToken ? ErrorCode.TOKEN_INVALID : ErrorCode.UNAUTHENTICATED);
        };
        AccessDeniedHandler deniedHandler = (request, response, ex) ->
                write(jsonMapper, request, response, ErrorCode.FORBIDDEN);

        http
                .csrf(AbstractHttpConfigurer::disable)
                .cors(Customizer.withDefaults())
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .requestCache(AbstractHttpConfigurer::disable)
                // Spring's defaults stay (nosniff, no caching of API responses, HSTS over HTTPS).
                .headers(h -> h
                        .contentSecurityPolicy(c -> c.policyDirectives(csp.header()))
                        .frameOptions(HeadersConfigurer.FrameOptionsConfig::sameOrigin)
                        .referrerPolicy(r -> r.policy(ReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN))
                        .permissionsPolicyHeader(p -> p.policy(PERMISSIONS_POLICY))
                        .crossOriginOpenerPolicy(c -> c.policy(CrossOriginOpenerPolicy.SAME_ORIGIN)))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                        .requestMatchers(PUBLIC_API).permitAll()
                        .requestMatchers("/api/patient/**").hasRole(Role.PATIENT.value())
                        .requestMatchers("/api/doctor/**").hasRole(Role.DOCTOR.value())
                        .requestMatchers("/api/admin/**").hasRole(Role.ADMIN.value())
                        .requestMatchers("/api", "/api/**").authenticated()
                        .requestMatchers("/actuator/health", "/actuator/health/**", "/actuator/info").permitAll()
                        .requestMatchers("/actuator/**").denyAll()
                        .requestMatchers("/v3/api-docs", "/v3/api-docs/**", "/swagger-ui.html", "/swagger-ui/**").permitAll()
                        // The Angular app's files and routes, and Spring's /error page.
                        .anyRequest().permitAll())
                .oauth2ResourceServer(rs -> rs
                        .bearerTokenResolver(bearerTokenResolver())
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter()))
                        .authenticationEntryPoint(entryPoint)
                        .accessDeniedHandler(deniedHandler))
                .exceptionHandling(e -> e.authenticationEntryPoint(entryPoint).accessDeniedHandler(deniedHandler))
                .addFilterAfter(new AccountStatusFilter(accountStatus, jsonMapper), BearerTokenAuthenticationFilter.class);
        return http.build();
    }

    /** Reads the bearer header, except on public endpoints, where a stale token must not cause a 401. */
    private static BearerTokenResolver bearerTokenResolver() {
        DefaultBearerTokenResolver header = new DefaultBearerTokenResolver();
        return request -> PUBLIC_API.matches(request) ? null : header.resolve(request);
    }

    /** Maps the {@code role} claim to a single {@code ROLE_<role>} authority, e.g. ROLE_patient. */
    private static JwtAuthenticationConverter jwtAuthenticationConverter() {
        JwtGrantedAuthoritiesConverter authorities = new JwtGrantedAuthoritiesConverter();
        authorities.setAuthoritiesClaimName("role");
        authorities.setAuthorityPrefix("ROLE_");
        JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(authorities);
        return converter;
    }

    /**
     * Cross-origin access for the configured origins only (the Angular dev server). Credentials are
     * allowed so the dev server can use the refresh cookie; that is safe only because the origins
     * are an explicit list, never a wildcard.
     */
    @Bean
    CorsConfigurationSource corsConfigurationSource(CorsProperties properties) {
        UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
        if (properties.allowedOrigins().isEmpty()) {
            return source;
        }
        CorsConfiguration config = new CorsConfiguration();
        config.setAllowedOrigins(properties.allowedOrigins());
        config.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
        config.setAllowedHeaders(List.of(HttpHeaders.AUTHORIZATION, HttpHeaders.CONTENT_TYPE, HttpHeaders.ACCEPT_LANGUAGE,
                "X-Request-Id"));
        config.setExposedHeaders(List.of("X-Request-Id"));
        config.setAllowCredentials(true);
        config.setMaxAge(3600L);
        source.registerCorsConfiguration("/api/**", config);
        return source;
    }

    /** Stores new passwords as {@code {bcrypt}...} and can still verify older formats if the default changes. */
    @Bean
    PasswordEncoder passwordEncoder() {
        return PasswordEncoderFactories.createDelegatingPasswordEncoder();
    }

    static void write(JsonMapper jsonMapper, HttpServletRequest request, HttpServletResponse response,
                      ErrorCode code) throws IOException {
        response.setStatus(code.status().value());
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding("UTF-8");
        jsonMapper.writeValue(response.getOutputStream(), ErrorResponses.body(code, null, Map.of(), request));
    }
}
