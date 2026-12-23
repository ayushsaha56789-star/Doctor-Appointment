package com.mediease.video;

import com.mediease.auth.AccountStatusCache;
import com.mediease.common.api.L10n;
import com.mediease.common.error.ApiException;
import com.mediease.common.error.ErrorCode;
import com.mediease.policy.Policies;
import com.mediease.video.Signals.Peer;
import com.mediease.video.VideoRooms.Ticket;
import com.mediease.video.Visit.Side;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Clock;
import java.time.Instant;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The video room of a video visit, for its patient and its doctor only; anyone else gets 404. The
 * room opens {@value Policies#VIDEO_JOIN_EARLY_MINUTES} minutes before the visit and closes
 * {@value Policies#VIDEO_ROOM_OPEN_AFTER_MINUTES} minutes after its booked end, as the app shows it.
 */
@RestController
@RequestMapping("/api/video-rooms")
@Tag(name = "Video rooms", description = "Joining a video visit. The call goes browser to browser; nothing said in it is stored.")
class VideoRoomController {

    static final L10n NOT_FOUND = L10n.of(
            "Only the patient and the doctor of this appointment can join its video room.",
            "इस अपॉइंटमेंट के वीडियो रूम में केवल इसके मरीज़ और डॉक्टर ही जुड़ सकते हैं।");
    static final L10n IN_PERSON = L10n.of(
            "This visit is in person, so it has no video room.",
            "यह विज़िट क्लिनिक में है, इसलिए इसका कोई वीडियो रूम नहीं है।");
    static final L10n NOT_CONFIRMED = L10n.of(
            "The doctor hasn't confirmed this visit yet, so its video room isn't open.",
            "डॉक्टर ने अभी यह विज़िट कन्फ़र्म नहीं की है, इसलिए इसका वीडियो रूम खुला नहीं है।");
    static final L10n NOT_LIVE = L10n.of(
            "This visit is no longer active, so its video room is closed.",
            "यह विज़िट अब सक्रिय नहीं है, इसलिए इसका वीडियो रूम बंद है।");
    static final L10n OPENS_LATER = L10n.of(
            "The video room opens " + Policies.VIDEO_JOIN_EARLY_MINUTES + " minutes before the visit starts.",
            "वीडियो रूम विज़िट शुरू होने से " + Policies.VIDEO_JOIN_EARLY_MINUTES + " मिनट पहले खुलता है।");
    static final L10n TIME_PASSED = L10n.of(
            "The time for this video visit has passed, so its room is closed.",
            "इस वीडियो विज़िट का समय निकल चुका है, इसलिए इसका रूम बंद है।");

    private final VisitRepository visits;
    private final VideoRooms rooms;
    private final VideoProperties properties;
    private final Clock clock;

    VideoRoomController(VisitRepository visits, VideoRooms rooms, VideoProperties properties, Clock clock) {
        this.visits = visits;
        this.rooms = rooms;
        this.properties = properties;
        this.clock = clock;
    }

    /** The visit, with the side the account is on. */
    private record Seat(Visit visit, Side side) {
    }

    @GetMapping("/{appointmentId}")
    @Operation(summary = "The room of a video visit",
            description = "state: open (join now), soon (opens at opensAt), over (closed at closesAt) or closed "
                    + "(an in-person visit, or not confirmed). peerInRoom says whether the other side is connected.")
    RoomView room(@AuthenticationPrincipal Jwt jwt, @PathVariable String appointmentId) {
        Seat seat = seat(jwt, appointmentId);
        return view(seat, clock.instant());
    }

    @PostMapping("/{appointmentId}/tickets")
    @Operation(summary = "A ticket to join the room now", description = """
            Only while the room is open (409 not-active otherwise, with the reason). Open a WebSocket to \
            socketPath?ticket=... within a minute; the ticket works once. Give iceServers to RTCPeerConnection. \
            Messages are JSON with a type. The server sends ready {you, polite, peer, peerInRoom, peerMedia?, \
            closesAt} first; if peerInRoom, wait for the other side's offer. It sends peer-joined {peer} when the \
            other side (re)joins: make a new offer. Send and receive offer {sdp}, answer {sdp}, ice {candidate?} \
            (RTCIceCandidate.toJSON(); omitted at the end), media {mic, cam} and chat {text} (1-500 characters; \
            passed on with from and at, never stored or echoed); send leave to go. The server also sends \
            peer-left {reason: left | lost}, error {code: bad-message | peer-absent | chat-invalid, message} and, \
            before it closes the connection, end {reason: time-up | visit-changed | signed-out | replaced | \
            too-many-messages | not-responding | shutdown}. At most 100 messages in ten seconds.""")
    ResponseEntity<TicketView> ticket(@AuthenticationPrincipal Jwt jwt, @PathVariable String appointmentId) {
        Seat seat = seat(jwt, appointmentId);
        Instant now = clock.instant();
        Visit visit = seat.visit();
        switch (visit.state(now)) {
            case OPEN -> {
            }
            case SOON -> throw new ApiException(ErrorCode.NOT_ACTIVE, OPENS_LATER);
            case OVER -> throw new ApiException(ErrorCode.NOT_ACTIVE, TIME_PASSED);
            case CLOSED -> throw new ApiException(ErrorCode.NOT_ACTIVE,
                    !visit.video() ? IN_PERSON : "pending".equals(visit.status()) ? NOT_CONFIRMED : NOT_LIVE);
        }
        Ticket ticket = rooms.issue(jwt.getSubject(), jwt.getClaimAsString("role"), AccountStatusCache.tokenVersion(jwt),
                visit.id(), seat.side());
        TicketView body = new TicketView(ticket.value(), ticket.expiresAt(), VideoSocketConfig.PATH,
                properties.iceServers(), view(seat, now));
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(body);
    }

    private Seat seat(Jwt jwt, String appointmentId) {
        String role = jwt.getClaimAsString("role");
        return visits.find(appointmentId)
                .flatMap(visit -> visit.sideOf(jwt.getSubject(), role).map(side -> new Seat(visit, side)))
                .orElseThrow(() -> new ApiException(ErrorCode.NOT_FOUND, NOT_FOUND));
    }

    private RoomView view(Seat seat, Instant now) {
        Visit visit = seat.visit();
        Side other = seat.side().other();
        return new RoomView(visit.id(), visit.code(), visit.mode(), visit.status(), visit.state(now).value,
                visit.startsAt(), visit.endsAt(), visit.opensAt(), visit.closesAt(), seat.side().value,
                new Peer(other.value, visit.nameOf(other)), rooms.inRoom(visit.id(), other));
    }
}
