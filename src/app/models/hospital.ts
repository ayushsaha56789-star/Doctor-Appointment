import { ID, L10n } from './common';
import { SpecializationId } from './specialization';

export type HospitalKind = 'multi-specialty' | 'clinic' | 'diagnostic' | 'maternity' | 'eye-care' | 'dental';

export type HospitalFacility =
  | 'emergency'
  | 'icu'
  | 'nicu'
  | 'pharmacy'
  | 'lab'
  | 'radiology'
  | 'blood-bank'
  | 'ambulance'
  | 'parking'
  | 'cafeteria'
  | 'wheelchair'
  | 'insurance-desk'
  | 'wifi';

export interface Hospital {
  id: ID;
  /** Fictional name. */
  name: string;
  kind: HospitalKind;
  address: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
  lat: number;
  lng: number;
  /** Deliberately non-dialable demo number, e.g. "+91 00000 10101". */
  phone: string;
  emergency: boolean;
  open24x7: boolean;
  /** Human-readable hours, e.g. "Mon–Sat · 8:00 AM – 9:00 PM". */
  timings: string;
  beds?: number;
  rating: number;
  reviewCount: number;
  specializations: SpecializationId[];
  facilities: HospitalFacility[];
  established: number;
  description: L10n;
}
