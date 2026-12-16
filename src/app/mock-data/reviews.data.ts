import type { Appointment, Doctor, Patient, Review } from '@models';
import { createRng } from './mock-time';
import { shiftDate } from './records.data';
import { counter, shortName } from './seed-utils';

/**
 * 3–5 reviews per active doctor, linked to completed visits where possible.
 * Mutates the linked appointments to set `reviewId`.
 * Two reviews are flagged and one is pending, for the moderation screens.
 */

const TAGS = ['Explains clearly', 'On time', 'Friendly', 'Thorough', 'Good listener', 'Value for money', 'Clean clinic'];

const COMMENTS: Record<5 | 4 | 3 | 2, { title: string; comment: string }[]> = {
  5: [
    { title: 'Very patient and clear', comment: 'Listened to every concern without rushing and explained the plan in simple words.' },
    { title: 'Highly recommended', comment: 'Felt much better within a few days. The follow-up instructions were easy to follow.' },
    { title: 'Excellent experience', comment: 'On time, friendly and thorough. The clinic staff were helpful too.' },
    { title: 'Great video consult', comment: 'The video call was smooth and the doctor took time to go through my reports.' },
    { title: 'बहुत अच्छे डॉक्टर', comment: 'डॉक्टर ने हर बात ध्यान से सुनी और बहुत आसान भाषा में समझाया।' },
    { title: 'Caring doctor', comment: 'My parents felt comfortable asking questions. Will visit again.' },
  ],
  4: [
    { title: 'Good consultation', comment: 'Helpful advice and clear prescription. Waited about 15 minutes past my slot.' },
    { title: 'Knowledgeable', comment: 'Explained the reports well. Would have liked a little more time.' },
    { title: 'Satisfied', comment: 'Good doctor, the booking process was quick. Parking was a bit hard to find.' },
    { title: 'Sahi salah mili', comment: 'Doctor ne achhe se samjhaya, bas thoda wait karna pada.' },
  ],
  3: [
    { title: 'Okay visit', comment: 'The advice was fine but the consult felt rushed.' },
    { title: 'Average', comment: 'Treatment helped, though I had to wait almost 40 minutes.' },
  ],
  2: [{ title: 'Long wait', comment: 'Waited over an hour and the consultation lasted five minutes.' }],
};

const REPLIES = [
  'Thank you for your kind words. Wishing you good health!',
  'Glad you are feeling better. Do keep up with the follow-up plan.',
  'Thank you for the feedback — we are working on reducing waiting times.',
  'आपके शब्दों के लिए धन्यवाद। अपना ध्यान रखें।',
];

export function createReviews(doctors: Doctor[], patients: Patient[], appointments: Appointment[]): Review[] {
  const rng = createRng(4242);
  const nextId = counter('rv');
  const patientById = new Map(patients.map((p) => [p.id, p]));
  const reviews: Review[] = [];
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const build = (doctor: Doctor, appt: Appointment | undefined, patient: Patient, date: string, ratingHint: number): Review => {
    const rating = Math.max(2, Math.min(5, ratingHint)) as 5 | 4 | 3 | 2;
    const text = rng.pick(COMMENTS[rating]);
    const tags = rating >= 4 ? [rng.pick(TAGS), rng.pick(TAGS)].filter((t, i, arr) => arr.indexOf(t) === i) : rating === 2 ? ['Long wait'] : [];
    const review: Review = {
      id: nextId(),
      doctorId: doctor.id,
      patientId: patient.id,
      patientName: shortName(patient.name),
      appointmentId: appt?.id,
      rating,
      title: text.title,
      comment: text.comment,
      tags,
      date,
      status: 'published',
      doctorReply: rng.chance(0.3) ? { text: rng.pick(REPLIES), date: shiftDate(date, 1) > today ? today : shiftDate(date, 1) } : undefined,
      helpfulCount: rng.int(0, 38),
      verified: !!appt,
    };
    if (appt) appt.reviewId = review.id;
    return review;
  };

  const dateAfter = (date: string): string => {
    const d = shiftDate(date, rng.int(0, 3));
    return d > today ? today : d;
  };

  // The demo patient's own reviews (a3 is left unreviewed on purpose: it gets a "rate your visit" prompt).
  const byId = new Map(appointments.map((a) => [a.id, a]));
  const p1 = patientById.get('p1') as Patient;
  for (const [apptId, rating] of [['a4', 5], ['a8', 4]] as const) {
    const appt = byId.get(apptId) as Appointment;
    const doctor = doctors.find((d) => d.id === appt.doctorId) as Doctor;
    reviews.push(build(doctor, appt, p1, dateAfter(appt.date), rating));
  }

  for (const doctor of doctors.filter((d) => d.status === 'active')) {
    const already = reviews.filter((r) => r.doctorId === doctor.id).length;
    const want = 3 + (Number(doctor.id.slice(1)) % 3) - already;
    const completed = appointments.filter((a) => a.doctorId === doctor.id && a.status === 'completed' && a.patientId !== 'p1' && !a.reviewId);
    for (let i = 0; i < want; i++) {
      // Mostly near the doctor's average, with the odd lower score.
      const hint = Math.round(doctor.rating + (rng.next() - 0.6) * 1.6);
      const appt = completed[i];
      if (appt) {
        reviews.push(build(doctor, appt, patientById.get(appt.patientId) as Patient, dateAfter(appt.date), hint));
      } else {
        // Older review from before the generated window: not linked, so not verified.
        const patient = rng.pick(patients.filter((p) => p.id !== 'p1'));
        reviews.push(build(doctor, undefined, patient, shiftDate(today, -rng.int(190, 400)), hint));
      }
    }
  }

  // Moderation queue.
  const flag = (doctorId: string, comment: string, title: string) => {
    const r = reviews.find((x) => x.doctorId === doctorId && x.status === 'published' && x.patientId !== 'p1');
    if (r) Object.assign(r, { status: 'flagged', comment, title, rating: 1, tags: [], doctorReply: undefined, helpfulCount: 0 });
  };
  flag('d13', 'Worst doctor ever!!! Visit my clinic instead, call 00000 99999 for a discount.', 'Do not go');
  flag('d20', 'Total fraud. Everyone working there should be ashamed.', 'Fraud');
  const pending = reviews.find((x) => x.doctorId === 'd3' && x.status === 'published' && x.verified);
  if (pending) {
    pending.status = 'pending';
    pending.date = today;
    pending.doctorReply = undefined;
  }

  return reviews;
}
