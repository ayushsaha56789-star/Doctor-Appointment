import { Routes } from '@angular/router';
import { soon } from '@shared/utils/route-utils';

export const routes: Routes = [
  // Public website
  {
    path: '',
    loadComponent: () => import('@layouts/public/public-layout').then((m) => m.PublicLayout),
    children: [
      { path: '', title: 'Your Health, Our Priority', ...soon(3) },
      { path: 'doctors', title: 'Find Doctors', ...soon(6) },
      { path: 'doctors/:id', title: 'Doctor Profile', ...soon(6) },
      { path: 'specializations', title: 'Specializations', ...soon(6) },
      { path: 'hospitals', title: 'Nearby Hospitals & Clinics', ...soon(12) },
      { path: 'help', title: 'Help & Support', ...soon(13) },
      { path: 'kit', title: 'UI Kit', loadComponent: () => import('@features/kit/kit-page').then((m) => m.KitPage) },
    ],
  },
  // Authentication
  {
    path: '',
    loadComponent: () => import('@layouts/auth/auth-layout').then((m) => m.AuthLayout),
    children: [
      { path: 'login', title: 'Log in', ...soon(4) },
      { path: 'register', title: 'Create account', ...soon(4) },
      { path: 'forgot-password', title: 'Reset password', ...soon(4) },
    ],
  },
  // Role areas
  { path: 'patient', loadChildren: () => import('@layouts/patient/patient.routes') },
  { path: 'doctor', loadChildren: () => import('@layouts/doctor/doctor.routes') },
  { path: 'admin', loadChildren: () => import('@layouts/admin/admin.routes') },
  // Full-screen online consultation (patient and doctor)
  { path: 'consultation/:id', title: 'Online Consultation', ...soon(12) },
  { path: '**', title: 'Page not found', ...soon(4) },
];
