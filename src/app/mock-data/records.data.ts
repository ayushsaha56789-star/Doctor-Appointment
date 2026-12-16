import type { Appointment, ISODate, MedicalRecord } from '@models';
import { at } from './mock-time';

/** Shifts a `YYYY-MM-DD` date by whole days (local calendar). */
export function shiftDate(date: ISODate, days: number): ISODate {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days, 12);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** Day offset (from today) of a `YYYY-MM-DD` date. */
export function offsetOf(date: ISODate): number {
  const [y, m, d] = date.split('-').map(Number);
  const then = new Date(y, m - 1, d, 12);
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  return Math.round((then.getTime() - now.getTime()) / 86_400_000);
}

/** The demo patient's health locker (p1 and family). Files are metadata only. */
export function createRecords(appointments: Appointment[]): MedicalRecord[] {
  const byId = new Map(appointments.map((a) => [a.id, a]));
  const a3 = byId.get('a3') as Appointment;
  const a4 = byId.get('a4') as Appointment;
  const a5 = byId.get('a5') as Appointment;
  const created = (date: ISODate, time = '19:30') => at(offsetOf(date), time);

  const r2Date = shiftDate(a3.date, 1);
  const r3Date = shiftDate(a4.date, -3);
  const r4Date = shiftDate(a3.date, 2);
  const r7Date = shiftDate(a3.date, -110);
  const r8Date = shiftDate(a3.date, -160);

  return [
    {
      id: 'r1', patientId: 'p1', title: 'Prescription — Acute bronchitis', type: 'prescription', date: a3.date,
      doctorName: 'Dr. Ananya Rao', facility: 'Sunrise Multispeciality Hospital', tags: ['Asthma', 'Cough'],
      sharedWithDoctorIds: ['d1'], source: 'generated', appointmentId: 'a3', createdAt: created(a3.date, '11:30'),
    },
    {
      id: 'r2', patientId: 'p1', title: 'Complete Blood Count (CBC)', type: 'lab-report', date: r2Date,
      facility: 'Sunrise Multispeciality Hospital — Lab', tags: ['Blood test'],
      notes: 'Done as advised during the bronchitis visit.',
      file: { name: 'cbc-report.pdf', size: 184_320, mime: 'application/pdf' },
      values: [
        { label: 'Haemoglobin', value: '13.8', unit: 'g/dL', range: '13.0–17.0', flag: 'normal' },
        { label: 'Total WBC count', value: '11.2', unit: '×10³/µL', range: '4.0–11.0', flag: 'high' },
        { label: 'Eosinophils', value: '7', unit: '%', range: '1–6', flag: 'high' },
        { label: 'Platelet count', value: '2.6', unit: 'lakh/µL', range: '1.5–4.5', flag: 'normal' },
      ],
      sharedWithDoctorIds: ['d1'], source: 'uploaded', createdAt: created(r2Date),
    },
    {
      id: 'r3', patientId: 'p1', title: 'Lipid Profile', type: 'lab-report', date: r3Date,
      facility: 'Sunrise Multispeciality Hospital — Lab', tags: ['Cholesterol', 'Office health check'],
      file: { name: 'lipid-profile.pdf', size: 142_336, mime: 'application/pdf' },
      values: [
        { label: 'Total cholesterol', value: '228', unit: 'mg/dL', range: '< 200', flag: 'high' },
        { label: 'LDL cholesterol', value: '162', unit: 'mg/dL', range: '< 100', flag: 'high' },
        { label: 'HDL cholesterol', value: '42', unit: 'mg/dL', range: '> 40', flag: 'normal' },
        { label: 'Triglycerides', value: '168', unit: 'mg/dL', range: '< 150', flag: 'high' },
      ],
      sharedWithDoctorIds: ['d4'], source: 'uploaded', createdAt: created(r3Date, '08:45'),
    },
    {
      id: 'r4', patientId: 'p1', title: 'Chest X-ray (PA view)', type: 'imaging', date: r4Date,
      facility: 'Sunrise Multispeciality Hospital — Radiology', tags: ['X-ray', 'Chest'],
      notes: 'Report: no active lung lesion. Mild bronchial wall thickening.',
      file: { name: 'chest-xray-pa.jpg', size: 421_888, mime: 'image/jpeg' },
      sharedWithDoctorIds: ['d1'], source: 'uploaded', createdAt: created(r4Date, '17:10'),
    },
    {
      id: 'r5', patientId: 'p1', memberId: 'f2', title: 'Vaccination record — Aarav', type: 'vaccination', date: a5.date,
      doctorName: 'Dr. Priya Menon', facility: 'Green Valley Family Clinic', tags: ['Vaccination', 'Child'],
      notes: 'Scheduled dose given. Next dose due in six months.',
      file: { name: 'aarav-vaccination-card.pdf', size: 96_256, mime: 'application/pdf' },
      sharedWithDoctorIds: ['d7'], source: 'uploaded', appointmentId: 'a5', createdAt: created(a5.date, '20:15'),
    },
    {
      id: 'r6', patientId: 'p1', title: 'Health insurance card', type: 'insurance', date: shiftDate(a4.date, -150),
      facility: 'Evergreen Health Cover (demo)', tags: ['Insurance'],
      notes: 'Demo policy DEMO-POL-482913. Not a real policy.',
      file: { name: 'insurance-card.png', size: 58_112, mime: 'image/png' },
      sharedWithDoctorIds: [], source: 'uploaded', createdAt: created(shiftDate(a4.date, -150), '21:00'),
    },
    {
      id: 'r7', patientId: 'p1', title: 'Spirometry (lung function test)', type: 'lab-report', date: r7Date,
      facility: 'Sunrise Multispeciality Hospital — Pulmonology', tags: ['Asthma', 'Lung function'],
      values: [
        { label: 'FEV1 (% predicted)', value: '82', unit: '%', range: '> 80', flag: 'normal' },
        { label: 'FVC (% predicted)', value: '88', unit: '%', range: '> 80', flag: 'normal' },
        { label: 'FEV1/FVC ratio', value: '0.72', range: '> 0.70', flag: 'normal' },
      ],
      file: { name: 'spirometry.pdf', size: 210_944, mime: 'application/pdf' },
      sharedWithDoctorIds: ['d1'], source: 'uploaded', createdAt: created(r7Date, '18:20'),
    },
    {
      id: 'r8', patientId: 'p1', memberId: 'f3', title: 'Discharge summary — Prakash Mehta', type: 'discharge-summary', date: r8Date,
      doctorName: 'Dr. Ananya Rao', facility: 'Sunrise Multispeciality Hospital', tags: ['Diabetes', 'Hospital stay'],
      notes: 'Overnight observation for high blood sugar. Discharged stable with diet advice.',
      file: { name: 'discharge-summary-prakash.pdf', size: 312_320, mime: 'application/pdf' },
      sharedWithDoctorIds: ['d1'], source: 'uploaded', createdAt: created(r8Date, '13:05'),
    },
    {
      id: 'r9', patientId: 'p1', title: 'Prescription — Cholesterol review', type: 'prescription', date: a4.date,
      doctorName: 'Dr. Meera Krishnan', facility: 'Sunrise Multispeciality Hospital', tags: ['Cholesterol', 'Heart'],
      sharedWithDoctorIds: ['d4'], source: 'generated', appointmentId: 'a4', createdAt: created(a4.date, '10:40'),
    },
  ];
}
