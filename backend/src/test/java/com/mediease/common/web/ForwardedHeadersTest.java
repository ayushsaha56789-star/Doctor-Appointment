package com.mediease.common.web;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.support.IntegrationTest;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;

/** The forwarded headers as the whole application reads them (the tests run with no proxy in front). */
class ForwardedHeadersTest extends IntegrationTest {

    @Test
    void aForgedForwardedForDoesNotMakeANewClient() throws Exception {
        int answered = 0;
        int status = 200;
        while (status == 200 && answered < 50) {
            int n = answered;
            status = mvc.perform(post("/api/assist/guest/messages")
                            .with(r -> {
                                r.setRemoteAddr("10.40.9.1");
                                return r;
                            })
                            .header("X-Forwarded-For", "198.51.100." + n)
                            .header("Forwarded", "for=198.51.101." + n)
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("{\"message\":\"hello\"}"))
                    .andReturn().getResponse().getStatus();
            if (status == 200) {
                answered++;
            }
        }
        // Every message counted against the one real address, so the per-minute limit stopped them.
        assertThat(status).isEqualTo(429);
        assertThat(answered).isBetween(1, 49);
    }

    @Test
    void theSchemeAndHostStillComeFromTheProxy() throws Exception {
        // From another origin, the browser's request is refused...
        mvc.perform(get("/api/config").header(HttpHeaders.ORIGIN, "https://mediease.example"))
                .andExpect(status().isForbidden());
        // ...but behind the proxy, the same request is the app calling its own origin.
        mvc.perform(get("/api/config")
                        .header(HttpHeaders.ORIGIN, "https://mediease.example")
                        .header("X-Forwarded-Proto", "https")
                        .header("X-Forwarded-Host", "mediease.example"))
                .andExpect(status().isOk());
    }
}
