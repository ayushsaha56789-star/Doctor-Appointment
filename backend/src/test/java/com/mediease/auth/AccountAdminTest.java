package com.mediease.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.fail;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.support.IntegrationTest;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.support.TransactionTemplate;

/** What the admin pages may do to an account: suspend and reactivate it, record a reset link, invite a doctor. */
class AccountAdminTest extends IntegrationTest {

    private static final String PASSWORD = "Secret123";
    private static final AtomicInteger SEQUENCE = new AtomicInteger();
    private static final Duration WAIT = Duration.ofSeconds(10);

    @Autowired
    private AccountAdmin admin;

    @Autowired
    private TransactionTemplate transactions;

    /** A new account: its id, email, and the refresh token of its sign-in. */
    private record Signup(String userId, String email, String refreshToken) {
    }

    @Test
    void suspendingEndsEverySignInAndReactivatingLetsTheAccountSignInAgain() throws Exception {
        Signup account = signUp();
        String before = accessToken(mvc.perform(login(account.email())).andExpect(status().isOk()).andReturn());
        MvcResult stream = mvc.perform(get("/api/notifications/stream")
                        .header(HttpHeaders.AUTHORIZATION, bearer(before))
                        .accept(MediaType.TEXT_EVENT_STREAM))
                .andExpect(request().asyncStarted())
                .andReturn();
        awaitText(stream, "event:unread");

        assertThat(inTransaction(() -> admin.setStatus(account.userId(), "suspended"))).isTrue();
        assertThat(inTransaction(() -> admin.setStatus(account.userId(), "suspended"))).isFalse();

        assertThat(jdbc.sql("select status from users where id = :id").param("id", account.userId())
                .query(String.class).single()).isEqualTo("suspended");
        awaitText(stream, "event:end\ndata: {\"reason\":\"signed-out\"}\n\n");
        // Suspending raises the token version, so the old access token is signed out before its
        // account's status is looked at; the suspension itself shows on the next sign-in.
        mvc.perform(me(before))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
        mvc.perform(post("/api/auth/refresh").cookie(new Cookie(RefreshCookie.NAME, account.refreshToken())))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
        mvc.perform(login(account.email()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("suspended"));

        assertThat(inTransaction(() -> admin.setStatus(account.userId(), "active"))).isTrue();
        // The sign-ins from before the suspension stay ended; a new one works.
        mvc.perform(me(before))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
        String after = accessToken(mvc.perform(login(account.email())).andExpect(status().isOk()).andReturn());
        mvc.perform(me(after)).andExpect(status().isOk());

        assertThat(inTransaction(() -> admin.setStatus("u-nobody", "suspended"))).isFalse();
        assertThatThrownBy(() -> inTransaction(() -> admin.setStatus(account.userId(), "deleted")))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void everyActionRunsInTheCallersTransaction() throws Exception {
        Signup account = signUp();

        assertThatThrownBy(() -> admin.setStatus(account.userId(), "suspended"))
                .isInstanceOf(IllegalTransactionStateException.class);
        assertThatThrownBy(() -> admin.sendPasswordReset(account.userId()))
                .isInstanceOf(IllegalTransactionStateException.class);
        assertThatThrownBy(() -> admin.createDoctor("Dr Nobody", "nobody-" + SEQUENCE.incrementAndGet() + "@example.com", null))
                .isInstanceOf(IllegalTransactionStateException.class);
        mvc.perform(login(account.email())).andExpect(status().isOk());
    }

    @Test
    void aResetLinkIsRecordedForActiveAccountsOnly() throws Exception {
        Signup account = signUp();
        String before = accessToken(mvc.perform(login(account.email())).andExpect(status().isOk()).andReturn());

        assertThat(inTransaction(() -> admin.sendPasswordReset(account.userId()))).isTrue();
        String body = jdbc.sql("select body from email_outbox where user_id = :user and kind = 'password-reset'")
                .param("user", account.userId()).query(String.class).single();
        assertThat(body).contains("Hello Test Patient,").contains("within 30 minutes")
                .contains("this email was recorded, not sent");
        assertThat(body.split("/reset-password#token=\\[hidden]", -1)).hasSize(3);
        // The password and the sign-ins stay as they are until the link is used.
        mvc.perform(me(before)).andExpect(status().isOk());
        mvc.perform(login(account.email())).andExpect(status().isOk());

        jdbc.sql("update users set status = 'suspended' where id = :id").param("id", account.userId()).update();
        assertThat(inTransaction(() -> admin.sendPasswordReset(account.userId()))).isFalse();
        assertThat(inTransaction(() -> admin.sendPasswordReset("u-nobody"))).isFalse();
        assertThat(jdbc.sql("select count(*) from email_outbox where user_id = :user and kind = 'password-reset'")
                .param("user", account.userId()).query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void aNewDoctorGetsAnInvitationInsteadOfAPassword() {
        String email = "new-doctor-" + System.currentTimeMillis() + "-" + SEQUENCE.incrementAndGet() + "@example.com";
        // Rolled back at the end: the admin pages add the doctors row in the same transaction.
        transactions.executeWithoutResult(tx -> {
            String userId = admin.createDoctor("Dr Meera Nair", email, "98765 43210");

            List<Object> user = jdbc.sql("select role, name, email, phone, status, onboarded from users where id = :id")
                    .param("id", userId)
                    .query((rs, row) -> List.<Object>of(rs.getString("role"), rs.getString("name"), rs.getString("email"),
                            rs.getString("phone"), rs.getString("status"), rs.getBoolean("onboarded")))
                    .single();
            assertThat(user).containsExactly("doctor", "Dr Meera Nair", email, "98765 43210", "active", true);
            assertThat(userId).startsWith("u-");

            List<String> invite = jdbc.sql("select to_address, subject, body from email_outbox where user_id = :user and kind = 'doctor-invite'")
                    .param("user", userId)
                    .query((rs, row) -> List.of(rs.getString("to_address"), rs.getString("subject"), rs.getString("body")))
                    .single();
            assertThat(invite.get(0)).isEqualTo(email);
            assertThat(invite.get(1)).isEqualTo("You're invited to MediEase / MediEase पर आपका स्वागत है");
            assertThat(invite.get(2)).contains("Hello Dr Meera Nair,").contains("within 7 days")
                    .contains("7 दिनों के भीतर").contains("It works once").contains("this email was recorded, not sent");
            assertThat(invite.get(2).split("/reset-password#token=\\[hidden]", -1)).hasSize(3);

            Integer validHours = jdbc.sql("""
                            select cast(extract(epoch from expires_at - created_at) / 3600 as int)
                              from password_reset_tokens where user_id = :user and used_at is null
                            """).param("user", userId).query(Integer.class).single();
            assertThat(validHours).isEqualTo(7 * 24);

            assertThatThrownBy(() -> admin.createDoctor("Dr Copy", email, null))
                    .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.errorCode()).isEqualTo(ErrorCode.EMAIL_TAKEN));
            tx.setRollbackOnly();
        });
        assertThat(jdbc.sql("select count(*) from users where email = :email").param("email", email)
                .query(Integer.class).single()).isZero();
    }

    // --- Helpers ------------------------------------------------------------------------------

    private <T> T inTransaction(Supplier<T> action) {
        return transactions.execute(tx -> action.get());
    }

    private Signup signUp() throws Exception {
        String email = "admin-test-" + System.currentTimeMillis() + "-" + SEQUENCE.incrementAndGet() + "@example.com";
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

    private static MockHttpServletRequestBuilder login(String email) {
        return post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\": \"%s\", \"password\": \"%s\"}".formatted(email, PASSWORD));
    }

    private static MockHttpServletRequestBuilder me(String accessToken) {
        return get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(accessToken));
    }

    private static String accessToken(MvcResult signedIn) throws Exception {
        return JsonPath.read(signedIn.getResponse().getContentAsString(), "$.accessToken");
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
