import { Routes } from '@angular/router';
import { soon } from '@shared/utils/route-utils';

export default [
  {
    path: '',
    loadComponent: () => import('./doctor-layout').then((m) => m.DoctorLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Doctor Dashboard', ...soon(8) },
      { path: 'appointments', title: 'Appointments', ...soon(8) },
      { path: 'requests', title: 'Appointment Requests', ...soon(8) },
      { path: 'availability', title: 'Availability', ...soon(8) },
      { path: 'patients', title: 'Patients', ...soon(8) },
      { path: 'patients/:id', title: 'Patient Details', ...soon(8) },
      { path: 'consult/:appointmentId', title: 'Consultation', ...soon(8) },
      { path: 'prescriptions', title: 'Prescriptions', ...soon(8) },
      { path: 'follow-ups', title: 'Follow-ups', ...soon(8) },
      { path: 'reviews', title: 'Ratings & Reviews', ...soon(8) },
      { path: 'profile', title: 'My Doctor Profile', ...soon(8) },
      { path: 'settings', title: 'Settings', ...soon(13) },
    ],
  },
] satisfies Routes;
