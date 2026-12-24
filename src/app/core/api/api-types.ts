import type { AppNotification, Appointment, Doctor, DoctorStatus, Hospital, ISODate, ISODateTime, L10n, NotificationType, Patient, Payment, Role, Specialization } from '@models';

/** `GET /api/config`: what the app needs before signing in. */
export interface ServerConfig {
  timeZone: string;
  /** Always true: no payment is ever taken. */
  simulatedPayments: boolean;
  policies: {
    platformFee: number;
    bookingWindowDays: number;
    maxReschedules: number;
    rescheduleCutoffHours: number;
    freeCancelHours: number;
    lateCancelRefundPercent: number;
    requestResponseHours: number;
    missedAfterHours: number;
    videoJoinEarlyMinutes: number;
    videoRoomOpenAfterMinutes: number;
    reviewWindowDays: number;
    minLeadMinutes: number;
    slotSearchDays: number;
  };
  coupons: { code: string; label: L10n; flat?: number; percent?: number; max?: number; firstBookingOnly: boolean }[];
  /** The demo sign-ins, when the server has loaded DEMO DATA. The password is in the README. */
  demo: { seeded: boolean; seededAt?: ISODateTime; accounts: { role: Role; email: string }[] };
  /** Whether a video call can go through a relay (TURN) on a network where a direct connection fails. */
  videoRelay?: boolean;
  serverTime: ISODateTime;
}

/** The signed-in account, as the server describes it (never with a password). */
export interface AccountView {
  id: string;
  role: Role;
  name: string;
  email: string;
  phone: string;
  status: 'active' | 'suspended';
  onboarded: boolean;
  createdAt: ISODateTime;
  lastLoginAt?: ISODateTime;
  patientId?: string;
  doctorId?: string;
}

/** The answer to a sign-in, registration, refresh or password change. The refresh token is only in the cookie. */
export interface SessionResponse {
  accessToken: string;
  tokenType: string;
  /** Seconds until the access token expires. */
  expiresIn: number;
  expiresAt: ISODateTime;
  remember: boolean;
  user: AccountView;
}

/** The body of every error response. */
export interface ApiErrorBody {
  error: { code: string; message: L10n; fields?: Record<string, string> };
  path?: string;
  timestamp?: ISODateTime;
  requestId?: string;
}

/** `GET /api/patient/profile`: the app's `Patient`, plus the version to send back when saving. */
export type ProfileView = Patient & { version: number };

/** A free slot, as the catalogue lists the soonest ones. */
export interface NextSlotView {
  date: ISODate;
  time: string;
}

/** `GET /api/specializations`: no `active` flag (only active ones are listed), with how many doctors practise it. */
export type SpecializationView = Omit<Specialization, 'active'> & { doctorCount: number };

/** `GET /api/hospitals`: the app's `Hospital`, with its time zone and number of bookable doctors. */
export type HospitalView = Hospital & { timeZone: string; doctorCount: number };

/** What a search result and a profile both have: the soonest free slots, the first of them as `nextSlot`. */
interface Soonest {
  /** The specialization's specialist, e.g. "Cardiologist". */
  specialist: L10n;
  nextSlot?: NextSlotView;
  nextSlots: NextSlotView[];
}

/** `GET /api/doctors`: a search result, without what only the profile shows. */
export type DoctorCardView = Pick<
  Doctor,
  | 'id'
  | 'name'
  | 'gender'
  | 'specializationId'
  | 'subSpecialty'
  | 'qualifications'
  | 'experienceYears'
  | 'languages'
  | 'hospitalId'
  | 'fee'
  | 'videoFee'
  | 'modes'
  | 'rating'
  | 'reviewCount'
  | 'patientsServed'
  | 'instantBooking'
  | 'acceptingNewPatients'
  | 'portrait'
  | 'featured'
> &
  Soonest & { hospitalName: string; city: string; area: string };

/** `GET /api/doctors/{id}`: a doctor's public profile. */
export type DoctorProfileView = Omit<Doctor, 'userId' | 'blockedDates' | 'status' | 'photoUrl'> &
  Soonest & { hospital: HospitalView };

/** `GET /api/doctor/profile`: the signed-in doctor's profile as patients see it, at any approval status. */
export type OwnProfileView = DoctorProfileView & { status: DoctorStatus };

/** A page of a list; `page` counts from 0. */
export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

/** An appointment as the server lists it: the app's `Appointment`, with the doctor's and hospital's names and when it starts and ends. */
export type AppointmentView = Appointment & { doctorName: string; hospitalName: string; startsAt: ISODateTime; endsAt: ISODateTime };

/** `POST …/appointments/{id}/cancel`: the simulated refund in rupees (0 when nothing is refunded) and the cancelled appointment. */
export interface CancelResultView {
  refund: number;
  appointment: AppointmentView;
}

/** `GET /api/patient/payments`: a simulated payment with its booking code and names. */
export type PaymentView = Payment & { appointmentCode: string; patientName: string; doctorName: string };

/** `GET /api/doctors/{id}/price`: what a visit would cost, a preview only (booking works it out again). */
export interface PriceView {
  fee: number;
  platformFee: number;
  discount: number;
  total: number;
  /** The coupon applied, when a valid one was given. */
  coupon?: string;
}

/** `GET /api/notifications` and the live stream's `notification` event: the app's `AppNotification` without its owner. */
export type NotificationView = Omit<AppNotification, 'userId'>;

/** `GET /api/notifications`: a page, newest first, with the account's counts (`all`, `unread`, and per type). */
export interface NotificationPageView extends Page<NotificationView> {
  all: number;
  unread: number;
  types: Partial<Record<NotificationType, number>>;
}

/** The read, unread and remove calls, and the live stream's `unread` event: how many are unread now. */
export interface UnreadCountView {
  unread: number;
}

/** One side of a video visit. */
export type VideoSide = 'doctor' | 'patient';

/**
 * `GET /api/video-rooms/{appointmentId}`: a video visit's room as its patient or doctor sees it.
 * `state` is open (join now), soon (opens at `opensAt`), over (the window has passed) or
 * closed (an in-person visit, or one that is not confirmed).
 */
export interface VideoRoomView {
  appointmentId: string;
  code: string;
  mode: 'video' | 'in-person';
  status: string;
  state: 'open' | 'soon' | 'over' | 'closed';
  startsAt: ISODateTime;
  endsAt: ISODateTime;
  opensAt: ISODateTime;
  closesAt: ISODateTime;
  you: VideoSide;
  peer: { role: VideoSide; name: string };
  /** Whether the other side is connected now. */
  peerInRoom: boolean;
}

/**
 * `POST /api/video-rooms/{appointmentId}/tickets`: a one-time ticket to connect to the room's
 * WebSocket at `socketPath` within a minute, and the STUN/TURN servers to give `RTCPeerConnection`.
 */
export interface VideoTicketView {
  ticket: string;
  expiresAt: ISODateTime;
  socketPath: string;
  iceServers: { urls: string[]; username?: string; credential?: string }[];
  room: VideoRoomView;
}

/**
 * A MediAssist reply as the server sends it (`AssistantReply` in the app). Empty lists are left
 * out. The app checks every field before showing it, as with anything else it gets from outside.
 */
export interface AssistReplyView {
  intent: string;
  severity: 'normal' | 'caution' | 'emergency';
  paragraphs: string[];
  bullets?: string[];
  actions?: AssistActionView[];
  suggestions?: string[];
  showDisclaimer?: boolean;
}

/** A button under a reply or in the quick-action row. */
export interface AssistActionView {
  label: string;
  icon?: string;
  kind: 'navigate' | 'prompt' | 'call' | 'tour';
  value: string;
  tone?: 'primary' | 'default' | 'danger';
}

/**
 * `GET /api/assist/greeting` (signed in) or `/api/assist/guest/greeting`: the chat's opening
 * state. Signed in, the greeting uses the account's own facts (next visit, next dose, counts).
 */
export interface AssistGreetingView {
  /** The engine that answers, e.g. rule-based-v1. */
  provider: string;
  notice: { tagline: string; disclaimer: string };
  greeting: AssistReplyView;
  quickActions?: AssistActionView[];
}

/** `POST /api/assist/messages` (signed in) or `/api/assist/guest/messages`. Messages are not stored. */
export interface AssistAnswerView {
  provider: string;
  reply: AssistReplyView;
}
