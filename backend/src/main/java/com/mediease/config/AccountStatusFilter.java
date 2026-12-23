package com.mediease.config;

import com.mediease.auth.AccountStatusCache;
import com.mediease.common.error.ErrorCode;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Optional;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.web.filter.OncePerRequestFilter;
import tools.jackson.databind.json.JsonMapper;

/**
 * Runs after the access token is verified: the account must still exist with the token's role and
 * token version, so the password has not changed since the token was issued (else 401
 * {@code signed-out}), and must not be suspended (else 403 {@code suspended}).
 * Created by {@link SecurityConfig}, not a bean, so it runs only inside the security chain.
 */
final class AccountStatusFilter extends OncePerRequestFilter {

    private final AccountStatusCache cache;
    private final JsonMapper jsonMapper;

    AccountStatusFilter(AccountStatusCache cache, JsonMapper jsonMapper) {
        this.cache = cache;
        this.jsonMapper = jsonMapper;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        if (authentication instanceof JwtAuthenticationToken token) {
            Optional<AccountStatusCache.Standing> standing = cache.standing(token.getName());
            String role = token.getToken().getClaimAsString("role");
            int tokenVersion = AccountStatusCache.tokenVersion(token.getToken());
            if (standing.isEmpty() || !standing.get().issuedFor(role, tokenVersion)) {
                SecurityContextHolder.clearContext();
                SecurityConfig.write(jsonMapper, request, response, ErrorCode.SIGNED_OUT);
                return;
            }
            if (!standing.get().active()) {
                SecurityContextHolder.clearContext();
                SecurityConfig.write(jsonMapper, request, response, ErrorCode.SUSPENDED);
                return;
            }
        }
        chain.doFilter(request, response);
    }
}
