package com.mediease.video;

import com.mediease.common.api.L10n;
import java.time.Instant;

/**
 * The JSON messages the server sends over the room's WebSocket. Each has a {@code type}; the ones
 * a participant sends ({@code offer}, {@code answer}, {@code ice}, {@code media}, {@code chat}) are
 * passed on to the other side in the same shape, rebuilt from what was checked.
 */
final class Signals {

    private Signals() {
    }

    /** The other side of the call, as the room shows it. */
    record Peer(String role, String name) {
    }

    /**
     * The first message on a connection.
     *
     * @param you        "doctor" or "patient"
     * @param polite     whether this side gives way when both send an offer at once
     * @param peer       who the other side is
     * @param peerInRoom whether the other side is connected now; if so, it sends the offer
     * @param peerMedia  the other side's microphone and camera, if it is connected and has said
     * @param closesAt   when the server closes the room
     */
    record Ready(String type, String you, boolean polite, Peer peer, boolean peerInRoom, Media peerMedia,
                 Instant closesAt) {

        Ready(String you, boolean polite, Peer peer, boolean peerInRoom, Media peerMedia, Instant closesAt) {
            this("ready", you, polite, peer, peerInRoom, peerMedia, closesAt);
        }
    }

    /** The other side connected (or connected again): drop any connection to it and send it an offer. */
    record PeerJoined(String type, Peer peer) {

        PeerJoined(Peer peer) {
            this("peer-joined", peer);
        }
    }

    /** The other side went away: "left" when it chose to, "lost" when its connection dropped. */
    record PeerLeft(String type, String reason) {

        PeerLeft(String reason) {
            this("peer-left", reason);
        }
    }

    /** An SDP offer or answer. */
    record Description(String type, String sdp) {
    }

    /** One ICE candidate, as {@code RTCIceCandidate.toJSON()} gives it; omitted at the end of the candidates. */
    record Ice(String type, Candidate candidate) {

        Ice(Candidate candidate) {
            this("ice", candidate);
        }
    }

    record Candidate(String candidate, String sdpMid, Integer sdpMLineIndex, String usernameFragment) {
    }

    /** Whether the other side's microphone and camera are on. */
    record Media(String type, boolean mic, boolean cam) {

        Media(boolean mic, boolean cam) {
            this("media", mic, cam);
        }
    }

    /** A chat message from the other side. It is passed on, never stored. */
    record Chat(String type, String text, String from, Instant at) {

        Chat(String text, String from, Instant at) {
            this("chat", text, from, at);
        }
    }

    /** The server is ending this connection; the reason says what to do next. */
    record End(String type, String reason) {

        End(String reason) {
            this("end", reason);
        }
    }

    /** A message that was not passed on. The connection stays open. */
    record Refused(String type, String code, L10n message) {

        Refused(String code, L10n message) {
            this("error", code, message);
        }
    }
}
