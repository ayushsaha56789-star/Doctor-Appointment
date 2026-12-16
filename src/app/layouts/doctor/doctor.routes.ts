import { Routes } from '@angular/router';

export default [
  {
    path: '',
    loadComponent: () => import('./doctor-layout').then((m) => m.DoctorLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Doctor Dashboard', loadComponent: () => import('@features/doctor-portal/dashboard-page').then((m) => m.DoctorDashboardPage) },
      { path: 'appointments', title: 'Appointments', loadComponent: () => import('@features/doctor-portal/appointments-page').then((m) => m.DoctorAppointmentsPage) },
      { path: 'requests', title: 'Appointment Requests', loadComponent: () => import('@features/doctor-portal/requests-page').then((m) => m.DoctorRequestsPage) },
      { path: 'availability', title: 'Availability', loadComponent: () => import('@features/doctor-portal/availability-page').then((m) => m.AvailabilityPage) },
      { path: 'patients', title: 'Patients', loadComponent: () => import('@features/doctor-portal/patients-page').then((m) => m.DoctorPatientsPage) },
      { path: 'patients/:id', title: 'Patient Details', loadComponent: () => import('@features/doctor-portal/patient-detail-page').then((m) => m.DoctorPatientDetailPage) },
      { path: 'consult/:appointmentId', title: 'Consultation', loadComponent: () => import('@features/doctor-portal/consult-page').then((m) => m.DoctorConsultPage) },
      { path: 'prescriptions', title: 'Prescriptions', loadComponent: () => import('@features/doctor-portal/prescriptions-page').then((m) => m.DoctorPrescriptionsPage) },
      { path: 'follow-ups', title: 'Follow-ups', loadComponent: () => import('@features/doctor-portal/follow-ups-page').then((m) => m.FollowUpsPage) },
      { path: 'reviews', title: 'Ratings & Reviews', loadComponent: () => import('@features/doctor-portal/reviews-page').then((m) => m.DoctorReviewsPage) },
      { path: 'profile', title: 'My Doctor Profile', loadComponent: () => import('@features/doctor-portal/profile-page').then((m) => m.DoctorProfileEditPage) },
      { path: 'notifications', title: 'Notifications', loadComponent: () => import('@features/notifications/notifications-page').then((m) => m.NotificationsPage) },
      { path: 'settings', title: 'Settings', loadComponent: () => import('@features/settings/settings-page').then((m) => m.SettingsPage) },
      { path: 'help', title: 'Help & Support', loadComponent: () => import('@features/help/help-page').then((m) => m.HelpPage) },
    ],
  },
] satisfies Routes;
