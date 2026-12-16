import { Routes } from '@angular/router';
import { soon } from '@shared/utils/route-utils';

export default [
  {
    path: '',
    loadComponent: () => import('./patient-layout').then((m) => m.PatientLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Dashboard', ...soon(5) },
      { path: 'doctors', title: 'Find Doctors', ...soon(6) },
      { path: 'doctors/:id', title: 'Doctor Profile', ...soon(6) },
      { path: 'book/:doctorId', title: 'Book Appointment', ...soon(7) },
      { path: 'booking/:id/confirmed', title: 'Booking Confirmed', ...soon(7) },
      { path: 'appointments', title: 'My Appointments', ...soon(7) },
      { path: 'appointments/:id', title: 'Appointment Details', ...soon(7) },
      { path: 'payments', title: 'Payments', ...soon(7) },
      { path: 'family', title: 'Family Members', ...soon(5) },
      { path: 'profile', title: 'My Profile', ...soon(5) },
      { path: 'records', title: 'Medical Records', ...soon(11) },
      { path: 'reminders', title: 'Reminders', ...soon(11) },
      { path: 'notifications', title: 'Notifications', ...soon(11) },
      { path: 'reviews', title: 'My Reviews', ...soon(11) },
      { path: 'consultations', title: 'Online Consultations', ...soon(12) },
      { path: 'hospitals', title: 'Nearby Hospitals & Clinics', ...soon(12) },
      { path: 'settings', title: 'Settings', ...soon(13) },
      { path: 'help', title: 'Help & Support', ...soon(13) },
    ],
  },
] satisfies Routes;
