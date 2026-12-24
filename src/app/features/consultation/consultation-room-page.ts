import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ApiClient } from '@core/api/api-client';
import { isApiError } from '@core/api/api-error';
import type { VideoRoomView } from '@core/api/api-types';
import { BackendService } from '@core/api/backend.service';
import { ConfirmService } from '@core/confirm.service';
import { ToastService } from '@core/toast.service';
import { I18nService } from '@core/i18n/i18n.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { POLICIES } from '@core/policies';
import { AppointmentService } from '@services/appointment.service';
import { AuthService } from '@services/auth.service';
import { DbService } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { DateLabelPipe, Time12Pipe } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Logo } from '@shared/ui/logo';
import { Skeleton } from '@shared/ui/skeleton';
import { SuccessCheck } from '@shared/ui/success-check';
import { Tooltip } from '@shared/ui/tooltip';
import { formatDuration, formatTime12 } from '@shared/utils/format';
import { clockText, countdownText, joinState, joinWindow, tickingNow } from './consult-utils';
import { SrcObject } from './src-object';
import { type CallEnd, VideoCall } from './video-call';
import './consultation.i18n';

type Phase = 'prejoin' | 'waiting' | 'call' | 'ended';
type DevState = 'idle' | 'checking' | 'ready' | 'off' | 'blocked' | 'missing' | 'busy' | 'unsupported';
type Gate = 'missing' | 'denied' | 'in-person' | 'pending' | 'inactive' | 'over' | 'summary' | 'room';

interface ChatMessage {
  id: number;
  from: 'me' | 'them' | 'system';
  text: string;
  at: number;
}

const DEV_LABEL: Record<DevState, string> = {
  idle: 'consult.pre.devNotChecked',
  checking: 'consult.pre.checking',
  ready: 'consult.pre.devReady',
  off: 'consult.pre.devOff',
  blocked: 'consult.pre.devBlocked',
  missing: 'consult.pre.devMissing',
  busy: 'consult.pre.devBusy',
  unsupported: 'consult.pre.devUnsupported',
};

const DEV_ERROR: Partial<Record<DevState, string>> = {
  blocked: 'consult.pre.errBlocked',
  missing: 'consult.pre.errMissing',
  busy: 'consult.pre.errBusy',
  unsupported: 'consult.pre.errUnsupported',
};

function stateFromError(err: unknown): DevState {
  const name = (err as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') return 'blocked';
  if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') return 'missing';
  if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError') return 'busy';
  return 'unsupported';
}

/**
 * The video consultation room, shared by the patient and the doctor:
 * pre-join device check → waiting room → call (timer, mic/camera, chat) → summary.
 *
 * With the server (`live`), the call is real: the server's room introduces the two browsers
 * and passes chat on (see `VideoCall`); nothing is recorded or saved. Without it, the call
 * is simulated and the camera preview stays on this device.
 */
@Component({
  selector: 'me-consultation-room-page',
  imports: [
    RouterLink,
    NgTemplateOutlet,
    ReactiveFormsModule,
    TPipe,
    L10nPipe,
    DateLabelPipe,
    Time12Pipe,
    Icon,
    Logo,
    Avatar,
    DoctorPortrait,
    EmptyState,
    Skeleton,
    SuccessCheck,
    Tooltip,
    SrcObject,
  ],
  templateUrl: './consultation-room-page.html',
  styleUrl: './consultation-room-page.scss',
  host: { class: 'me-room', '[class.in-call]': "phase() === 'call'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConsultationRoomPage {
  /** Route param `:id` (component input binding). */
  readonly id = input<string>();

  private readonly auth = inject(AuthService);
  private readonly appts = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly db = inject(DbService);
  protected readonly i18n = inject(I18nService);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly backend = inject(BackendService);
  private readonly api = inject(ApiClient);

  /** With the server the call is real; without it, simulated. */
  protected readonly live = this.backend.isApi;
  /** With the server: whether the call can go through a relay, which the note before joining says. */
  protected readonly relay = computed(() => this.backend.config()?.videoRelay === true);
  protected readonly joinEarly = POLICIES.videoJoinEarlyMinutes;
  protected readonly ready = this.db.ready;
  protected readonly now = tickingNow(1000);

  // ---- Who and what ------------------------------------------------------------
  protected readonly appt = computed(() => this.appts.byId(this.id()));
  protected readonly doctor = computed(() => this.doctors.byId(this.appt()?.doctorId));
  protected readonly spec = computed(() => this.doctors.specialization(this.doctor()?.specializationId)?.name);
  protected readonly viewer = computed<'patient' | 'doctor' | null>(() => {
    const a = this.appt();
    if (!a) return null;
    if (this.auth.patient()?.id === a.patientId) return 'patient';
    if (this.auth.doctor()?.id === a.doctorId) return 'doctor';
    return null;
  });
  protected readonly myName = computed(() => this.auth.user()?.name ?? '');
  /** The other side's display name. */
  protected readonly otherName = computed(() =>
    this.viewer() === 'doctor' ? (this.appt()?.patientName ?? '') : (this.doctor()?.name ?? this.room()?.peer.name ?? this.call()?.peerName() ?? ''),
  );
  protected readonly note = computed(() => this.appts.note(this.appt()?.consultationNoteId));
  protected readonly rx = computed(() => this.appts.prescription(this.appt()?.prescriptionId));
  protected readonly followUp = computed(() => this.appt()?.followUpDate ?? this.rx()?.followUpDate ?? null);

  protected readonly phase = signal<Phase>('prejoin');

  /** With the server: the appointment is read again as the room opens, as it may have changed. */
  private readonly readId = signal<string | null>(null);
  private readonly oneLoad = effect(() => {
    const id = this.id();
    if (!id || !this.live()) return;
    untracked(() =>
      void this.appts
        .loadOne(id)
        .catch((err: unknown) => console.warn('[MediEase] Could not refresh the appointment', err))
        .finally(() => this.readId.set(id)),
    );
  });
  /** True while an appointment not yet in the cache is being looked for. */
  protected readonly looking = computed(() => this.live() && !this.appt() && this.readId() !== this.id());

  protected readonly gate = computed<Gate>(() => {
    const a = this.appt();
    if (!a) return 'missing';
    if (!this.viewer()) return 'denied';
    if (a.mode !== 'video') return 'in-person';
    if (this.phase() !== 'prejoin') return 'room';
    if (a.status === 'completed') return 'summary';
    if (a.status === 'pending') return 'pending';
    if (a.status !== 'confirmed') return 'inactive';
    if (joinState(a, this.now()) === 'over') return 'over';
    return 'room';
  });

  protected readonly canJoinNow = computed(() => {
    const a = this.appt();
    return !!a && joinState(a, this.now()) === 'open';
  });
  protected readonly opensIn = computed(() => {
    const a = this.appt();
    return a ? countdownText(this.i18n, joinWindow(a).opens - this.now()) : '';
  });
  protected readonly opensAt = computed(() => {
    const a = this.appt();
    if (!a) return '';
    const d = new Date(joinWindow(a).opens);
    return formatTime12(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, this.i18n.lang());
  });

  protected readonly backLink = computed(() => (this.viewer() === 'doctor' ? '/doctor/appointments' : this.viewer() === 'patient' ? '/patient/consultations' : this.auth.homeFor(this.auth.role())));
  protected readonly backLabel = computed(() => (this.viewer() === 'doctor' ? 'consult.room.todaysAppointments' : this.viewer() === 'patient' ? 'consult.room.myConsultations' : 'nav.dashboard'));
  protected readonly detailLink = computed(() => {
    const a = this.appt();
    if (!a) return '/';
    return this.viewer() === 'doctor' ? `/doctor/patients/${a.patientId}` : `/patient/appointments/${a.id}`;
  });

  // ---- Devices -------------------------------------------------------------------
  protected readonly stream = signal<MediaStream | null>(null);
  protected readonly camState = signal<DevState>('idle');
  protected readonly micState = signal<DevState>('idle');
  protected readonly camOn = signal(true);
  protected readonly micOn = signal(true);
  protected readonly micLevel = signal(0);
  protected readonly micPct = computed(() => Math.round(this.micLevel() * 100));
  protected readonly deviceError = computed(() => DEV_ERROR[this.camState()] ?? DEV_ERROR[this.micState()] ?? null);
  protected readonly showVideo = computed(() => this.camState() === 'ready' && this.camOn() && !!this.stream());
  protected readonly checking = computed(() => this.camState() === 'checking');
  private audioCtx: AudioContext | null = null;
  private levelTimer: ReturnType<typeof setInterval> | null = null;
  private destroyed = false;

  // ---- Call ------------------------------------------------------------------------
  private callStartedAt = 0;
  protected readonly callSeconds = signal(0);
  protected readonly elapsed = computed(() => (this.phase() === 'call' && this.callStartedAt ? Math.max(0, Math.floor((this.now() - this.callStartedAt) / 1000)) : 0));
  protected readonly elapsedText = computed(() => clockText(this.elapsed()));
  protected readonly remoteSpeaking = signal(false);
  protected readonly announce = signal('');
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();
  private speakTimer: ReturnType<typeof setInterval> | null = null;

  // ---- Live call (with the server) ---------------------------------------------------------
  /** The call in progress, from joining until it ends. */
  protected readonly call = signal<VideoCall | null>(null);
  /** The room as the server last showed it, while on the device check. */
  protected readonly room = signal<VideoRoomView | null>(null);
  protected readonly roomError = signal(false);
  /** Why the last live call ended, shown by the join button (an i18n key). */
  protected readonly notice = signal<string | null>(null);
  private roomTimer: ReturnType<typeof setInterval> | null = null;

  /** Whether the other side is talking: from its received sound, or simulated. */
  protected readonly speaking = computed(() => {
    const call = this.call();
    if (!call) return this.remoteSpeaking();
    return call.peerPresent() && call.peerMedia()?.mic !== false && call.remoteLevel() > 0.02;
  });
  /** The other side's video, while its camera is on. */
  protected readonly remoteVideo = computed(() => {
    const call = this.call();
    const s = call?.remoteStream();
    if (!call || !s?.getVideoTracks().length) return null;
    return call.peerMedia()?.cam === false ? null : s;
  });
  /** The other side's sound (played by a hidden audio element). */
  protected readonly remoteAudio = computed(() => this.call()?.remoteStream() ?? null);
  protected readonly peerMuted = computed(() => !!this.call()?.peerPresent() && this.call()?.peerMedia()?.mic === false);
  protected readonly joining = computed(() => {
    const s = this.call()?.status();
    return s === 'connecting' || s === 'reconnecting';
  });
  /** The connection pill in the call. */
  protected readonly linkText = computed(() => {
    const call = this.call();
    if (!call) return 'consult.call.connection';
    if (call.status() === 'reconnecting') return 'consult.live.link.reconnecting';
    if (!call.peerPresent()) return 'consult.live.link.alone';
    const link = call.link();
    return link === 'none' ? 'consult.live.link.connecting' : `consult.live.link.${link}`;
  });
  protected readonly linkWarn = computed(() => {
    const call = this.call();
    return !!call && (call.status() === 'reconnecting' || call.link() === 'unstable' || call.link() === 'failed');
  });
  /** A line over the call: the other side left, the connection dropped… */
  protected readonly stageNote = computed<string | null>(() => {
    const call = this.call();
    if (!call) return null;
    if (call.status() === 'reconnecting') return 'consult.live.reconnecting';
    const left = call.peerLeft();
    if (!call.peerPresent()) return left === 'left' ? 'consult.live.peerLeft' : 'consult.live.peerLost';
    return call.link() === 'failed' ? 'consult.live.linkFailed' : null;
  });

  /** While on the device check, the room is read now and then to show whether the other side is there. */
  private readonly roomWatch = effect(() => {
    const on = this.live() && this.phase() === 'prejoin' && this.gate() === 'room';
    untracked(() => (on ? this.watchRoom() : this.unwatchRoom()));
  });
  /** The call follows the server: in the call once the other side is there, and what ended it. */
  private readonly callWatch = effect(() => {
    const call = this.call();
    if (!call) return;
    const status = call.status();
    const end = call.ended();
    untracked(() => {
      if (end) this.callEnded(call, end);
      else if (status === 'in-call' && this.phase() === 'waiting') this.startCall();
    });
  });
  /** The other side is told when your microphone or camera goes on or off, and gets a new camera stream. */
  private readonly mediaSync = effect(() => {
    const call = this.call();
    if (!call) return;
    const media = this.mediaNow();
    const stream = this.stream();
    untracked(() => {
      call.useStream(stream);
      call.setMedia(media.mic, media.cam);
    });
  });

  // ---- Chat -------------------------------------------------------------------------
  protected readonly chatOpen = signal(false);
  protected readonly unread = signal(0);
  protected readonly typing = signal(false);
  protected readonly messages = signal<ChatMessage[]>([]);
  protected readonly chatForm = this.fb.group({ text: ['', [Validators.required, Validators.maxLength(500)]] });
  private readonly chatList = viewChild<ElementRef<HTMLElement>>('chatList');
  private readonly chatInput = viewChild<ElementRef<HTMLInputElement>>('chatInput');
  private msgId = 0;
  private replyIndex = 0;

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.call()?.stop();
      this.unwatchRoom();
      this.stopMedia();
      this.clearTimers();
    });
  }

  // ---- Template helpers ---------------------------------------------------------------
  protected devLabel(s: DevState): string {
    return DEV_LABEL[s];
  }

  protected devTone(s: DevState): string {
    return s === 'ready' ? 'success' : s === 'idle' || s === 'checking' || s === 'off' ? '' : 'warning';
  }

  protected timingKey(t: string): string {
    return `consult.timing.${t}`;
  }

  protected slotText(): string {
    const a = this.appt();
    return a ? this.i18n.t('consult.sum.slot', { n: a.durationMin }) : '';
  }

  protected durationText(): string {
    const s = this.callSeconds();
    return s > 0 ? formatDuration(Math.max(1, Math.round(s / 60)), this.i18n.lang()) + ` (${clockText(s)})` : this.slotText();
  }

  // ---- Devices ----------------------------------------------------------------------------
  async checkDevices(): Promise<boolean> {
    const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
    if (!md?.getUserMedia || !window.isSecureContext) {
      this.camState.set('unsupported');
      this.micState.set('unsupported');
      return false;
    }
    this.stopMedia();
    this.camState.set('checking');
    this.micState.set('checking');
    let stream: MediaStream | null = null;
    let err: unknown = null;
    try {
      stream = await md.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      err = e;
      // One of the two may be missing: try each on its own.
      if (stateFromError(e) === 'missing') {
        stream = await md.getUserMedia({ video: true }).catch(() => null);
        if (!stream) stream = await md.getUserMedia({ audio: true }).catch(() => null);
      }
    }
    if (this.destroyed) {
      stream?.getTracks().forEach((t) => t.stop());
      return false;
    }
    const hasVideo = !!stream?.getVideoTracks().length;
    const hasAudio = !!stream?.getAudioTracks().length;
    const failed = err ? stateFromError(err) : 'missing';
    this.camState.set(hasVideo ? 'ready' : failed);
    this.micState.set(hasAudio ? 'ready' : failed);
    this.stream.set(stream);
    if (stream) {
      stream.getVideoTracks().forEach((t) => (t.enabled = this.camOn()));
      stream.getAudioTracks().forEach((t) => (t.enabled = this.micOn()));
      stream.getTracks().forEach((t) => t.addEventListener('ended', () => this.onTrackEnded(t.kind)));
      if (hasAudio) this.startLevelMeter(stream);
    }
    return hasVideo || hasAudio;
  }

  private onTrackEnded(kind: string): void {
    if (kind === 'video') this.camState.set('busy');
    else this.micState.set('busy');
  }

  private startLevelMeter(stream: MediaStream): void {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    try {
      this.audioCtx = new Ctx();
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      this.audioCtx.createMediaStreamSource(stream).connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      this.levelTimer = setInterval(() => {
        if (!this.micOn()) {
          if (this.micLevel() !== 0) this.micLevel.set(0);
          return;
        }
        analyser.getByteTimeDomainData(data);
        let peak = 0;
        for (const v of data) peak = Math.max(peak, Math.abs(v - 128));
        this.micLevel.set(Math.min(1, peak / 64));
      }, 120);
    } catch {
      this.audioCtx = null;
    }
  }

  private stopMedia(): void {
    this.stream()
      ?.getTracks()
      .forEach((t) => t.stop());
    this.stream.set(null);
    if (this.levelTimer) clearInterval(this.levelTimer);
    this.levelTimer = null;
    void this.audioCtx?.close().catch(() => undefined);
    this.audioCtx = null;
    this.micLevel.set(0);
  }

  toggleMic(): void {
    const on = !this.micOn();
    this.micOn.set(on);
    this.stream()
      ?.getAudioTracks()
      .forEach((t) => (t.enabled = on));
  }

  async toggleCam(): Promise<void> {
    const on = !this.camOn();
    this.camOn.set(on);
    const tracks = this.stream()?.getVideoTracks() ?? [];
    if (tracks.length) {
      tracks.forEach((t) => (t.enabled = on));
    } else if (on) {
      if (this.camState() !== 'unsupported') await this.checkDevices();
      if (this.camState() !== 'ready' && this.phase() === 'call') this.toast.info(this.i18n.t('consult.call.camBlocked'));
    }
  }

  // ---- Flow ----------------------------------------------------------------------------------
  async join(): Promise<void> {
    if (!this.canJoinNow() || this.phase() !== 'prejoin') return;
    this.notice.set(null);
    if (!this.live()) {
      this.phase.set('waiting');
      this.announce.set(this.i18n.t('consult.wait.title', { name: this.otherName() }));
      this.later(2600 + Math.random() * 1600, () => this.startCall());
      return;
    }
    const id = this.id();
    if (!id) return;
    if (!VideoCall.supported()) {
      this.toast.error(this.i18n.t('consult.live.unsupported'));
      return;
    }
    this.phase.set('waiting');
    this.announce.set(this.i18n.t('consult.live.connecting'));
    // A real call: the camera and microphone are asked for now if they weren't checked.
    if (this.camState() === 'idle') await this.checkDevices();
    if (this.phase() !== 'waiting' || this.destroyed || this.call()) return;
    const call = new VideoCall(this.api, id, {
      chat: (text, at) => this.push('them', text, at),
      refused: (_code, message) => this.push('system', this.i18n.l(message)),
    });
    this.call.set(call);
    call.start(this.stream(), this.mediaNow());
  }

  private startCall(): void {
    this.phase.set('call');
    this.callStartedAt = Date.now();
    this.announce.set(this.i18n.t('consult.wait.joined', { name: this.otherName() }));
    if (window.matchMedia?.('(min-width: 1100px)').matches) this.chatOpen.set(true);
    if (this.call()) {
      this.push('system', this.i18n.t('consult.live.chatNote', { name: this.otherName() }));
      return;
    }
    this.push('system', this.i18n.t('consult.chat.note'));
    this.later(1400, () => {
      const first = this.otherName().split(' ').find((w) => !/^dr\.?$/i.test(w)) ?? '';
      const greet =
        this.viewer() === 'doctor'
          ? this.i18n.t('consult.chat.greetPatient')
          : this.i18n.t('consult.chat.greetDoctor', { name: this.appt()?.patientName.split(' ')[0] ?? first });
      this.push('them', greet);
    });
    this.speakTimer = setInterval(() => this.remoteSpeaking.set(Math.random() < 0.55), 1700);
    this.remoteSpeaking.set(true);
  }

  async endCall(): Promise<void> {
    const ok = await this.confirm.confirm({
      title: this.i18n.t('consult.call.endTitle'),
      message: this.i18n.t('consult.call.endMsg'),
      confirmText: this.i18n.t('consult.call.end'),
      cancelText: this.i18n.t('consult.call.keep'),
      tone: 'danger',
      icon: 'phone-off',
    });
    if (!ok || this.phase() !== 'call') return;
    this.leaveCall();
    this.finishCall();
  }

  /** The call is over: its summary is shown. */
  private finishCall(): void {
    this.callSeconds.set(this.elapsed());
    this.clearTimers();
    this.stopMedia();
    this.camState.set('idle');
    this.micState.set('idle');
    this.remoteSpeaking.set(false);
    this.typing.set(false);
    this.chatOpen.set(false);
    this.phase.set('ended');
    this.announce.set(this.i18n.t('consult.sum.title'));
  }

  /** Leave the waiting room back to the device check. */
  cancelWaiting(): void {
    this.leaveCall();
    this.clearTimers();
    this.phase.set('prejoin');
  }

  /** Leaves the live call on purpose (the other side is told). */
  private leaveCall(): void {
    const call = this.call();
    this.call.set(null);
    call?.leave();
  }

  /** The server ended the live call, or it could not be joined. */
  private callEnded(call: VideoCall, end: CallEnd): void {
    if (this.call() !== call) return;
    this.call.set(null);
    const id = this.id();
    const inCall = this.phase() === 'call';
    switch (end.reason) {
      case 'time-up':
        this.toast.info(this.i18n.t('consult.live.endTimeUp'));
        break;
      case 'visit-changed':
        this.toast.info(this.i18n.t('consult.live.endChanged'));
        break;
      case 'replaced':
        this.notice.set('consult.live.replaced');
        break;
      case 'refused':
        this.toast.error(end.message ? this.i18n.l(end.message) : this.i18n.t('consult.live.unreachable'));
        break;
      case 'unreachable':
        this.toast.error(this.i18n.t('consult.live.unreachable'));
        break;
      case 'unsupported':
        this.toast.error(this.i18n.t('consult.live.unsupported'));
        break;
    }
    if (id && (end.reason === 'visit-changed' || end.reason === 'refused' || end.reason === 'time-up')) {
      void this.appts.loadOne(id).catch(() => undefined);
    }
    if (inCall && (end.reason === 'time-up' || end.reason === 'unreachable')) {
      this.finishCall();
      return;
    }
    this.clearTimers();
    this.chatOpen.set(false);
    this.messages.set([]);
    this.unread.set(0);
    if (end.reason === 'replaced') {
      // The other tab or device has the call (and may need the camera).
      this.stopMedia();
      this.camState.set('idle');
      this.micState.set('idle');
    }
    this.phase.set('prejoin');
  }

  /** What the other side is told about your microphone and camera. */
  private mediaNow(): { mic: boolean; cam: boolean } {
    return { mic: this.micOn() && this.micState() === 'ready', cam: this.showVideo() };
  }

  private watchRoom(): void {
    if (this.roomTimer) return;
    void this.readRoom();
    this.roomTimer = setInterval(() => void this.readRoom(), 15_000);
  }

  private unwatchRoom(): void {
    if (this.roomTimer) clearInterval(this.roomTimer);
    this.roomTimer = null;
  }

  private async readRoom(): Promise<void> {
    const id = this.id();
    if (!id) return;
    try {
      const room = await this.api.get<VideoRoomView>(`/api/video-rooms/${encodeURIComponent(id)}`);
      if (this.destroyed || id !== this.id()) return;
      this.room.set(room);
      this.roomError.set(false);
      // The visit changed meanwhile (cancelled, completed…): show it as it now is.
      if (room.status !== this.appt()?.status) void this.appts.loadOne(id).catch(() => undefined);
    } catch (err) {
      if (this.destroyed) return;
      this.roomError.set(true);
      if (isApiError(err) && err.code === 'not-found') void this.appts.loadOne(id).catch(() => undefined);
    }
  }

  rejoin(): void {
    this.notice.set(null);
    this.messages.set([]);
    this.unread.set(0);
    this.callSeconds.set(0);
    this.camOn.set(true);
    this.micOn.set(true);
    this.phase.set('prejoin');
  }

  // ---- Chat ----------------------------------------------------------------------------------
  toggleChat(): void {
    const open = !this.chatOpen();
    this.chatOpen.set(open);
    if (open) {
      this.unread.set(0);
      this.later(60, () => {
        this.scrollChat();
        this.chatInput()?.nativeElement.focus();
      });
    }
  }

  send(): void {
    const text = this.chatForm.controls.text.value.trim();
    if (!text) return;
    const call = this.call();
    if (call) {
      if (!call.peerPresent()) {
        this.push('system', this.i18n.t('consult.live.chatAlone', { name: this.otherName() }));
      } else if (!call.sendChat(text)) {
        this.push('system', this.i18n.t('consult.live.chatNotSent'));
      } else {
        this.push('me', text);
        this.chatForm.reset();
      }
      return;
    }
    this.push('me', text);
    this.chatForm.reset();
    const pool = this.viewer() === 'doctor' ? ['p1', 'p2', 'p3', 'p4', 'p5'] : ['d1', 'd2', 'd3', 'd4', 'd5'];
    const key = `consult.reply.${pool[this.replyIndex++ % pool.length]}`;
    this.later(600, () => this.typing.set(true));
    this.later(1600 + Math.random() * 1200, () => {
      this.typing.set(false);
      if (this.phase() === 'call') this.push('them', this.i18n.t(key));
    });
  }

  private push(from: ChatMessage['from'], text: string, at = Date.now()): void {
    this.messages.update((m) => [...m, { id: ++this.msgId, from, text, at }]);
    if (from === 'them' && !this.chatOpen()) this.unread.update((n) => n + 1);
    this.later(30, () => this.scrollChat());
  }

  private scrollChat(): void {
    const el = this.chatList()?.nativeElement;
    if (el) el.scrollTop = el.scrollHeight;
  }

  protected msgTime(at: number): string {
    const d = new Date(at);
    return formatTime12(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`, this.i18n.lang());
  }

  // ---- Timers --------------------------------------------------------------------------------
  private later(ms: number, fn: () => void): void {
    const id = setTimeout(() => {
      this.timers.delete(id);
      if (!this.destroyed) fn();
    }, ms);
    this.timers.add(id);
  }

  private clearTimers(): void {
    this.timers.forEach((id) => clearTimeout(id));
    this.timers.clear();
    if (this.speakTimer) clearInterval(this.speakTimer);
    this.speakTimer = null;
  }
}
