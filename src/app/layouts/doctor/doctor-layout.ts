import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppShell } from '@layouts/shell/app-shell';
import type { ShellConfig } from '@layouts/shell/shell.types';
import { AppointmentService } from '@services/appointment.service';

/** Doctor area: the shared app shell with the doctor navigation. */
@Component({
  selector: 'me-doctor-layout',
  imports: [RouterOutlet, AppShell],
  template: `<me-app-shell [config]="config"><router-outlet /></me-app-shell>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorLayout {
  private readonly appointments = inject(AppointmentService);

  protected readonly config: ShellConfig = {
    role: 'doctor',
    profileLink: '/doctor/profile',
    bottom: ['dashboard', 'appointments', 'requests', 'patients'],
    groups: [
      {
        label: 'shell.group.overview',
        items: [{ id: 'dashboard', label: 'nav.dashboard', short: 'nav.home', icon: 'layout-dashboard', link: '/doctor/dashboard' }],
      },
      {
        label: 'shell.group.practice',
        items: [
          { id: 'appointments', label: 'shell.nav.appointments', icon: 'calendar-check', link: '/doctor/appointments', match: ['/doctor/consult'] },
          {
            id: 'requests',
            label: 'shell.nav.requests',
            icon: 'inbox',
            link: '/doctor/requests',
            badge: () => this.appointments.doctorRequests().length,
            badgeTone: 'alert',
            badgeLabel: 'shell.badge.pending',
          },
          { id: 'availability', label: 'shell.nav.availability', icon: 'calendar-clock', link: '/doctor/availability' },
          { id: 'patients', label: 'shell.nav.patients', icon: 'users', link: '/doctor/patients' },
        ],
      },
      {
        label: 'shell.group.clinical',
        items: [
          { id: 'prescriptions', label: 'shell.nav.prescriptions', icon: 'file-text', link: '/doctor/prescriptions' },
          { id: 'follow-ups', label: 'shell.nav.followUps', icon: 'repeat', link: '/doctor/follow-ups' },
          { id: 'reviews', label: 'shell.nav.reviews', icon: 'star', link: '/doctor/reviews' },
        ],
      },
      {
        label: 'shell.group.account',
        items: [
          { id: 'profile', label: 'nav.profile', icon: 'circle-user', link: '/doctor/profile' },
          { id: 'notifications', label: 'nav.notifications', icon: 'bell', link: '/doctor/notifications', badgeTone: 'info', badgeLabel: 'shell.badge.unread' },
          { id: 'help', label: 'nav.help', icon: 'life-buoy', link: '/doctor/help' },
          { id: 'settings', label: 'nav.settings', icon: 'settings', link: '/doctor/settings' },
        ],
      },
    ],
  };
}
