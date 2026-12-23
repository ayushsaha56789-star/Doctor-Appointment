import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from '@guards/auth.guards';

export const routes: Routes = [
  // Public website
  {
    path: '',
    loadComponent: () => import('@layouts/public/public-layout').then((m) => m.PublicLayout),
    children: [
      { path: '', title: 'Your Health, Our Priority', loadComponent: () => import('@features/home/home-page').then((m) => m.HomePage) },
      { path: 'doctors', title: 'Find Doctors', loadComponent: () => import('@features/doctors/doctor-search-page').then((m) => m.DoctorSearchPage) },
      { path: 'doctors/:id', title: 'Doctor Profile', loadComponent: () => import('@features/doctors/doctor-profile-page').then((m) => m.DoctorProfilePage) },
      { path: 'specializations', title: 'Specializations', loadComponent: () => import('@features/doctors/specializations-page').then((m) => m.SpecializationsPage) },
      { path: 'hospitals', title: 'Nearby Hospitals & Clinics', loadComponent: () => import('@features/hospitals/hospitals-page').then((m) => m.HospitalsPage) },
      { path: 'help', title: 'Help & Support', loadComponent: () => import('@features/help/help-page').then((m) => m.HelpPage) },
      { path: 'access-denied', title: 'Access denied', loadComponent: () => import('@features/errors/access-denied-page').then((m) => m.AccessDeniedPage) },
      { path: 'kit', title: 'UI Kit', loadComponent: () => import('@features/kit/kit-page').then((m) => m.KitPage) },
    ],
  },
  // Authentication (signed-in users are sent to their dashboard)
  {
    path: '',
    loadComponent: () => import('@layouts/auth/auth-layout').then((m) => m.AuthLayout),
    children: [
      { path: 'login', title: 'Log in', canMatch: [guestGuard], loadComponent: () => import('@features/auth/login-page').then((m) => m.LoginPage) },
      { path: 'register', title: 'Create account', canMatch: [guestGuard], loadComponent: () => import('@features/auth/register-page').then((m) => m.RegisterPage) },
      {
        path: 'forgot-password',
        title: 'Reset password',
        canMatch: [guestGuard],
        loadComponent: () => import('@features/auth/forgot-password-page').then((m) => m.ForgotPasswordPage),
      },
      // Opened from a reset link, possibly while signed in: the reset ends that sign-in too.
      {
        path: 'reset-password',
        title: 'Choose a new password',
        loadComponent: () => import('@features/auth/reset-password-page').then((m) => m.ResetPasswordPage),
      },
    ],
  },
  // Role areas
  { path: 'patient', canActivate: [roleGuard('patient')], loadChildren: () => import('@layouts/patient/patient.routes') },
  { path: 'doctor', canActivate: [roleGuard('doctor')], loadChildren: () => import('@layouts/doctor/doctor.routes') },
  { path: 'admin', canActivate: [roleGuard('admin')], loadChildren: () => import('@layouts/admin/admin.routes') },
  // Full-screen online consultation (patient and doctor)
  {
    path: 'consultation/:id',
    title: 'Online Consultation',
    canActivate: [authGuard],
    loadComponent: () => import('@features/consultation/consultation-room-page').then((m) => m.ConsultationRoomPage),
  },
  {
    path: '',
    loadComponent: () => import('@layouts/public/public-layout').then((m) => m.PublicLayout),
    children: [{ path: '**', title: 'Page not found', loadComponent: () => import('@features/errors/not-found-page').then((m) => m.NotFoundPage) }],
  },
];
