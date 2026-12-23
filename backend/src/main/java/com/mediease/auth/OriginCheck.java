package com.mediease.auth;

import com.mediease.common.api.L10n;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.config.CorsProperties;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;
import org.springframework.web.cors.CorsUtils;

/**
 * Guards the endpoints that act on the refresh cookie alone (refresh and sign-out) against
 * requests started by another site. SameSite=Strict already keeps the browser from sending the
 * cookie there; this is a second check. Browsers send {@code Origin} on every POST: it must be
 * this server's own origin or one of the allowed CORS origins. A request without it (curl, a
 * test client) has no browser cookies to misuse, and passes unless it says it is cross-site.
 */
@Component
class OriginCheck {

    private static final L10n REFUSED = L10n.of(
            "This request came from another site and was refused.",
            "यह अनुरोध किसी दूसरी साइट से आया था, इसलिए रोका गया।");

    private final CorsProperties cors;

    OriginCheck(CorsProperties cors) {
        this.cors = cors;
    }

    void require(HttpServletRequest request) {
        String origin = request.getHeader(HttpHeaders.ORIGIN);
        if (origin == null) {
            if ("cross-site".equals(request.getHeader("Sec-Fetch-Site"))) {
                throw new ApiException(ErrorCode.FORBIDDEN, REFUSED);
            }
            return;
        }
        if (cors.allowedOrigins().contains(origin) || sameOrigin(request)) {
            return;
        }
        throw new ApiException(ErrorCode.FORBIDDEN, REFUSED);
    }

    private static boolean sameOrigin(HttpServletRequest request) {
        try {
            return !CorsUtils.isCorsRequest(request);
        } catch (IllegalArgumentException malformedOrigin) {
            return false;
        }
    }
}
