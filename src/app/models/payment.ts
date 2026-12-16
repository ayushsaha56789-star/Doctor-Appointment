import { ID, ISODateTime } from './common';

export type PaymentMethod = 'upi' | 'card' | 'netbanking' | 'wallet' | 'pay-later';
export type PaymentStatus = 'success' | 'failed' | 'pending' | 'refunded';

/** A simulated transaction. No money moves and no gateway is contacted. */
export interface Payment {
  id: ID;
  appointmentId: ID;
  patientId: ID;
  doctorId: ID;
  fee: number;
  platformFee: number;
  discount: number;
  /** Demo coupon code applied, if any. */
  coupon?: string;
  amount: number;
  method: PaymentMethod;
  /** e.g. "UPI · demo@okbank" or "Card •••• 4242". */
  methodLabel: string;
  status: PaymentStatus;
  /** Always starts with "SIM-" so it can't be mistaken for a real reference. */
  txnRef: string;
  createdAt: ISODateTime;
  refundedAt?: ISODateTime;
  refundAmount?: number;
  simulated: true;
}
