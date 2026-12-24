import { signal } from '@angular/core';
import type { ApiClient } from '@core/api/api-client';
import { isApiError } from '@core/api/api-error';
import type { VideoSide, VideoTicketView } from '@core/api/api-types';
import type { L10n } from '@models';

/** Where the call is: joining, alone in the room, with the other side, joining again, or over. */
export type CallStatus = 'connecting' | 'waiting' | 'in-call' | 'reconnecting' | 'ended';
/** The video and sound between the two browsers (the room's socket is separate). */
export type MediaLink = 'none' | 'connecting' | 'connected' | 'unstable' | 'failed';
/**
 * Why the call ended: you left, the room closed, the visit changed, you joined from another
 * tab or device, the server refused a ticket, it could not be reached, or this browser can't call.
 */
export type EndReason = 'left' | 'time-up' | 'visit-changed' | 'replaced' | 'refused' | 'unreachable' | 'unsupported';

export interface CallEnd {
  reason: EndReason;
  /** The server's own words, when it refused. */
  message?: L10n;
}

export interface PeerMedia {
  mic: boolean;
  cam: boolean;
}

export interface VideoCallHooks {
  /** A chat message from the other side. */
  chat(text: string, at: number): void;
  /** A message of yours the room did not pass on (`peer-absent`, `chat-invalid`, `bad-message`). */
  refused(code: string, message: L10n): void;
}

/** The fields of an `inbound-rtp` stats entry used for the received sound's level. */
interface InboundAudio {
  type?: string;
  kind?: string;
  totalAudioEnergy?: number;
  totalSamplesDuration?: number;
}

/** Tries to join again after a dropped connection, waiting longer each time. */
const MAX_ATTEMPTS = 6;
const MAX_WAIT_MS = 10_000;
/** ICE restarts tried on one connection before it is shown as failed. */
const MAX_RESTARTS = 2;

type ServerMessage =
  | { type: 'ready'; you: VideoSide; polite: boolean; peer: { role: VideoSide; name: string }; peerInRoom: boolean; peerMedia?: PeerMedia; closesAt: string }
  | { type: 'peer-joined'; peer: { role: VideoSide; name: string } }
  | { type: 'peer-left'; reason: 'left' | 'lost' }
  | { type: 'offer' | 'answer'; sdp: string }
  | { type: 'ice'; candidate?: RTCIceCandidateInit }
  | ({ type: 'media' } & PeerMedia)
  | { type: 'chat'; text: string; from: VideoSide; at: string }
  | { type: 'error'; code: string; message: L10n }
  | { type: 'end'; reason: string };

/**
 * A real video visit through the server, used only when the app runs with it.
 *
 * The server checks who may join and passes messages between the two sides over a WebSocket
 * (`/ws/video`, opened with a one-time ticket); the call itself is a WebRTC connection between
 * the two browsers. Signalling follows the "perfect negotiation" pattern: the patient's side is
 * polite and gives way when both send an offer at once. The side already in the room sends the
 * offer when the other joins (`peer-joined`); the one joining waits for it.
 *
 * One instance per join. `stop()` (or `leave()`) closes everything; the page keeps the camera.
 */
export class VideoCall {
  readonly status = signal<CallStatus>('connecting');
  /** Whether the other side is connected to the room now. */
  readonly peerPresent = signal(false);
  /** The other side's microphone and camera, once it has said. */
  readonly peerMedia = signal<PeerMedia | null>(null);
  /** How the other side last went away, until it comes back. */
  readonly peerLeft = signal<'left' | 'lost' | null>(null);
  readonly peerName = signal('');
  /** The other side's video and sound. */
  readonly remoteStream = signal<MediaStream | null>(null);
  readonly link = signal<MediaLink>('none');
  /** The other side's sound level, 0–1, from the received audio. */
  readonly remoteLevel = signal(0);
  readonly ended = signal<CallEnd | null>(null);
  /** When the server closes the room (epoch ms). */
  readonly closesAt = signal<number | null>(null);

  private ws: WebSocket | null = null;
  private pc: RTCPeerConnection | null = null;
  private iceServers: RTCIceServer[] = [];
  private polite = false;
  private makingOffer = false;
  private ignoreOffer = false;
  private restarts = 0;
  private local: MediaStream | null = null;
  private media: PeerMedia = { mic: false, cam: false };
  private attempts = 0;
  private endReason: string | null = null;
  private stopped = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private levelTimer: ReturnType<typeof setInterval> | null = null;
  private readingLevel = false;
  /** The received audio's energy and length at the last reading, for the level in between. */
  private lastEnergy: { energy: number; duration: number } | null = null;

  constructor(
    private readonly api: ApiClient,
    private readonly appointmentId: string,
    private readonly hooks: VideoCallHooks,
  ) {}

  /** Whether this browser can make the call at all. */
  static supported(): boolean {
    return typeof RTCPeerConnection !== 'undefined' && typeof WebSocket !== 'undefined';
  }

  /** Joins the room, sending `stream`'s tracks (if any) once the other side is there. */
  start(stream: MediaStream | null, media: PeerMedia): void {
    this.local = stream;
    this.media = { ...media };
    if (!VideoCall.supported()) {
      this.finish({ reason: 'unsupported' });
      return;
    }
    this.levelTimer = setInterval(() => void this.readLevel(), 250);
    void this.connect();
  }

  /** Tells the other side whether your microphone and camera are on (only when that changed). */
  setMedia(mic: boolean, cam: boolean): void {
    if (this.media.mic === mic && this.media.cam === cam) return;
    this.media = { mic, cam };
    this.send({ type: 'media', mic, cam });
  }

  /** Uses a new camera/microphone stream (after the devices were checked again), or none. */
  useStream(stream: MediaStream | null): void {
    if (this.local === stream) return;
    this.local = stream;
    const pc = this.pc;
    if (!pc || this.stopped) return;
    for (const t of pc.getTransceivers()) {
      const kind = t.receiver.track.kind;
      void t.sender.replaceTrack(this.trackOf(kind)).catch(() => undefined);
      if (stream) t.sender.setStreams?.(stream);
    }
  }

  /** Sends a chat message; false if the room's connection is not open right now. */
  sendChat(text: string): boolean {
    return this.send({ type: 'chat', text });
  }

  /** Leaves the call on purpose: the other side is told you left. */
  leave(): void {
    this.send({ type: 'leave' });
    this.finish({ reason: 'left' });
  }

  /** Closes everything without a fuss (the page is going away). */
  stop(): void {
    if (this.ended()) return;
    this.leave();
  }

  // ---- The room's socket ------------------------------------------------------------------

  private async connect(): Promise<void> {
    if (this.stopped) return;
    let ticket: VideoTicketView;
    try {
      ticket = await this.api.post<VideoTicketView>(`/api/video-rooms/${encodeURIComponent(this.appointmentId)}/tickets`, {});
    } catch (err) {
      if (this.stopped) return;
      const status = isApiError(err) ? (err.details.status ?? 0) : 0;
      if (isApiError(err) && status >= 400 && status < 500 && status !== 429) {
        // not-active (opens later, time passed, not confirmed…), not-found, or signed out.
        this.finish({ reason: 'refused', message: err.text });
      } else {
        this.retry();
      }
      return;
    }
    if (this.stopped) return;
    this.iceServers = ticket.iceServers.map((s) => ({ urls: s.urls, username: s.username, credential: s.credential }));
    this.closesAt.set(Date.parse(ticket.room.closesAt));
    this.peerName.set(ticket.room.peer.name);
    const url = new URL(ticket.socketPath, location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('ticket', ticket.ticket);
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      this.retry();
      return;
    }
    this.ws = ws;
    this.endReason = null;
    ws.onmessage = (e) => {
      if (this.ws === ws && typeof e.data === 'string') this.onMessage(e.data);
    };
    ws.onclose = () => {
      if (this.ws === ws) this.onClose();
    };
  }

  private onMessage(data: string): void {
    let msg: ServerMessage;
    try {
      msg = JSON.parse(data) as ServerMessage;
    } catch {
      return;
    }
    switch (msg.type) {
      case 'ready':
        this.onReady(msg);
        break;
      case 'peer-joined':
        this.onPeerJoined(msg.peer.name);
        break;
      case 'peer-left':
        this.onPeerLeft(msg.reason === 'left' ? 'left' : 'lost');
        break;
      case 'offer':
      case 'answer':
        void this.onDescription({ type: msg.type, sdp: msg.sdp });
        break;
      case 'ice':
        void this.onIce(msg.candidate);
        break;
      case 'media':
        this.peerMedia.set({ mic: !!msg.mic, cam: !!msg.cam });
        break;
      case 'chat':
        this.hooks.chat(String(msg.text), Date.parse(msg.at) || Date.now());
        break;
      case 'error':
        this.hooks.refused(msg.code, msg.message);
        break;
      case 'end':
        this.endReason = msg.reason;
        break;
    }
  }

  private onReady(msg: Extract<ServerMessage, { type: 'ready' }>): void {
    this.attempts = 0;
    this.polite = !!msg.polite;
    this.closesAt.set(Date.parse(msg.closesAt));
    this.peerName.set(msg.peer.name);
    // A new connection to the room: whatever came before is gone. If the other side is here
    // it sends a fresh offer (it was told `peer-joined`); otherwise we wait for it.
    this.closePc();
    this.peerPresent.set(msg.peerInRoom);
    this.peerMedia.set(msg.peerInRoom && msg.peerMedia ? { mic: !!msg.peerMedia.mic, cam: !!msg.peerMedia.cam } : null);
    if (msg.peerInRoom) {
      this.peerLeft.set(null);
      this.link.set('connecting');
    }
    this.status.set(msg.peerInRoom ? 'in-call' : 'waiting');
    // The room keeps this for the other side, and passes it on if it is here.
    this.send({ type: 'media', ...this.media });
  }

  private onPeerJoined(name: string): void {
    this.peerName.set(name);
    this.peerPresent.set(true);
    this.peerLeft.set(null);
    this.peerMedia.set(null);
    this.status.set('in-call');
    // We were here first, so we make the offer, on a new connection.
    this.closePc();
    this.createPc(true);
    this.link.set('connecting');
  }

  private onPeerLeft(reason: 'left' | 'lost'): void {
    this.peerPresent.set(false);
    this.peerLeft.set(reason);
    this.peerMedia.set(null);
    this.closePc();
    this.status.set('waiting');
  }

  private onClose(): void {
    this.ws = null;
    const reason = this.endReason;
    this.endReason = null;
    if (this.stopped) return;
    if (reason === 'time-up' || reason === 'visit-changed' || reason === 'replaced') {
      this.finish({ reason });
      return;
    }
    // signed-out (a new ticket renews the sign-in, or is refused), not-responding, shutdown,
    // too-many-messages, or a dropped connection: join again. The call between the browsers
    // carries on meanwhile; the other side makes a new offer once we are back.
    this.retry(reason === 'shutdown' ? 2000 : undefined);
  }

  private retry(wait?: number): void {
    if (this.stopped) return;
    const closesAt = this.closesAt();
    if (closesAt !== null && Date.now() >= closesAt) {
      this.finish({ reason: 'time-up' });
      return;
    }
    if (++this.attempts > MAX_ATTEMPTS) {
      this.finish({ reason: 'unreachable' });
      return;
    }
    this.status.set('reconnecting');
    const ms = wait ?? Math.min(MAX_WAIT_MS, 1000 * 2 ** (this.attempts - 1)) * (0.5 + Math.random() / 2);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      void this.connect();
    }, ms);
  }

  private send(msg: object): boolean {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(msg));
    return true;
  }

  private finish(end: CallEnd): void {
    if (this.ended()) return;
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.levelTimer) clearInterval(this.levelTimer);
    this.retryTimer = this.levelTimer = null;
    this.closePc();
    const ws = this.ws;
    this.ws = null;
    if (ws && ws.readyState <= WebSocket.OPEN) ws.close(1000);
    this.peerPresent.set(false);
    this.status.set('ended');
    this.ended.set(end);
  }

  // ---- The call between the browsers ------------------------------------------------------------

  private trackOf(kind: string): MediaStreamTrack | null {
    const tracks = kind === 'audio' ? this.local?.getAudioTracks() : this.local?.getVideoTracks();
    return tracks?.find((t) => t.readyState === 'live') ?? null;
  }

  private createPc(offerer: boolean): RTCPeerConnection {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;
    this.restarts = 0;
    pc.ontrack = ({ track }) => {
      if (this.pc !== pc) return;
      const others = this.remoteStream()?.getTracks().filter((t) => t.kind !== track.kind) ?? [];
      this.remoteStream.set(new MediaStream([...others, track]));
    };
    pc.onicecandidate = ({ candidate }) => {
      if (this.pc === pc) this.send(candidate ? { type: 'ice', candidate: candidate.toJSON() } : { type: 'ice' });
    };
    pc.onnegotiationneeded = async () => {
      if (this.pc !== pc) return;
      try {
        this.makingOffer = true;
        await pc.setLocalDescription();
        const d = pc.localDescription;
        if (this.pc === pc && d) this.send({ type: d.type, sdp: d.sdp });
      } catch (err) {
        console.warn('[MediEase] Video: could not make an offer', err);
      } finally {
        this.makingOffer = false;
      }
    };
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      switch (pc.connectionState) {
        case 'connected':
          this.link.set('connected');
          this.restarts = 0;
          break;
        case 'disconnected':
          this.link.set('unstable');
          break;
        case 'failed':
          if (this.restarts++ < MAX_RESTARTS) {
            this.link.set('unstable');
            pc.restartIce();
          } else {
            this.link.set('failed');
          }
          break;
        case 'new':
        case 'connecting':
          if (this.link() !== 'unstable') this.link.set('connecting');
          break;
      }
    };
    if (offerer) {
      // One audio and one video line, sent even before a camera or microphone is there.
      for (const kind of ['audio', 'video']) {
        pc.addTransceiver(this.trackOf(kind) ?? kind, { direction: 'sendrecv', streams: this.local ? [this.local] : [] });
      }
    }
    return pc;
  }

  private async onDescription(desc: RTCSessionDescriptionInit): Promise<void> {
    if (this.stopped) return;
    let pc = this.pc;
    if (!pc) {
      if (desc.type !== 'offer') return;
      pc = this.createPc(false);
    }
    const collision = desc.type === 'offer' && (this.makingOffer || pc.signalingState !== 'stable');
    this.ignoreOffer = !this.polite && collision;
    if (this.ignoreOffer) return;
    try {
      await pc.setRemoteDescription(desc);
      if (this.pc !== pc || desc.type !== 'offer') return;
      // Answer with our tracks on the lines the offer made.
      for (const t of pc.getTransceivers()) {
        if (t.direction === 'stopped') continue;
        if (t.direction !== 'sendrecv') t.direction = 'sendrecv';
        if (!t.sender.track) await t.sender.replaceTrack(this.trackOf(t.receiver.track.kind));
        if (this.local) t.sender.setStreams?.(this.local);
      }
      if (this.pc !== pc) return;
      await pc.setLocalDescription();
      const d = pc.localDescription;
      if (this.pc === pc && d) this.send({ type: d.type, sdp: d.sdp });
    } catch (err) {
      console.warn('[MediEase] Video: could not use the other side’s description', err);
    }
  }

  private async onIce(candidate: RTCIceCandidateInit | undefined): Promise<void> {
    const pc = this.pc;
    if (!pc) return;
    try {
      await pc.addIceCandidate(candidate);
    } catch {
      // A candidate for an offer we ignored, or for a connection already replaced.
    }
  }

  private closePc(): void {
    const pc = this.pc;
    this.pc = null;
    this.makingOffer = false;
    this.ignoreOffer = false;
    if (pc) {
      pc.ontrack = pc.onicecandidate = pc.onnegotiationneeded = pc.onconnectionstatechange = null;
      pc.close();
    }
    this.remoteStream.set(null);
    this.link.set('none');
    this.remoteLevel.set(0);
    this.lastEnergy = null;
  }

  /**
   * The received sound's level since the last reading: the RMS from the receiver's audio energy,
   * so short sounds between two readings count too. Browsers without those stats give the
   * level of the latest packet instead.
   */
  private async readLevel(): Promise<void> {
    const pc = this.pc;
    const receiver = pc?.getReceivers().find((r) => r.track.kind === 'audio');
    if (!pc || !receiver || this.readingLevel) return;
    this.readingLevel = true;
    let level: number | null = null;
    try {
      const stats = await receiver.getStats();
      for (const r of stats.values() as Iterable<InboundAudio>) {
        if (r.type !== 'inbound-rtp' || r.kind !== 'audio') continue;
        const energy = r.totalAudioEnergy;
        const duration = r.totalSamplesDuration;
        if (typeof energy !== 'number' || typeof duration !== 'number') continue;
        const last = this.lastEnergy;
        if (last && duration > last.duration) level = Math.sqrt(Math.max(0, energy - last.energy) / (duration - last.duration));
        this.lastEnergy = { energy, duration };
      }
    } catch {
      // No stats: the latest packet's level, below.
    } finally {
      this.readingLevel = false;
    }
    if (this.pc !== pc) return;
    const now = Math.min(1, level ?? receiver.getSynchronizationSources?.()[0]?.audioLevel ?? 0);
    if (Math.abs(now - this.remoteLevel()) > 0.005) this.remoteLevel.set(now);
  }
}
