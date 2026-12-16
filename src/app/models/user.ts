import { ID, ISODateTime, Role } from './common';

export interface User {
  id: ID;
  role: Role;
  name: string;
  email: string;
  phone: string;
  /**
   * Prototype only: kept in plain text in the browser's localStorage so the demo
   * works without a server. A real backend must hash passwords server-side.
   */
  password: string;
  status: 'active' | 'suspended';
  createdAt: ISODateTime;
  lastLoginAt?: ISODateTime;
  /** Set for role 'patient'. */
  patientId?: ID;
  /** Set for role 'doctor'. */
  doctorId?: ID;
  /** Has finished (or skipped) the onboarding tour. */
  onboarded?: boolean;
}

/** The session stored after a successful login. */
export interface Session {
  userId: ID;
  role: Role;
  name: string;
  startedAt: ISODateTime;
  remember: boolean;
}
