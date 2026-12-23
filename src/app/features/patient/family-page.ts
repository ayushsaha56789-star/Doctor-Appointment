import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { showServerErrors } from '@core/api/form-errors';
import { ConfirmService } from '@core/confirm.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { Appointment, BloodGroup, FamilyMember, Gender, Relation, Tone } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { DbService, isApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { EmptyState } from '@shared/ui/empty-state';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { Menu } from '@shared/ui/menu';
import { Modal } from '@shared/ui/modal';
import { PageHeader } from '@shared/ui/page-header';
import { SegmentOption, Segmented } from '@shared/ui/segmented';
import { Skeleton } from '@shared/ui/skeleton';
import { StatusBadge } from '@shared/ui/status-badge';
import { ageFrom, parseISODate, toISODate } from '@shared/utils/dates';
import './patient-home.i18n';
import { ChipInput } from './profile-chip-input';
import { BLOOD_GROUPS, RELATIONS, dobValidator, formatPhone, phoneValidator } from './profile-validators';

const HISTORY_PREVIEW = 3;

const RELATION_TONES: Record<Relation | 'self', Tone> = {
  self: 'teal',
  spouse: 'pink',
  child: 'amber',
  parent: 'purple',
  sibling: 'blue',
  grandparent: 'navy',
  other: 'green',
};

interface HistoryRow {
  a: Appointment;
  doctor: string;
  specialist: string;
}

interface PersonView {
  /** null for the account holder. */
  id: string | null;
  key: string;
  name: string;
  relation: Relation | 'self';
  tone: Tone;
  gender: Gender;
  ageLabel: string;
  phone?: string;
  bloodGroup?: BloodGroup;
  allergies: string[];
  conditions: string[];
  history: HistoryRow[];
  upcoming: number;
  past: number;
  member?: FamilyMember;
}

/** /patient/family: the account holder plus dependants, each with their own visit history. */
@Component({
  selector: 'me-family-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    ...FORMAT_PIPES,
    Avatar,
    ChipInput,
    EmptyState,
    FieldError,
    Icon,
    Menu,
    Modal,
    PageHeader,
    Segmented,
    Skeleton,
    StatusBadge,
  ],
  templateUrl: './family-page.html',
  styleUrl: './family-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FamilyPage {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly db = inject(DbService);
  private readonly patients = inject(PatientService);
  private readonly appts = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly confirmSvc = inject(ConfirmService);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly i18n = inject(I18nService);

  /** With the server: false until the family list has been read. */
  private readonly loaded = signal(!inject(BackendService).isApi());
  protected readonly ready = computed(() => this.db.ready() && this.loaded());
  protected readonly relations = RELATIONS;
  protected readonly bloodGroups = BLOOD_GROUPS;
  protected readonly preview = HISTORY_PREVIEW;
  protected readonly maxDob = toISODate(new Date());

  protected readonly family = this.patients.family;
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());
  protected readonly flashKey = signal<string | null>(null);

  protected readonly people = computed<PersonView[]>(() => {
    const me = this.patients.me();
    if (!me) return [];
    const all = this.appts.mine();
    const self: PersonView = {
      id: null,
      key: 'self',
      name: me.name,
      relation: 'self',
      tone: RELATION_TONES.self,
      gender: me.gender,
      ageLabel: this.ageLabel(me.dob),
      phone: me.phone,
      bloodGroup: me.bloodGroup,
      allergies: me.allergies,
      conditions: me.conditions,
      ...this.historyOf(all.filter((a) => !a.memberId)),
    };
    const members = this.family().map(
      (m): PersonView => ({
        id: m.id,
        key: m.id,
        name: m.name,
        relation: m.relation,
        tone: RELATION_TONES[m.relation] ?? 'teal',
        gender: m.gender,
        ageLabel: this.ageLabel(m.dob),
        phone: m.phone,
        bloodGroup: m.bloodGroup,
        allergies: m.allergies,
        conditions: m.conditions,
        member: m,
        ...this.historyOf(all.filter((a) => a.memberId === m.id)),
      }),
    );
    return [self, ...members];
  });

  protected readonly summary = computed(() => {
    const list = this.people();
    const family = list.filter((p) => p.id);
    return {
      people: list.length,
      upcoming: family.reduce((n, p) => n + p.upcoming, 0),
      past: list.reduce((n, p) => n + p.past, 0),
    };
  });

  // ── Add / edit modal ───────────────────────────────────────
  protected readonly modalOpen = signal(false);
  protected readonly editing = signal<FamilyMember | null>(null);
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    relation: ['' as Relation | '', Validators.required],
    gender: ['female' as Gender, Validators.required],
    dob: ['', [Validators.required, dobValidator(() => this.i18n.t('profile.f.dobOld'))]],
    phone: ['', phoneValidator],
    bloodGroup: ['' as BloodGroup | ''],
    allergies: [[] as string[]],
    conditions: [[] as string[]],
  });
  protected readonly f = this.form.controls;

  protected readonly genderOptions = computed<SegmentOption[]>(() => [
    { value: 'female', label: this.i18n.t('gender.female') },
    { value: 'male', label: this.i18n.t('gender.male') },
    { value: 'other', label: this.i18n.t('gender.other') },
  ]);
  protected readonly allergySuggestions = computed(() =>
    ['penicillin', 'sulfa', 'peanuts', 'egg', 'dust', 'pollen', 'lactose'].map((k) => this.i18n.t(`profile.sug.${k}`)),
  );
  protected readonly conditionSuggestions = computed(() =>
    ['asthma', 'diabetes', 'bp', 'thyroid', 'migraine', 'arthritis'].map((k) => this.i18n.t(`profile.sug.${k}`)),
  );

  constructor() {
    void this.load();
  }

  /** With the server: a fresh read of the family list (shown as empty if it can't be read). */
  private async load(): Promise<void> {
    if (this.loaded()) return;
    try {
      await this.patients.loadFamily();
    } catch (err) {
      this.toast.error(this.i18n.t('error.generic'), isApiError(err) ? this.i18n.l(err.text) : undefined);
    } finally {
      this.loaded.set(true);
    }
  }

  protected openAdd(): void {
    this.editing.set(null);
    this.submitted.set(false);
    this.form.reset({ name: '', relation: '', gender: 'female', dob: '', phone: '', bloodGroup: '', allergies: [], conditions: [] });
    this.modalOpen.set(true);
  }

  protected openEdit(m: FamilyMember): void {
    this.editing.set(m);
    this.submitted.set(false);
    this.form.reset({
      name: m.name,
      relation: m.relation,
      gender: m.gender,
      dob: m.dob,
      phone: m.phone ?? '',
      bloodGroup: m.bloodGroup ?? '',
      allergies: [...m.allergies],
      conditions: [...m.conditions],
    });
    this.modalOpen.set(true);
  }

  protected async save(): Promise<void> {
    if (this.saving()) return;
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      queueMicrotask(() => document.querySelector<HTMLElement>('.family-form .ng-invalid:is(input, select)')?.focus());
      return;
    }
    const v = this.form.getRawValue();
    const input = {
      name: v.name.trim().replace(/\s+/g, ' '),
      relation: v.relation as Relation,
      gender: v.gender,
      dob: v.dob,
      phone: formatPhone(v.phone) || undefined,
      bloodGroup: v.bloodGroup || undefined,
      allergies: v.allergies,
      conditions: v.conditions,
    };
    this.saving.set(true);
    try {
      const editing = this.editing();
      if (editing) {
        await this.patients.updateMember(editing.id, input);
        this.toast.success(this.i18n.t('family.updated'));
        this.flash(editing.id);
      } else {
        const added = await this.patients.addMember(input);
        this.toast.success(this.i18n.t('family.added', { name: added.name }));
        this.flash(added.id);
      }
      this.modalOpen.set(false);
    } catch (err) {
      if (showServerErrors(this.form, err)) queueMicrotask(() => document.querySelector<HTMLElement>('.family-form .ng-invalid:is(input, select)')?.focus());
      this.toast.error(this.i18n.t('family.saveFailed'), isApiError(err) ? this.i18n.l(err.text) : undefined);
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(m: FamilyMember): Promise<void> {
    const upcoming = this.appts.mine().filter((a) => a.memberId === m.id && this.appts.isUpcoming(a)).length;
    const body = this.i18n.t('family.confirm.body');
    const ok = await this.confirmSvc.confirm({
      title: this.i18n.t('family.confirm.title', { name: m.name }),
      message: upcoming ? `${body} ${this.i18n.t('family.confirm.upcoming', { n: upcoming })}` : body,
      confirmText: this.i18n.t('family.confirm.ok'),
      cancelText: this.i18n.t('family.confirm.keep'),
      tone: 'danger',
      icon: 'user-x',
    });
    if (!ok) return;
    try {
      await this.patients.removeMember(m.id);
      this.toast.success(this.i18n.t('family.removed', { name: m.name }));
    } catch (err) {
      this.toast.error(this.i18n.t('family.saveFailed'), isApiError(err) ? this.i18n.l(err.text) : undefined);
    }
  }

  protected toggleHistory(key: string): void {
    this.expanded.update((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // ── Helpers ────────────────────────────────────────────────
  private historyOf(list: Appointment[]): Pick<PersonView, 'history' | 'upcoming' | 'past'> {
    const upcoming = list.filter((a) => this.appts.isUpcoming(a)).length;
    return {
      history: list.map((a) => {
        const doc = this.doctors.byId(a.doctorId);
        const spec = doc ? this.doctors.specialization(doc.specializationId) : undefined;
        return { a, doctor: doc?.name ?? '', specialist: spec ? this.i18n.l(spec.specialist) : '' };
      }),
      upcoming,
      past: list.length - upcoming,
    };
  }

  private ageLabel(dob: string): string {
    if (!dob) return '–';
    const years = ageFrom(dob);
    if (years >= 1) return this.i18n.t('common.years', { n: years });
    const b = parseISODate(dob);
    const now = new Date();
    const months = Math.max(0, (now.getFullYear() - b.getFullYear()) * 12 + now.getMonth() - b.getMonth() - (now.getDate() < b.getDate() ? 1 : 0));
    return this.i18n.t('family.ageMonths', { n: months });
  }

  private flash(key: string): void {
    this.flashKey.set(key);
    setTimeout(() => {
      this.host.querySelector(`#person-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 80);
    setTimeout(() => {
      if (this.flashKey() === key) this.flashKey.set(null);
    }, 2200);
  }
}
