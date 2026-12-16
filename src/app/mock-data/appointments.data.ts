import type {
  Appointment,
  AppointmentEvent,
  AppointmentEventType,
  AppointmentStatus,
  ConsultMode,
  ConsultationNote,
  Doctor,
  FamilyMember,
  Hospital,
  ISODate,
  ISODateTime,
  Patient,
  Payment,
  PaymentMethod,
  PrescribedMedicine,
  Prescription,
  Role,
  TimeHM,
  Vitals,
} from '@models';
import { POLICIES } from '@core/policies';
import { at, createRng, day, minutesAgo } from './mock-time';
import { type Rng, SlotBook, addMinutes, clampPast, codeFactory, counter, gridFor, nextWorkingOffset } from './seed-utils';

/**
 * Appointments plus everything hanging off them: simulated payments,
 * prescriptions and consultation notes.
 *
 * - a1–a25 are hand-written stories for the demo patient (p1, Rohan Mehta) and
 *   the demo doctor (d1, Dr. Ananya Rao).
 * - a26+ are generated deterministically to give charts and lists some depth.
 * - Every time comes from the doctor's own slot grid via SlotBook, so no doctor
 *   is ever double-booked, and every event timestamp is in the past.
 */

export interface AppointmentBundle {
  appointments: Appointment[];
  payments: Payment[];
  prescriptions: Prescription[];
  consultationNotes: ConsultationNote[];
}

// ---- Clinical templates --------------------------------------------------------

interface Clinical {
  diagnosis: string;
  medicines: PrescribedMedicine[];
  advice: string[];
  tests: string[];
  followUpDays?: number;
  rxNotes?: string;
  complaint: string;
  observations: string;
  plan: string;
  vitals?: Vitals;
  privateNote?: string;
}

const med = (
  name: string,
  dosage: string,
  frequency: string,
  timing: PrescribedMedicine['timing'],
  durationDays: number,
  instructions?: string,
): PrescribedMedicine => ({ name, dosage, frequency, timing, durationDays, instructions });

/** Templates for the demo doctor's generated visits (sample data only). */
const GP_TEMPLATES: Clinical[] = [
  {
    diagnosis: 'Viral fever',
    medicines: [med('Paracetamol 650 mg', '1 tablet', '1-0-1', 'after-food', 3, 'Only if temperature is above 100°F')],
    advice: ['Drink plenty of fluids', 'Rest for two to three days', 'Return if fever lasts beyond three days'],
    tests: [],
    complaint: 'Fever with body ache for two days',
    observations: 'Temperature 100.8°F, throat mildly congested, chest clear.',
    plan: 'Symptomatic care, fluids and rest. Review if not settling.',
    vitals: { bp: '118/76', pulse: 92, tempF: 100.8, spo2: 98 },
  },
  {
    diagnosis: 'Upper respiratory tract infection',
    medicines: [
      med('Levocetirizine 5 mg', '1 tablet', '0-0-1', 'bedtime', 5),
      med('Paracetamol 500 mg', '1 tablet', '1-0-1', 'after-food', 3, 'If needed for fever or pain'),
    ],
    advice: ['Steam inhalation twice a day', 'Warm salt-water gargles', 'Avoid cold drinks'],
    tests: [],
    complaint: 'Sore throat, runny nose and mild cough',
    observations: 'Pharynx red, no tonsillar exudate, chest clear on auscultation.',
    plan: 'Symptomatic treatment. Review in a week if cough persists.',
    vitals: { bp: '120/78', pulse: 84, tempF: 99.2, spo2: 98 },
  },
  {
    diagnosis: 'Acute gastritis',
    medicines: [
      med('Pantoprazole 40 mg', '1 tablet', '1-0-0', 'before-food', 7, 'Take 30 minutes before breakfast'),
      med('Antacid gel', '10 ml', '1-1-1', 'after-food', 5),
    ],
    advice: ['Small, frequent meals', 'Avoid spicy and fried food', 'No meals within two hours of bedtime'],
    tests: [],
    complaint: 'Burning in the upper abdomen after meals',
    observations: 'Mild epigastric tenderness, no guarding.',
    plan: 'Acid suppression for a week and diet changes.',
    vitals: { bp: '124/82', pulse: 78, tempF: 98.4, spo2: 99 },
  },
  {
    diagnosis: 'Hypertension review — well controlled',
    medicines: [med('Amlodipine 5 mg', '1 tablet', '1-0-0', 'any', 90, 'Continue as before')],
    advice: ['Limit salt to one teaspoon a day', '30 minutes of brisk walking daily', 'Check BP at home twice a week'],
    tests: ['Kidney function test', 'Lipid profile'],
    followUpDays: 90,
    complaint: 'Routine blood pressure follow-up',
    observations: 'BP 128/82 on current medicine. No new complaints.',
    plan: 'Continue current medicine. Repeat tests before next review.',
    vitals: { bp: '128/82', pulse: 74, tempF: 98.2, spo2: 99, weightKg: 76 },
  },
  {
    diagnosis: 'Type 2 diabetes review',
    medicines: [med('Metformin 500 mg', '1 tablet', '1-0-1', 'after-food', 90, 'Continue as before')],
    advice: ['Avoid sugary drinks', 'Walk for 15 minutes after dinner', 'Keep a home sugar log'],
    tests: ['HbA1c', 'Fasting blood sugar'],
    followUpDays: 90,
    complaint: 'Diabetes follow-up, sugars slightly high on home readings',
    observations: 'Feet normal on examination. Weight stable.',
    plan: 'Diet counselling. Repeat HbA1c in three months.',
    vitals: { bp: '126/80', pulse: 76, tempF: 98.4, spo2: 99, weightKg: 81 },
  },
  {
    diagnosis: 'Low back strain',
    medicines: [med('Diclofenac gel', 'Apply thin layer', '1-0-1', 'any', 7, 'Local application only')],
    advice: ['Hot fomentation for 15 minutes twice a day', 'Avoid lifting heavy weights for a week', 'Gentle stretching once pain settles'],
    tests: [],
    complaint: 'Lower back pain after lifting a suitcase',
    observations: 'Paraspinal muscle tenderness, no nerve signs.',
    plan: 'Local care and activity advice. Physiotherapy if not better in two weeks.',
    vitals: { bp: '122/80', pulse: 80, tempF: 98.3, spo2: 99 },
  },
  {
    diagnosis: 'Allergic rhinitis',
    medicines: [med('Fexofenadine 120 mg', '1 tablet', '1-0-0', 'any', 10)],
    advice: ['Keep windows closed on high-pollen days', 'Wash pillow covers weekly'],
    tests: [],
    complaint: 'Sneezing and blocked nose every morning',
    observations: 'Pale nasal mucosa, no sinus tenderness.',
    plan: 'Antihistamine course and allergen avoidance.',
    vitals: { bp: '116/74', pulse: 72, tempF: 98.2, spo2: 99 },
  },
];

// ---- Reasons for generated visits (in the patient's words) -----------------------

const REASONS: Record<string, { reason: string; symptoms: string[] }[]> = {
  'general-physician': [
    { reason: 'Fever and body ache since yesterday', symptoms: ['Fever', 'Body ache'] },
    { reason: 'Cough and sore throat', symptoms: ['Cough', 'Sore throat'] },
    { reason: 'Routine health check-up', symptoms: [] },
    { reason: 'Feeling tired all the time', symptoms: ['Tiredness'] },
    { reason: 'Acidity and bloating after meals', symptoms: ['Acidity', 'Bloating'] },
  ],
  cardiology: [
    { reason: 'Blood pressure has been high on home readings', symptoms: ['High BP'] },
    { reason: 'Occasional palpitations', symptoms: ['Palpitations'] },
    { reason: 'Review of cholesterol report', symptoms: [] },
    { reason: 'Breathless on climbing stairs', symptoms: ['Breathlessness'] },
  ],
  dermatology: [
    { reason: 'Acne that keeps coming back', symptoms: ['Acne'] },
    { reason: 'Itchy rash on both arms', symptoms: ['Rash', 'Itching'] },
    { reason: 'Hair fall for the last three months', symptoms: ['Hair fall'] },
    { reason: 'Dark patches on the face', symptoms: ['Pigmentation'] },
  ],
  pediatrics: [
    { reason: 'Scheduled vaccination', symptoms: [] },
    { reason: 'Cold and cough for three days', symptoms: ['Cough', 'Runny nose'] },
    { reason: 'Growth and development check', symptoms: [] },
    { reason: 'Low appetite', symptoms: ['Poor appetite'] },
  ],
  orthopedics: [
    { reason: 'Knee pain while climbing stairs', symptoms: ['Knee pain'] },
    { reason: 'Lower back pain', symptoms: ['Back pain'] },
    { reason: 'Twisted ankle while running', symptoms: ['Ankle pain', 'Swelling'] },
    { reason: 'Stiff neck and shoulder', symptoms: ['Neck pain'] },
  ],
  gynecology: [
    { reason: 'Irregular periods', symptoms: ['Irregular periods'] },
    { reason: 'Routine antenatal check-up', symptoms: [] },
    { reason: 'PCOS follow-up', symptoms: [] },
    { reason: 'Painful periods', symptoms: ['Cramps'] },
  ],
  neurology: [
    { reason: 'Frequent headaches', symptoms: ['Headache'] },
    { reason: 'Tingling in fingers', symptoms: ['Tingling'] },
    { reason: 'Episodes of dizziness', symptoms: ['Dizziness'] },
    { reason: 'Migraine follow-up', symptoms: ['Headache'] },
  ],
  ent: [
    { reason: 'Blocked nose and sinus pressure', symptoms: ['Blocked nose', 'Facial pain'] },
    { reason: 'Ear pain for two days', symptoms: ['Ear pain'] },
    { reason: 'Hoarse voice', symptoms: ['Hoarseness'] },
    { reason: 'Ringing in the ears', symptoms: ['Tinnitus'] },
  ],
  ophthalmology: [
    { reason: 'Blurred vision while reading', symptoms: ['Blurred vision'] },
    { reason: 'Red, itchy eyes', symptoms: ['Red eyes', 'Itching'] },
    { reason: 'Annual eye check-up', symptoms: [] },
    { reason: 'Eye strain from screen work', symptoms: ['Eye strain'] },
  ],
  psychiatry: [
    { reason: 'Feeling anxious most days', symptoms: ['Anxiety'] },
    { reason: 'Trouble sleeping', symptoms: ['Insomnia'] },
    { reason: 'Low mood for a few weeks', symptoms: ['Low mood'] },
    { reason: 'Follow-up session', symptoms: [] },
  ],
  dentistry: [
    { reason: 'Toothache on the left side', symptoms: ['Toothache'] },
    { reason: 'Teeth cleaning', symptoms: [] },
    { reason: 'Bleeding gums while brushing', symptoms: ['Bleeding gums'] },
    { reason: 'Sensitivity to cold drinks', symptoms: ['Sensitivity'] },
  ],
  gastroenterology: [
    { reason: 'Acidity most evenings', symptoms: ['Acidity'] },
    { reason: 'Bloating and gas', symptoms: ['Bloating'] },
    { reason: 'Constipation for weeks', symptoms: ['Constipation'] },
    { reason: 'Fatty liver on ultrasound', symptoms: [] },
  ],
};

const PAYMENT_METHODS: { method: PaymentMethod; label: string }[] = [
  { method: 'upi', label: 'UPI · demo@upi' },
  { method: 'upi', label: 'UPI · patient@demo-bank' },
  { method: 'card', label: 'Card •••• 4242' },
  { method: 'card', label: 'Card •••• 1881' },
  { method: 'netbanking', label: 'Netbanking · Demo Bank' },
  { method: 'wallet', label: 'Wallet · DemoPay' },
];

// ---- Appointment builder -------------------------------------------------------

interface ApptSpec {
  id: string;
  patientId: string;
  memberId?: string;
  doctorId: string;
  /** Desired day offset; moved to the doctor's nearest working day. */
  offset: number;
  /** Preferred start time; the nearest free slot at/after it is used. */
  time?: TimeHM;
  mode: ConsultMode;
  status: AppointmentStatus;
  reason: string;
  symptoms: string[];
  notes?: string;
  sharedRecordIds?: string[];
  discount?: number;
  /** How many days before the visit it was booked (default 3). */
  bookedDaysBefore?: number;
  /** For fresh requests: booked this many minutes ago. */
  bookedMinutesAgo?: number;
  payLater?: boolean;
  methodIndex?: number;
  cancelledBy?: Role;
  cancelReason?: string;
  rejectReason?: string;
  rescheduled?: boolean;
  followUpOf?: string;
  followUpDate?: ISODate;
  reminderMinutesBefore?: number;
  clinical?: Clinical;
}

interface Lookup {
  doctors: Map<string, Doctor>;
  patients: Map<string, Patient>;
  family: Map<string, FamilyMember>;
}

class Builder {
  readonly out: AppointmentBundle = { appointments: [], payments: [], prescriptions: [], consultationNotes: [] };
  readonly book = new SlotBook();
  private readonly code = codeFactory(5150);
  private readonly payId = counter('pay');
  private readonly rxId = counter('rx');
  private readonly cnId = counter('cn');

  constructor(private readonly lookup: Lookup) {}

  /** Finds a free slot near the requested day. Returns null if none in range. */
  private place(doctor: Doctor, offset: number, preferred: TimeHM | undefined): { offset: number; time: TimeHM } | null {
    const dir: 1 | -1 = offset < 0 ? -1 : 1;
    let o = offset;
    for (let tries = 0; tries < 10; tries++) {
      if (gridFor(doctor, o).length === 0) o = nextWorkingOffset(doctor, o, dir);
      if (dir === -1 && o >= 0) return null;
      const time = this.book.pick(doctor, o, preferred ?? gridFor(doctor, o)[0]);
      if (time) return { offset: o, time };
      o += dir;
    }
    return null;
  }

  add(spec: ApptSpec): Appointment | null {
    const doctor = this.lookup.doctors.get(spec.doctorId);
    const patient = this.lookup.patients.get(spec.patientId);
    if (!doctor || !patient) throw new Error(`Unknown doctor/patient in ${spec.id}`);
    const slot = this.place(doctor, spec.offset, spec.time);
    if (!slot) return null;

    const member = spec.memberId ? this.lookup.family.get(spec.memberId) : undefined;
    const date = day(slot.offset);
    const start = at(slot.offset, slot.time);
    const end = addMinutes(start, doctor.slotMinutes);
    const fee = spec.mode === 'video' ? (doctor.videoFee ?? doctor.fee) : doctor.fee;
    const discount = spec.discount ?? 0;
    const total = fee + POLICIES.platformFee - discount;
    const method = PAYMENT_METHODS[(spec.methodIndex ?? 0) % PAYMENT_METHODS.length];

    // --- History, always in chronological order and never in the future ---
    const history: AppointmentEvent[] = [];
    let t: ISODateTime =
      spec.bookedMinutesAgo !== undefined
        ? minutesAgo(spec.bookedMinutesAgo)
        : clampPast(addMinutes(start, -(spec.bookedDaysBefore ?? 3) * 1440 - 135));
    const push = (type: AppointmentEventType, by: AppointmentEvent['by'], desired: ISODateTime, note?: string): ISODateTime => {
      const next = Math.max(Date.parse(t) + 60_000, Date.parse(desired));
      t = clampPast(new Date(next).toISOString());
      history.push(note ? { at: t, type, by, note } : { at: t, type, by });
      return t;
    };
    const createdAt = t;
    history.push({ at: t, type: 'booked', by: 'patient', note: spec.mode === 'video' ? 'Video consultation' : 'In-person visit' });

    const paid = !spec.payLater;
    let paymentAt: ISODateTime | undefined;
    if (paid) paymentAt = push('payment', 'system', addMinutes(t, 1), `Simulated payment of ₹${total} (${method.label})`);

    const confirmed = spec.status !== 'pending' && spec.status !== 'rejected';
    if (confirmed) {
      if (doctor.instantBooking) push('confirmed', 'system', addMinutes(t, 1), 'Instant booking');
      else push('confirmed', 'doctor', addMinutes(t, 180));
    }
    if (spec.rescheduled) push('rescheduled', 'patient', addMinutes(t, 1440), 'Moved to a later slot');

    let refundAt: ISODateTime | undefined;
    let prescriptionId: string | undefined;
    let consultationNoteId: string | undefined;
    let followUpDate = spec.followUpDate;

    switch (spec.status) {
      case 'completed': {
        if (spec.reminderMinutesBefore) push('reminder', 'system', addMinutes(start, -spec.reminderMinutesBefore), 'In-app reminder shown');
        push('completed', 'doctor', end);
        if (spec.clinical) {
          // Own copy, so prescriptions built from one template never share arrays.
          const c = JSON.parse(JSON.stringify(spec.clinical)) as Clinical;
          prescriptionId = this.rxId();
          consultationNoteId = this.cnId();
          if (!followUpDate && c.followUpDays) followUpDate = day(slot.offset + c.followUpDays);
          push('prescription', 'doctor', addMinutes(end, 4), 'Prescription added');
          this.out.prescriptions.push({
            id: prescriptionId,
            appointmentId: spec.id,
            doctorId: doctor.id,
            patientId: patient.id,
            memberId: member?.id,
            patientName: member?.name ?? patient.name,
            date,
            diagnosis: c.diagnosis,
            medicines: c.medicines,
            advice: c.advice,
            tests: c.tests,
            followUpDate,
            notes: c.rxNotes,
          });
          this.out.consultationNotes.push({
            id: consultationNoteId,
            appointmentId: spec.id,
            doctorId: doctor.id,
            patientId: patient.id,
            chiefComplaint: c.complaint,
            observations: c.observations,
            vitals: c.vitals,
            plan: c.plan,
            privateNote: c.privateNote,
            createdAt: clampPast(addMinutes(end, 3)),
          });
        }
        break;
      }
      case 'cancelled': {
        const by = spec.cancelledBy ?? 'patient';
        push('cancelled', by, addMinutes(start, -2 * 1440), spec.cancelReason);
        if (paid) refundAt = push('refund', 'system', addMinutes(t, 1), `Full simulated refund of ₹${total}`);
        break;
      }
      case 'rejected': {
        push('rejected', 'doctor', addMinutes(t, 300), spec.rejectReason);
        if (paid) refundAt = push('refund', 'system', addMinutes(t, 1), `Full simulated refund of ₹${total}`);
        break;
      }
      case 'no-show':
        push('no-show', 'system', addMinutes(end, 30), 'Marked as missed');
        break;
      default:
        break;
    }

    let paymentId: string | undefined;
    if (paid && paymentAt) {
      paymentId = this.payId();
      this.out.payments.push({
        id: paymentId,
        appointmentId: spec.id,
        patientId: patient.id,
        doctorId: doctor.id,
        fee,
        platformFee: POLICIES.platformFee,
        discount,
        amount: total,
        method: method.method,
        methodLabel: method.label,
        status: refundAt ? 'refunded' : 'success',
        txnRef: this.code('SIM-', 10),
        createdAt: paymentAt,
        refundedAt: refundAt,
        refundAmount: refundAt ? total : undefined,
        simulated: true,
      });
    }

    const appointment: Appointment = {
      id: spec.id,
      code: this.code('ME-', 5),
      patientId: patient.id,
      memberId: member?.id,
      patientName: member?.name ?? patient.name,
      doctorId: doctor.id,
      hospitalId: doctor.hospitalId,
      date,
      time: slot.time,
      durationMin: doctor.slotMinutes,
      mode: spec.mode,
      status: spec.status,
      reason: spec.reason,
      symptoms: spec.symptoms,
      notes: spec.notes,
      sharedRecordIds: spec.sharedRecordIds ?? [],
      fee,
      platformFee: POLICIES.platformFee,
      discount,
      total,
      paymentStatus: !paid ? 'pay-later' : refundAt ? 'refunded' : 'paid',
      paymentId,
      rescheduleCount: spec.rescheduled ? 1 : 0,
      history,
      cancelReason: spec.status === 'cancelled' ? spec.cancelReason : undefined,
      cancelledBy: spec.status === 'cancelled' ? (spec.cancelledBy ?? 'patient') : undefined,
      rejectReason: spec.status === 'rejected' ? spec.rejectReason : undefined,
      followUpOf: spec.followUpOf,
      followUpDate,
      prescriptionId,
      consultationNoteId,
      reminderMinutesBefore: spec.reminderMinutesBefore,
      createdAt,
      updatedAt: history[history.length - 1].at,
    };
    this.out.appointments.push(appointment);
    return appointment;
  }
}

// ---- Hand-written stories ------------------------------------------------------

function addStories(builder: Builder): void {
  // Story ids are referenced by records, reviews and notifications, so each must exist.
  const b = {
    add(spec: ApptSpec): Appointment {
      const a = builder.add(spec);
      if (!a) throw new Error(`Seed: no free slot for story appointment ${spec.id}`);
      return a;
    },
  };

  // The demo patient's upcoming follow-up with the demo doctor. a3 below points to it.
  const a1 = b.add({
    id: 'a1', patientId: 'p1', doctorId: 'd1', offset: 2, time: '10:30', mode: 'in-person', status: 'confirmed',
    reason: 'Follow-up for cough and asthma', symptoms: ['Cough', 'Wheezing at night'],
    notes: 'Cough is better but still wakes me up some nights.', sharedRecordIds: ['r2', 'r4'],
    followUpOf: 'a3', reminderMinutesBefore: 60, bookedDaysBefore: 6, methodIndex: 0,
  });

  b.add({
    id: 'a2', patientId: 'p1', doctorId: 'd5', offset: 5, time: '12:00', mode: 'video', status: 'confirmed',
    reason: 'Dry, itchy patches on both elbows', symptoms: ['Itching', 'Dry skin'], reminderMinutesBefore: 30,
    bookedDaysBefore: 2, methodIndex: 2, discount: 100,
  });

  b.add({
    id: 'a3', patientId: 'p1', doctorId: 'd1', offset: -21, time: '11:00', mode: 'in-person', status: 'completed',
    reason: 'Cough for a week, worse at night', symptoms: ['Cough', 'Wheezing', 'Mild fever'], sharedRecordIds: ['r7'],
    bookedDaysBefore: 1, methodIndex: 0, reminderMinutesBefore: 60, followUpDate: a1.date,
    clinical: {
      diagnosis: 'Acute bronchitis with mild asthma flare',
      medicines: [
        med('Montelukast 10 mg', '1 tablet', '0-0-1', 'bedtime', 30),
        med('Levocetirizine 5 mg', '1 tablet', '0-0-1', 'bedtime', 5),
        med('Salbutamol inhaler 100 mcg', '2 puffs', 'As needed', 'any', 30, 'Use when wheezy; note how often you need it'),
      ],
      advice: ['Steam inhalation twice a day', 'Avoid dust and smoke', 'Seek care at once if breathing gets difficult'],
      tests: ['Complete blood count', 'Chest X-ray'],
      rxNotes: 'Bring the inhaler to the follow-up visit.',
      complaint: 'Cough for seven days, wheezing at night, low-grade fever',
      observations: 'Scattered wheeze on both sides, no crackles. SpO₂ 96% on room air.',
      plan: 'Short course of anti-allergy medicine, controller tablet for a month, reliever inhaler as needed. CBC and chest X-ray.',
      vitals: { bp: '122/80', pulse: 88, tempF: 99.4, spo2: 96, weightKg: 78 },
      privateNote: 'Known penicillin allergy — avoid if antibiotics are needed. Consider spirometry review.',
    },
  });

  b.add({
    id: 'a4', patientId: 'p1', doctorId: 'd4', offset: -75, time: '10:00', mode: 'in-person', status: 'completed',
    reason: 'Review of cholesterol report from office health check', symptoms: [], sharedRecordIds: ['r3'],
    bookedDaysBefore: 5, methodIndex: 2,
    clinical: {
      diagnosis: 'Borderline high LDL cholesterol; ECG normal',
      medicines: [med('Vitamin D3 60,000 IU', '1 sachet', 'Once a week', 'after-food', 84, 'Every Sunday after lunch')],
      advice: ['Cut down on fried food and sweets', '150 minutes of exercise a week', 'Repeat lipid profile in 3 months'],
      tests: ['Lipid profile (repeat in 3 months)'],
      complaint: 'Abnormal lipid profile on routine check-up',
      observations: 'No chest pain or breathlessness. ECG: normal sinus rhythm. LDL 162 mg/dL.',
      plan: 'Lifestyle measures first. Reassess lipids in three months before considering medicine.',
      vitals: { bp: '126/84', pulse: 76, spo2: 99, weightKg: 80 },
    },
  });

  b.add({
    id: 'a5', patientId: 'p1', memberId: 'f2', doctorId: 'd7', offset: -40, time: '09:30', mode: 'in-person', status: 'completed',
    reason: 'Scheduled vaccination for Aarav', symptoms: [], bookedDaysBefore: 10, methodIndex: 1,
    clinical: {
      diagnosis: 'Healthy child — routine vaccination given',
      medicines: [med('Paracetamol syrup 250 mg/5 ml', '5 ml', 'As needed', 'any', 2, 'Only if fever above 100°F after the vaccine')],
      advice: ['Mild fever or soreness at the injection site is common for a day', 'Keep the vaccination card safe'],
      tests: [],
      followUpDays: 180,
      complaint: 'Due for scheduled vaccination',
      observations: 'Active and playful. Weight and height on track for age.',
      plan: 'Vaccine given as per schedule. Next dose due in six months.',
      vitals: { tempF: 98.4, weightKg: 20 },
    },
  });

  b.add({
    id: 'a6', patientId: 'p1', doctorId: 'd9', offset: -30, time: '11:00', mode: 'video', status: 'cancelled',
    reason: 'Knee pain after a weekend football game', symptoms: ['Knee pain'], bookedDaysBefore: 4, methodIndex: 0,
    cancelledBy: 'patient', cancelReason: 'Feeling better, no longer needed',
  });

  b.add({
    id: 'a7', patientId: 'p1', memberId: 'f3', doctorId: 'd1', offset: 3, time: '17:30', mode: 'in-person', status: 'pending',
    reason: 'Sugar and BP review for my father', symptoms: [], notes: 'He takes Metformin and Amlodipine. Recent sugar readings are around 160 fasting.',
    bookedMinutesAgo: 95, methodIndex: 0,
  });

  b.add({
    id: 'a8', patientId: 'p1', doctorId: 'd19', offset: -100, time: '15:00', mode: 'video', status: 'completed',
    reason: 'Stress at work and trouble falling asleep', symptoms: ['Stress', 'Insomnia'], bookedDaysBefore: 3, methodIndex: 2,
    clinical: {
      diagnosis: 'Work-related stress with sleep difficulty',
      medicines: [],
      advice: [
        'Keep fixed sleep and wake times, even on weekends',
        'No screens for an hour before bed',
        'Ten minutes of slow breathing practice each evening',
        'Limit tea and coffee after 4 PM',
      ],
      tests: [],
      followUpDays: 30,
      complaint: 'Difficulty falling asleep and feeling on edge for a month',
      observations: 'Coherent, good insight. No thoughts of self-harm. Stress linked to a project deadline.',
      plan: 'Sleep hygiene and relaxation techniques. Review in a month; consider counselling referral if not improving.',
    },
  });

  b.add({
    id: 'a9', patientId: 'p1', doctorId: 'd17', offset: -50, time: '10:15', mode: 'in-person', status: 'no-show',
    reason: 'Eye strain from long screen hours', symptoms: ['Eye strain', 'Headache'], bookedDaysBefore: 7, methodIndex: 4,
  });

  b.add({
    id: 'a10', patientId: 'p1', doctorId: 'd6', offset: -12, time: '17:00', mode: 'in-person', status: 'rejected',
    reason: 'Rash on the neck after a new soap', symptoms: ['Rash', 'Itching'], bookedDaysBefore: 2, methodIndex: 0,
    rejectReason: 'Fully booked on the requested day — please choose another slot.',
  });

  b.add({
    id: 'a11', patientId: 'p1', doctorId: 'd1', offset: -120, time: '18:00', mode: 'in-person', status: 'completed',
    reason: 'High fever since last night', symptoms: ['Fever', 'Body ache', 'Headache'], bookedDaysBefore: 0, methodIndex: 1,
    clinical: {
      ...GP_TEMPLATES[0],
      observations: 'Temperature 101.2°F, mild throat congestion, chest clear. Dengue NS1 advised as a precaution.',
      tests: ['Dengue NS1 antigen', 'Complete blood count'],
      vitals: { bp: '116/76', pulse: 96, tempF: 101.2, spo2: 98, weightKg: 79 },
    },
  });

  b.add({
    id: 'a12', patientId: 'p1', memberId: 'f1', doctorId: 'd11', offset: 10, time: '11:00', mode: 'video', status: 'confirmed',
    reason: 'Pre-pregnancy counselling for Kavya', symptoms: [], payLater: true, bookedDaysBefore: 1, reminderMinutesBefore: 1440,
  });

  // ---- The demo doctor's day: today, requests, follow-ups --------------------
  b.add({
    id: 'a13', patientId: 'p7', doctorId: 'd1', offset: 0, time: '10:00', mode: 'in-person', status: 'confirmed',
    reason: 'Cough not settling after two weeks', symptoms: ['Cough'], bookedDaysBefore: 2, methodIndex: 3,
  });
  b.add({
    id: 'a14', patientId: 'p2', doctorId: 'd1', offset: 0, time: '11:30', mode: 'video', status: 'confirmed',
    reason: 'Fever for two days', symptoms: ['Fever', 'Headache'], bookedDaysBefore: 1, methodIndex: 0,
  });
  b.add({
    id: 'a15', patientId: 'p8', doctorId: 'd1', offset: 0, time: '12:15', mode: 'video', status: 'confirmed',
    reason: 'Headache and tiredness for a week', symptoms: ['Headache', 'Tiredness'], bookedDaysBefore: 3, methodIndex: 5, rescheduled: true,
  });
  b.add({
    id: 'a16', patientId: 'p5', doctorId: 'd1', offset: 0, time: '17:30', mode: 'video', status: 'confirmed',
    reason: 'Acidity after meals', symptoms: ['Acidity'], bookedDaysBefore: 1, methodIndex: 2,
  });
  b.add({
    id: 'a17', patientId: 'p5', doctorId: 'd1', offset: 1, time: '09:30', mode: 'video', status: 'pending',
    reason: 'Report review — sugar slightly high', symptoms: [], bookedMinutesAgo: 30, methodIndex: 0,
  });
  b.add({
    id: 'a18', patientId: 'p9', doctorId: 'd1', offset: 2, time: '18:00', mode: 'video', status: 'pending',
    reason: 'Sore throat and mild fever', symptoms: ['Sore throat', 'Fever'], bookedMinutesAgo: 240, methodIndex: 1,
  });
  b.add({
    id: 'a19', patientId: 'p3', doctorId: 'd1', offset: 4, time: '12:00', mode: 'video', status: 'pending',
    reason: 'Second opinion on blood pressure medicines', symptoms: [], bookedMinutesAgo: 760, methodIndex: 4,
  });
  b.add({
    id: 'a20', patientId: 'p6', doctorId: 'd1', offset: 6, time: '10:00', mode: 'video', status: 'confirmed',
    reason: 'Thyroid report discussion', symptoms: ['Tiredness'], bookedDaysBefore: 2, methodIndex: 0, reminderMinutesBefore: 60,
  });
  b.add({
    id: 'a21', patientId: 'p7', doctorId: 'd1', offset: -7, time: '09:15', mode: 'in-person', status: 'completed',
    reason: 'Sore throat and runny nose', symptoms: ['Sore throat', 'Runny nose'], bookedDaysBefore: 1, methodIndex: 3,
    clinical: { ...GP_TEMPLATES[1], followUpDays: 14 },
  });
  b.add({
    id: 'a22', patientId: 'p10', doctorId: 'd1', offset: -14, time: '12:00', mode: 'video', status: 'completed',
    reason: 'Blood pressure review', symptoms: [], bookedDaysBefore: 5, methodIndex: 4,
    clinical: { ...GP_TEMPLATES[3], medicines: [med('Telmisartan 40 mg', '1 tablet', '1-0-0', 'any', 90, 'Continue as before')] },
  });
  b.add({
    id: 'a23', patientId: 'p12', doctorId: 'd1', offset: -3, time: '18:30', mode: 'in-person', status: 'completed',
    reason: 'Burning stomach pain after meals', symptoms: ['Acidity', 'Nausea'], bookedDaysBefore: 1, methodIndex: 0,
    clinical: { ...GP_TEMPLATES[2], privateNote: 'Allergic to ibuprofen — avoid NSAIDs.' },
  });
  b.add({
    id: 'a24', patientId: 'p11', doctorId: 'd1', offset: -2, time: '11:00', mode: 'video', status: 'cancelled',
    reason: 'Fever and cold', symptoms: ['Fever'], bookedDaysBefore: 3, methodIndex: 1,
    cancelledBy: 'doctor', cancelReason: 'Doctor was called in for a hospital emergency',
  });
  b.add({
    id: 'a25', patientId: 'p9', doctorId: 'd1', offset: -9, time: '17:15', mode: 'video', status: 'no-show',
    reason: 'Back pain after the gym', symptoms: ['Back pain'], bookedDaysBefore: 2, methodIndex: 2,
  });
}

// ---- Generated history ---------------------------------------------------------

const METRO: Record<string, string> = { Gurugram: 'New Delhi' };
const metro = (city: string): string => METRO[city] ?? city;

/** Children seen by pediatricians: [account holder, family member]. */
const PEDIATRIC_PATIENTS: [string, string][] = [
  ['p2', 'f4'],
  ['p9', 'f6'],
  ['p4', 'f7'],
];

function addGenerated(b: Builder, doctors: Doctor[], patients: Patient[], hospitals: Hospital[], target: number): void {
  const rng: Rng = createRng(90210);
  const cityOf = new Map(hospitals.map((h) => [h.id, metro(h.city)]));
  const active = doctors.filter((d) => d.status === 'active');
  const pool = patients.filter((p) => p.id !== 'p1');
  let n = 26;
  let attempts = 0;

  while (n < 26 + target && attempts < target * 4) {
    const doctor = active[attempts % active.length];
    attempts++;
    const doctorCity = cityOf.get(doctor.hospitalId) ?? '';
    const hasVideo = doctor.modes.includes('video');

    // Who is being seen.
    let patientId: string;
    let memberId: string | undefined;
    if (doctor.specializationId === 'pediatrics') {
      [patientId, memberId] = rng.pick(PEDIATRIC_PATIENTS);
    } else {
      const candidates = pool.filter(
        (p) => (doctor.specializationId !== 'gynecology' || p.gender === 'female') && (hasVideo || metro(p.city) === doctorCity),
      );
      if (!candidates.length) continue;
      patientId = rng.pick(candidates).id;
    }
    const patient = pool.find((p) => p.id === patientId) as Patient;
    const sameCity = metro(patient.city) === doctorCity;
    const mode: ConsultMode = !sameCity ? 'video' : hasVideo && rng.chance(0.25) ? 'video' : 'in-person';

    // When — past visits lean towards recent weeks so trend charts rise.
    const future = rng.chance(0.15);
    const offset = future ? rng.int(1, 14) : -1 - Math.floor(179 * Math.pow(rng.next(), 1.6));

    // What happened.
    let status: AppointmentStatus;
    let cancelledBy: Role | undefined;
    if (future) {
      const roll = rng.next();
      status = roll < 0.06 ? 'cancelled' : !doctor.instantBooking && roll < 0.45 ? 'pending' : 'confirmed';
      cancelledBy = 'patient';
    } else {
      const roll = rng.next();
      if (roll < 0.09) {
        status = 'cancelled';
        cancelledBy = rng.chance(0.75) ? 'patient' : 'doctor';
      } else if (roll < 0.14) status = 'no-show';
      else if (roll < 0.2 && !doctor.instantBooking) status = 'rejected';
      else status = 'completed';
    }

    const reasons = REASONS[doctor.specializationId] ?? REASONS['general-physician'];
    const r = rng.pick(reasons);
    const grid = gridFor(doctor, offset);
    const created = b.add({
      id: `a${n}`,
      patientId,
      memberId,
      doctorId: doctor.id,
      offset,
      time: grid.length ? rng.pick(grid) : undefined,
      mode,
      status,
      reason: r.reason,
      symptoms: r.symptoms,
      discount: rng.chance(0.12) ? rng.pick([50, 100]) : 0,
      bookedDaysBefore: rng.int(0, 9),
      bookedMinutesAgo: status === 'pending' ? rng.int(20, POLICIES.requestResponseHours * 60 - 60) : undefined,
      payLater: future && status !== 'cancelled' && rng.chance(0.15),
      methodIndex: rng.int(0, PAYMENT_METHODS.length - 1),
      cancelledBy,
      cancelReason:
        status === 'cancelled'
          ? cancelledBy === 'doctor'
            ? rng.pick(['Doctor unavailable due to an emergency', 'Doctor on unplanned leave'])
            : rng.pick(['Change of plans', 'Feeling better', 'Booked by mistake', 'Could not get leave from work'])
          : undefined,
      rejectReason: status === 'rejected' ? rng.pick(['Fully booked on the requested day', 'Needs an in-person specialist first', 'Doctor on leave that day']) : undefined,
      rescheduled: status !== 'pending' && rng.chance(0.08),
      reminderMinutesBefore: rng.chance(0.4) ? rng.pick([30, 60, 1440]) : undefined,
      clinical: doctor.id === 'd1' && status === 'completed' ? rng.pick(GP_TEMPLATES) : undefined,
    });
    if (created) n++;
  }
}

// ---- Entry point ---------------------------------------------------------------

export function createAppointments(
  doctors: Doctor[],
  patients: Patient[],
  family: FamilyMember[],
  hospitals: Hospital[],
): AppointmentBundle {
  const b = new Builder({
    doctors: new Map(doctors.map((d) => [d.id, d])),
    patients: new Map(patients.map((p) => [p.id, p])),
    family: new Map(family.map((f) => [f.id, f])),
  });
  addStories(b);
  addGenerated(b, doctors, patients, hospitals, 150);
  return b.out;
}
