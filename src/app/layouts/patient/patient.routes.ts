import { Routes } from '@angular/router';

export default [
  {
    path: '',
    loadComponent: () => import('./patient-layout').then((m) => m.PatientLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Dashboard', loadComponent: () => import('@features/patient/dashboard-page').then((m) => m.PatientDashboardPage) },
      { path: 'doctors', title: 'Find Doctors', loadComponent: () => import('@features/doctors/doctor-search-page').then((m) => m.DoctorSearchPage) },
      { path: 'doctors/:id', title: 'Doctor Profile', loadComponent: () => import('@features/doctors/doctor-profile-page').then((m) => m.DoctorProfilePage) },
      { path: 'specializations', title: 'Specializations', loadComponent: () => import('@features/doctors/specializations-page').then((m) => m.SpecializationsPage) },
      { path: 'book/:doctorId', title: 'Book Appointment', loadComponent: () => import('@features/booking/booking-page').then((m) => m.BookingPage) },
      { path: 'booking/:id/confirmed', title: 'Booking Confirmed', loadComponent: () => import('@features/booking/booking-confirmed-page').then((m) => m.BookingConfirmedPage) },
      { path: 'appointments', title: 'My Appointments', loadComponent: () => import('@features/appointments/my-appointments-page').then((m) => m.MyAppointmentsPage) },
      { path: 'appointments/:id', title: 'Appointment Details', loadComponent: () => import('@features/appointments/appointment-detail-page').then((m) => m.AppointmentDetailPage) },
      { path: 'payments', title: 'Payments', loadComponent: () => import('@features/appointments/payments-page').then((m) => m.PaymentsPage) },
      { path: 'family', title: 'Family Members', loadComponent: () => import('@features/patient/family-page').then((m) => m.FamilyPage) },
      { path: 'profile', title: 'My Profile', loadComponent: () => import('@features/patient/profile-page').then((m) => m.ProfilePage) },
      { path: 'records', title: 'Medical Records', loadComponent: () => import('@features/patient/records-page').then((m) => m.RecordsPage) },
      { path: 'reminders', title: 'Reminders', loadComponent: () => import('@features/patient/reminders-page').then((m) => m.RemindersPage) },
      { path: 'notifications', title: 'Notifications', loadComponent: () => import('@features/notifications/notifications-page').then((m) => m.NotificationsPage) },
      { path: 'reviews', title: 'My Reviews', loadComponent: () => import('@features/patient/my-reviews-page').then((m) => m.MyReviewsPage) },
      { path: 'consultations', title: 'Online Consultations', loadComponent: () => import('@features/consultation/consultations-page').then((m) => m.ConsultationsPage) },
      { path: 'hospitals', title: 'Nearby Hospitals & Clinics', loadComponent: () => import('@features/hospitals/hospitals-page').then((m) => m.HospitalsPage) },
      { path: 'settings', title: 'Settings', loadComponent: () => import('@features/settings/settings-page').then((m) => m.SettingsPage) },
      { path: 'help', title: 'Help & Support', loadComponent: () => import('@features/help/help-page').then((m) => m.HelpPage) },
    ],
  },
] satisfies Routes;
