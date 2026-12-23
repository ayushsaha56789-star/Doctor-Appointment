package com.mediease.video;

import com.mediease.auth.AccountStatusCache;
import com.mediease.common.api.L10n;
import com.mediease.video.Signals.Candidate;
import com.mediease.video.Signals.Chat;
import com.mediease.video.Signals.Description;
import com.mediease.video.Signals.End;
import com.mediease.video.Signals.Ice;
import com.mediease.video.Signals.Media;
import com.mediease.video.Signals.Peer;
import com.mediease.video.Signals.PeerJoined;
import com.mediease.video.Signals.PeerLeft;
import com.mediease.video.Signals.Ready;
import com.mediease.video.Signals.Refused;
import com.mediease.video.Visit.Side;
import java.io.IOException;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.PingMessage;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The live video rooms: one per video visit in use, with at most one connection for the doctor
 * and one for the patient. The server only introduces the two browsers and passes their messages
 * on (the WebRTC offer, answer and ICE candidates, microphone and camera state, and chat); the
 * call's audio and video go straight from one browser to the other, or through the TURN relay if
 * one is set, and never through this server. Nothing said in the room is stored.
 * <p>
 * Connecting takes a ticket from {@link #issue}, good once for {@code ticketTtl}. Every
 * {@code heartbeat} the server pings each connection and reads the visit and the account again:
 * a room whose visit is cancelled, moved or past its window closes, and a connection whose
 * account was suspended or signed out (a new password), or that stopped answering, ends.
 * <p>
 * Everything is held in memory, so this works with one backend instance, as deployed; several
 * would need the two sides of a room to reach the same instance.
 */
@Component
class VideoRooms {

    private static final Logger log = LoggerFactory.getLogger(VideoRooms.class);

    /** Unused tickets an account may hold; issuing one more drops the oldest. */
    static final int TICKETS_PER_ACCOUNT = 5;
    /** Messages a connection may send in {@link #MESSAGE_WINDOW}; one more closes it. */
    static final int MESSAGE_LIMIT = 100;
    static final Duration MESSAGE_WINDOW = Duration.ofSeconds(10);
    /** The longest SDP offer or answer passed on (a browser's is a few kilobytes). */
    static final int MAX_SDP = 32_000;
    static final int MAX_CANDIDATE = 2_048;
    static final int MAX_CHAT = 500;
    /** Messages waiting to be sent to one connection; past this it has stopped reading and is closed. */
    private static final int QUEUE_LIMIT = 256;
    /** Heartbeats a connection may stay silent (no message, no answer to a ping) before it is closed. */
    private static final int SILENT_HEARTBEATS = 3;

    /** Why the server ended a connection, sent as {@code {"type": "end", "reason": ...}} before it closes. */
    enum Reason {
        /** The visit's window has passed. */
        TIME_UP("time-up", CloseStatus.NORMAL, null),
        /** The visit was cancelled, moved, changed to in person or removed. Read it again. */
        VISIT_CHANGED("visit-changed", CloseStatus.NORMAL, null),
        /** The account was suspended, or its password changed: refresh the access token, then sign in again if refused. */
        SIGNED_OUT("signed-out", CloseStatus.NORMAL, "left"),
        /** The same account joined the room again (another tab or device): do not reconnect from here on your own. */
        REPLACED("replaced", CloseStatus.NORMAL, null),
        /** More than 100 messages in ten seconds. */
        TOO_MANY_MESSAGES("too-many-messages", CloseStatus.POLICY_VIOLATION, "lost"),
        /** Nothing heard for three heartbeats. */
        NOT_RESPONDING("not-responding", CloseStatus.NORMAL, "lost"),
        /** The server is stopping: join again in a moment. */
        SHUTDOWN("shutdown", CloseStatus.GOING_AWAY, null);

        final String value;
        private final CloseStatus status;
        /** What the other side is told: "left" or "lost"; null when it ends too or is not told. */
        private final String peerLeft;

        Reason(String value, CloseStatus status, String peerLeft) {
            this.value = value;
            this.status = status;
            this.peerLeft = peerLeft;
        }
    }

    /**
     * Lets one account join one room once, before {@code expiresAt}, as the side and with the
     * token version it was issued for.
     */
    record Ticket(String value, String userId, String role, int tokenVersion, String appointmentId, Side side,
                  Instant expiresAt) {

        @Override
        public String toString() {
            return "Ticket[" + userId + " " + side.value + " " + appointmentId + "]";
        }
    }

    static final L10n BAD_MESSAGE = L10n.of(
            "The video room could not read that message.",
            "वीडियो रूम वह संदेश पढ़ नहीं सका।");
    static final L10n PEER_ABSENT = L10n.of(
            "The other person isn't in the room yet, so it wasn't sent.",
            "दूसरा व्यक्ति अभी रूम में नहीं है, इसलिए यह नहीं भेजा गया।");
    static final L10n CHAT_INVALID = L10n.of(
            "Write a message of up to " + MAX_CHAT + " characters.",
            "अधिकतम " + MAX_CHAT + " अक्षरों का संदेश लिखें।");

    private static final Refused REFUSED_BAD_MESSAGE = new Refused("bad-message", BAD_MESSAGE);
    private static final Refused REFUSED_PEER_ABSENT = new Refused("peer-absent", PEER_ABSENT);
    private static final Refused REFUSED_CHAT = new Refused("chat-invalid", CHAT_INVALID);

    /** What a connection's sender thread does next. */
    private sealed interface Out {
    }

    private record Send(String json) implements Out {
    }

    private record Ping() implements Out {
    }

    /** Close the connection, then stop. */
    private record Close(CloseStatus status) implements Out {
    }

    /** The connection is already closed: just stop. */
    private record Stop() implements Out {
    }

    private static final Ping PING = new Ping();
    private static final Stop STOP = new Stop();

    /** The participant asked to leave. */
    private enum Leave { LEAVE }

    private static final class Room {

        final String appointmentId;
        final Map<Side, Member> members = new EnumMap<>(Side.class);

        Room(String appointmentId) {
            this.appointmentId = appointmentId;
        }
    }

    /** Unused tickets in the order they were issued; every use holds its lock. */
    private final Map<String, Ticket> tickets = new LinkedHashMap<>();
    private final SecureRandom random = new SecureRandom();
    /** Guards {@link #rooms}, each member's place in them and everything put on a member's queue. */
    private final Object lock = new Object();
    private final Map<String, Room> rooms = new HashMap<>();
    private final Map<String, Member> bySession = new ConcurrentHashMap<>();
    private final ExecutorService senders =
            Executors.newThreadPerTaskExecutor(Thread.ofVirtual().name("video-room-", 0).factory());
    private final ScheduledExecutorService sweeper =
            Executors.newSingleThreadScheduledExecutor(Thread.ofPlatform().name("video-room-sweep").daemon().factory());
    private final VisitRepository visits;
    private final AccountStatusCache accounts;
    private final VideoProperties properties;
    private final JsonMapper json;
    private final Clock clock;

    VideoRooms(VisitRepository visits, AccountStatusCache accounts, VideoProperties properties, JsonMapper json,
               Clock clock) {
        this.visits = visits;
        this.accounts = accounts;
        this.properties = properties;
        this.json = json;
        this.clock = clock;
        long every = properties.heartbeat().toMillis();
        sweeper.scheduleWithFixedDelay(this::sweepQuietly, every, every, TimeUnit.MILLISECONDS);
    }

    // ---- Tickets --------------------------------------------------------------------------------

    /** A new ticket for the account to join the visit's room as {@code side}. */
    Ticket issue(String userId, String role, int tokenVersion, String appointmentId, Side side) {
        byte[] bytes = new byte[32];
        random.nextBytes(bytes);
        Instant now = clock.instant();
        Ticket ticket = new Ticket(Base64.getUrlEncoder().withoutPadding().encodeToString(bytes), userId, role,
                tokenVersion, appointmentId, side, now.plus(properties.ticketTtl()));
        synchronized (tickets) {
            pruneTickets(now);
            List<Ticket> held = tickets.values().stream().filter(t -> t.userId().equals(userId)).toList();
            for (int i = 0; i <= held.size() - TICKETS_PER_ACCOUNT; i++) {
                tickets.remove(held.get(i).value());
            }
            tickets.put(ticket.value(), ticket);
        }
        return ticket;
    }

    /** The ticket, if it exists and has not run out; either way it cannot be used again. */
    Optional<Ticket> redeem(String value) {
        if (value == null || value.isEmpty()) {
            return Optional.empty();
        }
        Ticket ticket;
        synchronized (tickets) {
            ticket = tickets.remove(value);
        }
        return ticket != null && clock.instant().isBefore(ticket.expiresAt()) ? Optional.of(ticket) : Optional.empty();
    }

    private void pruneTickets(Instant now) {
        synchronized (tickets) {
            tickets.values().removeIf(t -> !now.isBefore(t.expiresAt()));
        }
    }

    // ---- Connections ----------------------------------------------------------------------------

    /** Whether that side of the visit's room is connected now. */
    boolean inRoom(String appointmentId, Side side) {
        synchronized (lock) {
            Room room = rooms.get(appointmentId);
            return room != null && room.members.containsKey(side);
        }
    }

    /** A connection opened with {@code ticket}: it joins the room, or is told why not and closed. */
    void connected(WebSocketSession session, Ticket ticket) {
        Instant now = clock.instant();
        Visit visit;
        Reason refused;
        try {
            visit = visits.find(ticket.appointmentId())
                    .filter(v -> v.sideOf(ticket.userId(), ticket.role()).filter(s -> s == ticket.side()).isPresent())
                    .orElse(null);
            if (visit == null) {
                refused = Reason.VISIT_CHANGED;
            } else if (visit.state(now) != Visit.State.OPEN) {
                refused = visit.state(now) == Visit.State.OVER ? Reason.TIME_UP : Reason.VISIT_CHANGED;
            } else {
                refused = signedIn(ticket) ? null : Reason.SIGNED_OUT;
            }
        } catch (DataAccessException e) {
            log.warn("Video room {} not joined, the database is unavailable: {}", ticket.appointmentId(), e.toString());
            closeQuietly(session, CloseStatus.SERVICE_RESTARTED);
            return;
        }
        Member member = new Member(session, ticket);
        senders.execute(member::run);
        synchronized (lock) {
            if (refused != null) {
                finish(member, refused);
                return;
            }
            bySession.put(session.getId(), member);
            Room room = rooms.computeIfAbsent(ticket.appointmentId(), Room::new);
            Side side = ticket.side();
            Member replaced = room.members.put(side, member);
            if (replaced != null) {
                replaced.departed = true;
                finish(replaced, Reason.REPLACED);
            }
            Member peer = room.members.get(side.other());
            send(member, new Ready(side.value, side.polite(), new Peer(side.other().value, visit.nameOf(side.other())),
                    peer != null, peer == null ? null : peer.media, visit.closesAt()));
            if (peer != null) {
                send(peer, new PeerJoined(new Peer(side.value, visit.nameOf(side))));
            }
        }
    }

    /** A text message from a participant: passed on to the other side, or refused. */
    void received(WebSocketSession session, String payload) {
        Member member = bySession.get(session.getId());
        if (member == null) {
            return;
        }
        member.heard();
        if (!member.allowed()) {
            synchronized (lock) {
                end(member, Reason.TOO_MANY_MESSAGES);
            }
            return;
        }
        Object message = read(member.ticket.side(), payload);
        synchronized (lock) {
            if (member.departed) {
                return;
            }
            if (message == Leave.LEAVE) {
                depart(member, "left");
                close(member, CloseStatus.NORMAL);
                return;
            }
            if (message instanceof Refused refusal) {
                send(member, refusal);
                return;
            }
            if (message instanceof Media media) {
                member.media = media;
            }
            Member peer = rooms.get(member.ticket.appointmentId()).members.get(member.ticket.side().other());
            if (peer != null) {
                send(peer, message);
            } else if (!(message instanceof Media)) {
                send(member, REFUSED_PEER_ABSENT);
            }
        }
    }

    /** The participant answered a ping. */
    void heard(WebSocketSession session) {
        Member member = bySession.get(session.getId());
        if (member != null) {
            member.heard();
        }
    }

    /** The connection closed, whoever closed it. */
    void closed(WebSocketSession session, CloseStatus status) {
        Member member = bySession.remove(session.getId());
        if (member == null) {
            return;
        }
        boolean chose = status.getCode() == CloseStatus.NORMAL.getCode()
                || status.getCode() == CloseStatus.GOING_AWAY.getCode();
        synchronized (lock) {
            depart(member, chose ? "left" : "lost");
            member.closing = true;
            member.queue.clear();
            member.queue.offer(STOP);
        }
    }

    /**
     * Pings every connection, ends the rooms whose visit can no longer use them and the
     * connections whose account is signed out or that stopped answering, and drops tickets that
     * ran out. Runs every {@code heartbeat}.
     */
    void sweep() {
        Instant now = clock.instant();
        pruneTickets(now);
        List<String> ids;
        List<Member> members = new ArrayList<>();
        synchronized (lock) {
            ids = List.copyOf(rooms.keySet());
            rooms.values().forEach(room -> members.addAll(room.members.values()));
        }
        if (ids.isEmpty()) {
            return;
        }
        Map<String, Visit> current = null;
        try {
            current = visits.find(ids).stream().collect(Collectors.toMap(Visit::id, Function.identity()));
        } catch (DataAccessException e) {
            log.debug("Video rooms not checked against their visits: {}", e.toString());
        }
        Set<Member> signedOut = new HashSet<>();
        for (Member member : members) {
            try {
                if (!signedIn(member.ticket)) {
                    signedOut.add(member);
                }
            } catch (DataAccessException e) {
                log.debug("Video room account {} not checked: {}", member.ticket.userId(), e.toString());
            }
        }
        long silence = properties.heartbeat().toNanos() * SILENT_HEARTBEATS;
        long nanos = System.nanoTime();
        synchronized (lock) {
            for (String id : ids) {
                Room room = rooms.get(id);
                if (room == null) {
                    continue;
                }
                if (current != null) {
                    Visit visit = current.get(id);
                    if (visit == null || !visit.mayStay(now)) {
                        endRoom(room, visit != null && !now.isBefore(visit.closesAt()) ? Reason.TIME_UP : Reason.VISIT_CHANGED);
                        continue;
                    }
                }
                for (Member member : List.copyOf(room.members.values())) {
                    if (signedOut.contains(member)) {
                        end(member, Reason.SIGNED_OUT);
                    } else if (nanos - member.heardAt > silence) {
                        end(member, Reason.NOT_RESPONDING);
                    } else {
                        put(member, PING);
                    }
                }
            }
        }
    }

    private void sweepQuietly() {
        try {
            sweep();
        } catch (RuntimeException e) {
            // Thrown out of a scheduled task, it would stop the heartbeats for good.
            log.warn("Video room sweep failed: {}", e.toString(), e);
        }
    }

    /** Ends every connection before the web server stops. */
    @EventListener(ContextClosedEvent.class)
    void shutdown() {
        sweeper.shutdownNow();
        synchronized (lock) {
            List.copyOf(rooms.values()).forEach(room -> endRoom(room, Reason.SHUTDOWN));
        }
        senders.shutdown();
    }

    // ---- Reading a participant's message ----------------------------------------------------------

    /** Thrown while reading a message that does not have the expected shape. */
    private static final class Invalid extends RuntimeException {

        Invalid() {
            super(null, null, false, false);
        }
    }

    /** The message to pass on, {@link Leave#LEAVE}, or the {@link Refused} answer to send back. */
    private Object read(Side from, String payload) {
        JsonNode node;
        try {
            node = json.readTree(payload);
        } catch (JacksonException e) {
            return REFUSED_BAD_MESSAGE;
        }
        if (node == null || !node.isObject()) {
            return REFUSED_BAD_MESSAGE;
        }
        try {
            return switch (string(node, "type", 16, false)) {
                case "offer", "answer" -> {
                    String sdp = string(node, "sdp", MAX_SDP, false);
                    if (sdp.isBlank()) {
                        throw new Invalid();
                    }
                    yield new Description(node.get("type").stringValue(), sdp);
                }
                case "ice" -> new Ice(candidate(node.get("candidate")));
                case "media" -> new Media(bool(node, "mic"), bool(node, "cam"));
                case "chat" -> chat(from, node);
                case "leave" -> Leave.LEAVE;
                default -> REFUSED_BAD_MESSAGE;
            };
        } catch (Invalid e) {
            return REFUSED_BAD_MESSAGE;
        }
    }

    /** Null (the end of the candidates) when absent. */
    private static Candidate candidate(JsonNode node) {
        if (node == null || node.isNull()) {
            return null;
        }
        if (!node.isObject()) {
            throw new Invalid();
        }
        String candidate = string(node, "candidate", MAX_CANDIDATE, false);
        String sdpMid = string(node, "sdpMid", 64, true);
        String fragment = string(node, "usernameFragment", 256, true);
        JsonNode index = node.get("sdpMLineIndex");
        Integer lineIndex = null;
        if (index != null && !index.isNull()) {
            if (!index.isInt() || index.intValue() < 0 || index.intValue() > 255) {
                throw new Invalid();
            }
            lineIndex = index.intValue();
        }
        return new Candidate(candidate, sdpMid, lineIndex, fragment);
    }

    private Object chat(Side from, JsonNode node) {
        JsonNode text = node.get("text");
        if (text == null || !text.isString()) {
            return REFUSED_CHAT;
        }
        String clean = text.stringValue().replaceAll("\\p{Cc}+", " ").strip();
        if (clean.isEmpty() || clean.length() > MAX_CHAT) {
            return REFUSED_CHAT;
        }
        return new Chat(clean, from.value, clock.instant());
    }

    /** A string field of at most {@code max} characters; null when optional and absent. */
    private static String string(JsonNode node, String field, int max, boolean optional) {
        JsonNode value = node.get(field);
        if (value == null || value.isNull()) {
            if (optional) {
                return null;
            }
            throw new Invalid();
        }
        if (!value.isString() || value.stringValue().length() > max) {
            throw new Invalid();
        }
        return value.stringValue();
    }

    private static boolean bool(JsonNode node, String field) {
        JsonNode value = node.get(field);
        if (value == null || !value.isBoolean()) {
            throw new Invalid();
        }
        return value.booleanValue();
    }

    // ---- Membership (all under the lock) -----------------------------------------------------------

    private boolean signedIn(Ticket ticket) {
        return accounts.standing(ticket.userId())
                .filter(s -> s.active() && s.issuedFor(ticket.role(), ticket.tokenVersion()))
                .isPresent();
    }

    /** Takes the member out of its room and tells the other side, unless that already happened. */
    private void depart(Member member, String peerLeft) {
        if (member.departed) {
            return;
        }
        member.departed = true;
        Room room = rooms.get(member.ticket.appointmentId());
        if (room == null || room.members.get(member.ticket.side()) != member) {
            return;
        }
        room.members.remove(member.ticket.side());
        Member peer = room.members.get(member.ticket.side().other());
        if (peer == null) {
            rooms.remove(room.appointmentId);
        } else if (peerLeft != null) {
            send(peer, new PeerLeft(peerLeft));
        }
    }

    private void end(Member member, Reason reason) {
        depart(member, reason.peerLeft);
        finish(member, reason);
    }

    /** Ends both sides at once, so neither is told the other left. */
    private void endRoom(Room room, Reason reason) {
        List<Member> members = List.copyOf(room.members.values());
        members.forEach(member -> member.departed = true);
        rooms.remove(room.appointmentId);
        members.forEach(member -> finish(member, reason));
    }

    /** Sends the end message, then closes. Nothing else is sent to the member afterwards. */
    private void finish(Member member, Reason reason) {
        if (member.closing) {
            return;
        }
        member.closing = true;
        // put() keeps the queue at QUEUE_LIMIT, so there is room for these two.
        member.queue.offer(new Send(write(new End(reason.value))));
        member.queue.offer(new Close(reason.status));
    }

    private void close(Member member, CloseStatus status) {
        if (member.closing) {
            return;
        }
        member.closing = true;
        member.queue.offer(new Close(status));
    }

    private void send(Member member, Object message) {
        put(member, new Send(write(message)));
    }

    private void put(Member member, Out out) {
        if (member.closing) {
            return;
        }
        if (member.queue.size() >= QUEUE_LIMIT) {
            // The browser stopped reading; what was waiting is dropped.
            depart(member, "lost");
            member.closing = true;
            member.queue.clear();
            member.queue.offer(new Close(CloseStatus.SESSION_NOT_RELIABLE));
            return;
        }
        member.queue.offer(out);
    }

    private String write(Object message) {
        return json.writeValueAsString(message);
    }

    private static void closeQuietly(WebSocketSession session, CloseStatus status) {
        try {
            session.close(status);
        } catch (IOException | RuntimeException e) {
            log.debug("Video room connection {} was already closed: {}", session.getId(), e.toString());
        }
    }

    /** One connection: the side it joined as, and the thread that sends to it, in order. */
    private final class Member {

        final WebSocketSession session;
        final Ticket ticket;
        final BlockingQueue<Out> queue = new LinkedBlockingQueue<>(QUEUE_LIMIT + 2);
        /** Out of the room (left, replaced, ended or closed). Guarded by the lock. */
        boolean departed;
        /** Nothing more is put on the queue. Guarded by the lock. */
        boolean closing;
        /** The microphone and camera state it last sent. Guarded by the lock. */
        Media media;
        volatile long heardAt = System.nanoTime();
        private long windowStart = System.nanoTime();
        private int messages;

        Member(WebSocketSession session, Ticket ticket) {
            this.session = session;
            this.ticket = ticket;
        }

        void heard() {
            heardAt = System.nanoTime();
        }

        /** Counts a message: false once it is over the limit. */
        synchronized boolean allowed() {
            long now = System.nanoTime();
            if (now - windowStart >= MESSAGE_WINDOW.toNanos()) {
                windowStart = now;
                messages = 0;
            }
            return ++messages <= MESSAGE_LIMIT;
        }

        void run() {
            try {
                while (true) {
                    switch (queue.take()) {
                        case Send send -> session.sendMessage(new TextMessage(send.json()));
                        case Ping ping -> session.sendMessage(new PingMessage());
                        case Close close -> {
                            closeQuietly(session, close.status());
                            return;
                        }
                        case Stop stop -> {
                            return;
                        }
                    }
                }
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                closeQuietly(session, CloseStatus.GOING_AWAY);
            } catch (IOException | RuntimeException e) {
                // The connection broke while a message was being sent.
                log.debug("Video room connection {} lost: {}", session.getId(), e.toString());
                synchronized (lock) {
                    depart(this, "lost");
                    closing = true;
                }
                closeQuietly(session, CloseStatus.SESSION_NOT_RELIABLE);
            }
        }
    }
}
