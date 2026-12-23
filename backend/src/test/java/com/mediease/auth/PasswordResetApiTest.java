package com.mediease.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.fail;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.mediease.support.IntegrationTest;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

/** Forgotten passwords, the email outbox, and the email sent when a password changes. */
@ExtendWith(OutputCaptureExtension.class)
class PasswordResetApiTest extends IntegrationTest {

    private static final String PASSWORD = "Secret123";
    private static final String NEW_PASSWORD = "Fresh-Start-42";
    private static final AtomicInteger SEQUENCE = new AtomicInteger();
    private static final Duration WAIT = Duration.ofSeconds(10);

    @Autowired
    private PasswordResets resets;

    /** A new account: its id, email, and the refresh token of its sign-in. */
    private record Signup(String userId, String email, String refreshToken) {
    }

    // --- Asking for a link --------------------------------------------------------------------

    @Test
    void aResetLinkIsRecordedInTheOutboxNotSent(CapturedOutput output) throws Exception {
        Signup account = signUp();

        String answer = mvc.perform(forgot(account.email().toUpperCase()))
                .andExpect(status().isAccepted())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.message.en", containsString("reset link valid for 30 minutes has been recorded")))
                .andExpect(jsonPath("$.message.en", containsString("This demo sends no email.")))
                .andExpect(jsonPath("$.message.hi", notNullValue()))
                .andReturn().getResponse().getContentAsString();

        var email = jdbc.sql("select user_id, to_address, subject, body from email_outbox where user_id = :user and kind = 'password-reset'")
                .param("user", account.userId())
                .query((rs, row) -> List.of(rs.getString("user_id"), rs.getString("to_address"),
                        rs.getString("subject"), rs.getString("body")))
                .single();
        assertThat(email.get(1)).isEqualTo(account.email());
        assertThat(email.get(2)).isEqualTo("Reset your MediEase password / अपना MediEase पासवर्ड रीसेट करें");
        String body = email.get(3);
        assertThat(body).contains("Hello Test Patient,").contains("नमस्ते Test Patient,")
                .contains("within 30 minutes").contains("30 मिनट")
                .contains("this email was recorded, not sent");
        // The token is hidden in the stored copy (both languages show the link).
        assertThat(body.split("http://localhost:4200/reset-password#token=\\[hidden]", -1)).hasSize(3);

        String tokenHash = jdbc.sql("select token_hash from password_reset_tokens where user_id = :user")
                .param("user", account.userId()).query(String.class).single();
        assertThat(tokenHash).hasSize(64).matches("[0-9a-f]+");

        // Unknown emails get the same answer, and nothing is recorded for them.
        String unknown = "nobody-" + SEQUENCE.incrementAndGet() + "@example.com";
        mvc.perform(forgot(unknown))
                .andExpect(status().isAccepted())
                .andExpect(result -> assertThat(result.getResponse().getContentAsString()).isEqualTo(answer));
        assertThat(jdbc.sql("select count(*) from email_outbox where to_address = :to").param("to", unknown)
                .query(Integer.class).single()).isZero();

        // The log says an email was recorded, without the link (log-full is for local development).
        assertThat(output.getOut()).contains("Email recorded in the outbox, not sent: password-reset")
                .doesNotContain("reset-password#token=");
    }

    @Test
    void resetLinksAreLimitedPerHourAndSuspendedAccountsGetNone() throws Exception {
        Signup account = signUp();
        for (int i = 0; i < 4; i++) {
            mvc.perform(forgot(account.email())).andExpect(status().isAccepted());
        }
        assertThat(count("select count(*) from password_reset_tokens where user_id = :user", account.userId()))
                .isEqualTo(3);
        assertThat(count("select count(*) from email_outbox where user_id = :user and kind = 'password-reset'",
                account.userId())).isEqualTo(3);
        // Only the newest link still works.
        assertThat(count("select count(*) from password_reset_tokens where user_id = :user and used_at is null",
                account.userId())).isEqualTo(1);

        Signup suspended = signUp();
        jdbc.sql("update users set status = 'suspended' where id = :id").param("id", suspended.userId()).update();
        mvc.perform(forgot(suspended.email())).andExpect(status().isAccepted());
        assertThat(count("select count(*) from password_reset_tokens where user_id = :user", suspended.userId()))
                .isZero();
    }

    @Test
    void requestsAreChecked() throws Exception {
        mvc.perform(post("/api/auth/forgot-password").contentType(MediaType.APPLICATION_JSON).content("{\"email\": \"x\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.email", notNullValue()));
        mvc.perform(post("/api/auth/reset-password").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"token\": \"\", \"newPassword\": \"short\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.token", notNullValue()))
                .andExpect(jsonPath("$.error.fields.newPassword", notNullValue()));
        mvc.perform(reset("Ab1" + "x".repeat(40), "Ab1" + "x".repeat(80)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.newPassword", containsString("too long")));
    }

    // --- Using a link -------------------------------------------------------------------------

    @Test
    void aResetLinkWorksOnceAndEndsEverySignIn() throws Exception {
        Signup account = signUp();
        String before = accessToken(mvc.perform(login(account.email(), PASSWORD)).andExpect(status().isOk()).andReturn());
        mvc.perform(me(before)).andExpect(status().isOk());
        String token = resets.issue(account.userId()).token();

        mvc.perform(reset(token, NEW_PASSWORD))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString(RefreshCookie.NAME + "=;")));

        mvc.perform(post("/api/auth/refresh").cookie(new Cookie(RefreshCookie.NAME, account.refreshToken())))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
        // Access tokens issued before the reset are refused at once, not when they run out.
        for (String old : List.of(before, token(account.userId(), "patient"))) {
            mvc.perform(me(old))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error.code").value("signed-out"));
        }
        mvc.perform(login(account.email(), PASSWORD)).andExpect(status().isUnauthorized());
        String after = accessToken(mvc.perform(login(account.email(), NEW_PASSWORD)).andExpect(status().isOk()).andReturn());
        mvc.perform(me(after)).andExpect(status().isOk());

        mvc.perform(reset(token, "Another-Password-7"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("reset-link-invalid"))
                .andExpect(jsonPath("$.error.message.en").value("This reset link has expired or was already used. Ask for a new one."));
        mvc.perform(login(account.email(), NEW_PASSWORD)).andExpect(status().isOk());

        assertThat(jdbc.sql("select action from activity_log where actor_id = :id").param("id", account.userId())
                .query(String.class).list()).contains("user.password-reset");
        assertThat(jdbc.sql("""
                        select concat_ws('|', type, priority, title ->> 'en') from notifications
                        where user_id = :user
                        """).param("user", account.userId()).query(String.class).list())
                .containsExactly("account|high|Your password was reset");
        String changed = jdbc.sql("select body from email_outbox where user_id = :user and kind = 'password-changed'")
                .param("user", account.userId()).query(String.class).single();
        assertThat(changed).contains("was changed with a reset link").contains("रीसेट लिंक से");
    }

    @Test
    void aResetEndsTheLiveStreamsOfEarlierSignIns() throws Exception {
        Signup account = signUp();
        MvcResult stream = mvc.perform(get("/api/notifications/stream")
                        .header(HttpHeaders.AUTHORIZATION, bearer(token(account.userId(), "patient")))
                        .accept(MediaType.TEXT_EVENT_STREAM))
                .andExpect(request().asyncStarted())
                .andReturn();
        awaitText(stream, "event:unread");

        mvc.perform(reset(resets.issue(account.userId()).token(), NEW_PASSWORD)).andExpect(status().isNoContent());

        // It ends at once, before the reset's notification could reach whoever held the stream.
        awaitText(stream, "event:end\ndata: {\"reason\":\"signed-out\"}\n\n");
        assertThat(stream.getResponse().getContentAsString()).doesNotContain("event:notification");
    }

    @Test
    void onlyTheNewestUnexpiredLinkWorks() throws Exception {
        Signup account = signUp();
        String older = resets.issue(account.userId()).token();
        String newer = resets.issue(account.userId()).token();

        mvc.perform(reset(older, NEW_PASSWORD))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("reset-link-invalid"));
        mvc.perform(reset("not-a-token-at-all", NEW_PASSWORD))
                .andExpect(jsonPath("$.error.code").value("reset-link-invalid"));

        jdbc.sql("""
                        update password_reset_tokens
                        set created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour'
                        where token_hash = :hash
                        """).param("hash", RefreshTokens.hash(newer)).update();
        mvc.perform(reset(newer, NEW_PASSWORD))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("reset-link-invalid"));
        mvc.perform(login(account.email(), PASSWORD)).andExpect(status().isOk());
    }

    @Test
    void aSuspendedAccountCannotUseItsLink() throws Exception {
        Signup account = signUp();
        String token = resets.issue(account.userId()).token();
        jdbc.sql("update users set status = 'suspended' where id = :id").param("id", account.userId()).update();

        mvc.perform(reset(token, NEW_PASSWORD))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("suspended"));
        // Nothing changed: the link was not used up.
        assertThat(count("select count(*) from password_reset_tokens where user_id = :user and used_at is null",
                account.userId())).isEqualTo(1);
    }

    @Test
    void aResetLiftsTheSignInLock() throws Exception {
        Signup account = signUp();
        for (int i = 0; i < 5; i++) {
            mvc.perform(login(account.email(), "Wrong-password-" + i)).andExpect(status().isUnauthorized());
        }
        mvc.perform(login(account.email(), PASSWORD)).andExpect(status().isTooManyRequests());

        mvc.perform(reset(resets.issue(account.userId()).token(), NEW_PASSWORD)).andExpect(status().isNoContent());
        mvc.perform(login(account.email(), NEW_PASSWORD)).andExpect(status().isOk());
    }

    // --- Password changes and the outbox ------------------------------------------------------

    @Test
    void changingThePasswordRecordsAnEmailAndANotification() throws Exception {
        Signup account = signUp();
        String accessToken = token(account.userId(), "patient");

        mvc.perform(post("/api/auth/change-password")
                        .header(HttpHeaders.AUTHORIZATION, bearer(accessToken))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\": \"%s\", \"newPassword\": \"%s\"}".formatted(PASSWORD, NEW_PASSWORD)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.accessToken", notNullValue()))
                // No refresh cookie came with the request, so no sign-in stays to be remembered.
                .andExpect(jsonPath("$.remember").value(false));
        mvc.perform(me(accessToken))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));

        String body = jdbc.sql("select body from email_outbox where user_id = :user and kind = 'password-changed'")
                .param("user", account.userId()).query(String.class).single();
        assertThat(body).contains("was changed in your account settings").contains("आपकी खाता सेटिंग में");
        assertThat(jdbc.sql("select title ->> 'en' from notifications where user_id = :user and type = 'account'")
                .param("user", account.userId()).query(String.class).list())
                .containsExactly("Your password was changed");
    }

    @Test
    void adminsCanReadTheOutbox() throws Exception {
        Signup account = signUp();
        mvc.perform(forgot(account.email())).andExpect(status().isAccepted());
        String admin = jdbc.sql("select id from users where role = 'admin' and status = 'active' order by id limit 1")
                .query(String.class).single();

        MvcResult result = mvc.perform(get("/api/admin/outbox?kind=password-reset&size=5")
                        .header(HttpHeaders.AUTHORIZATION, bearer(token(admin, "admin"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.page").value(0))
                .andExpect(jsonPath("$.size").value(5))
                .andExpect(jsonPath("$.items[0].kind").value("password-reset"))
                .andExpect(jsonPath("$.items[0].to").value(account.email()))
                .andExpect(jsonPath("$.items[0].userId").value(account.userId()))
                .andExpect(jsonPath("$.items[0].body", containsString("#token=[hidden]")))
                .andReturn();
        assertThat((Integer) JsonPath.read(result.getResponse().getContentAsString(), "$.total")).isPositive();

        mvc.perform(get("/api/admin/outbox?kind=letters").header(HttpHeaders.AUTHORIZATION, bearer(token(admin, "admin"))))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/admin/outbox").header(HttpHeaders.AUTHORIZATION, bearer(token(account.userId(), "patient"))))
                .andExpect(status().isForbidden());
    }

    // --- Helpers ------------------------------------------------------------------------------

    private Signup signUp() throws Exception {
        String email = "reset-test-" + System.currentTimeMillis() + "-" + SEQUENCE.incrementAndGet() + "@example.com";
        MvcResult result = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"name": "Test Patient", "email": "%s", "phone": "98765 43210", "gender": "other",
                         "dob": "1990-05-01", "city": "Pune", "password": "%s"}
                        """.formatted(email, PASSWORD)))
                .andExpect(status().isCreated())
                .andReturn();
        String setCookie = result.getResponse().getHeader(HttpHeaders.SET_COOKIE);
        String refreshToken = setCookie.substring(RefreshCookie.NAME.length() + 1, setCookie.indexOf(';'));
        return new Signup(JsonPath.read(result.getResponse().getContentAsString(), "$.user.id"), email, refreshToken);
    }

    private static MockHttpServletRequestBuilder forgot(String email) {
        return post("/api/auth/forgot-password").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\": \"%s\"}".formatted(email));
    }

    private static MockHttpServletRequestBuilder reset(String token, String newPassword) {
        return post("/api/auth/reset-password").contentType(MediaType.APPLICATION_JSON)
                .content("{\"token\": \"%s\", \"newPassword\": \"%s\"}".formatted(token, newPassword));
    }

    private static MockHttpServletRequestBuilder login(String email, String password) {
        return post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\": \"%s\", \"password\": \"%s\"}".formatted(email, password));
    }

    private static MockHttpServletRequestBuilder me(String accessToken) {
        return get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(accessToken));
    }

    private static String accessToken(MvcResult signedIn) throws Exception {
        return JsonPath.read(signedIn.getResponse().getContentAsString(), "$.accessToken");
    }

    private int count(String sql, String userId) {
        return jdbc.sql(sql).param("user", userId).query(Integer.class).single();
    }

    private static void awaitText(MvcResult stream, String text) throws Exception {
        long deadline = System.nanoTime() + WAIT.toNanos();
        while (!stream.getResponse().getContentAsString().contains(text)) {
            if (System.nanoTime() > deadline) {
                fail("The stream did not send " + text + ". It sent:\n" + stream.getResponse().getContentAsString());
            }
            Thread.sleep(20);
        }
    }
}
