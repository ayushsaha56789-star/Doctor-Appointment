import { Routes } from '@angular/router';
import { soon } from '@shared/utils/route-utils';

export default [
  {
    path: '',
    loadComponent: () => import('./admin-layout').then((m) => m.AdminLayout),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', title: 'Admin Dashboard', ...soon(9) },
      { path: 'doctors', title: 'Manage Doctors', ...soon(9) },
      { path: 'doctors/new', title: 'Add Doctor', ...soon(9) },
      { path: 'doctors/:id', title: 'Edit Doctor', ...soon(9) },
      { path: 'patients', title: 'Manage Patients', ...soon(9) },
      { path: 'appointments', title: 'Manage Appointments', ...soon(9) },
      { path: 'specializations', title: 'Specializations', ...soon(9) },
      { path: 'reports', title: 'Reports', ...soon(9) },
      { path: 'activity', title: 'Platform Activity', ...soon(9) },
      { path: 'users', title: 'User Accounts', ...soon(9) },
      { path: 'settings', title: 'Settings', ...soon(13) },
    ],
  },
] satisfies Routes;
