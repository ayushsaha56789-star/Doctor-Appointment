import type { ActivityLog, Appointment, Doctor, Patient, SupportTicket } from '@models';
import { minutesAgo } from './mock-time';
import { counter } from './seed-utils';

/**
 * About 30 audit-log entries, newest first. Appointment entries are derived from
 * real seed appointments so their targets and times line up.
 */
export function createActivity(appointments: Appointment[], doctors: Doctor[], patients: Patient[]): ActivityLog[] {
  const nextId = counter('act');
  const doctorName = new Map(doctors.map((d) => [d.id, d.name]));
  const patientName = new Map(patients.map((p) => [p.id, p.name]));
  const logs: Omit<ActivityLog, 'id'>[] = [];

  // Appointment events from the 14 most recently changed appointments.
  const recent = [...appointments].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 14);
  for (const a of recent) {
    const last = a.history[a.history.length - 1];
    const doctor = doctorName.get(a.doctorId) ?? a.doctorId;
    const holder = patientName.get(a.patientId) ?? a.patientName;
    const actorIsDoctor = last.by === 'doctor';
    const action =
      last.type === 'booked' || last.type === 'payment'
        ? 'appointment.booked'
        : last.type === 'refund'
          ? 'payment.refunded'
          : `appointment.${last.type}`;
    logs.push({
      at: last.at,
      actorId: last.by === 'system' ? 'system' : actorIsDoctor ? `u-${a.doctorId}` : `u-${a.patientId}`,
      actorName: last.by === 'system' ? 'MediEase' : actorIsDoctor ? doctor : holder,
      actorRole: last.by,
      action,
      target: `Appointment ${a.code}`,
      details: `${a.patientName} with ${doctor}`,
      level: last.type === 'cancelled' || last.type === 'refund' || last.type === 'no-show' ? 'warning' : 'info',
    });
  }

  const admin = { actorId: 'u-admin', actorName: 'Neeraj Sethi', actorRole: 'admin' as const };
  logs.push(
    { at: minutesAgo(24 * 60 - 40), actorId: 'u-d26', actorName: 'Dr. Isha Rawat', actorRole: 'doctor', action: 'doctor.applied', target: 'Doctor d26', details: 'Pediatrics · Seashell Medical Centre', level: 'info' },
    { at: minutesAgo(3 * 24 * 60 - 90), actorId: 'u-d25', actorName: 'Dr. Varun Saxena', actorRole: 'doctor', action: 'doctor.applied', target: 'Doctor d25', details: 'General Medicine · Silver Oak Super Speciality Hospital', level: 'info' },
    { at: minutesAgo(5 * 60), actorId: 'system', actorName: 'MediEase', actorRole: 'system', action: 'review.flagged', target: 'Review on Dr. Amit Banerjee', details: 'Contains a phone number and promotion', level: 'warning' },
    { at: minutesAgo(26 * 60), actorId: 'u-d20', actorName: 'Dr. Imran Shaikh', actorRole: 'doctor', action: 'review.reported', target: 'Review on Dr. Imran Shaikh', details: 'Reported as abusive', level: 'warning' },
    { at: minutesAgo(4 * 24 * 60), ...admin, action: 'user.suspended', target: 'User Siddharth Jain', details: 'Repeated no-shows', level: 'warning' },
    { at: minutesAgo(9 * 24 * 60), ...admin, action: 'user.suspended', target: 'User Ritika Chawla', details: 'Requested by the account holder (demo)', level: 'warning' },
    { at: minutesAgo(35), actorId: 'system', actorName: 'MediEase', actorRole: 'system', action: 'auth.failed-login', target: 'admin@mediease.demo', details: 'Wrong password (1 attempt)', level: 'warning' },
    { at: minutesAgo(2 * 24 * 60 + 300), actorId: 'system', actorName: 'MediEase', actorRole: 'system', action: 'auth.locked', target: 'Account of a patient', details: 'Five failed logins in ten minutes — locked for 15 minutes', level: 'critical' },
    { at: minutesAgo(12 * 24 * 60), ...admin, action: 'doctor.approved', target: 'Dr. Karthik Raman', details: 'Documents verified', level: 'info' },
    { at: minutesAgo(15 * 24 * 60), ...admin, action: 'specialization.updated', target: 'Gastroenterology', details: 'Updated description and common concerns', level: 'info' },
    { at: minutesAgo(20 * 24 * 60), ...admin, action: 'settings.changed', target: 'Platform settings', details: 'Platform fee confirmed at ₹49', level: 'info' },
    { at: minutesAgo(6 * 24 * 60), ...admin, action: 'report.exported', target: 'Monthly report', details: 'CSV export', level: 'info' },
    { at: minutesAgo(3 * 60), actorId: 'u-p6', actorName: 'Sunita Pawar', actorRole: 'patient', action: 'ticket.created', target: 'TKT-1044', details: 'Technical', level: 'info' },
    { at: minutesAgo(8 * 24 * 60), actorId: 'u-d3', actorName: 'Dr. Rajesh Kulkarni', actorRole: 'doctor', action: 'availability.updated', target: 'Dr. Rajesh Kulkarni', details: 'Blocked one leave day', level: 'info' },
    { at: minutesAgo(10 * 24 * 60), ...admin, action: 'doctor.featured', target: 'Dr. Deepa Hegde', details: 'Added to featured doctors', level: 'info' },
    { at: minutesAgo(1), actorId: 'system', actorName: 'MediEase', actorRole: 'system', action: 'system.seeded', target: 'Demo data', details: 'Demo data created in this browser', level: 'info' },
  );

  return logs
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .map((l) => ({ id: nextId(), ...l }));
}

export function createTickets(): SupportTicket[] {
  return [
    {
      id: 't1', reference: 'TKT-1041', userId: 'u-p1', name: 'Rohan Mehta', email: 'patient@mediease.demo', category: 'payment',
      subject: 'When will my refund show up?',
      message: 'My appointment request was declined. The app says refunded but I wanted to confirm.',
      status: 'resolved', createdAt: minutesAgo(11 * 24 * 60), updatedAt: minutesAgo(11 * 24 * 60 - 180),
    },
    {
      id: 't2', reference: 'TKT-1042', userId: 'u-p3', name: 'Gopal Iyer', email: 'gopal.iyer@example.com', category: 'account',
      subject: 'How do I add my wife as a family member?',
      message: 'I want to book appointments for my wife from my account. Where do I add her?',
      status: 'in-progress', createdAt: minutesAgo(2 * 24 * 60), updatedAt: minutesAgo(26 * 60),
    },
    {
      id: 't3', reference: 'TKT-1043', name: 'Guest visitor', email: 'visitor@example.com', category: 'feedback',
      subject: 'Please add a Marathi option',
      message: 'The Hindi version is very helpful. It would be great to have Marathi too.',
      status: 'open', createdAt: minutesAgo(30 * 60), updatedAt: minutesAgo(30 * 60),
    },
    {
      id: 't4', reference: 'TKT-1044', userId: 'u-p6', name: 'Sunita Pawar', email: 'sunita.pawar@example.com', category: 'technical',
      subject: 'Video call not connecting on my phone',
      message: 'When I press Join, the screen stays on "Connecting". Camera permission is allowed.',
      status: 'open', createdAt: minutesAgo(3 * 60), updatedAt: minutesAgo(3 * 60),
    },
  ];
}
