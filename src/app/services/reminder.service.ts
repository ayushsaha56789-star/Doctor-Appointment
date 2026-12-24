import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import { BackendService } from '@core/api/backend.service';
import { ServerStatus } from '@core/api/server-status';
import { ClockService } from '@core/clock.service';
import type { DoseLog, ID, ISODate, MedicineSchedule, Prescription, Reminder, TimeHM } from '@models';
import { addDays, dayKeyOf, parseISODate, toISODate } from '@shared/utils/dates';
import { uid } from '@shared/utils/ids';
import { AuthService } from './auth.service';
import { ApiError, DbService, isApiError, latency } from './db.service';

export type ReminderInput = Omit<Reminder, 'id' | 'patientId' | 'createdAt' | 'done'> & { done?: boolean };
export type MedicineInput = Omit<MedicineSchedule, 'id' | 'patientId' | 'createdAt' | 'log'>;

/** One scheduled dose on a given day. */
export interface Dose {
  schedule: MedicineSchedule;
  date: ISODate;
  time: TimeHM;
  status: DoseLog['status'] | 'due' | 'upcoming';
}

/** A reminder or medicine as the server returns it: with the version to send back when saving. */
type ReminderView = Reminder & { version: number };
type MedicineView = MedicineSchedule & { version: number };

/** Default clock times for a "morning-afternoon-night" frequency like "1-0-1". */
const SLOT_TIMES: TimeHM[] = ['08:00', '14:00', '21:00'];

const REMINDERS = '/api/patient/reminders';
const MEDICINES = '/api/patient/medicines';
const NOT_FOUND = { en: 'That reminder was not found.', hi: 'यह रिमाइंडर नहीं मिला।' };

/**
 * Health and medicine reminders (from the server with ?api=1, otherwise this browser's data).
 * In-app only: nothing is sent by SMS or email.
 */
@Injectable({ providedIn: 'root' })
export class ReminderService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly clock = inject(ClockService);
  private readonly backend = inject(BackendService);
  private readonly api = inject(ApiClient);
  private readonly server = inject(ServerStatus);
  private readonly patientId = computed(() => this.auth.patient()?.id);
  private loading: { patientId: ID; done: Promise<void> } | null = null;

  readonly reminders = computed(() => {
    const id = this.patientId();
    if (!id) return [];
    return this.db
      .select('reminders')()
      .filter((r) => r.patientId === id)
      .sort((a, b) => Number(a.done) - Number(b.done) || (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')));
  });
  readonly upcoming = computed(() => this.reminders().filter((r) => !r.done && r.date >= this.clock.today()));
  readonly overdue = computed(() => this.reminders().filter((r) => !r.done && r.date < this.clock.today()));

  readonly medicines = computed(() => {
    const id = this.patientId();
    return id ? this.db.select('medicines')().filter((m) => m.patientId === id) : [];
  });
  readonly activeMedicines = computed(() => this.medicines().filter((m) => m.active));
  readonly todayDoses = computed(() => this.dosesFor(this.clock.today()));

  constructor() {
    // With the server: the signed-in patient's reminders and medicines, read once per sign-in (the dashboard and MediAssist use them too),
    // and again when the server answers after it couldn't be reached.
    effect(() => {
      this.server.back();
      const id = this.patientId();
      if (id && this.backend.isApi()) {
        untracked(() => void this.load().catch((err) => console.warn('[MediEase] Could not load the reminders', err)));
      }
    });
  }

  /** With the server: reads the signed-in patient's reminders and medicines into the cache (calls at the same time share one read). */
  load(): Promise<void> {
    const patientId = this.patientId();
    if (!this.backend.isApi() || !patientId) return Promise.resolve();
    if (this.loading?.patientId === patientId) return this.loading.done;
    const done = this.fetch(patientId).finally(() => {
      if (this.loading?.done === done) this.loading = null;
    });
    this.loading = { patientId, done };
    return done;
  }

  private async fetch(patientId: ID): Promise<void> {
    const [reminders, medicines] = await Promise.all([
      this.api.get<ReminderView[]>(REMINDERS),
      this.api.get<MedicineView[]>(MEDICINES),
    ]);
    if (this.patientId() !== patientId) return;
    this.db.update('reminders', (all) => [...reminders, ...all.filter((r) => r.patientId !== patientId)]);
    this.db.update('medicines', (all) => [...medicines.map(withLog), ...all.filter((m) => m.patientId !== patientId)]);
  }

  // ---- Reminders ----------------------------------------------------------------

  async add(input: ReminderInput): Promise<Reminder> {
    if (this.backend.isApi()) {
      return this.db.upsert('reminders', await this.api.post<ReminderView>(REMINDERS, reminderFields(input)));
    }
    await latency();
    const me = this.must();
    const r: Reminder = { ...input, done: input.done ?? false, id: uid('rm'), patientId: me, createdAt: new Date().toISOString() };
    this.db.insert('reminders', r);
    return r;
  }

  /** Saves a reminder; with the server, every field is sent (the current value of those not in `changes`). */
  async update(id: ID, changes: Partial<ReminderInput>): Promise<void> {
    if (this.backend.isApi()) {
      const current = this.reminderById(id);
      const body = { ...reminderFields({ ...current, ...changes }), version: versionOf(current) };
      await this.reloadOnMiss(async () => {
        this.db.upsert('reminders', await this.api.put<ReminderView>(`${REMINDERS}/${encodeURIComponent(id)}`, body));
      });
      return;
    }
    await latency();
    this.db.patch('reminders', id, changes);
  }

  async remove(id: ID): Promise<void> {
    if (this.backend.isApi()) {
      await ignoreMissing(this.api.delete(`${REMINDERS}/${encodeURIComponent(id)}`));
      this.db.remove('reminders', id);
      return;
    }
    await latency(150, 300);
    this.db.remove('reminders', id);
  }

  /** Marks done; a repeating reminder rolls forward to its next date instead. A done reminder opens again. */
  async toggleDone(id: ID): Promise<void> {
    if (this.backend.isApi()) {
      const current = this.reminderById(id);
      const action = current.done ? 'reopen' : 'complete';
      await this.reloadOnMiss(async () => {
        this.db.upsert('reminders', await this.api.post<ReminderView>(`${REMINDERS}/${encodeURIComponent(id)}/${action}`));
      });
      return;
    }
    await latency(150, 300);
    this.db.patch('reminders', id, (r) => {
      if (r.done) return { done: false };
      if (r.repeat === 'none') return { done: true };
      return { date: nextOccurrence(r.date, r.repeat) };
    });
  }

  // ---- Medicines ------------------------------------------------------------------

  async addMedicine(input: MedicineInput): Promise<MedicineSchedule> {
    if (this.backend.isApi()) {
      return this.db.upsert('medicines', withLog(await this.api.post<MedicineView>(MEDICINES, medicineFields(input))));
    }
    await latency();
    const me = this.must();
    const m: MedicineSchedule = { ...input, id: uid('med'), patientId: me, log: [], createdAt: new Date().toISOString() };
    this.db.insert('medicines', m);
    return m;
  }

  /** Saves a medicine; with the server, every field is sent (the current value of those not in `changes`). */
  async updateMedicine(id: ID, changes: Partial<MedicineInput>): Promise<void> {
    if (this.backend.isApi()) {
      const current = this.medicineById(id);
      const body = { ...medicineFields({ ...current, ...changes }), version: versionOf(current) };
      await this.reloadOnMiss(async () => {
        this.db.upsert('medicines', withLog(await this.api.put<MedicineView>(`${MEDICINES}/${encodeURIComponent(id)}`, body)));
      });
      return;
    }
    await latency();
    this.db.patch('medicines', id, changes);
  }

  async removeMedicine(id: ID): Promise<void> {
    if (this.backend.isApi()) {
      await ignoreMissing(this.api.delete(`${MEDICINES}/${encodeURIComponent(id)}`));
      this.db.remove('medicines', id);
      return;
    }
    await latency(150, 300);
    this.db.remove('medicines', id);
  }

  /**
   * Records a dose as taken or skipped (logging again replaces it). The mark shows at once; with
   * the server, it is taken back if the server refuses it.
   */
  async logDose(id: ID, date: ISODate, time: TimeHM, status: DoseLog['status']): Promise<void> {
    const before = this.db.snapshot('medicines').find((m) => m.id === id)?.log;
    this.db.patch('medicines', id, (m) => ({
      log: [...m.log.filter((l) => !(l.date === date && l.time === time)), { date, time, status, at: new Date().toISOString() }],
    }));
    if (!this.backend.isApi()) return;
    try {
      const view = await this.api.put<MedicineView>(this.dosePath(id, date, time), { status });
      // Only this dose's mark is taken from the reply, so a mark still on its way is not overwritten.
      const saved = view.log?.find((l) => l.date === date && l.time === time);
      if (saved) this.restoreLog(id, date, time, [saved]);
    } catch (err) {
      this.restoreLog(id, date, time, before);
      throw err;
    }
  }

  async undoDose(id: ID, date: ISODate, time: TimeHM): Promise<void> {
    const before = this.db.snapshot('medicines').find((m) => m.id === id)?.log;
    this.db.patch('medicines', id, (m) => ({ log: m.log.filter((l) => !(l.date === date && l.time === time)) }));
    if (!this.backend.isApi()) return;
    try {
      await this.api.delete(this.dosePath(id, date, time));
    } catch (err) {
      this.restoreLog(id, date, time, before);
      throw err;
    }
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
    if (this.backend.isApi()) {
      const views = await this.api.post<MedicineView[]>(`${MEDICINES}/from-prescription`, { prescriptionId: rx.id });
      this.db.upsertMany('medicines', views.map(withLog));
      return views.length;
    }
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

  private reminderById(id: ID): Reminder {
    const r = this.db.snapshot('reminders').find((x) => x.id === id);
    if (!r) throw new ApiError('not-found', NOT_FOUND);
    return r;
  }

  private medicineById(id: ID): MedicineSchedule {
    const m = this.db.snapshot('medicines').find((x) => x.id === id);
    if (!m) throw new ApiError('not-found', NOT_FOUND);
    return m;
  }

  private dosePath(id: ID, date: ISODate, time: TimeHM): string {
    return `${MEDICINES}/${encodeURIComponent(id)}/doses/${encodeURIComponent(date)}/${encodeURIComponent(time)}`;
  }

  /** Sets one dose mark as it is in `log` (or clears it when `log` has none for that dose). */
  private restoreLog(id: ID, date: ISODate, time: TimeHM, before: DoseLog[] | undefined): void {
    if (!before) return;
    const was = before.find((l) => l.date === date && l.time === time);
    this.db.patch('medicines', id, (m) => ({
      log: [...m.log.filter((l) => !(l.date === date && l.time === time)), ...(was ? [was] : [])],
    }));
  }

  /** Runs a change; when the item has moved on or gone (another tab), reads the list again, then fails as before. */
  private async reloadOnMiss(change: () => Promise<void>): Promise<void> {
    try {
      await change();
    } catch (err) {
      if (isApiError(err) && (err.code === 'conflict' || err.code === 'not-found')) await this.load().catch(() => undefined);
      throw err;
    }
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

function versionOf(item: object): number | undefined {
  return (item as { version?: number }).version;
}

/** The server leaves out an empty dose log. */
function withLog(view: MedicineView): MedicineView {
  return { ...view, log: view.log ?? [], days: view.days ?? [] };
}

/** Already deleted elsewhere counts as deleted. */
async function ignoreMissing(request: Promise<unknown>): Promise<void> {
  try {
    await request;
  } catch (err) {
    if (!isApiError(err) || err.code !== 'not-found') throw err;
  }
}

/** The fields the server's reminder form takes (it replaces them all). */
function reminderFields(r: Partial<ReminderInput>): Partial<ReminderInput> {
  return { type: r.type, title: r.title, date: r.date, time: r.time, notes: r.notes, repeat: r.repeat, memberId: r.memberId };
}

/** The fields the server's medicine form takes (it replaces them all). */
function medicineFields(m: Partial<MedicineInput>): Partial<MedicineInput> {
  return {
    medicine: m.medicine,
    dosage: m.dosage,
    timing: m.timing,
    times: m.times,
    days: m.days,
    startDate: m.startDate,
    endDate: m.endDate,
    instructions: m.instructions,
    active: m.active,
    memberId: m.memberId,
  };
}
