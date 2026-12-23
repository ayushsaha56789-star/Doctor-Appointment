package com.mediease.video;

import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.server.HandshakeInterceptor;

/**
 * Lets a WebSocket connect to {@code /ws/video} only with a room ticket ({@code ?ticket=...}) from
 * {@code POST /api/video-rooms/{appointmentId}/tickets}. A browser cannot send the access token
 * when it opens a WebSocket, so the ticket stands in for it: it is good once, for a minute, for
 * one room. Without a valid ticket the handshake is answered 401.
 */
@Component
class VideoTicketInterceptor implements HandshakeInterceptor {

    /** The session attribute that holds the redeemed {@link VideoRooms.Ticket}. */
    static final String TICKET = "mediease.video.ticket";

    private final VideoRooms rooms;

    VideoTicketInterceptor(VideoRooms rooms) {
        this.rooms = rooms;
    }

    @Override
    public boolean beforeHandshake(ServerHttpRequest request, ServerHttpResponse response, WebSocketHandler handler,
                                   Map<String, Object> attributes) {
        String value = request instanceof ServletServerHttpRequest servlet
                ? servlet.getServletRequest().getParameter("ticket")
                : null;
        return rooms.redeem(value).map(ticket -> {
            attributes.put(TICKET, ticket);
            return true;
        }).orElseGet(() -> {
            response.setStatusCode(HttpStatus.UNAUTHORIZED);
            return false;
        });
    }

    @Override
    public void afterHandshake(ServerHttpRequest request, ServerHttpResponse response, WebSocketHandler handler,
                               Exception exception) {
    }
}
