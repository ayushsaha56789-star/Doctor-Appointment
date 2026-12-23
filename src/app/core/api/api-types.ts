import type { Doctor, Hospital, ISODate, ISODateTime, L10n, Patient, Role } from '@models';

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

/** `GET /api/doctors/{id}`: a doctor's public profile. */
export type DoctorProfileView = Omit<Doctor, 'userId' | 'blockedDates' | 'status' | 'photoUrl'> & {
  specialist: L10n;
  hospital: Hospital & { timeZone: string; doctorCount: number };
  nextSlot?: { date: ISODate; time: string };
};

/** A page of a list; `page` counts from 0. */
export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}
