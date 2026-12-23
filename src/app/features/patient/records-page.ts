import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { ConfirmService } from '@core/confirm.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { Appointment, MedicalRecord, Prescription, RecordType, Tone } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { DbService, isApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { RecordService } from '@services/record.service';
import { Reveal } from '@shared/directives/reveal';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Menu } from '@shared/ui/menu';
import { PageHeader } from '@shared/ui/page-header';
import { SearchInput } from '@shared/ui/search-input';
import { Skeleton } from '@shared/ui/skeleton';
import { TabItem, TabPanel, Tabs } from '@shared/ui/tabs';
import { formatBytes, formatDate } from '@shared/utils/format';
import { RECORD_TYPES, RecordDocs, recordTypeMeta } from './records-docs';
import { RecordsShare } from './records-share';
import { RecordsUpload } from './records-upload';
import { RecordsViewer } from './records-viewer';
import './patient-health.i18n';

type View = 'records' | 'timeline';

interface RecordView {
  r: MedicalRecord;
  icon: string;
  tone: Tone;
  person: string;
  isSelf: boolean;
}

interface VisitEntry {
  kind: 'visit';
  date: string;
  key: string;
  a: Appointment;
  doctorName: string;
  specialty: string;
  place: string;
  person: string;
  isSelf: boolean;
  rx?: Prescription;
  plan?: string;
}

interface RecordEntry {
  kind: 'record';
  date: string;
  key: string;
  v: RecordView;
}

type TimelineEntry = VisitEntry | RecordEntry;

/** /patient/records: medical records, health timeline, upload, viewer and sharing. */
@Component({
  selector: 'me-records-page',
  imports: [
    RouterLink,
    TPipe,
    ...FORMAT_PIPES,
    Reveal,
    EmptyState,
    Icon,
    Menu,
    PageHeader,
    SearchInput,
    Skeleton,
    Tabs,
    TabPanel,
    RecordsViewer,
    RecordsUpload,
    RecordsShare,
  ],
  templateUrl: './records-page.html',
  styleUrl: './records-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordsPage {
  private readonly db = inject(DbService);
  private readonly recordsSvc = inject(RecordService);
  private readonly appts = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly patients = inject(PatientService);
  private readonly docs = inject(RecordDocs);
  private readonly confirm = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly i18n = inject(I18nService);

  /** With the server, files are kept there rather than in this browser. */
  protected readonly onServer = inject(BackendService).isApi;
  private readonly loaded = signal(!this.onServer());
  protected readonly ready = computed(() => this.db.ready() && this.loaded());
  protected readonly types = RECORD_TYPES;
  protected readonly people = this.patients.people;

  // ── Filters ────────────────────────────────────────────────
  protected readonly view = signal<View>(this.route.snapshot.queryParamMap.get('tab') === 'timeline' ? 'timeline' : 'records');
  protected readonly category = signal<RecordType | 'all'>('all');
  protected readonly member = signal<string>('all');
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly search = signal('');
  protected readonly dateOrderError = computed(() => !!this.from() && !!this.to() && this.from() > this.to());
  protected readonly filtersActive = computed(
    () => this.category() !== 'all' || this.member() !== 'all' || !!this.from() || !!this.to() || !!this.search().trim(),
  );

  protected readonly tabs = computed<TabItem[]>(() => [
    { id: 'records', label: this.i18n.t('records.tab.records'), icon: 'folder', count: this.all().length },
    { id: 'timeline', label: this.i18n.t('records.tab.timeline'), icon: 'history' },
  ]);

  // ── Data ───────────────────────────────────────────────────
  private readonly all = this.recordsSvc.mine;

  private readonly completed = computed(() => this.appts.mine().filter((a) => a.status === 'completed'));

  private personOf(memberId?: string): { name: string; isSelf: boolean } {
    if (memberId) return { name: this.patients.member(memberId)?.name ?? '', isSelf: false };
    return { name: this.i18n.t('records.self'), isSelf: true };
  }

  private matchesMember(memberId?: string): boolean {
    const m = this.member();
    if (m === 'all') return true;
    if (m === 'self') return !memberId;
    return memberId === m;
  }

  private inRange(date: string): boolean {
    if (this.dateOrderError()) return true;
    const f = this.from();
    const t = this.to();
    return (!f || date >= f) && (!t || date <= t);
  }

  private textOf(r: MedicalRecord): string {
    return [r.title, r.doctorName, r.facility, r.notes, ...r.tags, this.i18n.t(`records.type.${r.type}`), r.file?.name]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
  }

  /** Records matching person, dates and search (category applied separately for the chip counts). */
  private readonly base = computed(() => {
    const q = this.search().trim().toLowerCase();
    return this.all().filter((r) => this.matchesMember(r.memberId) && this.inRange(r.date) && (!q || this.textOf(r).includes(q)));
  });

  protected readonly categories = computed(() => {
    const base = this.base();
    return [
      { id: 'all' as const, icon: 'files', tone: 'teal' as Tone, count: base.length },
      ...RECORD_TYPES.map((t) => ({ ...t, count: base.filter((r) => r.type === t.id).length })),
    ];
  });

  protected readonly visible = computed<RecordView[]>(() => {
    const c = this.category();
    return this.base()
      .filter((r) => c === 'all' || r.type === c)
      .map((r) => this.toView(r));
  });

  private toView(r: MedicalRecord): RecordView {
    const meta = recordTypeMeta(r.type);
    const p = this.personOf(r.memberId);
    return { r, icon: meta.icon, tone: meta.tone, person: p.name, isSelf: p.isSelf };
  }

  protected readonly stats = computed(() => {
    const all = this.all();
    const people = new Set(all.map((r) => r.memberId ?? 'self'));
    return {
      records: all.length,
      visits: this.completed().length,
      shared: all.filter((r) => r.sharedWithDoctorIds.length > 0).length,
      people: people.size,
    };
  });

  /** Rough size of the files kept in localStorage, or (with the server) the size of those kept there. */
  protected readonly storageUsed = computed(() => {
    const used = this.onServer()
      ? this.all().reduce((sum, r) => sum + (r.file?.stored ? r.file.size : 0), 0)
      : this.all().reduce((sum, r) => sum + (r.file?.dataUrl?.length ?? 0), 0);
    return used ? formatBytes(used) : null;
  });

  // ── Timeline ───────────────────────────────────────────────
  protected readonly timeline = computed(() => {
    const q = this.search().trim().toLowerCase();
    const lang = this.i18n.lang();
    const entries: TimelineEntry[] = [];
    for (const a of this.completed()) {
      if (!this.matchesMember(a.memberId) || !this.inRange(a.date)) continue;
      const doctor = this.doctors.byId(a.doctorId);
      const spec = doctor ? this.doctors.specialization(doctor.specializationId) : undefined;
      const rx = this.appts.prescription(a.prescriptionId);
      const note = this.appts.note(a.consultationNoteId);
      const hospital = this.doctors.hospital(a.hospitalId);
      const p = this.personOf(a.memberId);
      const entry: VisitEntry = {
        kind: 'visit',
        date: a.date,
        key: `v-${a.id}`,
        a,
        doctorName: doctor?.name ?? '',
        specialty: spec ? this.i18n.l(spec.specialist) : '',
        place: a.mode === 'video' ? this.i18n.t('mode.video') : (hospital?.name ?? ''),
        person: p.name,
        isSelf: p.isSelf,
        rx,
        plan: note?.plan,
      };
      const text = [entry.doctorName, entry.specialty, entry.place, a.reason, rx?.diagnosis, note?.plan].join(' ').toLowerCase();
      if (q && !text.includes(q)) continue;
      entries.push(entry);
    }
    for (const r of this.base()) entries.push({ kind: 'record', date: r.date, key: `r-${r.id}`, v: this.toView(r) });
    entries.sort((x, y) => y.date.localeCompare(x.date) || (x.kind === 'visit' ? -1 : 1));

    const groups: { key: string; label: string; items: TimelineEntry[] }[] = [];
    for (const e of entries) {
      const key = e.date.slice(0, 7);
      let g = groups.at(-1);
      if (!g || g.key !== key) {
        g = { key, label: formatDate(`${key}-01`, 'month', lang), items: [] };
        groups.push(g);
      }
      g.items.push(e);
    }
    return groups;
  });

  // ── Dialog state ───────────────────────────────────────────
  protected readonly viewerOpen = signal(false);
  private readonly viewing = signal<MedicalRecord | null>(null);
  protected readonly viewRecord = computed(() => {
    const r = this.viewing();
    return r ? (this.recordsSvc.byId(r.id) ?? r) : null;
  });
  protected readonly uploadOpen = signal(false);
  protected readonly editing = signal<MedicalRecord | null>(null);
  protected readonly shareOpen = signal(false);
  protected readonly sharing = signal<MedicalRecord | null>(null);
  protected readonly shareRecord = computed(() => {
    const r = this.sharing();
    return r ? (this.recordsSvc.byId(r.id) ?? r) : null;
  });

  constructor() {
    void this.load();
  }

  /** With the server: a fresh read of the records (shown as empty if they can't be read). */
  private async load(): Promise<void> {
    try {
      await this.recordsSvc.loadMine();
    } catch (err) {
      this.toast.error(this.i18n.t('error.generic'), isApiError(err) ? this.i18n.l(err.text) : undefined);
    } finally {
      this.loaded.set(true);
    }
    // `?view=<recordId>` opens a record directly (used by links from other screens).
    const id = this.route.snapshot.queryParamMap.get('view');
    const r = id ? this.recordsSvc.byId(id) : undefined;
    if (r) this.open(r);
  }

  protected setView(v: string | null): void {
    this.view.set(v === 'timeline' ? 'timeline' : 'records');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: v === 'timeline' ? 'timeline' : null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  protected clearFilters(): void {
    this.category.set('all');
    this.member.set('all');
    this.from.set('');
    this.to.set('');
    this.search.set('');
  }

  protected inputValue(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  // ── Actions ────────────────────────────────────────────────
  protected upload(): void {
    this.editing.set(null);
    this.uploadOpen.set(true);
  }

  protected open(r: MedicalRecord): void {
    this.viewing.set(r);
    this.viewerOpen.set(true);
  }

  protected openPrescription(e: VisitEntry): void {
    const stored = this.all().find((r) => r.appointmentId === e.a.id && r.type === 'prescription');
    const r = stored ?? this.docs.prescriptionRecord(e.a);
    if (r) this.open(r);
  }

  protected async download(r: MedicalRecord): Promise<void> {
    const full = await this.withFile(r);
    if (!full) return;
    this.docs.download(this.docs.context(full));
    this.toast.success(this.i18n.t('records.toast.downloaded'), full.file?.dataUrl ? full.file.name : undefined);
  }

  protected async print(r: MedicalRecord): Promise<void> {
    const full = await this.withFile(r);
    if (full) this.docs.print(this.docs.context(full));
  }

  /** The record with its file, downloaded from the server first when it keeps one; null if that failed. */
  private async withFile(r: MedicalRecord): Promise<MedicalRecord | null> {
    try {
      return (await this.recordsSvc.loadFile(r.id)) ?? r;
    } catch (err) {
      this.toast.error(this.i18n.t('records.fileFailed'), isApiError(err) ? this.i18n.l(err.text) : undefined);
      return null;
    }
  }

  protected edit(r: MedicalRecord): void {
    this.viewerOpen.set(false);
    this.editing.set(r);
    this.uploadOpen.set(true);
  }

  protected share(r: MedicalRecord): void {
    this.viewerOpen.set(false);
    this.sharing.set(r);
    this.shareOpen.set(true);
  }

  protected async remove(r: MedicalRecord): Promise<void> {
    const ok = await this.confirm.confirm({
      title: this.i18n.t('records.del.title'),
      message: this.i18n.t('records.del.body', { title: r.title }),
      confirmText: this.i18n.t('common.delete'),
      tone: 'danger',
      icon: 'trash',
    });
    if (!ok) return;
    try {
      await this.recordsSvc.remove(r.id);
      this.viewerOpen.set(false);
      this.toast.success(this.i18n.t('records.toast.deleted'), r.title);
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    }
  }

  protected onSaved(r: MedicalRecord): void {
    if (this.category() !== 'all' && this.category() !== r.type) this.category.set('all');
  }

  protected sharedLabel(r: MedicalRecord): string {
    const n = r.sharedWithDoctorIds.length;
    if (!n) return this.i18n.t('records.private');
    return n === 1 ? this.i18n.t('records.sharedOne') : this.i18n.t('records.shared', { n });
  }

  protected countLabel(n: number): string {
    return n === 1 ? this.i18n.t('records.countOne') : this.i18n.t('records.count', { n });
  }
}
