package com.mediease.video;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * {@code mediease.video.*}: the video consultation room.
 *
 * @param ticketTtl      how long a room ticket can be used to connect, once
 * @param heartbeat      how often the server pings each connection and checks the visit and the
 *                       account again; a connection silent for three heartbeats is closed
 * @param stunUrls       public STUN servers the browsers use to find their own address (free, no
 *                       key); empty means direct connections on the same network only
 * @param turnUrl        an optional TURN relay (for example a self-hosted coturn) for networks where
 *                       a direct connection fails; with its {@code turnUsername} and
 *                       {@code turnCredential}, handed to both participants
 * @param turnUsername   the TURN relay's user name
 * @param turnCredential the TURN relay's password
 */
@ConfigurationProperties("mediease.video")
public record VideoProperties(Duration ticketTtl, Duration heartbeat, List<String> stunUrls, String turnUrl,
                              String turnUsername, String turnCredential) {

    public VideoProperties {
        ticketTtl = ticketTtl == null ? Duration.ofSeconds(60) : ticketTtl;
        heartbeat = heartbeat == null ? Duration.ofSeconds(25) : heartbeat;
        stunUrls = stunUrls == null ? List.of() : stunUrls.stream().map(String::trim).filter(s -> !s.isEmpty()).toList();
        turnUrl = blankToNull(turnUrl);
        turnUsername = blankToNull(turnUsername);
        turnCredential = blankToNull(turnCredential);
    }

    /** What a browser's {@code RTCPeerConnection} is given as {@code iceServers}. */
    List<IceServer> iceServers() {
        List<IceServer> servers = new ArrayList<>();
        if (!stunUrls.isEmpty()) {
            servers.add(new IceServer(stunUrls, null, null));
        }
        if (turnUrl != null) {
            servers.add(new IceServer(List.of(turnUrl), turnUsername, turnCredential));
        }
        return List.copyOf(servers);
    }

    /** One entry of {@code RTCConfiguration.iceServers}. */
    record IceServer(List<String> urls, String username, String credential) {
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }
}
