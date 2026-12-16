/**
 * Booking rules shared by the booking flow, help center and MediAssist.
 * All payments in this prototype are simulated.
 */
export const POLICIES = {
  /** Flat platform fee added to every booking (INR). */
  platformFee: 49,
  /** How far ahead patients can book. */
  bookingWindowDays: 30,
  /** Each appointment can be rescheduled at most this many times… */
  maxReschedules: 2,
  /** …and no later than this many hours before it starts. */
  rescheduleCutoffHours: 2,
  /** Cancel at least this many hours before for a full (simulated) refund. */
  freeCancelHours: 4,
  /** Share of the consultation fee refunded for later cancellations. */
  lateCancelRefundPercent: 0,
  /** Doctors who don't confirm instantly must respond within this many hours; rejected requests are fully refunded. */
  requestResponseHours: 24,
  /** Patients can join a video consultation this many minutes early. */
  videoJoinEarlyMinutes: 10,
  /** Reviews can be written up to this many days after a completed visit. */
  reviewWindowDays: 30,
} as const;
