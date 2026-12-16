import type { Role } from '@models';

export interface ErrorLink {
  label: string;
  hint: string;
  icon: string;
  tone: string;
  link: string;
}

/** Three useful places to go next, matched to who is looking. */
export function errorLinksFor(role: Role | null | undefined): ErrorLink[] {
  if (role === 'doctor') {
    return [
      { label: 'err.link.appointments', hint: 'err.link.appointmentsHint', icon: 'calendar-check', tone: 'blue', link: '/doctor/appointments' },
      { label: 'err.link.patients', hint: 'err.link.patientsHint', icon: 'users', tone: 'green', link: '/doctor/patients' },
      { label: 'err.link.help', hint: 'err.link.helpHint', icon: 'life-buoy', tone: 'amber', link: '/doctor/help' },
    ];
  }
  if (role === 'admin') {
    return [
      { label: 'err.link.manageDoctors', hint: 'err.link.manageDoctorsHint', icon: 'stethoscope', tone: 'blue', link: '/admin/doctors' },
      { label: 'err.link.reports', hint: 'err.link.reportsHint', icon: 'chart-column', tone: 'purple', link: '/admin/reports' },
      { label: 'err.link.help', hint: 'err.link.helpHint', icon: 'life-buoy', tone: 'amber', link: '/admin/help' },
    ];
  }
  const base = role === 'patient' ? '/patient' : '';
  return [
    { label: 'err.link.doctors', hint: 'err.link.doctorsHint', icon: 'search', tone: 'green', link: `${base}/doctors` },
    { label: 'err.link.specializations', hint: 'err.link.specializationsHint', icon: 'heart-pulse', tone: 'pink', link: `${base}/specializations` },
    { label: 'err.link.help', hint: 'err.link.helpHint', icon: 'life-buoy', tone: 'amber', link: `${base}/help` },
  ];
}
