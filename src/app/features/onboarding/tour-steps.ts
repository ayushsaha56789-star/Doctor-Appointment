import type { Role } from '@models';

export type TourId = 'main';

/** Values of the `data-tour` attributes the tour points at. */
export type TourTarget = 'search' | 'doctor-card' | 'book' | 'appointments' | 'records' | 'assistant';

export interface TourStep {
  readonly target: TourTarget;
  readonly icon: string;
  /** i18n keys */
  readonly title: string;
  readonly text: string;
  /**
   * Pages the target lives on, most likely first. When the current page is not
   * one of them, the tour opens the first one that has the target. Leave it out
   * for parts of the app shell (navigation, MediAssist) that are on every page.
   */
  readonly routes?: readonly string[];
}

const ASSISTANT: TourStep = {
  target: 'assistant',
  icon: 'bot',
  title: 'tour.step.assistant.title',
  text: 'tour.step.assistant.text',
};

export const PATIENT_TOUR: readonly TourStep[] = [
  { target: 'search', icon: 'search', title: 'tour.step.search.title', text: 'tour.step.search.text', routes: ['/patient/doctors'] },
  { target: 'doctor-card', icon: 'stethoscope', title: 'tour.step.card.title', text: 'tour.step.card.text', routes: ['/patient/doctors'] },
  { target: 'book', icon: 'calendar-plus', title: 'tour.step.book.title', text: 'tour.step.book.text', routes: ['/patient/doctors'] },
  { target: 'appointments', icon: 'calendar-check', title: 'tour.step.appointments.title', text: 'tour.step.appointments.text' },
  { target: 'records', icon: 'file-text', title: 'tour.step.records.title', text: 'tour.step.records.text' },
  ASSISTANT,
];

export const GUEST_TOUR: readonly TourStep[] = [
  { target: 'search', icon: 'search', title: 'tour.step.search.title', text: 'tour.step.search.guestText', routes: ['/', '/doctors'] },
  { target: 'doctor-card', icon: 'stethoscope', title: 'tour.step.card.title', text: 'tour.step.card.text', routes: ['/', '/doctors'] },
  { target: 'book', icon: 'calendar-plus', title: 'tour.step.book.title', text: 'tour.step.book.guestText', routes: ['/', '/doctors'] },
  ASSISTANT,
];

/** The steps for a role, or null when the role has no tour (doctors and admins). */
export function tourStepsFor(role: Role | null): readonly TourStep[] | null {
  if (role === null) return GUEST_TOUR;
  return role === 'patient' ? PATIENT_TOUR : null;
}
