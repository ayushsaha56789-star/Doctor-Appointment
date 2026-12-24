import type { AppNotification, Appointment, Doctor, DoctorStatus, Hospital, ID, Patient, Payment, Specialization, User } from '@models';
import type {
  AccountView,
  AppointmentView,
  DoctorCardView,
  DoctorProfileView,
  HospitalView,
  NotificationView,
  PaymentView,
  ProfileView,
  SpecializationView,
} from './api-types';

/** The server's account as the app's `User` (without a password: the server keeps only its hash). */
export function toUser(a: AccountView): User {
  return {
    id: a.id,
    role: a.role,
    name: a.name,
    email: a.email,
    phone: a.phone,
    status: a.status,
    createdAt: a.createdAt,
    lastLoginAt: a.lastLoginAt,
    patientId: a.patientId,
    doctorId: a.doctorId,
    onboarded: a.onboarded,
  };
}

/** The profile is the app's `Patient`; it keeps `version`, which saving it sends back. */
export function toPatient(p: ProfileView): Patient {
  return p;
}

/** The server lists only specializations in use. */
export function toSpecialization(view: SpecializationView): Specialization {
  const { doctorCount: _doctorCount, ...rest } = view;
  return { ...rest, active: true };
}

export function toHospital(view: HospitalView): Hospital {
  const { timeZone: _timeZone, doctorCount: _doctorCount, ...rest } = view;
  return rest;
}

/**
 * A doctor's profile as the app's `Doctor`. Only active doctors are public, except to
 * themselves (`status`); leave dates are not public, so those the app already knows
 * (`known`, the doctor's own) are kept.
 */
export function toDoctor(view: DoctorProfileView, status: DoctorStatus = 'active', known?: Doctor): { doctor: Doctor; hospital: Hospital } {
  const { specialist: _specialist, hospital, nextSlot: _nextSlot, nextSlots: _nextSlots, ...rest } = view;
  const doctor: Doctor = { ...rest, blockedDates: known?.blockedDates ?? [], status };
  if (known?.userId) doctor.userId = known.userId;
  return { doctor, hospital: toHospital(hospital) };
}

/** What a search result does not carry, until the profile is read. */
const PROFILE_ONLY: Pick<
  Doctor,
  'registrationNo' | 'bio' | 'expertise' | 'services' | 'education' | 'experience' | 'awards' | 'schedule' | 'slotMinutes' | 'blockedDates' | 'joinedAt'
> = {
  registrationNo: '',
  bio: { en: '', hi: '' },
  expertise: [],
  services: [],
  education: [],
  experience: [],
  awards: [],
  schedule: {},
  slotMinutes: 30,
  blockedDates: [],
  joinedAt: '',
};

/**
 * A search result as the app's `Doctor`: what the card shows, on top of the profile
 * already read (`known`), or empty profile fields until it is.
 */
export function fromCard(card: DoctorCardView, known?: Doctor): Doctor {
  return {
    ...(known ?? PROFILE_ONLY),
    id: card.id,
    name: card.name,
    gender: card.gender,
    specializationId: card.specializationId,
    subSpecialty: card.subSpecialty,
    qualifications: card.qualifications,
    experienceYears: card.experienceYears,
    languages: card.languages,
    hospitalId: card.hospitalId,
    fee: card.fee,
    videoFee: card.videoFee,
    modes: card.modes,
    rating: card.rating,
    reviewCount: card.reviewCount,
    patientsServed: card.patientsServed,
    instantBooking: card.instantBooking,
    acceptingNewPatients: card.acceptingNewPatients,
    portrait: card.portrait,
    featured: card.featured,
    status: 'active',
  };
}

/** An appointment as the app keeps it: the names come from the catalogue, and the times are wall-clock. */
export function toAppointment(view: AppointmentView): Appointment {
  const { doctorName: _doctor, hospitalName: _hospital, startsAt: _start, endsAt: _end, ...appointment } = view;
  return appointment;
}

/** A payment as the app keeps it; the booking and names come from the appointment and the catalogue. */
export function toPayment(view: PaymentView): Payment {
  const { appointmentCode: _code, patientName: _patient, doctorName: _doctor, ...payment } = view;
  return { ...payment, simulated: true };
}

/** A notification as the app keeps it, with its owner (the signed-in account). */
export function toNotification(view: NotificationView, userId: ID): AppNotification {
  return { ...view, userId, priority: view.priority ?? 'normal' };
}
