import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { ClockService } from '@core/clock.service';
import { ConfettiService } from '@core/confetti.service';
import { ConfirmService } from '@core/confirm.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { DayKey, MedicineSchedule, Reminder, ReminderType } from '@models';
import { DbService, isApiError } from '@services/db.service';
import { PatientService } from '@services/patient.service';
import { Dose, ReminderService } from '@services/reminder.service';
import { Reveal } from '@shared/directives/reveal';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { Skeleton } from '@shared/ui/skeleton';
import { TabItem, TabPanel, Tabs } from '@shared/ui/tabs';
import { addDays, daysBetween } from '@shared/utils/dates';
import { formatDate, formatTime12 } from '@shared/utils/format';
import { REMINDER_TYPES, RemindersForm } from './reminders-form';
import { RemindersMedicineForm } from './reminders-medicine-form';
import { RemindersRx } from './reminders-rx';
import './patient-health.i18n';

type Tab = 'reminders' | 'medicines';
type GroupId = 'overdue' | 'today' | 'upcoming' | 'done';

interface ReminderView {
  r: Reminder;
  icon: string;
  person: string | null;
  when: string;
}

const GROUP_TONES: Record<GroupId, string> = { overdue: 'red', today: 'amber', upcoming: 'teal', done: 'green' };
const GROUP_ICONS: Record<GroupId, string> = { overdue: 'triangle-alert', today: 'alarm-clock', upcoming: 'calendar-days', done: 'circle-check' };

/** /patient/reminders: health reminders plus the medicine schedule. In-app only. */
@Component({
  selector: 'me-reminders-page',
  imports: [
    RouterLink,
    TPipe,
    ...FORMAT_PIPES,
    Reveal,
    EmptyState,
    Icon,
    PageHeader,
    Skeleton,
    Tabs,
    TabPanel,
    RemindersForm,
    RemindersMedicineForm,
    RemindersRx,
  ],
  templateUrl: './reminders-page.html',
  styleUrl: './reminders-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RemindersPage {
  private readonly db = inject(DbService);
  private readonly svc = inject(ReminderService);
  private readonly patients = inject(PatientService);
  private readonly clock = inject(ClockService);
  private readonly confirm = inject(ConfirmService);
  private readonly confetti = inject(ConfettiService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly i18n = inject(I18nService);

  /** With the server, the lists are read when the page opens. */
  private readonly loaded = signal(!inject(BackendService).isApi());
  protected readonly ready = computed(() => this.db.ready() && this.loaded());
  protected readonly today = this.clock.today;
  protected readonly groupTones = GROUP_TONES;
  protected readonly groupIcons = GROUP_ICONS;

  protected readonly tab = signal<Tab>(this.route.snapshot.queryParamMap.get('tab') === 'medicines' ? 'medicines' : 'reminders');
  protected readonly typeFilter = signal<ReminderType | 'all'>('all');

  protected readonly tabs = computed<TabItem[]>(() => [
    { id: 'reminders', label: this.i18n.t('rem.tab.reminders'), icon: 'alarm-clock', count: this.openCount() || undefined },
    { id: 'medicines', label: this.i18n.t('rem.tab.medicines'), icon: 'pill', count: this.dosesLeft() || undefined },
  ]);

  // ── Reminders ──────────────────────────────────────────────
  private readonly all = this.svc.reminders;
  private readonly openCount = computed(() => this.all().filter((r) => !r.done).length);

  protected readonly typeChips = computed(() => {
    const all = this.all();
    return [
      { id: 'all' as const, icon: 'list', count: all.length },
      ...REMINDER_TYPES.map((t) => ({ ...t, count: all.filter((r) => r.type === t.id).length })).filter((t) => t.count > 0),
    ];
  });

  protected readonly groups = computed(() => {
    const today = this.today();
    const f = this.typeFilter();
    const list = this.all().filter((r) => f === 'all' || r.type === f);
    const out: Record<GroupId, ReminderView[]> = { overdue: [], today: [], upcoming: [], done: [] };
    for (const r of list) {
      const g: GroupId = r.done ? 'done' : r.date < today ? 'overdue' : r.date === today ? 'today' : 'upcoming';
      out[g].push(this.toView(r, today));
    }
    out.done.sort((a, b) => b.r.date.localeCompare(a.r.date));
    return (['overdue', 'today', 'upcoming', 'done'] as GroupId[])
      .map((id) => ({ id, items: out[id] }))
      .filter((g) => g.items.length > 0);
  });

  protected readonly nothingOpen = computed(() => this.groups().every((g) => g.id === 'done'));

  private toView(r: Reminder, today: string): ReminderView {
    const t = (k: string, p?: Record<string, string | number>) => this.i18n.t(k, p);
    const diff = daysBetween(today, r.date);
    let when = '';
    if (!r.done) {
      if (diff < 0) when = diff === -1 ? t('rem.oneDayOverdue') : t('rem.daysOverdue', { n: -diff });
      else if (diff === 0) when = t('common.today');
      else if (diff === 1) when = t('common.tomorrow');
      else when = t('rem.inDays', { n: diff });
    }
    return {
      r,
      icon: REMINDER_TYPES.find((x) => x.id === r.type)?.icon ?? 'bell',
      person: r.memberId ? (this.patients.member(r.memberId)?.name ?? null) : null,
      when,
    };
  }

  protected readonly stats = computed(() => {
    const today = this.today();
    const open = this.all().filter((r) => !r.done);
    return {
      overdue: open.filter((r) => r.date < today).length,
      today: open.filter((r) => r.date === today).length,
      upcoming: open.filter((r) => r.date > today).length,
    };
  });

  // ── Medicines ──────────────────────────────────────────────
  protected readonly doses = this.svc.todayDoses;
  protected readonly dosesTaken = computed(() => this.doses().filter((d) => d.status === 'taken').length);
  protected readonly dosesLeft = computed(() => this.doses().filter((d) => d.status === 'due' || d.status === 'upcoming').length);
  protected readonly dosePct = computed(() => {
    const n = this.doses().length;
    return n ? Math.round((this.dosesTaken() / n) * 100) : 0;
  });
  protected readonly adherence = computed(() => {
    this.db.select('medicines')();
    this.clock.today();
    return this.svc.adherence(7);
  });

  protected readonly week = computed(() => {
    const today = this.today();
    const lang = this.i18n.lang();
    return Array.from({ length: 7 }, (_, k) => {
      const date = addDays(today, k - 6);
      const doses = this.svc.dosesFor(date).filter((d) => d.status !== 'upcoming');
      const taken = doses.filter((d) => d.status === 'taken').length;
      const skipped = doses.filter((d) => d.status === 'skipped').length;
      const day = formatDate(date, 'weekdayShort', lang);
      return {
        date,
        day,
        total: doses.length,
        taken,
        skipped,
        pct: doses.length ? Math.round((taken / doses.length) * 100) : 0,
        isToday: date === today,
        label: doses.length
          ? this.i18n.t('rem.med.dayBar', { day: formatDate(date, 'weekday', lang), taken, total: doses.length })
          : this.i18n.t('rem.med.dayNone', { day: formatDate(date, 'weekday', lang) }),
      };
    });
  });

  protected readonly medicines = computed(() => {
    const today = this.today();
    return this.svc
      .medicines()
      .map((m) => ({
        m,
        ended: !!m.endDate && m.endDate < today,
        person: m.memberId ? (this.patients.member(m.memberId)?.name ?? null) : null,
      }))
      .sort((a, b) => Number(a.ended) - Number(b.ended) || Number(b.m.active) - Number(a.m.active) || a.m.medicine.localeCompare(b.m.medicine));
  });

  protected personOf(memberId?: string): string | null {
    return memberId ? (this.patients.member(memberId)?.name ?? null) : null;
  }

  protected dayList(days: DayKey[]): string {
    if (!days.length) return this.i18n.t('rem.med.everyDay');
    return days.map((d) => this.i18n.t(`rem.day.${d}`)).join(', ');
  }

  // ── Dialogs ────────────────────────────────────────────────
  protected readonly formOpen = signal(false);
  protected readonly editing = signal<Reminder | null>(null);
  protected readonly medFormOpen = signal(false);
  protected readonly editingMed = signal<MedicineSchedule | null>(null);
  protected readonly rxOpen = signal(false);

  protected setTab(id: string | null): void {
    const t: Tab = id === 'medicines' ? 'medicines' : 'reminders';
    this.tab.set(t);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: t === 'medicines' ? 'medicines' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected addReminder(): void {
    this.editing.set(null);
    this.formOpen.set(true);
  }

  protected editReminder(r: Reminder): void {
    this.editing.set(r);
    this.formOpen.set(true);
  }

  protected addMedicine(): void {
    this.editingMed.set(null);
    this.medFormOpen.set(true);
  }

  protected editMedicine(m: MedicineSchedule): void {
    this.editingMed.set(m);
    this.medFormOpen.set(true);
  }

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    if (this.loaded()) return;
    try {
      await this.svc.load();
    } catch (err) {
      this.failed(err);
    } finally {
      this.loaded.set(true);
    }
  }

  private failed(err: unknown): void {
    this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
  }

  // ── Actions ────────────────────────────────────────────────
  protected readonly toggling = signal<string | null>(null);

  protected async toggle(r: Reminder): Promise<void> {
    if (this.toggling()) return;
    this.toggling.set(r.id);
    const wasDone = r.done;
    try {
      await this.svc.toggleDone(r.id);
      const after = this.all().find((x) => x.id === r.id);
      if (wasDone) {
        this.toast.info(this.i18n.t('rem.toast.undone'), r.title);
      } else if (r.repeat !== 'none' && after) {
        this.toast.success(this.i18n.t('rem.toast.done'), this.i18n.t('rem.toast.rolled', { date: formatDate(after.date, 'medium', this.i18n.lang()) }));
      } else {
        this.toast.success(this.i18n.t('rem.toast.done'), r.title, { label: this.i18n.t('common.undo'), run: () => void this.svc.toggleDone(r.id) });
      }
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.toggling.set(null);
    }
  }

  protected async removeReminder(r: Reminder): Promise<void> {
    const ok = await this.confirm.confirm({
      title: this.i18n.t('rem.del.title'),
      message: this.i18n.t('rem.del.body', { title: r.title }),
      confirmText: this.i18n.t('common.delete'),
      tone: 'danger',
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await this.svc.remove(r.id);
      this.toast.success(this.i18n.t('rem.toast.deleted'), r.title);
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    }
  }

  protected logDose(d: Dose, status: 'taken' | 'skipped', event?: Event): void {
    // The mark shows at once; it is taken back (with a message) if the server refuses it.
    void this.svc.logDose(d.schedule.id, d.date, d.time, status).catch((err) => this.failed(err));
    const wasLast = status === 'taken' && this.doses().every((x) => x.status === 'taken');
    const name = d.schedule.medicine;
    const undo = { label: this.i18n.t('common.undo'), run: () => this.undoDose(d) };
    if (status === 'taken') {
      this.toast.success(this.i18n.t('rem.toast.taken'), `${name} · ${formatTime12(d.time, this.i18n.lang())}`, undo);
      if (wasLast) {
        const el = (event?.currentTarget as Element | null) ?? this.host.nativeElement.querySelector('.doses');
        this.confetti.fromElement(el, 60);
      }
    } else {
      this.toast.info(this.i18n.t('rem.toast.skipped'), `${name} · ${formatTime12(d.time, this.i18n.lang())}`, undo);
    }
  }

  protected undoDose(d: Dose): void {
    void this.svc.undoDose(d.schedule.id, d.date, d.time).catch((err) => this.failed(err));
  }

  protected async toggleActive(m: MedicineSchedule): Promise<void> {
    try {
      await this.svc.updateMedicine(m.id, { active: !m.active });
      this.toast.info(this.i18n.t(m.active ? 'rem.toast.paused' : 'rem.toast.resumed', { name: m.medicine }));
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    }
  }

  protected async removeMedicine(m: MedicineSchedule): Promise<void> {
    const ok = await this.confirm.confirm({
      title: this.i18n.t('rem.med.del.title'),
      message: this.i18n.t('rem.med.del.body', { name: m.medicine }),
      confirmText: this.i18n.t('common.remove'),
      tone: 'danger',
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await this.svc.removeMedicine(m.id);
      this.toast.success(this.i18n.t('rem.toast.medDeleted'), m.medicine);
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    }
  }
}
