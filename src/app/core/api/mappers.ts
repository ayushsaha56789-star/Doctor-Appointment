import type { Doctor, Hospital, Patient, User } from '@models';
import type { AccountView, DoctorProfileView, ProfileView } from './api-types';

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

/** A public profile as the app's `Doctor`: only active doctors are public, and leave dates are not. */
export function toDoctor(view: DoctorProfileView): { doctor: Doctor; hospital: Hospital } {
  const { specialist: _specialist, hospital, nextSlot: _nextSlot, ...rest } = view;
  return { doctor: { ...rest, blockedDates: [], status: 'active' }, hospital };
}
