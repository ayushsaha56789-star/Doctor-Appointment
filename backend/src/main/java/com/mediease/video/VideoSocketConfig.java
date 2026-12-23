package com.mediease.video;

import com.mediease.config.CorsProperties;
import jakarta.servlet.ServletContext;
import jakarta.websocket.server.ServerContainer;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.context.ServletContextAware;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.server.support.OriginHandshakeInterceptor;

/**
 * Serves the video room's WebSocket at {@code /ws/video}. Browsers may open it from this server's
 * own origin or one of {@code mediease.cors.allowed-origins} (the Angular dev server); the origin
 * is checked before the ticket is used up.
 */
@Configuration
@EnableWebSocket
class VideoSocketConfig implements WebSocketConfigurer, ServletContextAware {

    static final String PATH = "/ws/video";
    /** Room for an SDP offer or answer (the server's default, 8 KB, is too small for some). */
    static final int MAX_TEXT_MESSAGE = 64 * 1024;

    private final VideoSocketHandler handler;
    private final VideoTicketInterceptor tickets;
    private final CorsProperties cors;

    VideoSocketConfig(VideoSocketHandler handler, VideoTicketInterceptor tickets, CorsProperties cors) {
        this.handler = handler;
        this.tickets = tickets;
        this.cors = cors;
    }

    @Override
    public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        String[] origins = cors.allowedOrigins().toArray(String[]::new);
        registry.addHandler(handler, PATH)
                .addInterceptors(new OriginHandshakeInterceptor(cors.allowedOrigins()), tickets)
                .setAllowedOrigins(origins);
    }

    /** Sets the message size limit on the web server's WebSocket container (absent in mock-server tests). */
    @Override
    public void setServletContext(ServletContext servletContext) {
        if (servletContext.getAttribute(ServerContainer.class.getName()) instanceof ServerContainer container) {
            container.setDefaultMaxTextMessageBufferSize(MAX_TEXT_MESSAGE);
        }
    }
}
