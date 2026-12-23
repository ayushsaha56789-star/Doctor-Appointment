package com.mediease.video;

import com.mediease.video.Signals.Peer;
import java.time.Instant;

/**
 * A video visit's room as one of its two participants sees it.
 *
 * @param state      open (join now), soon (opens at {@code opensAt}), over (the window has passed)
 *                   or closed (an in-person visit, or not confirmed)
 * @param you        "doctor" or "patient"
 * @param peerInRoom whether the other side is connected now
 */
record RoomView(String appointmentId, String code, String mode, String status, String state, Instant startsAt,
                Instant endsAt, Instant opensAt, Instant closesAt, String you, Peer peer, boolean peerInRoom) {
}
