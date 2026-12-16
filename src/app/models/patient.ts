import { BloodGroup, Gender, ID, ISODate, ISODateTime } from './common';

export interface EmergencyContact {
  name: string;
  relation: string;
  phone: string;
}

export interface InsuranceInfo {
  /** Fictional provider name. */
  provider: string;
  policyNo: string;
  validTill?: ISODate;
}

export interface Patient {
  id: ID;
  userId?: ID;
  name: string;
  gender: Gender;
  dob: ISODate;
  phone: string;
  email: string;
  city: string;
  address?: string;
  bloodGroup?: BloodGroup;
  heightCm?: number;
  weightKg?: number;
  /** Patient-reported. */
  allergies: string[];
  /** Patient-reported long-term conditions. */
  conditions: string[];
  /** Patient-reported current medications. */
  currentMedications: string[];
  emergencyContact?: EmergencyContact;
  insurance?: InsuranceInfo;
  createdAt: ISODateTime;
  status: 'active' | 'inactive';
}

export type Relation = 'spouse' | 'child' | 'parent' | 'sibling' | 'grandparent' | 'other';

/** A dependant managed from a patient's account. */
export interface FamilyMember {
  id: ID;
  /** The account holder's patient id. */
  ownerId: ID;
  name: string;
  relation: Relation;
  gender: Gender;
  dob: ISODate;
  phone?: string;
  bloodGroup?: BloodGroup;
  allergies: string[];
  conditions: string[];
  createdAt: ISODateTime;
}
