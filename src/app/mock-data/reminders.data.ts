import type { Appointment, DoseLog, MedicineSchedule, Reminder } from '@models';
import { at, day } from './mock-time';
import { offsetOf, shiftDate } from './records.data';

/** Health reminders and medicine schedules (in-app only; nothing is sent). */
export function createReminders(appointments: Appointment[]): Reminder[] {
  const a4 = appointments.find((a) => a.id === 'a4') as Appointment;
  const a5 = appointments.find((a) => a.id === 'a5') as Appointment;
  const lipidRepeat = shiftDate(a4.date, 90);
  const safeFuture = (date: string, fallback: number) => (offsetOf(date) > 0 ? date : day(fallback));

  return [
    {
      id: 'rm1', patientId: 'p1', type: 'checkup', title: 'Annual full-body health check-up', date: day(12), time: '08:00',
      notes: 'Fasting for 10–12 hours before the blood test.', repeat: 'yearly', done: false, createdAt: at(-60, '21:10'),
    },
    {
      id: 'rm2', patientId: 'p1', type: 'test', title: 'Repeat lipid profile', date: safeFuture(lipidRepeat, 15), time: '08:30',
      notes: 'Advised by Dr. Meera Krishnan three months after the last report.', repeat: 'none', done: false, createdAt: at(offsetOf(a4.date), '12:00'),
    },
    {
      id: 'rm3', patientId: 'p1', memberId: 'f2', type: 'vaccination', title: 'Aarav — next vaccine dose', date: safeFuture(shiftDate(a5.date, 180), 140),
      time: '10:00', notes: 'Carry the vaccination card.', repeat: 'none', done: false, createdAt: at(offsetOf(a5.date), '20:20'),
    },
    {
      id: 'rm4', patientId: 'p1', type: 'follow-up', title: 'Follow-up with Dr. Meera Krishnan', date: safeFuture(shiftDate(lipidRepeat, 3), 18),
      notes: 'Take the new lipid report along.', repeat: 'none', done: false, createdAt: at(offsetOf(a4.date), '12:05'),
    },
    {
      id: 'rm5', patientId: 'p1', type: 'vaccination', title: 'Seasonal flu shot', date: day(-45), time: '11:00',
      repeat: 'yearly', done: true, createdAt: at(-80, '09:00'),
    },
    {
      id: 'rm6', patientId: 'p3', type: 'test', title: 'HbA1c test', date: day(20), repeat: 'none', done: false, createdAt: at(-10, '10:00'),
    },
    {
      id: 'rm7', patientId: 'p10', type: 'checkup', title: 'Eye check-up', date: day(30), repeat: 'yearly', done: false, createdAt: at(-30, '16:00'),
    },
  ];
}

export function createMedicines(appointments: Appointment[]): MedicineSchedule[] {
  const a3 = appointments.find((a) => a.id === 'a3') as Appointment;
  const a4 = appointments.find((a) => a.id === 'a4') as Appointment;

  // Last week of Montelukast doses: all taken except one forgotten night.
  const log: DoseLog[] = [];
  for (let o = -7; o <= -1; o++) {
    const skipped = o === -4;
    log.push({ date: day(o), time: '21:30', status: skipped ? 'skipped' : 'taken', at: at(o, skipped ? '23:05' : '21:38') });
  }

  return [
    {
      id: 'md1', patientId: 'p1', medicine: 'Montelukast 10 mg', dosage: '1 tablet', timing: 'bedtime', times: ['21:30'], days: [],
      startDate: a3.date, endDate: shiftDate(a3.date, 29), instructions: 'Take every night for 30 days.',
      active: true, prescriptionId: a3.prescriptionId, log, createdAt: at(offsetOf(a3.date), '12:10'),
    },
    {
      id: 'md2', patientId: 'p1', medicine: 'Vitamin D3 60,000 IU', dosage: '1 sachet', timing: 'after-food', times: ['13:30'], days: ['sun'],
      startDate: a4.date, endDate: shiftDate(a4.date, 83), instructions: 'Once a week, after Sunday lunch.',
      active: offsetOf(shiftDate(a4.date, 83)) >= 0, prescriptionId: a4.prescriptionId, log: [], createdAt: at(offsetOf(a4.date), '11:00'),
    },
    {
      id: 'md3', patientId: 'p1', memberId: 'f3', medicine: 'Metformin 500 mg', dosage: '1 tablet', timing: 'after-food', times: ['08:30', '20:30'],
      days: [], startDate: day(-200), instructions: 'As prescribed by his doctor. Added by Rohan.', active: true, log: [], createdAt: at(-199, '09:00'),
    },
  ];
}
