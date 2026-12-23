package com.mediease.video;

import com.mediease.video.VideoRooms.Ticket;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.CloseStatus;
import org.springframework.web.socket.PongMessage;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;
import org.springframework.web.socket.handler.TextWebSocketHandler;

/** The video room's WebSocket at {@code /ws/video}: hands each connection's events to {@link VideoRooms}. */
@Component
class VideoSocketHandler extends TextWebSocketHandler {

    private static final Logger log = LoggerFactory.getLogger(VideoSocketHandler.class);

    private final VideoRooms rooms;

    VideoSocketHandler(VideoRooms rooms) {
        this.rooms = rooms;
    }

    @Override
    public void afterConnectionEstablished(WebSocketSession session) {
        rooms.connected(session, (Ticket) session.getAttributes().get(VideoTicketInterceptor.TICKET));
    }

    @Override
    protected void handleTextMessage(WebSocketSession session, TextMessage message) {
        rooms.received(session, message.getPayload());
    }

    @Override
    protected void handlePongMessage(WebSocketSession session, PongMessage message) {
        rooms.heard(session);
    }

    @Override
    public void handleTransportError(WebSocketSession session, Throwable exception) {
        log.debug("Video room connection {} failed: {}", session.getId(), exception.toString());
    }

    @Override
    public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        rooms.closed(session, status);
    }
}
