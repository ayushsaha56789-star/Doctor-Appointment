import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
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
 * The simulated video consultation room, shared by the patient and the doctor:
 * pre-join device check → waiting room → call (timer, mic/camera, chat) → summary.
 * No real call is made; an optional camera preview stays on this device.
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
  protected readonly otherName = computed(() => (this.viewer() === 'doctor' ? (this.appt()?.patientName ?? '') : (this.doctor()?.name ?? '')));
  protected readonly note = computed(() => this.appts.note(this.appt()?.consultationNoteId));
  protected readonly rx = computed(() => this.appts.prescription(this.appt()?.prescriptionId));
  protected readonly followUp = computed(() => this.appt()?.followUpDate ?? this.rx()?.followUpDate ?? null);

  protected readonly phase = signal<Phase>('prejoin');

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
  join(): void {
    if (!this.canJoinNow()) return;
    this.phase.set('waiting');
    this.announce.set(this.i18n.t('consult.wait.title', { name: this.otherName() }));
    this.later(2600 + Math.random() * 1600, () => this.startCall());
  }

  private startCall(): void {
    this.phase.set('call');
    this.callStartedAt = Date.now();
    this.announce.set(this.i18n.t('consult.wait.joined', { name: this.otherName() }));
    if (window.matchMedia?.('(min-width: 1100px)').matches) this.chatOpen.set(true);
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
    this.clearTimers();
    this.phase.set('prejoin');
  }

  rejoin(): void {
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

  private push(from: ChatMessage['from'], text: string): void {
    this.messages.update((m) => [...m, { id: ++this.msgId, from, text, at: Date.now() }]);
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
