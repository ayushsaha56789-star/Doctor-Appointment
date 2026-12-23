package com.mediease.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.allOf;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.support.IntegrationTest;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.ResultMatcher;

/** Security and cache headers on the app, its files and the API, as a deployment serves them. */
class AppHeadersTest extends IntegrationTest {

    /** SHA-256 of the test shell's inline script (src/test/resources/static/index.html). */
    private static final String SHELL_SCRIPT = "'sha256-Y9+4Qcj4b7AzZLU4bYloROwVn4LONIHU9JuGD2d8tKk='";

    @LocalServerPort
    private int port;

    @Test
    void theAppGetsTheSecurityHeaders() throws Exception {
        mvc.perform(get("/patient/appointments"))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("test-spa-shell")))
                .andExpect(securityHeaders())
                // The shell's own inline script is allowed by its hash, and nothing else inline.
                .andExpect(header().string("Content-Security-Policy",
                        containsString("script-src 'self' " + SHELL_SCRIPT + ";")));
    }

    @Test
    void theApiGetsThemToo() throws Exception {
        mvc.perform(get("/api/config"))
                .andExpect(status().isOk())
                .andExpect(securityHeaders())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")));
        mvc.perform(get("/api/patient/profile"))
                .andExpect(status().isUnauthorized())
                .andExpect(securityHeaders());
    }

    @Test
    void indexIsCheckedOnEveryVisit() throws Exception {
        for (String path : new String[] {"/index.html", "/doctors/d1", "/favicon.svg"}) {
            mvc.perform(get(path))
                    .andExpect(status().isOk())
                    .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-cache"))
                    .andExpect(header().exists(HttpHeaders.LAST_MODIFIED));
        }
        // "/" is forwarded to index.html by the server itself, which MockMvc does not follow.
        HttpResponse<String> home = HttpClient.newHttpClient().send(
                HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/")).build(),
                HttpResponse.BodyHandlers.ofString());
        assertThat(home.statusCode()).isEqualTo(200);
        assertThat(home.body()).contains("test-spa-shell");
        assertThat(home.headers().firstValue(HttpHeaders.CACHE_CONTROL)).hasValue("no-cache");
        assertThat(home.headers().firstValue("Content-Security-Policy")).hasValueSatisfying(
                csp -> assertThat(csp).contains(SHELL_SCRIPT));
    }

    @Test
    void filesNamedAfterTheirContentAreKeptForAYear() throws Exception {
        for (String path : new String[] {"/main-TESTHASH.js", "/media/mark-ABCD1234.svg"}) {
            mvc.perform(get(path))
                    .andExpect(status().isOk())
                    .andExpect(header().string(HttpHeaders.CACHE_CONTROL,
                            allOf(containsString("max-age=31536000"), containsString("public"), containsString("immutable"))))
                    .andExpect(securityHeaders());
        }
        // A file from an older build is a plain 404 that nobody keeps, never the app's page.
        mvc.perform(get("/main-OLDBUILD.js"))
                .andExpect(status().isNotFound())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, not(containsString("immutable"))))
                .andExpect(content().string(not(containsString("test-spa-shell"))));
    }

    @Test
    void textIsSentCompressed() throws Exception {
        HttpResponse<byte[]> res = HttpClient.newHttpClient().send(
                HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/api/content/faqs"))
                        .header(HttpHeaders.ACCEPT_ENCODING, "gzip")
                        .build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(res.statusCode()).isEqualTo(200);
        assertThat(res.headers().firstValue(HttpHeaders.CONTENT_ENCODING)).hasValue("gzip");
    }

    private static ResultMatcher securityHeaders() {
        return result -> {
            header().string("Content-Security-Policy", allOf(
                    containsString("default-src 'self'"),
                    containsString("frame-ancestors 'self'"),
                    containsString("connect-src 'self'"),
                    not(containsString("unsafe-eval")))).match(result);
            header().string("X-Frame-Options", "SAMEORIGIN").match(result);
            header().string("X-Content-Type-Options", "nosniff").match(result);
            header().string("Referrer-Policy", "strict-origin-when-cross-origin").match(result);
            header().string("Permissions-Policy", allOf(
                    containsString("camera=(self)"),
                    containsString("microphone=(self)"),
                    containsString("geolocation=(self)"),
                    containsString("payment=()"))).match(result);
            header().string("Cross-Origin-Opener-Policy", "same-origin").match(result);
        };
    }
}
