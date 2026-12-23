package com.mediease.notification;

import com.mediease.auth.AccountStatusCache;
import com.mediease.common.error.ApiException;
import com.mediease.common.text.TextInputs;
import com.mediease.notification.NotificationRepository.Filter;
import com.mediease.notification.NotificationRepository.Tally;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * The signed-in account's in-app notifications, for every role, as the app's notification bell
 * and page use them. Another account's notification is 404. Every change answers with the new
 * unread count and is sent to the account's other open streams (tabs).
 */
@RestController
@RequestMapping("/api/notifications")
@Tag(name = "Notifications", description = "In-app notifications of the signed-in account. Nothing is sent by SMS or email.")
class NotificationController {

    private final NotificationRepository notifications;
    private final NotificationStreams streams;

    NotificationController(NotificationRepository notifications, NotificationStreams streams) {
        this.notifications = notifications;
        this.streams = streams;
    }

    @GetMapping
    @Operation(summary = "Notifications, newest first",
            description = "show=unread lists the unread ones only; type= one type only. The counts are for the page's "
                    + "filters: all, unread and, per type, among those shown.")
    NotificationPage list(@AuthenticationPrincipal Jwt jwt,
                          @RequestParam(defaultValue = "all")
                          @Pattern(regexp = "all|unread", message = "Choose all or unread.") String show,
                          @RequestParam(required = false)
                          @Pattern(regexp = Notifications.Type.PATTERN, message = "Choose a notification type.") String type,
                          @RequestParam(defaultValue = "0") @Min(0) @Max(1000) int page,
                          @RequestParam(defaultValue = "20") @Min(1) @Max(50) int size) {
        String userId = jwt.getSubject();
        Filter filter = new Filter("unread".equals(show), TextInputs.optional(type));
        List<Tally> tally = notifications.tally(userId);
        Map<String, Integer> types = new LinkedHashMap<>();
        for (Notifications.Type each : Notifications.Type.values()) {
            tally.stream().filter(t -> t.type().equals(each.value())).findFirst()
                    .map(t -> filter.unreadOnly() ? t.unread() : t.all())
                    .filter(n -> n > 0)
                    .ifPresent(n -> types.put(each.value(), n));
        }
        return new NotificationPage(notifications.page(userId, filter, page, size), page, size,
                notifications.count(userId, filter), tally.stream().mapToInt(Tally::all).sum(),
                tally.stream().mapToInt(Tally::unread).sum(), types);
    }

    @GetMapping("/unread-count")
    @Operation(summary = "How many are unread (the bell's number)")
    UnreadCount unreadCount(@AuthenticationPrincipal Jwt jwt) {
        return new UnreadCount(notifications.unreadCount(jwt.getSubject()));
    }

    @GetMapping(path = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    @Operation(summary = "Live updates (Server-Sent Events)", description = """
            Send the access token in the Authorization header, so read the stream with fetch() rather than \
            EventSource. Events: unread {"unread": n} (first, and whenever the count changes), notification (a new \
            one, as in the list) and end {"reason": "expired" | "signed-out" | "replaced" | "shutdown"}. The stream \
            ends when the access token runs out (reason expired): refresh it and connect again. It ends with \
            signed-out when the password is changed or reset, or the account is suspended: refresh the token and \
            connect again, and sign in again if the refresh is refused. A quiet stream gets a comment every 25 \
            seconds. Missed events are not replayed; after reconnecting, read the list again.""")
    SseEmitter stream(@AuthenticationPrincipal Jwt jwt, HttpServletResponse response) {
        // Tells nginx-style proxies to pass each event on at once instead of buffering them.
        response.setHeader("X-Accel-Buffering", "no");
        return streams.open(jwt.getSubject(), jwt.getClaimAsString("role"), AccountStatusCache.tokenVersion(jwt),
                jwt.getExpiresAt());
    }

    @PostMapping("/{id}/read")
    @Operation(summary = "Mark one as read")
    UnreadCount markRead(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return setRead(jwt.getSubject(), id, true);
    }

    @PostMapping("/{id}/unread")
    @Operation(summary = "Mark one as unread")
    UnreadCount markUnread(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        return setRead(jwt.getSubject(), id, false);
    }

    @PostMapping("/read-all")
    @Operation(summary = "Mark all as read")
    UnreadCount markAllRead(@AuthenticationPrincipal Jwt jwt) {
        String userId = jwt.getSubject();
        if (notifications.markAllRead(userId) > 0) {
            streams.changed(userId);
        }
        return new UnreadCount(notifications.unreadCount(userId));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Remove one")
    UnreadCount remove(@AuthenticationPrincipal Jwt jwt, @PathVariable String id) {
        String userId = jwt.getSubject();
        if (!notifications.delete(userId, id)) {
            throw notFound();
        }
        streams.changed(userId);
        return new UnreadCount(notifications.unreadCount(userId));
    }

    @DeleteMapping
    @Operation(summary = "Remove all")
    UnreadCount clear(@AuthenticationPrincipal Jwt jwt) {
        String userId = jwt.getSubject();
        if (notifications.deleteAll(userId) > 0) {
            streams.changed(userId);
        }
        return new UnreadCount(0);
    }

    private UnreadCount setRead(String userId, String id, boolean read) {
        if (!notifications.setRead(userId, id, read)) {
            throw notFound();
        }
        streams.changed(userId);
        return new UnreadCount(notifications.unreadCount(userId));
    }

    private static ApiException notFound() {
        return ApiException.notFound("Notification not found.", "सूचना नहीं मिली।");
    }
}
