import type { DbCollections } from '@models';
import { createActivity, createTickets } from './activity.data';
import { createAppointments } from './appointments.data';
import { createDoctors } from './doctors.data';
import { createHospitals } from './hospitals.data';
import { createNotifications } from './notifications.data';
import { createFamily, createPatients, createUsers } from './people.data';
import { createRecords } from './records.data';
import { createMedicines, createReminders } from './reminders.data';
import { createReviews } from './reviews.data';
import { createSpecializations } from './specializations.data';

export { FAQS, HEALTH_TIPS, TESTIMONIALS } from './content.data';
export { DEMO_ACCOUNTS, DEMO_PASSWORD } from './people.data';

/**
 * Builds a fresh, self-consistent demo database. Every date is relative to now,
 * so the seed never goes stale. Call it on first visit and on "Reset demo data".
 */
export function createSeed(): DbCollections {
  const specializations = createSpecializations();
  const hospitals = createHospitals();
  const doctors = createDoctors();
  const patients = createPatients();
  const family = createFamily();
  const users = createUsers(patients, doctors);

  const { appointments, payments, prescriptions, consultationNotes } = createAppointments(doctors, patients, family, hospitals);
  const records = createRecords(appointments);
  // Sets appointment.reviewId on the visits it reviews.
  const reviews = createReviews(doctors, patients, appointments);

  return {
    users,
    patients,
    family,
    doctors,
    specializations,
    hospitals,
    appointments: appointments.sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : -1)),
    prescriptions,
    consultationNotes,
    records,
    reviews,
    notifications: createNotifications(appointments).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    reminders: createReminders(appointments),
    medicines: createMedicines(appointments),
    payments,
    activity: createActivity(appointments, doctors, patients),
    tickets: createTickets(),
  };
}
