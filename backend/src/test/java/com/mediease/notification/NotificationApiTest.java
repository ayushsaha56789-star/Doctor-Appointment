package com.mediease.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.fail;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.notNullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.mediease.auth.AccountStatusCache;
import com.mediease.common.api.L10n;
import com.mediease.support.IntegrationTest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** The notifications API and its live stream (Server-Sent Events). */
class NotificationApiTest extends IntegrationTest {

    private static final AtomicInteger SEQUENCE = new AtomicInteger();
    private static final Duration WAIT = Duration.ofSeconds(10);

    @Autowired
    private Notifications notifications;

    @Autowired
    private Clock clock;

    @Autowired
    private NotificationStreams streams;

    @Autowired
    private AccountStatusCache accountStatus;

    @Autowired
    private PlatformTransactionManager transactionManager;

    /** Accounts that opened streams, ended after each test so no stream outlives it. */
    private final List<String> streaming = new ArrayList<>();

    @AfterEach
    void endStreams() {
        streaming.forEach(userId -> streams.end(userId, NotificationStreams.Reason.SHUTDOWN));
    }

    // --- The list -----------------------------------------------------------------------------

    @Test
    void listsNewestFirstWithCounts() throws Exception {
        String user = newPatient();
        String first = push(user, Notifications.Type.APPOINTMENT, "Booked");
        String second = push(user, Notifications.Type.PAYMENT, "Paid");
        nextTick();
        notifications.push(user, Notifications.Type.APPOINTMENT, L10n.of("Starts soon", "जल्द शुरू"),
                L10n.of("Body", "विवरण"), "/patient/appointments", true);
        String third = latestId(user);

        mvc.perform(get("/api/notifications").header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[*].id").value(contains(third, second, first)))
                .andExpect(jsonPath("$.items[0].type").value("appointment"))
                .andExpect(jsonPath("$.items[0].title.en").value("Starts soon"))
                .andExpect(jsonPath("$.items[0].title.hi").value("जल्द शुरू"))
                .andExpect(jsonPath("$.items[0].priority").value("high"))
                .andExpect(jsonPath("$.items[0].link").value("/patient/appointments"))
                .andExpect(jsonPath("$.items[0].read").value(false))
                .andExpect(jsonPath("$.items[0].createdAt", notNullValue()))
                .andExpect(jsonPath("$.items[1].priority").value("normal"))
                .andExpect(jsonPath("$.total").value(3))
                .andExpect(jsonPath("$.all").value(3))
                .andExpect(jsonPath("$.unread").value(3))
                .andExpect(jsonPath("$.types.appointment").value(2))
                .andExpect(jsonPath("$.types.payment").value(1))
                .andExpect(jsonPath("$.types.review").doesNotExist());

        mvc.perform(get("/api/notifications?size=2&page=1").header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(jsonPath("$.items[*].id").value(contains(first)))
                .andExpect(jsonPath("$.page").value(1))
                .andExpect(jsonPath("$.size").value(2))
                .andExpect(jsonPath("$.total").value(3));
        mvc.perform(get("/api/notifications?type=payment").header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(jsonPath("$.items[*].id").value(contains(second)))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.all").value(3));
    }

    @Test
    void notificationsCanBeReadUnreadAndRemoved() throws Exception {
        String user = newPatient();
        String first = push(user, Notifications.Type.APPOINTMENT, "One");
        String second = push(user, Notifications.Type.PAYMENT, "Two");
        String third = push(user, Notifications.Type.APPOINTMENT, "Three");

        mvc.perform(post("/api/notifications/{id}/read", first).header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unread").value(2));
        mvc.perform(get("/api/notifications?show=unread").header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(jsonPath("$.items[*].id").value(contains(third, second)))
                .andExpect(jsonPath("$.total").value(2))
                .andExpect(jsonPath("$.all").value(3))
                .andExpect(jsonPath("$.unread").value(2))
                // Among unread ones only.
                .andExpect(jsonPath("$.types.appointment").value(1))
                .andExpect(jsonPath("$.types.payment").value(1));
        mvc.perform(get("/api/notifications/unread-count").header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(jsonPath("$.unread").value(2));

        mvc.perform(post("/api/notifications/{id}/unread", first).header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(jsonPath("$.unread").value(3));
        mvc.perform(post("/api/notifications/read-all").header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unread").value(0));
        mvc.perform(get("/api/notifications?show=unread").header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(jsonPath("$.total").value(0))
                .andExpect(jsonPath("$.all").value(3))
                .andExpect(jsonPath("$.types.appointment").doesNotExist());

        mvc.perform(post("/api/notifications/{id}/unread", second).header(HttpHeaders.AUTHORIZATION, auth(user)));
        mvc.perform(delete("/api/notifications/{id}", second).header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unread").value(0));
        mvc.perform(get("/api/notifications").header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(jsonPath("$.items[*].id").value(contains(third, first)));

        mvc.perform(delete("/api/notifications").header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unread").value(0));
        mvc.perform(get("/api/notifications").header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(jsonPath("$.items").isEmpty())
                .andExpect(jsonPath("$.all").value(0))
                .andExpect(jsonPath("$.types").isEmpty());
    }

    @Test
    void anotherAccountsNotificationsAreNotFound() throws Exception {
        String owner = newPatient();
        String other = newPatient();
        String id = push(owner, Notifications.Type.PAYMENT, "Mine");

        for (MockHttpServletRequestBuilder attempt : List.of(post("/api/notifications/{id}/read", id),
                post("/api/notifications/{id}/unread", id), delete("/api/notifications/{id}", id))) {
            mvc.perform(attempt.header(HttpHeaders.AUTHORIZATION, auth(other)))
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.error.code").value("not-found"))
                    .andExpect(jsonPath("$.error.message.en").value("Notification not found."));
        }
        mvc.perform(post("/api/notifications/read-all").header(HttpHeaders.AUTHORIZATION, auth(other)));
        mvc.perform(delete("/api/notifications").header(HttpHeaders.AUTHORIZATION, auth(other)));
        mvc.perform(get("/api/notifications").header(HttpHeaders.AUTHORIZATION, auth(other)))
                .andExpect(jsonPath("$.items").isEmpty());

        mvc.perform(get("/api/notifications").header(HttpHeaders.AUTHORIZATION, auth(owner)))
                .andExpect(jsonPath("$.items[*].id").value(contains(id)))
                .andExpect(jsonPath("$.unread").value(1));
    }

    @Test
    void filtersAreChecked() throws Exception {
        String user = newPatient();
        for (String query : List.of("show=some", "type=letters", "size=0", "size=51", "page=-1")) {
            mvc.perform(get("/api/notifications?" + query).header(HttpHeaders.AUTHORIZATION, auth(user)))
                    .andExpect(status().isBadRequest())
                    .andExpect(jsonPath("$.error.code").value("validation-failed"));
        }
        mvc.perform(get("/api/notifications?type=").header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(status().isOk());
        mvc.perform(get("/api/notifications")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/notifications/stream")).andExpect(status().isUnauthorized());
    }

    // --- The live stream ----------------------------------------------------------------------

    @Test
    void aStreamSendsTheCountNewNotificationsAndChanges() throws Exception {
        String user = newPatient();
        String old = push(user, Notifications.Type.PAYMENT, "Earlier");
        MvcResult stream = open(user, token(user, "patient"));

        awaitText(stream, "event:unread\ndata: {\"unread\":1}\n\n");
        assertThat(stream.getResponse().getContentType()).startsWith(MediaType.TEXT_EVENT_STREAM_VALUE);
        assertThat(stream.getResponse().getHeader("X-Accel-Buffering")).isEqualTo("no");
        assertThat(stream.getResponse().getContentAsString()).startsWith("retry:5000\n:connected\n\n");

        String added = push(user, Notifications.Type.APPOINTMENT, "Booked");
        awaitText(stream, "event:notification\ndata: {\"id\":\"" + added + "\"");
        awaitText(stream, "data: {\"unread\":2}");
        assertThat(stream.getResponse().getContentAsString()).contains("\"title\":{\"en\":\"Booked\"");

        // A change in another tab sends the new count.
        mvc.perform(post("/api/notifications/{id}/read", old).header(HttpHeaders.AUTHORIZATION, auth(user)))
                .andExpect(status().isOk());
        awaitCount(stream, "data: {\"unread\":1}", 2);
        mvc.perform(post("/api/notifications/read-all").header(HttpHeaders.AUTHORIZATION, auth(user)));
        awaitText(stream, "data: {\"unread\":0}");

        // A quiet stream gets a comment every heartbeat (300 ms in tests).
        awaitText(stream, ":keep-alive\n\n");

        streams.end(user, NotificationStreams.Reason.SHUTDOWN);
        awaitText(stream, "event:end\ndata: {\"reason\":\"shutdown\"}\n\n");
        awaitClosed(user);
    }

    @Test
    void aStreamGetsOnlyItsAccountsCommittedNotifications() throws Exception {
        String user = newPatient();
        String other = newPatient();
        MvcResult stream = open(user, token(user, "patient"));
        awaitText(stream, "event:unread");

        TransactionTemplate tx = new TransactionTemplate(transactionManager);
        tx.executeWithoutResult(status -> {
            notifications.push(user, Notifications.Type.APPOINTMENT, L10n.of("Rolled back", "वापस"),
                    L10n.of("Body", "विवरण"), null);
            status.setRollbackOnly();
        });
        String elsewhere = push(other, Notifications.Type.PAYMENT, "Someone else");
        String mine = push(user, Notifications.Type.PAYMENT, "Mine");

        awaitText(stream, "\"id\":\"" + mine + "\"");
        awaitText(stream, "data: {\"unread\":1}");
        String sent = stream.getResponse().getContentAsString();
        assertThat(sent).doesNotContain("Rolled back").doesNotContain(elsewhere).doesNotContain("Someone else");
    }

    @Test
    void aStreamEndsWhenItsTokenRunsOut() throws Exception {
        String user = newPatient();
        MvcResult stream = open(user, token(user, "patient", Duration.ofSeconds(1)));

        awaitText(stream, "event:end\ndata: {\"reason\":\"expired\"}\n\n");
        awaitClosed(user);
    }

    @Test
    void aSuspendedAccountsStreamEnds() throws Exception {
        String user = newPatient();
        MvcResult stream = open(user, token(user, "patient"));
        awaitText(stream, "event:unread");

        jdbc.sql("update users set status = 'suspended' where id = :id").param("id", user).update();
        accountStatus.evict(user);

        awaitText(stream, "event:end\ndata: {\"reason\":\"signed-out\"}\n\n");
        awaitClosed(user);
    }

    @Test
    void changingThePasswordEndsTheStreamsOpenedBeforeIt() throws Exception {
        String user = newPatient();
        String before = token(user, "patient");
        MvcResult stream = open(user, before);
        awaitText(stream, "event:unread");

        MvcResult changed = mvc.perform(post("/api/auth/change-password")
                        .header(HttpHeaders.AUTHORIZATION, bearer(before))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"currentPassword\": \"Secret123\", \"newPassword\": \"NewSecret456\"}"))
                .andExpect(status().isOk())
                .andReturn();

        // It ends at once, without the "password changed" notification.
        awaitText(stream, "event:end\ndata: {\"reason\":\"signed-out\"}\n\n");
        assertThat(stream.getResponse().getContentAsString()).doesNotContain("event:notification");
        awaitClosed(user);

        // The old access token opens no new stream; the one from the answer does, and it stays open.
        mvc.perform(get("/api/notifications/stream").header(HttpHeaders.AUTHORIZATION, bearer(before))
                        .accept(MediaType.TEXT_EVENT_STREAM))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.error.code").value("signed-out"));
        MvcResult again = open(user, JsonPath.read(changed.getResponse().getContentAsString(), "$.accessToken"));
        awaitText(again, "event:unread");
        awaitText(again, ":keep-alive\n\n");
        assertThat(streams.openStreams(user)).isEqualTo(1);
    }

    @Test
    void theOldestOfTooManyStreamsIsReplaced() throws Exception {
        String user = newPatient();
        String token = token(user, "patient");
        List<MvcResult> open = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            open.add(open(user, token));
        }

        awaitText(open.getFirst(), "event:end\ndata: {\"reason\":\"replaced\"}\n\n");
        for (MvcResult stream : open.subList(1, 6)) {
            awaitText(stream, "event:unread");
            assertThat(stream.getResponse().getContentAsString()).doesNotContain("event:end");
        }
        long deadline = System.nanoTime() + WAIT.toNanos();
        while (streams.openStreams(user) != 5 && System.nanoTime() < deadline) {
            Thread.sleep(20);
        }
        assertThat(streams.openStreams(user)).isEqualTo(5);
    }

    // --- Helpers ------------------------------------------------------------------------------

    /** A new patient account, signed up through the API, with no notifications yet. */
    private String newPatient() throws Exception {
        String email = "notification-test-" + System.currentTimeMillis() + "-" + SEQUENCE.incrementAndGet()
                + "@example.com";
        MvcResult result = mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON).content("""
                        {"name": "Test Patient", "email": "%s", "phone": "98765 43210", "gender": "other",
                         "dob": "1990-05-01", "city": "Pune", "password": "Secret123"}
                        """.formatted(email)))
                .andExpect(status().isCreated())
                .andReturn();
        return JsonPath.read(result.getResponse().getContentAsString(), "$.user.id");
    }

    private String auth(String userId) {
        return bearer(token(userId, "patient"));
    }

    private String push(String userId, Notifications.Type type, String title) {
        nextTick();
        notifications.push(userId, type, L10n.of(title, title), L10n.of("Body", "विवरण"), null);
        return latestId(userId);
    }

    /**
     * Waits until the clock has moved on, so the next notification is newer than the last. On
     * Windows the system clock can tick only every few milliseconds, and two notifications from the
     * same tick would be ordered by their random ids.
     */
    private void nextTick() {
        Instant start = clock.instant();
        while (!clock.instant().isAfter(start)) {
            Thread.onSpinWait();
        }
    }

    private String latestId(String userId) {
        return jdbc.sql("select id from notifications where user_id = :user order by created_at desc, id desc limit 1")
                .param("user", userId).query(String.class).single();
    }

    private MvcResult open(String userId, String token) throws Exception {
        streaming.add(userId);
        return mvc.perform(get("/api/notifications/stream")
                        .header(HttpHeaders.AUTHORIZATION, bearer(token))
                        .accept(MediaType.TEXT_EVENT_STREAM))
                .andExpect(request().asyncStarted())
                .andReturn();
    }

    private static void awaitText(MvcResult stream, String text) throws Exception {
        awaitCount(stream, text, 1);
    }

    /** Waits until the stream has sent {@code text} at least {@code times} times. */
    private static void awaitCount(MvcResult stream, String text, int times) throws Exception {
        long deadline = System.nanoTime() + WAIT.toNanos();
        while (true) {
            String sent = stream.getResponse().getContentAsString();
            if (occurrences(sent, text) >= times) {
                return;
            }
            if (System.nanoTime() > deadline) {
                fail("The stream did not send " + text + " " + times + " time(s). It sent:\n" + sent);
            }
            Thread.sleep(20);
        }
    }

    private static int occurrences(String sent, String text) {
        int count = 0;
        for (int at = sent.indexOf(text); at >= 0; at = sent.indexOf(text, at + text.length())) {
            count++;
        }
        return count;
    }

    private void awaitClosed(String userId) throws Exception {
        long deadline = System.nanoTime() + WAIT.toNanos();
        while (streams.openStreams(userId) > 0) {
            if (System.nanoTime() > deadline) {
                fail("The stream of " + userId + " is still open");
            }
            Thread.sleep(20);
        }
    }
}
