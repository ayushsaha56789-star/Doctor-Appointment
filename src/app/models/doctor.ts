import { ConsultMode, DayKey, ID, ISODate, L10n, TimeRange } from './common';
import { SpecializationId } from './specialization';

/** Working hours per weekday; a day with no ranges (or missing) is a day off. */
export type WeeklySchedule = Partial<Record<DayKey, TimeRange[]>>;

export type DoctorStatus = 'active' | 'pending' | 'inactive';

export type PortraitHair =
  | 'short'
  | 'side-part'
  | 'buzz'
  | 'bald'
  | 'curly'
  | 'long'
  | 'bun'
  | 'bob'
  | 'ponytail'
  | 'turban'
  | 'hijab';
export type PortraitHairColor = 'black' | 'dark-brown' | 'brown' | 'grey' | 'white';
export type PortraitFacialHair = 'none' | 'stubble' | 'beard' | 'moustache';
export type PortraitBg = 'teal' | 'blue' | 'green' | 'amber' | 'purple' | 'pink' | 'navy';

/** Inputs for the locally generated illustrated portrait (no photos needed). */
export interface PortraitSeed {
  /** 1 (lightest) … 6 (deepest). */
  skin: 1 | 2 | 3 | 4 | 5 | 6;
  hair: PortraitHair;
  hairColor: PortraitHairColor;
  facialHair: PortraitFacialHair;
  glasses: boolean;
  bindi?: boolean;
  bg: PortraitBg;
}

export interface Education {
  degree: string;
  institute: string;
  year: number;
}

export interface ExperienceItem {
  role: string;
  place: string;
  from: number;
  /** Absent = present. */
  to?: number;
}

export interface Doctor {
  id: ID;
  /** Linked login, when the doctor has one. */
  userId?: ID;
  /** Includes the "Dr." prefix. */
  name: string;
  gender: 'male' | 'female';
  specializationId: SpecializationId;
  subSpecialty?: string;
  qualifications: string[];
  /** Fictional registration number, e.g. "DEMO-KA-2011-48213". */
  registrationNo: string;
  experienceYears: number;
  /** Language names in English, e.g. ["English", "Hindi", "Kannada"]. */
  languages: string[];
  hospitalId: ID;
  /** In-person fee, INR. */
  fee: number;
  /** Video fee, INR; absent when video consults aren't offered. */
  videoFee?: number;
  modes: ConsultMode[];
  /** Historical aggregate (one decimal). Updated when new reviews arrive. */
  rating: number;
  reviewCount: number;
  patientsServed: number;
  bio: L10n;
  /** Conditions and areas of focus. */
  expertise: string[];
  /** Procedures and services offered. */
  services: string[];
  education: Education[];
  experience: ExperienceItem[];
  awards: string[];
  schedule: WeeklySchedule;
  slotMinutes: 15 | 20 | 30;
  /** Leave / unavailable dates. */
  blockedDates: ISODate[];
  /** true: bookings are confirmed at once. false: they wait for the doctor to accept. */
  instantBooking: boolean;
  acceptingNewPatients: boolean;
  status: DoctorStatus;
  joinedAt: ISODate;
  portrait: PortraitSeed;
  /** Optional real photo, e.g. "images/doctors/d1.jpg" (served from public/). */
  photoUrl?: string;
  featured?: boolean;
  /**
   * Browser-only demo: suspending the doctor's account took them off the site, so reactivating
   * it brings them back (as `doctors.active_before_suspension` does on the server).
   */
  activeBeforeSuspension?: boolean;
}
