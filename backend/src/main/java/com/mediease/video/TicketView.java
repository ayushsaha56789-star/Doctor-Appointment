package com.mediease.video;

import com.mediease.video.VideoProperties.IceServer;
import java.time.Instant;
import java.util.List;

/**
 * What a participant needs to join: open a WebSocket to {@code socketPath?ticket=...} before
 * {@code expiresAt}, and give {@code iceServers} to the browser's {@code RTCPeerConnection}.
 */
record TicketView(String ticket, Instant expiresAt, String socketPath, List<IceServer> iceServers, RoomView room) {
}
