package com.mediease.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.mediease.support.IntegrationTest;
import jakarta.servlet.http.Cookie;
import java.time.Duration;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** Registration, sign-in, the refresh cookie, sign-out, password change, and the account and role checks on every request. */
class AuthApiTest extends IntegrationTest {

    private static final String PASSWORD = "Secret123";
    private static final AtomicInteger SEQUENCE = new AtomicInteger();
    /** How long a request is watched to see that it waits for a reset in progress. */
    private static final Duration WAITS_FOR_THE_RESET = Duration.ofMillis(700);

    @Autowired
    private AccountStatusCache accountStatus;

    @Autowired
    private PasswordEncoder passwordEncoder;

    @Autowired
    private PlatformTransactionManager transactionManager;

    /** A signed-in session: the access token, the refresh token from the cookie, and the account id. */
    private record Session(String accessToken, String refreshToken, String userId) {
    }

    // --- Registration -------------------------------------------------------------------------

    @Test
    void registerCreatesAPatientAndSignsIn() throws Exception {
        String email = uniqueEmail();
        MvcResult result = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"name": "  Asha Verma ", "email": "%s", "phone": "98765-43210", "gender": "female",
                         "dob": "1990-05-01", "city": "Pune", "password": "%s", "role": "admin"}
                        """.formatted(email.toUpperCase(), PASSWORD)))
                .andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString(RefreshCookie.NAME + "=")))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("HttpOnly")))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Secure")))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("SameSite=Strict")))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Path=/api/auth")))
                // Registration keeps the account signed in, like the prototype.
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=2592000")))
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andExpect(jsonPath("$.expiresIn").value(900))
                .andExpect(jsonPath("$.remember").value(true))
                .andExpect(jsonPath("$.user.role").value("patient"))
                .andExpect(jsonPath("$.user.name").value("Asha Verma"))
                .andExpect(jsonPath("$.user.email").value(email))
                .andExpect(jsonPath("$.user.phone").value("+91 98765 43210"))
                .andExpect(jsonPath("$.user.onboarded").value(false))
                .andExpect(jsonPath("$.user.patientId", notNullValue()))
                .andExpect(jsonPath("$.user.lastLoginAt", notNullValue()))
                .andExpect(content().string(not(containsString("password"))))
                .andReturn();

        Session session = session(result);
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(session.accessToken())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(session.userId()))
                .andExpect(jsonPath("$.email").value(email));

        String patientId = JsonPath.read(result.getResponse().getContentAsString(), "$.user.patientId");
        assertThat(jdbc.sql("select concat_ws('|', user_id, name, gender, dob, phone, email, city) from patients where id = :id")
                .param("id", patientId).query(String.class).single())
                .isEqualTo(String.join("|", session.userId(), "Asha Verma", "female", "1990-05-01", "+91 98765 43210", email, "Pune"));
        assertThat(jdbc.sql("select password_hash from users where id = :id").param("id", session.userId())
                .query(String.class).single()).startsWith("{bcrypt}");
        assertThat(actions(session.userId())).containsExactlyInAnyOrder("user.registered", "user.login");
        assertThat(jdbc.sql("select count(*) from refresh_tokens where token_hash = :hash and user_id = :user")
                .param("hash", RefreshTokens.hash(session.refreshToken())).param("user", session.userId())
                .query(Long.class).single()).isOne();
    }

    @Test
    void registerChecksEveryField() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"name": "Al", "email": "not-an-email", "phone": "12345", "gender": "robot",
                         "city": "", "password": "password"}
                        """))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"))
                .andExpect(jsonPath("$.error.fields.name", notNullValue()))
                .andExpect(jsonPath("$.error.fields.email", notNullValue()))
                .andExpect(jsonPath("$.error.fields.phone", notNullValue()))
                .andExpect(jsonPath("$.error.fields.gender", notNullValue()))
                .andExpect(jsonPath("$.error.fields.dob", notNullValue()))
                .andExpect(jsonPath("$.error.fields.city", notNullValue()))
                .andExpect(jsonPath("$.error.fields.password", notNullValue()));

        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody(uniqueEmail(), PASSWORD).replace("1990-05-01", "2999-01-01")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.dob", containsString("future")));

        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody(uniqueEmail(), "Ab1" + "x".repeat(80))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.password", notNullValue()));
    }

    @Test
    void anEmailCanHaveOnlyOneAccount() throws Exception {
        mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content(registerBody("Patient@MediEase.demo", PASSWORD)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("email-taken"));
    }

    // --- Sign-in ------------------------------------------------------------------------------

    @Test
    void demoAccountsSignInWithTheDemoPassword() throws Exception {
        for (String[] account : List.of(new String[] {"patient@mediease.demo", "u-p1", "patient"},
                new String[] {"doctor@mediease.demo", "u-d1", "doctor"}, new String[] {"admin@mediease.demo", "u-admin", "admin"})) {
            MvcResult result = mvc.perform(login(account[0], "Demo@123", false))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.user.id").value(account[1]))
                    .andExpect(jsonPath("$.user.role").value(account[2]))
                    .andExpect(jsonPath("$.remember").value(false))
                    // Without "keep me signed in" the cookie ends with the browser session.
                    .andExpect(header().string(HttpHeaders.SET_COOKIE, not(containsString("Max-Age"))))
                    .andReturn();
            mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(session(result).accessToken())))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.role").value(account[2]));
        }
        mvc.perform(login("patient@mediease.demo", "Demo@123", true))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.remember").value(true))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=2592000")));
    }

    @Test
    void wrongPasswordsAreRefusedAndLogged() throws Exception {
        Session session = register(uniqueEmail());
        String email = email(session.userId());
        mvc.perform(login(email, "Wrong-password-1", false))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("invalid-credentials"))
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
        mvc.perform(login(uniqueEmail(), PASSWORD, false))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("invalid-credentials"));

        assertThat(jdbc.sql("select concat_ws('|', actor_id, level, details) from activity_log where action = 'auth.failed-login' and target = :email")
                .param("email", email).query(String.class).list())
                .containsExactly("system|warning|Wrong password (1 attempt)");
    }

    @Test
    void suspendedAccountsCannotSignIn() throws Exception {
        mvc.perform(login("siddharth.jain@example.com", "Demo@123", false))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("suspended"))
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
    }

    @Test
    void fiveWrongPasswordsLockTheEmail() throws Exception {
        Session session = register(uniqueEmail());
        String email = email(session.userId());
        for (int i = 0; i < 5; i++) {
            mvc.perform(login(email, "Wrong-password-1", false))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error.code").value("invalid-credentials"));
        }
        // Locked: even the right password is refused for now.
        mvc.perform(login(email, PASSWORD, false))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.error.code").value("rate-limited"))
                .andExpect(jsonPath("$.error.message.en", containsString("15 minutes")))
                .andExpect(header().string(HttpHeaders.RETRY_AFTER, "900"));

        assertThat(jdbc.sql("select count(*) from activity_log where action = 'auth.failed-login' and target = :email")
                .param("email", email).query(Long.class).single()).isEqualTo(5);
        assertThat(jdbc.sql("select level from activity_log where action = 'auth.locked' and details like '5 failed logins%' order by at desc limit 1")
                .query(String.class).single()).isEqualTo("critical");
    }

    @Test
    void aStaleTokenDoesNotGetInTheWayOfPublicEndpoints() throws Exception {
        mvc.perform(login("patient@mediease.demo", "Demo@123", false).header(HttpHeaders.AUTHORIZATION, "Bearer expired.or.bad"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/config").header(HttpHeaders.AUTHORIZATION, "Bearer expired.or.bad"))
                .andExpect(status().isOk());
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, "Bearer expired.or.bad"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("token-invalid"));
    }

    // --- Refresh and sign-out -----------------------------------------------------------------

    @Test
    void refreshSwapsTheCookieForANewOne() throws Exception {
        Session first = register(uniqueEmail());
        MvcResult refreshed = mvc.perform(refresh(first.refreshToken()))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.user.id").value(first.userId()))
                .andExpect(jsonPath("$.remember").value(true))
                .andReturn();
        Session second = session(refreshed);
        assertThat(second.refreshToken()).isNotEqualTo(first.refreshToken());
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(second.accessToken())))
                .andExpect(status().isOk());

        // Another tab that refreshed with the old cookie a moment later is not signed out.
        mvc.perform(refresh(first.refreshToken())).andExpect(status().isOk());
        mvc.perform(refresh(second.refreshToken())).andExpect(status().isOk());
    }

    @Test
    void aRefreshTokenUsedAgainLaterEndsThatSignIn() throws Exception {
        Session first = register(uniqueEmail());
        Session second = session(mvc.perform(refresh(first.refreshToken())).andExpect(status().isOk()).andReturn());
        jdbc.sql("update refresh_tokens set used_at = used_at - interval '5 minutes' where token_hash = :hash")
                .param("hash", RefreshTokens.hash(first.refreshToken())).update();

        mvc.perform(refresh(first.refreshToken()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));
        // The token stolen or not, the whole sign-in is over, including the newer cookie.
        mvc.perform(refresh(second.refreshToken()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
        assertThat(jdbc.sql("select count(*) from activity_log where action = 'auth.token-reused' and at > now() - interval '1 minute'")
                .query(Long.class).single()).isPositive();
    }

    @Test
    void refreshWithoutAUsableCookieSignsOut() throws Exception {
        mvc.perform(post("/api/auth/refresh"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"))
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));
        mvc.perform(refresh("not-a-real-token"))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
        mvc.perform(refresh("x".repeat(500)))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
    }

    @Test
    void refreshAndLogoutRefuseOtherSites() throws Exception {
        Session session = register(uniqueEmail());
        // Refused by CORS already here; the check itself matters where no CORS origins are configured.
        mvc.perform(refresh(session.refreshToken()).header(HttpHeaders.ORIGIN, "https://evil.example"))
                .andExpect(status().isForbidden());
        mvc.perform(refresh(session.refreshToken()).header("Sec-Fetch-Site", "cross-site"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("forbidden"));
        mvc.perform(post("/api/auth/logout").cookie(cookie(session.refreshToken())).header(HttpHeaders.ORIGIN, "https://evil.example"))
                .andExpect(status().isForbidden());

        // The app's own origin and the configured dev origin are fine.
        Session next = session(mvc.perform(refresh(session.refreshToken()).header(HttpHeaders.ORIGIN, "http://localhost"))
                .andExpect(status().isOk()).andReturn());
        mvc.perform(refresh(next.refreshToken()).header(HttpHeaders.ORIGIN, "http://localhost:4200"))
                .andExpect(status().isOk());
    }

    @Test
    void logoutEndsTheSignIn() throws Exception {
        Session session = register(uniqueEmail());
        mvc.perform(post("/api/auth/logout").cookie(cookie(session.refreshToken())))
                .andExpect(status().isNoContent())
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));
        mvc.perform(refresh(session.refreshToken()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
        assertThat(actions(session.userId())).endsWith("user.logout");

        // Signing out twice, or with no cookie, is harmless.
        mvc.perform(post("/api/auth/logout").cookie(cookie(session.refreshToken()))).andExpect(status().isNoContent());
        mvc.perform(post("/api/auth/logout")).andExpect(status().isNoContent());
        assertThat(actions(session.userId()).stream().filter("user.logout"::equals)).hasSize(1);
    }

    @Test
    void aSuspendedAccountIsSignedOutAtOnce() throws Exception {
        Session session = register(uniqueEmail());
        jdbc.sql("update users set status = 'suspended' where id = :id").param("id", session.userId()).update();
        accountStatus.evict(session.userId());

        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(session.accessToken())))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("suspended"));
        mvc.perform(refresh(session.refreshToken()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("suspended"))
                .andExpect(header().string(HttpHeaders.SET_COOKIE, containsString("Max-Age=0")));

        // Lifting the suspension does not bring that sign-in back.
        jdbc.sql("update users set status = 'active' where id = :id").param("id", session.userId()).update();
        mvc.perform(refresh(session.refreshToken()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
    }

    // --- Account ------------------------------------------------------------------------------

    @Test
    void changingThePasswordEndsOtherSignIns() throws Exception {
        Session here = register(uniqueEmail());
        String email = email(here.userId());
        Session elsewhere = session(mvc.perform(login(email, PASSWORD, true)).andExpect(status().isOk()).andReturn());

        mvc.perform(changePassword(here, "Not-my-password-1", "NewSecret456"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("wrong-password"));
        mvc.perform(changePassword(here, PASSWORD, "short"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.code").value("validation-failed"))
                .andExpect(jsonPath("$.error.fields.newPassword", notNullValue()));

        MvcResult changed = mvc.perform(changePassword(here, PASSWORD, "NewSecret456"))
                .andExpect(status().isOk())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, containsString("no-store")))
                .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE))
                .andExpect(jsonPath("$.tokenType").value("Bearer"))
                .andExpect(jsonPath("$.remember").value(true))
                .andExpect(jsonPath("$.user.id").value(here.userId()))
                .andReturn();
        String newAccessToken = JsonPath.read(changed.getResponse().getContentAsString(), "$.accessToken");

        // Every access token issued before the change is refused at once, this device's included...
        for (String before : List.of(here.accessToken(), elsewhere.accessToken())) {
            mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(before)))
                    .andExpect(status().isUnauthorized())
                    .andExpect(jsonPath("$.error.code").value("signed-out"));
        }
        // ...while the one in the answer works.
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(newAccessToken)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(here.userId()));

        mvc.perform(refresh(elsewhere.refreshToken()))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
        Session refreshed = session(mvc.perform(refresh(here.refreshToken())).andExpect(status().isOk()).andReturn());
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(refreshed.accessToken())))
                .andExpect(status().isOk());
        mvc.perform(login(email, PASSWORD, false)).andExpect(status().isUnauthorized());
        mvc.perform(login(email, "NewSecret456", false)).andExpect(status().isOk());
        assertThat(actions(here.userId())).contains("user.password-changed");
    }

    @Test
    void aPasswordChangeSentDuringAnotherIsRefused() throws Exception {
        Session session = register(uniqueEmail());
        String email = email(session.userId());

        // Like a double click: the password is checked, but the first change saves before this one does.
        MvcResult second = duringAPasswordReset(session.userId(), "First-change-1",
                changePassword(session, PASSWORD, "Second-change-2"));
        assertThat(second.getResponse().getStatus()).isEqualTo(409);
        assertThat(JsonPath.<String>read(second.getResponse().getContentAsString(), "$.error.code"))
                .isEqualTo("conflict");
        assertThat(JsonPath.<String>read(second.getResponse().getContentAsString(), "$.error.message.en"))
                .isEqualTo(AuthService.CHANGED_MEANWHILE.en());

        mvc.perform(login(email, "Second-change-2", false)).andExpect(status().isUnauthorized());
        mvc.perform(login(email, "First-change-1", false)).andExpect(status().isOk());
        assertThat(actions(session.userId())).doesNotContain("user.password-changed");
    }

    @Test
    void aSignInWithThePasswordBeingReplacedIsRefused() throws Exception {
        Session session = register(uniqueEmail());
        String email = email(session.userId());

        MvcResult login = duringAPasswordReset(session.userId(), "Replaced-pass-1", login(email, PASSWORD, true));
        assertThat(login.getResponse().getStatus()).isEqualTo(401);
        assertThat(JsonPath.<String>read(login.getResponse().getContentAsString(), "$.error.code"))
                .isEqualTo("invalid-credentials");
        assertThat(liveSignIns(session.userId())).isZero();
        mvc.perform(login(email, "Replaced-pass-1", false)).andExpect(status().isOk());
    }

    @Test
    void aRefreshDuringAPasswordResetEndsWithTheOtherSignIns() throws Exception {
        Session session = register(uniqueEmail());

        MvcResult refreshed = duringAPasswordReset(session.userId(), "Reset-pass-1", refresh(session.refreshToken()));
        assertThat(refreshed.getResponse().getStatus()).isEqualTo(401);
        assertThat(JsonPath.<String>read(refreshed.getResponse().getContentAsString(), "$.error.code"))
                .isEqualTo("signed-out");
        assertThat(liveSignIns(session.userId())).isZero();
    }

    @Test
    void theWelcomeTourCanBeMarkedDoneAndShownAgain() throws Exception {
        Session session = register(uniqueEmail());
        mvc.perform(put("/api/auth/onboarding").header(HttpHeaders.AUTHORIZATION, bearer(session.accessToken()))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"done\": true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.onboarded").value(true));
        mvc.perform(put("/api/auth/onboarding").header(HttpHeaders.AUTHORIZATION, bearer(session.accessToken()))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"done\": false}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.onboarded").value(false));
        mvc.perform(put("/api/auth/onboarding").header(HttpHeaders.AUTHORIZATION, bearer(session.accessToken()))
                        .contentType(MediaType.APPLICATION_JSON).content("{}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.error.fields.done", notNullValue()));
        mvc.perform(put("/api/auth/onboarding").contentType(MediaType.APPLICATION_JSON).content("{\"done\": true}"))
                .andExpect(status().isUnauthorized());
    }

    // --- Every request ------------------------------------------------------------------------

    @Test
    void tokensForMissingOrChangedAccountsAreSignedOut() throws Exception {
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(token("u-nobody", "patient"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(token("u-p1", "doctor"))))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(token("u-p12", "patient"))))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("suspended"));
    }

    @Test
    void roleAreasAreForThatRoleOnly() throws Exception {
        String patient = bearer(token("u-p1", "patient"));
        String doctor = bearer(token("u-d1", "doctor"));
        String admin = bearer(token("u-admin", "admin"));
        mvc.perform(get("/api/admin/users").header(HttpHeaders.AUTHORIZATION, patient))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error.code").value("forbidden"));
        mvc.perform(get("/api/doctor/schedule").header(HttpHeaders.AUTHORIZATION, patient)).andExpect(status().isForbidden());
        mvc.perform(get("/api/patient/profile").header(HttpHeaders.AUTHORIZATION, doctor)).andExpect(status().isForbidden());
        mvc.perform(get("/api/patient/profile").header(HttpHeaders.AUTHORIZATION, admin)).andExpect(status().isForbidden());
        mvc.perform(get("/api/admin/users")).andExpect(status().isUnauthorized());

        // Allowed in; nothing is there yet, so 404.
        mvc.perform(get("/api/admin/no-such-page").header(HttpHeaders.AUTHORIZATION, admin)).andExpect(status().isNotFound());
        mvc.perform(get("/api/doctor/no-such-page").header(HttpHeaders.AUTHORIZATION, doctor)).andExpect(status().isNotFound());
        mvc.perform(get("/api/patient/no-such-page").header(HttpHeaders.AUTHORIZATION, patient)).andExpect(status().isNotFound());
    }

    @Test
    void theAccountNeverIncludesThePasswordHash() throws Exception {
        mvc.perform(get("/api/auth/me").header(HttpHeaders.AUTHORIZATION, bearer(token("u-p1", "patient"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.passwordHash").doesNotExist())
                .andExpect(jsonPath("$.patientId").value("p1"))
                .andExpect(jsonPath("$.doctorId").doesNotExist())
                .andExpect(content().string(not(containsString("bcrypt"))));
    }

    // --- Helpers ------------------------------------------------------------------------------

    private static String uniqueEmail() {
        return "auth-test-" + System.currentTimeMillis() + "-" + SEQUENCE.incrementAndGet() + "@example.com";
    }

    private static String registerBody(String email, String password) {
        return """
                {"name": "Test Patient", "email": "%s", "phone": "98765 43210", "gender": "other",
                 "dob": "1990-05-01", "city": "Pune", "password": "%s"}
                """.formatted(email, password);
    }

    private Session register(String email) throws Exception {
        return session(mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content(registerBody(email, PASSWORD))).andExpect(status().isCreated()).andReturn());
    }

    private static MockHttpServletRequestBuilder login(String email, String password, boolean remember) {
        return post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content("""
                {"email": "%s", "password": "%s", "remember": %s}
                """.formatted(email, password, remember));
    }

    private static MockHttpServletRequestBuilder refresh(String refreshToken) {
        return post("/api/auth/refresh").cookie(cookie(refreshToken));
    }

    private static MockHttpServletRequestBuilder changePassword(Session session, String current, String next) {
        return post("/api/auth/change-password")
                .header(HttpHeaders.AUTHORIZATION, bearer(session.accessToken()))
                .cookie(cookie(session.refreshToken()))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"currentPassword\": \"%s\", \"newPassword\": \"%s\"}".formatted(current, next));
    }

    private static Cookie cookie(String refreshToken) {
        return new Cookie(RefreshCookie.NAME, refreshToken);
    }

    private static Session session(MvcResult result) throws Exception {
        String body = result.getResponse().getContentAsString();
        String setCookie = result.getResponse().getHeader(HttpHeaders.SET_COOKIE);
        assertThat(setCookie).startsWith(RefreshCookie.NAME + "=");
        String refreshToken = setCookie.substring(RefreshCookie.NAME.length() + 1, setCookie.indexOf(';'));
        return new Session(JsonPath.read(body, "$.accessToken"), refreshToken, JsonPath.read(body, "$.user.id"));
    }

    /**
     * Sends {@code request} from another thread while this one holds a password reset open: the
     * password and token version are already written but not committed. The request must wait for
     * the reset rather than answer from the account as it was. The account's sign-ins are then
     * ended and the reset committed, and the request's answer is returned.
     */
    private MvcResult duringAPasswordReset(String userId, String newPassword, MockHttpServletRequestBuilder request)
            throws Exception {
        String hash = passwordEncoder.encode(newPassword);
        ExecutorService other = Executors.newSingleThreadExecutor();
        try {
            Future<MvcResult> answer = new TransactionTemplate(transactionManager).execute(status -> {
                jdbc.sql("update users set password_hash = :hash, token_version = token_version + 1 where id = :id")
                        .param("hash", hash).param("id", userId).update();
                Future<MvcResult> pending = other.submit(() -> mvc.perform(request).andReturn());
                assertThatThrownBy(() -> pending.get(WAITS_FOR_THE_RESET.toMillis(), TimeUnit.MILLISECONDS))
                        .as("the request waits for the reset")
                        .isInstanceOf(TimeoutException.class);
                jdbc.sql("update refresh_tokens set revoked_at = now() where user_id = :id and revoked_at is null")
                        .param("id", userId).update();
                return pending;
            });
            accountStatus.evict(userId);
            return answer.get(10, TimeUnit.SECONDS);
        } finally {
            other.shutdownNow();
        }
    }

    private int liveSignIns(String userId) {
        return jdbc.sql("select count(*) from refresh_tokens where user_id = :id and revoked_at is null")
                .param("id", userId).query(Integer.class).single();
    }

    private String email(String userId) {
        return jdbc.sql("select email from users where id = :id").param("id", userId).query(String.class).single();
    }

    private List<String> actions(String userId) {
        return jdbc.sql("select action from activity_log where actor_id = :id order by at, id")
                .param("id", userId).query(String.class).list();
    }
}
