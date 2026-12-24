/**
 * MediAssist engine contract.
 *
 * The engine is plain TypeScript (no Angular imports), so it can later be swapped
 * for a server-side or AI-backed provider without touching the chat UI.
 * The UI supplies an AssistantContext and renders the AssistantReply it gets back.
 *
 * Safety rules every provider must follow: never diagnose, never prescribe or
 * suggest medicines or doses, never advise changing prescribed treatment, always
 * say it is an informational helper (not a doctor), and for emergency symptoms
 * tell the person to get immediate help (112 / 108).
 */

export type AssistantLang = 'en' | 'hi';
export type AssistantRole = 'guest' | 'patient' | 'doctor' | 'admin';

/**
 * Facts the UI may pass so replies can be personal. All optional.
 *
 * The UI passes every fact it has loaded. An empty list (`[]`) means "none"
 * (e.g. no upcoming visits); a missing field (`undefined`) means unknown or not
 * loaded, so the engine must not claim there are none.
 */
export interface AssistantFacts {
  /** Patient: next upcoming appointments, soonest first. Labels are already localized. */
  upcomingAppointments?: {
    id: string;
    doctorName: string;
    /** Display label in the person's language (e.g. "Cardiology"), not an id. */
    specialization: string;
    /** e.g. "Tomorrow" or "Fri, 18 Dec". */
    dateLabel: string;
    /** e.g. "10:30 AM". */
    timeLabel: string;
    mode: 'in-person' | 'video';
    status: 'pending' | 'confirmed';
  }[];
  /** Patient: next medicine dose due today. */
  nextDose?: { medicine: string; timeLabel: string };
  unreadNotifications?: number;
  /** Doctor. */
  todaysAppointments?: number;
  pendingRequests?: number;
  /** Admin. */
  pendingDoctorApprovals?: number;
}

export interface AssistantContext {
  lang: AssistantLang;
  role: AssistantRole;
  /** First name only, for greetings (e.g. "Arjun"), without a title: the engine adds "Dr." for doctors. */
  userName?: string;
  /** Current router URL, e.g. "/patient/appointments". */
  route?: string;
  facts?: AssistantFacts;
  /**
   * The app runs on the MediEase server (`?api=1`): data is kept there, not in the browser, and
   * video visits are live calls. Answers about storage and video follow it.
   */
  server?: boolean;
}

/** Icons the UI's registry is guaranteed to have. */
export const ASSISTANT_ICONS = [
  'calendar-plus',
  'calendar-clock',
  'calendar-x',
  'calendar-check',
  'search',
  'stethoscope',
  'user-round',
  'users',
  'file-text',
  'pill',
  'bell',
  'credit-card',
  'video',
  'map-pin',
  'hospital',
  'phone',
  'siren',
  'ambulance',
  'life-buoy',
  'languages',
  'accessibility',
  'heart-pulse',
  'heart-handshake',
  'clock',
  'message-circle',
  'circle-help',
  'settings',
  'shield-check',
  'activity',
  'clipboard-list',
  'user-plus',
  'chart-column',
  'star',
  'sparkles',
  'info',
  'triangle-alert',
  'upload',
  'route',
] as const;
export type AssistantIcon = (typeof ASSISTANT_ICONS)[number];

/** A tappable button under a reply, or in the quick-action row. */
export interface AssistantAction {
  /** Localized label. */
  label: string;
  icon?: AssistantIcon;
  /**
   * navigate: value is an app route (may include a query string)
   * prompt:   value is text sent as if the user typed it
   * call:     value is a phone number (rendered as a tel: link)
   * tour:     starts the onboarding tour; value is the tour id ("main")
   */
  kind: 'navigate' | 'prompt' | 'call' | 'tour';
  value: string;
  /** 'danger' is reserved for emergency calls. */
  tone?: 'primary' | 'default' | 'danger';
}

export type AssistantSeverity = 'normal' | 'caution' | 'emergency';

export interface AssistantReply {
  /** Matched intent id, e.g. "booking.how", "safety.emergency", "fallback". */
  intent: string;
  severity: AssistantSeverity;
  /** Short paragraphs of plain text: no HTML, no markdown. */
  paragraphs: string[];
  bullets?: string[];
  actions?: AssistantAction[];
  /** Follow-up questions shown as chips; tapping one sends it as a message. */
  suggestions?: string[];
  /** Health-related reply: the UI shows the "informational helper, not a doctor" note. */
  showDisclaimer?: boolean;
}

export interface AssistantProvider {
  readonly id: string;
  /** First message when the chat opens. */
  greeting(ctx: AssistantContext): AssistantReply;
  /** Role-aware shortcuts shown above the input. */
  quickActions(ctx: AssistantContext): AssistantAction[];
  /** Answer a message. May return a Promise for future remote providers. */
  reply(message: string, ctx: AssistantContext): AssistantReply | Promise<AssistantReply>;
}

/** App routes the assistant may link to. Doctor search accepts ?specialization=<id>&mode=video&q=<text>. */
export const ASSISTANT_ROUTES = {
  guest: {
    home: '/',
    doctors: '/doctors',
    specializations: '/specializations',
    hospitals: '/hospitals',
    help: '/help',
    login: '/login',
    register: '/register',
  },
  patient: {
    dashboard: '/patient/dashboard',
    doctors: '/patient/doctors',
    appointments: '/patient/appointments',
    payments: '/patient/payments',
    family: '/patient/family',
    profile: '/patient/profile',
    records: '/patient/records',
    reminders: '/patient/reminders',
    notifications: '/patient/notifications',
    reviews: '/patient/reviews',
    consultations: '/patient/consultations',
    hospitals: '/patient/hospitals',
    settings: '/patient/settings',
    help: '/patient/help',
  },
  doctor: {
    dashboard: '/doctor/dashboard',
    appointments: '/doctor/appointments',
    requests: '/doctor/requests',
    availability: '/doctor/availability',
    patients: '/doctor/patients',
    prescriptions: '/doctor/prescriptions',
    followUps: '/doctor/follow-ups',
    reviews: '/doctor/reviews',
    profile: '/doctor/profile',
    settings: '/doctor/settings',
  },
  admin: {
    dashboard: '/admin/dashboard',
    doctors: '/admin/doctors',
    addDoctor: '/admin/doctors/new',
    patients: '/admin/patients',
    appointments: '/admin/appointments',
    specializations: '/admin/specializations',
    reports: '/admin/reports',
    activity: '/admin/activity',
    users: '/admin/users',
    settings: '/admin/settings',
  },
} as const;

/** Real, free public helplines in India. */
export const HELPLINES = {
  emergency: '112',
  ambulance: '108',
  /** Tele-MANAS, the national mental-health helpline. */
  mentalHealth: '14416',
} as const;
