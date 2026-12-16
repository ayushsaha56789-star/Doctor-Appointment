import { Injectable, computed, inject } from '@angular/core';
import { ClockService } from '@core/clock.service';
import type { DoseLog, ID, ISODate, MedicineSchedule, Prescription, Reminder, TimeHM } from '@models';
import { addDays, dayKeyOf, parseISODate, toISODate } from '@shared/utils/dates';
import { uid } from '@shared/utils/ids';
import { AuthService } from './auth.service';
import { ApiError, DbService, latency } from './db.service';

export type ReminderInput = Omit<Reminder, 'id' | 'patientId' | 'createdAt' | 'done'> & { done?: boolean };
export type MedicineInput = Omit<MedicineSchedule, 'id' | 'patientId' | 'createdAt' | 'log'>;

/** One scheduled dose on a given day. */
export interface Dose {
  schedule: MedicineSchedule;
  date: ISODate;
  time: TimeHM;
  status: DoseLog['status'] | 'due' | 'upcoming';
}

/** Default clock times for a "morning-afternoon-night" frequency like "1-0-1". */
const SLOT_TIMES: TimeHM[] = ['08:00', '14:00', '21:00'];

/** Health and medicine reminders. In-app only: nothing is sent by SMS or email. */
@Injectable({ providedIn: 'root' })
export class ReminderService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly clock = inject(ClockService);

  readonly reminders = computed(() => {
    const id = this.auth.patient()?.id;
    if (!id) return [];
    return this.db
      .select('reminders')()
      .filter((r) => r.patientId === id)
      .sort((a, b) => Number(a.done) - Number(b.done) || (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
  });
  readonly upcoming = computed(() => this.reminders().filter((r) => !r.done && r.date >= this.clock.today()));
  readonly overdue = computed(() => this.reminders().filter((r) => !r.done && r.date < this.clock.today()));

  readonly medicines = computed(() => {
    const id = this.auth.patient()?.id;
    return id ? this.db.select('medicines')().filter((m) => m.patientId === id) : [];
  });
  readonly activeMedicines = computed(() => this.medicines().filter((m) => m.active));
  readonly todayDoses = computed(() => this.dosesFor(this.clock.today()));

  // ---- Reminders ----------------------------------------------------------------

  async add(input: ReminderInput): Promise<Reminder> {
    await latency();
    const me = this.must();
    const r: Reminder = { ...input, done: input.done ?? false, id: uid('rm'), patientId: me, createdAt: new Date().toISOString() };
    this.db.insert('reminders', r);
    return r;
  }

  async update(id: ID, changes: Partial<ReminderInput>): Promise<void> {
    await latency();
    this.db.patch('reminders', id, changes);
  }

  async remove(id: ID): Promise<void> {
    await latency(150, 300);
    this.db.remove('reminders', id);
  }

  /** Marks done; a repeating reminder rolls forward to its next date instead. */
  async toggleDone(id: ID): Promise<void> {
    await latency(150, 300);
    this.db.patch('reminders', id, (r) => {
      if (r.done) return { done: false };
      if (r.repeat === 'none') return { done: true };
      return { date: nextOccurrence(r.date, r.repeat) };
    });
  }

  // ---- Medicines ------------------------------------------------------------------

  async addMedicine(input: MedicineInput): Promise<MedicineSchedule> {
    await latency();
    const me = this.must();
    const m: MedicineSchedule = { ...input, id: uid('med'), patientId: me, log: [], createdAt: new Date().toISOString() };
    this.db.insert('medicines', m);
    return m;
  }

  async updateMedicine(id: ID, changes: Partial<MedicineInput>): Promise<void> {
    await latency();
    this.db.patch('medicines', id, changes);
  }

  async removeMedicine(id: ID): Promise<void> {
    await latency(150, 300);
    this.db.remove('medicines', id);
  }

  /** Records a dose as taken or skipped (logging again replaces it). */
  logDose(id: ID, date: ISODate, time: TimeHM, status: DoseLog['status']): void {
    this.db.patch('medicines', id, (m) => ({
      log: [...m.log.filter((l) => !(l.date === date && l.time === time)), { date, time, status, at: new Date().toISOString() }],
    }));
  }

  undoDose(id: ID, date: ISODate, time: TimeHM): void {
    this.db.patch('medicines', id, (m) => ({ log: m.log.filter((l) => !(l.date === date && l.time === time)) }));
  }

  /** Every dose scheduled on a date, with its status. */
  dosesFor(date: ISODate): Dose[] {
    const nowHM = new Date(this.clock.now()).toTimeString().slice(0, 5);
    const today = this.clock.today();
    const out: Dose[] = [];
    for (const m of this.activeMedicines()) {
      if (date < m.startDate || (m.endDate && date > m.endDate)) continue;
      if (m.days.length && !m.days.includes(dayKeyOf(date))) continue;
      for (const time of m.times) {
        const logged = m.log.find((l) => l.date === date && l.time === time);
        const status = logged?.status ?? (date < today || (date === today && time <= nowHM) ? 'due' : 'upcoming');
        out.push({ schedule: m, date, time, status });
      }
    }
    return out.sort((a, b) => a.time.localeCompare(b.time));
  }

  /** Share of scheduled doses marked taken over the last `days` days (0–100), or null with no doses. */
  adherence(days = 7): number | null {
    let total = 0;
    let taken = 0;
    for (let i = 0; i < days; i++) {
      for (const d of this.dosesFor(addDays(this.clock.today(), -i))) {
        if (d.status === 'upcoming') continue;
        total++;
        if (d.status === 'taken') taken++;
      }
    }
    return total ? Math.round((taken / total) * 100) : null;
  }

  /** Creates medicine reminders exactly as written on a prescription (nothing is changed or suggested). */
  async addFromPrescription(rx: Prescription): Promise<number> {
    await latency();
    const me = this.must();
    const start = toISODate(new Date());
    let count = 0;
    for (const med of rx.medicines) {
      const pattern = med.frequency.split('-').map((n) => Number(n) > 0);
      const times = pattern.length === 3 ? SLOT_TIMES.filter((_, i) => pattern[i]) : [SLOT_TIMES[0]];
      this.db.insert('medicines', {
        id: uid('med'),
        patientId: me,
        memberId: rx.memberId,
        medicine: med.name,
        dosage: med.dosage,
        timing: med.timing,
        times: times.length ? times : [SLOT_TIMES[0]],
        days: [],
        startDate: start,
        endDate: med.durationDays > 0 ? addDays(start, med.durationDays - 1) : undefined,
        instructions: med.instructions,
        active: true,
        prescriptionId: rx.id,
        log: [],
        createdAt: new Date().toISOString(),
      });
      count++;
    }
    return count;
  }

  private must(): ID {
    const id = this.auth.patient()?.id;
    if (!id) throw new ApiError('signed-out', { en: 'Please log in again.', hi: 'कृपया फिर से लॉग इन करें।' });
    return id;
  }
}

function nextOccurrence(date: ISODate, repeat: Reminder['repeat']): ISODate {
  if (repeat === 'weekly') return addDays(date, 7);
  const d = parseISODate(date);
  if (repeat === 'monthly') d.setMonth(d.getMonth() + 1);
  if (repeat === 'yearly') d.setFullYear(d.getFullYear() + 1);
  return toISODate(d);
}
