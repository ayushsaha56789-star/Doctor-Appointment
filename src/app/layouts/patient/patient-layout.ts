import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppShell } from '@layouts/shell/app-shell';
import type { ShellConfig } from '@layouts/shell/shell.types';

const PATIENT_SHELL: ShellConfig = {
  role: 'patient',
  profileLink: '/patient/profile',
  cta: { label: 'shell.nav.bookCta', icon: 'calendar-check', link: '/patient/doctors' },
  bottom: ['dashboard', 'doctors', 'appointments', 'records'],
  groups: [
    {
      label: 'shell.group.overview',
      items: [{ id: 'dashboard', label: 'nav.dashboard', short: 'nav.home', icon: 'layout-dashboard', link: '/patient/dashboard' }],
    },
    {
      label: 'shell.group.care',
      items: [
        {
          id: 'doctors',
          label: 'nav.findDoctors',
          short: 'shell.nav.doctors',
          icon: 'search',
          link: '/patient/doctors',
          match: ['/patient/book', '/patient/booking', '/patient/specializations'],
        },
        { id: 'appointments', label: 'shell.nav.appointments', icon: 'calendar-check', link: '/patient/appointments', tour: 'appointments' },
        { id: 'consultations', label: 'shell.nav.consultations', icon: 'video', link: '/patient/consultations' },
        { id: 'records', label: 'shell.nav.records', short: 'shell.nav.recordsShort', icon: 'folder', link: '/patient/records', tour: 'records' },
        { id: 'reminders', label: 'shell.nav.reminders', icon: 'alarm-clock', link: '/patient/reminders' },
      ],
    },
    {
      label: 'shell.group.family',
      items: [
        { id: 'family', label: 'shell.nav.family', icon: 'users', link: '/patient/family' },
        { id: 'payments', label: 'shell.nav.payments', icon: 'credit-card', link: '/patient/payments' },
        { id: 'reviews', label: 'shell.nav.myReviews', icon: 'star', link: '/patient/reviews' },
        { id: 'hospitals', label: 'nav.hospitals', icon: 'hospital', link: '/patient/hospitals' },
      ],
    },
    {
      label: 'shell.group.account',
      items: [
        { id: 'notifications', label: 'nav.notifications', icon: 'bell', link: '/patient/notifications', badgeTone: 'info', badgeLabel: 'shell.badge.unread' },
        { id: 'help', label: 'nav.help', icon: 'life-buoy', link: '/patient/help' },
        { id: 'settings', label: 'nav.settings', icon: 'settings', link: '/patient/settings', match: ['/patient/profile'] },
      ],
    },
  ],
};

/** Patient area: the shared app shell with the patient navigation. */
@Component({
  selector: 'me-patient-layout',
  imports: [RouterOutlet, AppShell],
  template: `<me-app-shell [config]="config"><router-outlet /></me-app-shell>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PatientLayout {
  protected readonly config = PATIENT_SHELL;
}
