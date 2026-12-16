import { Routes } from '@angular/router';

export default [
  {
    path: '',
    loadComponent: () => import('./admin-layout').then((m) => m.AdminLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Admin Dashboard', loadComponent: () => import('@features/admin/dashboard-page').then((m) => m.AdminDashboardPage) },
      { path: 'doctors', title: 'Manage Doctors', loadComponent: () => import('@features/admin/doctors-page').then((m) => m.AdminDoctorsPage) },
      { path: 'doctors/new', title: 'Add Doctor', loadComponent: () => import('@features/admin/doctor-edit-page').then((m) => m.AdminDoctorEditPage) },
      { path: 'doctors/:id', title: 'Edit Doctor', loadComponent: () => import('@features/admin/doctor-edit-page').then((m) => m.AdminDoctorEditPage) },
      { path: 'patients', title: 'Manage Patients', loadComponent: () => import('@features/admin/patients-page').then((m) => m.AdminPatientsPage) },
      { path: 'appointments', title: 'Manage Appointments', loadComponent: () => import('@features/admin/appointments-page').then((m) => m.AdminAppointmentsPage) },
      { path: 'specializations', title: 'Specializations', loadComponent: () => import('@features/admin/specializations-page').then((m) => m.AdminSpecializationsPage) },
      { path: 'reports', title: 'Reports', loadComponent: () => import('@features/admin/reports-page').then((m) => m.ReportsPage) },
      { path: 'activity', title: 'Platform Activity', loadComponent: () => import('@features/admin/activity-page').then((m) => m.ActivityPage) },
      { path: 'users', title: 'User Accounts', loadComponent: () => import('@features/admin/users-page').then((m) => m.UsersPage) },
      { path: 'notifications', title: 'Notifications', loadComponent: () => import('@features/notifications/notifications-page').then((m) => m.NotificationsPage) },
      { path: 'settings', title: 'Settings', loadComponent: () => import('@features/settings/settings-page').then((m) => m.SettingsPage) },
      { path: 'help', title: 'Help & Support', loadComponent: () => import('@features/help/help-page').then((m) => m.HelpPage) },
    ],
  },
] satisfies Routes;
