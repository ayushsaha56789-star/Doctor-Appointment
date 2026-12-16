import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppShell } from '@layouts/shell/app-shell';
import type { ShellConfig } from '@layouts/shell/shell.types';
import { UserService } from '@services/user.service';

/** Admin area: the shared app shell with the admin navigation. */
@Component({
  selector: 'me-admin-layout',
  imports: [RouterOutlet, AppShell],
  template: `<me-app-shell [config]="config"><router-outlet /></me-app-shell>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminLayout {
  private readonly users = inject(UserService);

  protected readonly config: ShellConfig = {
    role: 'admin',
    // Admins have no separate profile page; their account lives in Settings.
    profileLink: '/admin/settings',
    bottom: ['dashboard', 'doctors', 'appointments', 'reports'],
    groups: [
      {
        label: 'shell.group.overview',
        items: [{ id: 'dashboard', label: 'nav.dashboard', short: 'nav.home', icon: 'layout-dashboard', link: '/admin/dashboard' }],
      },
      {
        label: 'shell.group.manage',
        items: [
          {
            id: 'doctors',
            label: 'shell.nav.doctors',
            icon: 'stethoscope',
            link: '/admin/doctors',
            badge: () => this.users.stats().pendingDoctors,
            badgeTone: 'alert',
            badgeLabel: 'shell.badge.pending',
          },
          { id: 'patients', label: 'shell.nav.patients', icon: 'users', link: '/admin/patients' },
          { id: 'appointments', label: 'shell.nav.appointments', icon: 'calendar-check', link: '/admin/appointments' },
          { id: 'specializations', label: 'nav.specializations', icon: 'heart-pulse', link: '/admin/specializations' },
          { id: 'users', label: 'shell.nav.users', icon: 'user-cog', link: '/admin/users' },
        ],
      },
      {
        label: 'shell.group.insights',
        items: [
          { id: 'reports', label: 'shell.nav.reports', icon: 'chart-column', link: '/admin/reports' },
          { id: 'activity', label: 'shell.nav.activity', icon: 'activity', link: '/admin/activity' },
        ],
      },
      {
        label: 'shell.group.account',
        items: [
          { id: 'notifications', label: 'nav.notifications', icon: 'bell', link: '/admin/notifications', badgeTone: 'info', badgeLabel: 'shell.badge.unread' },
          { id: 'help', label: 'nav.help', icon: 'life-buoy', link: '/admin/help' },
          { id: 'settings', label: 'nav.settings', icon: 'settings', link: '/admin/settings' },
        ],
      },
    ],
  };
}
