package com.mediease.video;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.mediease.auth.AccountStatusCache;
import com.mediease.support.ClinicTest;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.WebSocket;
import java.net.http.WebSocketHandshakeException;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpHeaders;

class VideoRoomApiTest extends ClinicTest {

    private static final HttpClient HTTP = HttpClient.newHttpClient();

    @LocalServerPort
    private int port;

    @Autowired
    private VideoRooms rooms;

    @Autowired
    private AccountStatusCache accounts;

    private final List<Client> clients = new ArrayList<>();

    @AfterEach
    void disconnect() {
        clients.forEach(client -> client.socket.abort());
    }

    /** A confirmed video visit starting {@code fromNow} (30 minutes long). */
    private String videoVisit(Person patient, Person doctor, Duration fromNow, String status) {
        String id = insertAppointment(patient, doctor, Instant.now().plus(fromNow), status, "paid");
        jdbc.sql("update appointments set mode = 'video', fee = 400 where id = :id").param("id", id).update();
        return id;
    }

    private String ticket(Person person, String appointmentId) throws Exception {
        return (String) read(postAs(person.token(), "/api/video-rooms/" + appointmentId + "/tickets", null)
                .andExpect(status().isCreated()).andReturn()).get("ticket");
    }

    // ---- REST -----------------------------------------------------------------------------------

    @Test
    void bothSidesSeeTheRoomAndItsWindow() throws Exception {
        Person patient = patient("Video Patient");
        Person doctor = doctor(false);
        String id = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");
        Instant start = jdbc.sql("select starts_at from appointments where id = :id").param("id", id)
                .query(Timestamp.class).single().toInstant();

        getAs(patient.token(), "/api/video-rooms/" + id)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.appointmentId").value(id))
                .andExpect(jsonPath("$.mode").value("video"))
                .andExpect(jsonPath("$.status").value("confirmed"))
                .andExpect(jsonPath("$.state").value("open"))
                .andExpect(jsonPath("$.opensAt").value(start.minus(Duration.ofMinutes(10)).toString()))
                .andExpect(jsonPath("$.closesAt").value(start.plus(Duration.ofMinutes(45)).toString()))
                .andExpect(jsonPath("$.you").value("patient"))
                .andExpect(jsonPath("$.peer.role").value("doctor"))
                .andExpect(jsonPath("$.peer.name").value(doctor.name()))
                .andExpect(jsonPath("$.peerInRoom").value(false));
        getAs(doctor.token(), "/api/video-rooms/" + id)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.you").value("doctor"))
                .andExpect(jsonPath("$.peer.role").value("patient"))
                .andExpect(jsonPath("$.peer.name").value("Video Patient"));

        Client patientSide = connect(ticket(patient, id));
        patientSide.next("ready");
        getAs(doctor.token(), "/api/video-rooms/" + id).andExpect(jsonPath("$.peerInRoom").value(true));
    }

    @Test
    void aTicketIsIssuedOnlyWhileTheRoomIsOpen() throws Exception {
        Person patient = patient("Window Patient");
        // A doctor's pending and confirmed visits may not overlap, so those visits get their own doctor.
        Person doctor = doctor(false);

        String open = videoVisit(patient, doctor, Duration.ofMinutes(8), "confirmed");
        postAs(patient.token(), "/api/video-rooms/" + open + "/tickets", null)
                .andExpect(status().isCreated())
                .andExpect(header().string(HttpHeaders.CACHE_CONTROL, "no-store"))
                .andExpect(jsonPath("$.ticket").value(org.hamcrest.Matchers.matchesPattern("[A-Za-z0-9_-]{43}")))
                .andExpect(jsonPath("$.socketPath").value("/ws/video"))
                .andExpect(jsonPath("$.iceServers", hasSize(1)))
                .andExpect(jsonPath("$.iceServers[0].urls[0]").value("stun:stun.l.google.com:19302"))
                .andExpect(jsonPath("$.room.state").value("open"))
                .andExpect(jsonPath("$.room.you").value("patient"));
        postAs(doctor.token(), "/api/video-rooms/" + open + "/tickets", null).andExpect(status().isCreated());

        // Opens ten minutes before the start.
        String soon = videoVisit(patient, doctor(false), Duration.ofMinutes(12), "confirmed");
        getAs(patient.token(), "/api/video-rooms/" + soon).andExpect(jsonPath("$.state").value("soon"));
        refused(patient, soon, "The video room opens 10 minutes before the visit starts.");

        // Closes fifteen minutes after the booked end (start + 30 minutes).
        String late = videoVisit(patient, doctor(false), Duration.ofMinutes(-43), "confirmed");
        getAs(patient.token(), "/api/video-rooms/" + late).andExpect(jsonPath("$.state").value("open"));
        String over = videoVisit(patient, doctor(false), Duration.ofMinutes(-46), "confirmed");
        getAs(patient.token(), "/api/video-rooms/" + over).andExpect(jsonPath("$.state").value("over"));
        refused(patient, over, "The time for this video visit has passed, so its room is closed.");

        String pending = videoVisit(patient, doctor(false), Duration.ofMinutes(5), "pending");
        getAs(patient.token(), "/api/video-rooms/" + pending).andExpect(jsonPath("$.state").value("closed"));
        refused(patient, pending, "The doctor hasn't confirmed this visit yet, so its video room isn't open.");

        // Cancelled and completed visits no longer hold the doctor's time.
        String cancelled = videoVisit(patient, doctor, Duration.ofMinutes(5), "cancelled");
        refused(patient, cancelled, "This visit is no longer active, so its video room is closed.");
        String completed = videoVisit(patient, doctor, Duration.ofMinutes(-20), "completed");
        refused(doctor, completed, "This visit is no longer active, so its video room is closed.");

        String inPerson = insertAppointment(patient, doctor(false), Instant.now().plus(Duration.ofMinutes(5)), "confirmed", "paid");
        getAs(patient.token(), "/api/video-rooms/" + inPerson)
                .andExpect(jsonPath("$.mode").value("in-person"))
                .andExpect(jsonPath("$.state").value("closed"));
        refused(patient, inPerson, "This visit is in person, so it has no video room.");
    }

    private void refused(Person person, String appointmentId, String message) throws Exception {
        postAs(person.token(), "/api/video-rooms/" + appointmentId + "/tickets", null)
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.error.code").value("not-active"))
                .andExpect(jsonPath("$.error.message.en").value(message))
                .andExpect(jsonPath("$.error.message.hi").isNotEmpty());
    }

    @Test
    void onlyItsPatientAndDoctorCanSeeTheRoom() throws Exception {
        Person patient = patient("Room Owner");
        Person doctor = doctor(false);
        String id = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");
        Person stranger = patient("Room Stranger");
        Person otherDoctor = doctor(false);
        String admin = token("u-admin", "admin");

        for (String token : List.of(stranger.token(), otherDoctor.token(), admin)) {
            getAs(token, "/api/video-rooms/" + id)
                    .andExpect(status().isNotFound())
                    .andExpect(jsonPath("$.error.code").value("not-found"));
            postAs(token, "/api/video-rooms/" + id + "/tickets", null).andExpect(status().isNotFound());
        }
        // The patient's own account with a doctor's role claim is not the doctor.
        getAs(token(patient.userId(), "doctor"), "/api/video-rooms/" + id).andExpect(status().isUnauthorized());
        getAs(patient.token(), "/api/video-rooms/a-missing").andExpect(status().isNotFound());
        mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get("/api/video-rooms/" + id))
                .andExpect(status().isUnauthorized());
    }

    // ---- WebSocket --------------------------------------------------------------------------------

    @Test
    void theSocketNeedsAFreshTicketFromAnAllowedOrigin() throws Exception {
        Person patient = patient("Ticket Patient");
        Person doctor = doctor(false);
        String id = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");

        assertThat(handshakeStatus(null, Map.of())).isEqualTo(401);
        assertThat(handshakeStatus("not-a-ticket", Map.of())).isEqualTo(401);

        String ticket = ticket(patient, id);
        assertThat(handshakeStatus(ticket(patient, id), Map.of(HttpHeaders.ORIGIN, "https://elsewhere.example")))
                .isEqualTo(403);
        connect(ticket).next("ready");
        // A ticket works once.
        assertThat(handshakeStatus(ticket, Map.of())).isEqualTo(401);
        // The dev server's origin (mediease.cors.allowed-origins) may connect.
        assertThat(connect(ticket(doctor, id), Map.of(HttpHeaders.ORIGIN, "http://localhost:4200")).next("ready")
                .get("you")).isEqualTo("doctor");
    }

    @Test
    void aTicketRunsOutAndAnAccountHoldsFiveAtMost() {
        Instant soon = Instant.now();
        VideoRooms.Ticket first = rooms.issue("u-limit", "patient", 0, "a-limit", Visit.Side.PATIENT);
        List<VideoRooms.Ticket> more = new ArrayList<>();
        for (int i = 0; i < VideoRooms.TICKETS_PER_ACCOUNT; i++) {
            more.add(rooms.issue("u-limit", "patient", 0, "a-limit", Visit.Side.PATIENT));
        }
        assertThat(first.expiresAt()).isBetween(soon.plusSeconds(59), soon.plusSeconds(61));
        assertThat(rooms.redeem(first.value())).as("the oldest of six is dropped").isEmpty();
        assertThat(rooms.redeem(more.getFirst().value())).isPresent();
        assertThat(rooms.redeem(more.getFirst().value())).as("used once").isEmpty();
        assertThat(rooms.redeem(null)).isEmpty();
        assertThat(first.toString()).doesNotContain(first.value());
    }

    @Test
    void theTwoSidesMeetAndTheirMessagesArePassedOn() throws Exception {
        Person patient = patient("Call Patient");
        Person doctor = doctor(false);
        String id = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");

        Client patientSide = connect(ticket(patient, id));
        Map<String, Object> ready = patientSide.next("ready");
        assertThat(ready).containsEntry("you", "patient").containsEntry("polite", true).containsEntry("peerInRoom", false)
                .containsEntry("peer", Map.of("role", "doctor", "name", doctor.name())).doesNotContainKey("peerMedia");
        assertThat(ready.get("closesAt")).isNotNull();
        patientSide.send(Map.of("type", "media", "mic", true, "cam", false));

        Client doctorSide = connect(ticket(doctor, id));
        assertThat(doctorSide.next("ready")).containsEntry("you", "doctor").containsEntry("polite", false)
                .containsEntry("peerInRoom", true).containsEntry("peer", Map.of("role", "patient", "name", "Call Patient"))
                .containsEntry("peerMedia", Map.of("type", "media", "mic", true, "cam", false));
        assertThat(patientSide.next("peer-joined")).containsEntry("peer", Map.of("role", "doctor", "name", doctor.name()));

        String sdp = "v=0\r\no=- 46117317 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\n";
        patientSide.send(Map.of("type", "offer", "sdp", sdp));
        assertThat(doctorSide.next("offer")).isEqualTo(Map.of("type", "offer", "sdp", sdp));
        doctorSide.send(Map.of("type", "answer", "sdp", sdp, "extra", "dropped"));
        assertThat(patientSide.next("answer")).isEqualTo(Map.of("type", "answer", "sdp", sdp));

        Map<String, Object> candidate = Map.of("candidate", "candidate:1 1 udp 2122260223 192.168.1.2 54400 typ host",
                "sdpMid", "0", "sdpMLineIndex", 0, "usernameFragment", "abcd");
        patientSide.send(Map.of("type", "ice", "candidate", candidate));
        assertThat(doctorSide.next("ice")).isEqualTo(Map.of("type", "ice", "candidate", candidate));
        patientSide.send(Map.of("type", "ice"));
        assertThat(doctorSide.next("ice")).isEqualTo(Map.of("type", "ice"));

        doctorSide.send(Map.of("type", "media", "mic", false, "cam", true));
        assertThat(patientSide.next("media")).isEqualTo(Map.of("type", "media", "mic", false, "cam", true));

        patientSide.send(Map.of("type", "chat", "text", "  Hello\u0007doctor  "));
        Map<String, Object> chat = doctorSide.next("chat");
        assertThat(chat).containsEntry("text", "Hello doctor").containsEntry("from", "patient");
        assertThat(Instant.parse((String) chat.get("at"))).isCloseTo(Instant.now(), org.assertj.core.api.Assertions.within(5, java.time.temporal.ChronoUnit.SECONDS));
        // Not echoed to the sender: its next message is the doctor's reply.
        doctorSide.send(Map.of("type", "chat", "text", "Hello"));
        assertThat(patientSide.next("chat")).containsEntry("text", "Hello").containsEntry("from", "doctor");
    }

    @Test
    void messagesThatCannotBePassedOnAreRefused() throws Exception {
        Person patient = patient("Refused Patient");
        Person doctor = doctor(false);
        String id = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");
        Client patientSide = connect(ticket(patient, id));
        patientSide.next("ready");

        // Alone in the room: nobody to pass a message to. Media is kept for when the doctor joins.
        patientSide.send(Map.of("type", "media", "mic", true, "cam", true));
        patientSide.send(Map.of("type", "chat", "text", "Anyone there?"));
        assertThat(patientSide.next("error")).containsEntry("code", "peer-absent");

        Client doctorSide = connect(ticket(doctor, id));
        doctorSide.next("ready");
        patientSide.next("peer-joined");
        for (String bad : List.of("not json", "[1, 2]", "{\"type\": 3}", "{\"type\": \"dance\"}",
                "{\"type\": \"offer\", \"sdp\": \"  \"}", "{\"type\": \"offer\"}",
                "{\"type\": \"offer\", \"sdp\": \"" + "a".repeat(VideoRooms.MAX_SDP + 1) + "\"}",
                "{\"type\": \"ice\", \"candidate\": \"text\"}",
                "{\"type\": \"ice\", \"candidate\": {\"candidate\": \"c\", \"sdpMLineIndex\": 256}}",
                "{\"type\": \"ice\", \"candidate\": {\"sdpMid\": \"0\"}}",
                "{\"type\": \"media\", \"mic\": \"yes\", \"cam\": true}")) {
            patientSide.sendText(bad);
            Map<String, Object> error = patientSide.next("error");
            assertThat(error).as(bad).containsEntry("code", "bad-message");
            assertThat(error.get("message")).isEqualTo(Map.of("en", VideoRooms.BAD_MESSAGE.en(), "hi", VideoRooms.BAD_MESSAGE.hi()));
        }
        for (String text : List.of("", " \u0000 ", "a".repeat(501))) {
            patientSide.send(Map.of("type", "chat", "text", text));
            assertThat(patientSide.next("error")).containsEntry("code", "chat-invalid");
        }
        patientSide.sendText("{\"type\": \"chat\", \"text\": 5}");
        assertThat(patientSide.next("error")).containsEntry("code", "chat-invalid");
        // The connection stays open, and the doctor got none of it.
        patientSide.send(Map.of("type", "chat", "text", "a".repeat(500)));
        assertThat(doctorSide.next("chat")).containsEntry("text", "a".repeat(500));
    }

    @Test
    void leavingOrDroppingTellsTheOtherSide() throws Exception {
        Person patient = patient("Leaving Patient");
        Person doctor = doctor(false);
        String id = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");
        Client doctorSide = connect(ticket(doctor, id));
        doctorSide.next("ready");

        Client patientSide = connect(ticket(patient, id));
        patientSide.next("ready");
        doctorSide.next("peer-joined");
        patientSide.send(Map.of("type", "leave"));
        assertThat(patientSide.closeCode()).isEqualTo(1000);
        assertThat(doctorSide.next("peer-left")).containsEntry("reason", "left");
        assertThat(rooms.inRoom(id, Visit.Side.PATIENT)).isFalse();

        Client again = connect(ticket(patient, id));
        again.next("ready");
        doctorSide.next("peer-joined");
        again.socket.sendClose(WebSocket.NORMAL_CLOSURE, "").join();
        assertThat(doctorSide.next("peer-left")).containsEntry("reason", "left");

        Client dropped = connect(ticket(patient, id));
        dropped.next("ready");
        doctorSide.next("peer-joined");
        dropped.socket.abort();
        assertThat(doctorSide.next("peer-left")).containsEntry("reason", "lost");

        doctorSide.socket.sendClose(WebSocket.NORMAL_CLOSURE, "").join();
        awaitEmpty(id);
    }

    @Test
    void joiningAgainReplacesTheEarlierConnection() throws Exception {
        Person patient = patient("Two Tabs");
        Person doctor = doctor(false);
        String id = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");
        Client doctorSide = connect(ticket(doctor, id));
        doctorSide.next("ready");
        Client firstTab = connect(ticket(patient, id));
        firstTab.next("ready");
        doctorSide.next("peer-joined");

        Client secondTab = connect(ticket(patient, id));
        assertThat(secondTab.next("ready")).containsEntry("peerInRoom", true);
        assertThat(firstTab.next("end")).containsEntry("reason", "replaced");
        assertThat(firstTab.closeCode()).isEqualTo(1000);
        // The doctor is told to call the new tab, and never that the patient left.
        doctorSide.next("peer-joined");
        secondTab.send(Map.of("type", "chat", "text", "From the new tab"));
        assertThat(doctorSide.next("chat")).containsEntry("text", "From the new tab");
        assertThat(rooms.inRoom(id, Visit.Side.PATIENT)).isTrue();
    }

    @Test
    void theSweepClosesTheRoomWhenTheVisitChangesOrItsTimeIsUp() throws Exception {
        Person patient = patient("Swept Patient");
        Person doctor = doctor(false);
        String cancelled = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");
        Client[] first = pair(patient, doctor, cancelled);
        jdbc.sql("update appointments set status = 'cancelled' where id = :id").param("id", cancelled).update();
        rooms.sweep();
        for (Client client : first) {
            assertThat(client.next("end")).containsEntry("reason", "visit-changed");
            assertThat(client.closeCode()).isEqualTo(1000);
        }
        assertThat(rooms.inRoom(cancelled, Visit.Side.DOCTOR)).isFalse();

        // Marked complete during the call: the room stays until its window ends.
        String finished = videoVisit(patient, doctor, Duration.ofMinutes(-20), "confirmed");
        Client[] second = pair(patient, doctor, finished);
        jdbc.sql("update appointments set status = 'completed' where id = :id").param("id", finished).update();
        rooms.sweep();
        second[0].send(Map.of("type", "chat", "text", "Still here"));
        assertThat(second[1].next("chat")).containsEntry("text", "Still here");
        Instant past = Instant.now().minus(Duration.ofHours(2));
        jdbc.sql("update appointments set starts_at = :start, ends_at = :end where id = :id")
                .param("start", Timestamp.from(past)).param("end", Timestamp.from(past.plus(Duration.ofMinutes(30))))
                .param("id", finished).update();
        rooms.sweep();
        for (Client client : second) {
            assertThat(client.next("end")).containsEntry("reason", "time-up");
        }

        String removed = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");
        Client[] third = pair(patient, doctor, removed);
        jdbc.sql("update appointments set mode = 'in-person' where id = :id").param("id", removed).update();
        rooms.sweep();
        for (Client client : third) {
            assertThat(client.next("end")).containsEntry("reason", "visit-changed");
        }
    }

    @Test
    void theSweepEndsAConnectionWhoseAccountSignedOut() throws Exception {
        Person patient = patient("Signed Out Patient");
        Person doctor = doctor(false);
        String id = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");
        Client[] both = pair(patient, doctor, id);

        rooms.sweep();
        both[0].send(Map.of("type", "chat", "text", "After a heartbeat"));
        assertThat(both[1].next("chat")).containsEntry("text", "After a heartbeat");

        jdbc.sql("update users set token_version = token_version + 1 where id = :id").param("id", patient.userId()).update();
        accounts.evict(patient.userId());
        rooms.sweep();
        assertThat(both[0].next("end")).containsEntry("reason", "signed-out");
        assertThat(both[0].closeCode()).isEqualTo(1000);
        assertThat(both[1].next("peer-left")).containsEntry("reason", "left");

        // An access token from before the change gets no new ticket.
        postAs(patient.token(), "/api/video-rooms/" + id + "/tickets", null).andExpect(status().isUnauthorized());
    }

    @Test
    void aConnectionIsRefusedWhenTheVisitChangedAfterItsTicket() throws Exception {
        Person patient = patient("Late Change");
        Person doctor = doctor(false);
        String id = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");
        String ticket = ticket(patient, id);
        jdbc.sql("update appointments set status = 'cancelled' where id = :id").param("id", id).update();
        Client client = connect(ticket);
        assertThat(client.next("end")).containsEntry("reason", "visit-changed");
        assertThat(client.closeCode()).isEqualTo(1000);
        assertThat(rooms.inRoom(id, Visit.Side.PATIENT)).isFalse();

        String other = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");
        String doctorTicket = ticket(doctor, other);
        jdbc.sql("update users set status = 'suspended' where id = :id").param("id", doctor.userId()).update();
        accounts.evict(doctor.userId());
        try {
            Client suspended = connect(doctorTicket);
            assertThat(suspended.next("end")).containsEntry("reason", "signed-out");
        } finally {
            jdbc.sql("update users set status = 'active' where id = :id").param("id", doctor.userId()).update();
            accounts.evict(doctor.userId());
        }
    }

    @Test
    void tooManyMessagesCloseTheConnection() throws Exception {
        Person patient = patient("Chatty Patient");
        Person doctor = doctor(false);
        String id = videoVisit(patient, doctor, Duration.ofMinutes(5), "confirmed");
        Client patientSide = connect(ticket(patient, id));
        patientSide.next("ready");
        for (int i = 0; i <= VideoRooms.MESSAGE_LIMIT; i++) {
            patientSide.send(Map.of("type", "media", "mic", i % 2 == 0, "cam", true));
        }
        assertThat(patientSide.next("end")).containsEntry("reason", "too-many-messages");
        assertThat(patientSide.closeCode()).isEqualTo(1008);
        assertThat(rooms.inRoom(id, Visit.Side.PATIENT)).isFalse();
    }

    // ---- Helpers -----------------------------------------------------------------------------------

    /** The patient and the doctor in the room, past the greetings. */
    private Client[] pair(Person patient, Person doctor, String id) throws Exception {
        Client patientSide = connect(ticket(patient, id));
        patientSide.next("ready");
        Client doctorSide = connect(ticket(doctor, id));
        doctorSide.next("ready");
        patientSide.next("peer-joined");
        return new Client[] {patientSide, doctorSide};
    }

    private void awaitEmpty(String id) throws InterruptedException {
        for (int i = 0; i < 50 && (rooms.inRoom(id, Visit.Side.DOCTOR) || rooms.inRoom(id, Visit.Side.PATIENT)); i++) {
            Thread.sleep(100);
        }
        assertThat(rooms.inRoom(id, Visit.Side.DOCTOR)).isFalse();
    }

    private URI socket(String ticket) {
        return URI.create("ws://127.0.0.1:" + port + "/ws/video" + (ticket == null ? "" : "?ticket=" + ticket));
    }

    private Client connect(String ticket) throws Exception {
        return connect(ticket, Map.of());
    }

    private Client connect(String ticket, Map<String, String> headers) throws Exception {
        Client client = new Client();
        WebSocket.Builder builder = HTTP.newWebSocketBuilder();
        headers.forEach(builder::header);
        client.socket = builder.buildAsync(socket(ticket), client).get(5, TimeUnit.SECONDS);
        clients.add(client);
        return client;
    }

    private int handshakeStatus(String ticket, Map<String, String> headers) throws Exception {
        WebSocket.Builder builder = HTTP.newWebSocketBuilder();
        headers.forEach(builder::header);
        Throwable failure = catchThrowable(() -> builder.buildAsync(socket(ticket), new WebSocket.Listener() {
        }).get(5, TimeUnit.SECONDS));
        assertThat(failure).isInstanceOf(ExecutionException.class).cause().isInstanceOf(WebSocketHandshakeException.class);
        return ((WebSocketHandshakeException) failure.getCause()).getResponse().statusCode();
    }

    /** A browser's side of the room: collects what the server sends. */
    private final class Client implements WebSocket.Listener {

        private final BlockingQueue<Map<String, Object>> messages = new LinkedBlockingQueue<>();
        private final CompletableFuture<Integer> closed = new CompletableFuture<>();
        private final StringBuilder partial = new StringBuilder();
        WebSocket socket;

        @Override
        @SuppressWarnings("unchecked")
        public CompletionStage<?> onText(WebSocket webSocket, CharSequence data, boolean last) {
            partial.append(data);
            if (last) {
                messages.add(jsonMapper.readValue(partial.toString(), HashMap.class));
                partial.setLength(0);
            }
            webSocket.request(1);
            return null;
        }

        @Override
        public CompletionStage<?> onClose(WebSocket webSocket, int statusCode, String reason) {
            closed.complete(statusCode);
            return null;
        }

        @Override
        public void onError(WebSocket webSocket, Throwable error) {
            closed.completeExceptionally(error);
        }

        /** The next message, which must be of this type. */
        Map<String, Object> next(String type) throws InterruptedException {
            Map<String, Object> message = messages.poll(5, TimeUnit.SECONDS);
            assertThat(message).as("a %s message", type).isNotNull();
            assertThat(message.get("type")).as("the next message: %s", message).isEqualTo(type);
            return message;
        }

        void send(Map<String, ?> message) {
            sendText(jsonMapper.writeValueAsString(message));
        }

        void sendText(String text) {
            socket.sendText(text, true).join();
        }

        int closeCode() throws Exception {
            return closed.get(5, TimeUnit.SECONDS);
        }
    }
}
