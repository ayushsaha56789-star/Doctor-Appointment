package com.mediease;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.everyItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.matchesPattern;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;

/** Cross-cutting behaviour of the API: health, errors, security, request ids, config, content, docs and the app shell. */
class FoundationApiTest extends IntegrationTest {

    private static final String UUID_PATTERN = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

    @Test
    void healthProbesArePublic() throws Exception {
        mvc.perform(get("/actuator/health/liveness")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UP"));
        mvc.perform(get("/actuator/health/readiness")).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void otherActuatorEndpointsAreClosed() throws Exception {
        mvc.perform(get("/actuator/env").header(HttpHeaders.AUTHORIZATION, bearer(token("u-admin", "admin"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("forbidden"));
    }

    @Test
    void apiNeedsAToken() throws Exception {
        mvc.perform(get("/api/appointments"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, "Bearer"))
                .andExpect(jsonPath("$.error.code").value("unauthenticated"))
                .andExpect(jsonPath("$.error.message.en", notNullValue()))
                .andExpect(jsonPath("$.error.message.hi", notNullValue()))
                .andExpect(jsonPath("$.path").value("/api/appointments"))
                .andExpect(jsonPath("$.timestamp", notNullValue()))
                .andExpect(jsonPath("$.requestId", matchesPattern(UUID_PATTERN)));
    }

    @Test
    void badTokensAreRejected() throws Exception {
        mvc.perform(get("/api/appointments").header(HttpHeaders.AUTHORIZATION, "Bearer not-a-real-token"))
                .andExpect(status().isUnauthorized())
                .andExpect(header().string(HttpHeaders.WWW_AUTHENTICATE, containsString("invalid_token")))
                .andExpect(jsonPath("$.error.code").value("token-invalid"));

        mvc.perform(get("/api/appointments").header(HttpHeaders.AUTHORIZATION, bearer(token("u-p1", "superuser"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("token-invalid"));

        mvc.perform(get("/api/appointments").header(HttpHeaders.AUTHORIZATION, bearer(token("not-a-user-id", "patient"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("token-invalid"));
    }

    @Test
    void unknownApiPathsAreJson404s() throws Exception {
        mvc.perform(get("/api/no-such-thing").header(HttpHeaders.AUTHORIZATION, bearer(token("u-p1", "patient"))))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.error.code").value("not-found"));
    }

    @Test
    void wrongMethodIs405() throws Exception {
        mvc.perform(post("/api/config").header(HttpHeaders.AUTHORIZATION, bearer(token("u-p1", "patient"))))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(jsonPath("$.error.code").value("method-not-allowed"));
    }

    @Test
    void requestIdIsEchoedWhenSafeAndReplacedOtherwise() throws Exception {
        mvc.perform(get("/api/config").header("X-Request-Id", "client-1234-abcd"))
                .andExpect(header().string("X-Request-Id", "client-1234-abcd"));
        mvc.perform(get("/api/config").header("X-Request-Id", "bad id\r\nX-Injected: 1"))
                .andExpect(header().string("X-Request-Id", matchesPattern(UUID_PATTERN)));
    }

    @Test
    void configListsRulesCouponsAndDemoAccounts() throws Exception {
        mvc.perform(get("/api/config"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.timeZone").value("Asia/Kolkata"))
                .andExpect(jsonPath("$.simulatedPayments").value(true))
                .andExpect(jsonPath("$.policies.platformFee").value(49))
                .andExpect(jsonPath("$.policies.bookingWindowDays").value(30))
                .andExpect(jsonPath("$.policies.maxReschedules").value(2))
                .andExpect(jsonPath("$.policies.freeCancelHours").value(4))
                .andExpect(jsonPath("$.policies.minLeadMinutes").value(15))
                .andExpect(jsonPath("$.policies.videoJoinEarlyMinutes").value(10))
                .andExpect(jsonPath("$.policies.videoRoomOpenAfterMinutes").value(15))
                .andExpect(jsonPath("$.coupons[0].code").value("WELCOME50"))
                .andExpect(jsonPath("$.coupons[0].flat").value(50))
                .andExpect(jsonPath("$.coupons[0].firstBookingOnly").value(true))
                .andExpect(jsonPath("$.coupons[1].firstBookingOnly").value(false))
                .andExpect(jsonPath("$.coupons[1].code").value("CARE10"))
                .andExpect(jsonPath("$.coupons[1].max").value(150))
                .andExpect(jsonPath("$.demo.seeded").value(true))
                .andExpect(jsonPath("$.demo.seededAt", notNullValue()))
                .andExpect(jsonPath("$.demo.accounts", hasSize(3)))
                .andExpect(jsonPath("$.demo.accounts[*].role", everyItem(matchesPattern("patient|doctor|admin"))))
                .andExpect(jsonPath("$.videoRelay").value(false))
                .andExpect(jsonPath("$.serverTime", notNullValue()))
                .andExpect(content().string(not(containsString("Demo@123"))));
    }

    @Test
    void faqsAreFilteredByRole() throws Exception {
        mvc.perform(get("/api/content/faqs")).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(14)));
        mvc.perform(get("/api/content/faqs"))
                .andExpect(jsonPath("$[?(@.id == 'faq9')].a.en", everyItem(containsString("goes straight between you and the doctor"))))
                .andExpect(jsonPath("$[?(@.id == 'faq9')].aRelay", hasSize(0)));
        mvc.perform(get("/api/content/faqs").param("role", "patient")).andExpect(jsonPath("$", hasSize(16)));
        mvc.perform(get("/api/content/faqs").param("role", "doctor")).andExpect(jsonPath("$", hasSize(15)));
        mvc.perform(get("/api/content/faqs").param("role", "admin")).andExpect(jsonPath("$", hasSize(14)));
        mvc.perform(get("/api/content/faqs").param("role", "nurse"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"))
                .andExpect(jsonPath("$.error.fields.role", notNullValue()));
    }

    @Test
    void tipsAndTestimonialsArePublic() throws Exception {
        mvc.perform(get("/api/content/tips"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("max-age=3600")))
                .andExpect(jsonPath("$", hasSize(6)));
        mvc.perform(get("/api/content/testimonials")).andExpect(status().isOk()).andExpect(jsonPath("$", hasSize(6)));
    }

    @Test
    void apiDocsArePublic() throws Exception {
        mvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.info.title").value("MediEase API"))
                .andExpect(jsonPath("$.paths['/api/config']", notNullValue()));
    }

    @Test
    void appRoutesGetTheAngularShellButMissingFilesDoNot() throws Exception {
        mvc.perform(get("/patient/appointments"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("test-spa-shell")));
        mvc.perform(get("/doctors/d1")).andExpect(status().isOk()).andExpect(content().string(containsString("test-spa-shell")));
        mvc.perform(get("/missing.js")).andExpect(status().isNotFound());
    }

    @Test
    void corsAllowsOnlyTheConfiguredOrigin() throws Exception {
        mvc.perform(options("/api/config")
                        .header(HttpHeaders.ORIGIN, "http://localhost:4200")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_ORIGIN, "http://localhost:4200"))
                .andExpect(header().string(HttpHeaders.ACCESS_CONTROL_ALLOW_CREDENTIALS, "true"));
        mvc.perform(options("/api/config")
                        .header(HttpHeaders.ORIGIN, "https://evil.example")
                        .header(HttpHeaders.ACCESS_CONTROL_REQUEST_METHOD, "GET"))
                .andExpect(status().isForbidden());
    }
}
