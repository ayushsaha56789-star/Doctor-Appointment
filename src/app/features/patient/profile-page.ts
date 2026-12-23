import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { BackendService } from '@core/api/backend.service';
import { showServerErrors } from '@core/api/form-errors';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { BloodGroup, Gender, Patient } from '@models';
import { AuthService } from '@services/auth.service';
import { DbService, isApiError } from '@services/db.service';
import { PatientService } from '@services/patient.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { SegmentOption, Segmented } from '@shared/ui/segmented';
import { Skeleton } from '@shared/ui/skeleton';
import { toISODate } from '@shared/utils/dates';
import './patient-home.i18n';
import { ChipInput } from './profile-chip-input';
import {
  BLOOD_GROUPS,
  bmiBand,
  bmiOf,
  completeOrEmpty,
  differsFromSibling,
  dobValidator,
  formatPhone,
  matchesSibling,
  passwordScore,
  passwordValidator,
  phoneValidator,
  strengthOf,
} from './profile-validators';

/** The server's names for the profile's fields, as paths in the form. */
const SERVER_FIELDS: Record<string, string> = {
  name: 'personal.name',
  email: 'personal.email',
  phone: 'personal.phone',
  gender: 'personal.gender',
  dob: 'personal.dob',
  city: 'personal.city',
  address: 'personal.address',
  bloodGroup: 'health.bloodGroup',
  heightCm: 'health.heightCm',
  weightKg: 'health.weightKg',
  allergies: 'health.allergies',
  conditions: 'health.conditions',
  currentMedications: 'health.currentMedications',
  'emergencyContact.name': 'emergency.name',
  'emergencyContact.relation': 'emergency.relation',
  'emergencyContact.phone': 'emergency.phone',
  'insurance.provider': 'insurance.provider',
  'insurance.policyNo': 'insurance.policyNo',
  'insurance.validTill': 'insurance.validTill',
};

interface Check {
  key: string;
  label: string;
  /** Id of the field to focus when the item is clicked. */
  target: string;
  done: boolean;
}

/** /patient/profile: personal, emergency, health and insurance details, plus password change. */
@Component({
  selector: 'me-profile-page',
  imports: [ReactiveFormsModule, TPipe, ...FORMAT_PIPES, Avatar, ChipInput, FieldError, Icon, PageHeader, Segmented, Skeleton],
  templateUrl: './profile-page.html',
  styleUrl: './profile-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfilePage {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly patients = inject(PatientService);
  private readonly backend = inject(BackendService);
  private readonly toast = inject(ToastService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly i18n = inject(I18nService);

  protected readonly ready = this.db.ready;
  protected readonly me = this.patients.me;
  protected readonly bloodGroups = BLOOD_GROUPS;

  // ── Profile form ───────────────────────────────────────────
  protected readonly form = this.fb.group({
    personal: this.fb.group({
      name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
      email: ['', [Validators.required, Validators.email, Validators.maxLength(80)]],
      phone: ['', [Validators.required, phoneValidator]],
      gender: ['male' as Gender, Validators.required],
      dob: ['', [Validators.required, dobValidator(() => this.i18n.t('profile.f.dobOld'))]],
      city: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(40)]],
      address: ['', Validators.maxLength(200)],
    }),
    emergency: this.fb.group(
      {
        name: ['', Validators.maxLength(60)],
        relation: ['', Validators.maxLength(30)],
        phone: ['', phoneValidator],
      },
      { validators: completeOrEmpty(['name', 'phone'], ['name', 'relation', 'phone'], () => this.i18n.t('profile.ec.incomplete')) },
    ),
    health: this.fb.group({
      bloodGroup: ['' as BloodGroup | ''],
      heightCm: [null as number | null, [Validators.min(50), Validators.max(250)]],
      weightKg: [null as number | null, [Validators.min(2), Validators.max(300)]],
      allergies: [[] as string[]],
      conditions: [[] as string[]],
      currentMedications: [[] as string[]],
    }),
    insurance: this.fb.group(
      {
        provider: ['', Validators.maxLength(60)],
        policyNo: ['', Validators.maxLength(40)],
        validTill: [''],
      },
      { validators: completeOrEmpty(['provider', 'policyNo'], ['provider', 'policyNo', 'validTill'], () => this.i18n.t('profile.ins.incomplete')) },
    ),
  });
  protected readonly c = {
    personal: this.form.controls.personal.controls,
    emergency: this.form.controls.emergency.controls,
    health: this.form.controls.health.controls,
    insurance: this.form.controls.insurance.controls,
  };

  /** Bumped on every form event so computed() can read form state. */
  private readonly tick = signal(0);
  private readonly value = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly dirty = computed(() => {
    this.tick();
    return this.form.dirty;
  });
  protected readonly saving = signal(false);
  protected readonly submitted = signal(false);
  private loadedFor: string | null = null;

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

  protected readonly bmi = computed(() => {
    const h = this.value().health;
    return bmiOf(h?.heightCm, h?.weightKg);
  });
  protected readonly bmiBand = computed(() => {
    const b = this.bmi();
    return b === null ? null : bmiBand(b);
  });
  protected readonly displayName = computed(() => this.value().personal?.name?.trim() || this.me()?.name || '');
  /** Latest allowed date of birth (today, local time). */
  protected readonly maxDob = toISODate(new Date());

  protected readonly checks = computed<Check[]>(() => {
    const v = this.value();
    const p = v.personal ?? {};
    const h = v.health ?? {};
    const e = v.emergency ?? {};
    const t = (k: string) => this.i18n.t(k);
    const has = (x: unknown) => String(x ?? '').trim().length > 0;
    return [
      { key: 'name', label: t('profile.f.name'), target: 'pf-name', done: has(p.name) },
      { key: 'email', label: t('profile.f.email'), target: 'pf-email', done: has(p.email) },
      { key: 'phone', label: t('profile.f.phone'), target: 'pf-phone', done: has(p.phone) },
      { key: 'dob', label: t('profile.f.dob'), target: 'pf-dob', done: has(p.dob) },
      { key: 'city', label: t('profile.f.city'), target: 'pf-city', done: has(p.city) },
      { key: 'address', label: t('profile.f.address'), target: 'pf-address', done: has(p.address) },
      { key: 'blood', label: t('profile.f.blood'), target: 'pf-blood', done: has(h.bloodGroup) },
      { key: 'body', label: `${t('profile.f.height')} / ${t('profile.f.weight')}`, target: 'pf-height', done: !!h.heightCm && !!h.weightKg },
      { key: 'ec', label: t('profile.sec.emergency'), target: 'pf-ec-name', done: has(e.name) && has(e.phone) },
    ];
  });
  protected readonly completeness = computed(() => {
    const list = this.checks();
    return Math.round((list.filter((x) => x.done).length / list.length) * 100);
  });
  protected readonly missing = computed(() => this.checks().filter((x) => !x.done));

  // ── Password form ──────────────────────────────────────────
  protected readonly pw = this.fb.group({
    current: ['', Validators.required],
    next: ['', [Validators.required, passwordValidator, differsFromSibling('current', () => this.i18n.t('profile.pw.same'))]],
    confirm: ['', [Validators.required, matchesSibling('next')]],
  });
  protected readonly pwFields = [
    { key: 'current', label: 'profile.pw.current', auto: 'current-password' },
    { key: 'next', label: 'profile.pw.next', auto: 'new-password' },
    { key: 'confirm', label: 'profile.pw.confirm', auto: 'new-password' },
  ] as const;
  protected readonly pwBusy = signal(false);
  protected readonly pwSubmitted = signal(false);
  protected readonly showPw = signal<Record<'current' | 'next' | 'confirm', boolean>>({ current: false, next: false, confirm: false });
  protected readonly pwNext = toSignal(this.pw.controls.next.valueChanges, { initialValue: '' });
  protected readonly pwScore = computed(() => passwordScore(this.pwNext()));
  protected readonly pwStrength = computed(() => strengthOf(this.pwScore()));

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.form.events.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => this.tick.update((n) => n + 1));
    // Cross-field rules re-run when the sibling they compare with changes.
    this.pw.controls.next.valueChanges.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      if (this.pw.controls.confirm.value) this.pw.controls.confirm.updateValueAndValidity({ emitEvent: false });
    });
    this.pw.controls.current.valueChanges.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => {
      if (this.pw.controls.next.value) this.pw.controls.next.updateValueAndValidity({ emitEvent: false });
    });

    // Fill the form once the patient record is available (and again if the account changes).
    effect(() => {
      const me = this.me();
      if (!me || me.id === this.loadedFor) return;
      untracked(() => this.fill(me));
      this.loadedFor = me.id;
    });

    // With the server: read the profile if signing in could not.
    if (this.backend.isApi() && !this.me()) {
      this.patients.loadProfile().catch((err) => this.toast.error(this.i18n.t('error.generic'), isApiError(err) ? this.i18n.l(err.text) : undefined));
    }

    // Warn before closing the tab with unsaved edits.
    const onUnload = (e: BeforeUnloadEvent) => {
      if (this.form.dirty && !this.saving()) e.preventDefault();
    };
    window.addEventListener('beforeunload', onUnload);
    destroyRef.onDestroy(() => window.removeEventListener('beforeunload', onUnload));
  }

  // ── Actions ────────────────────────────────────────────────
  protected togglePw(key: 'current' | 'next' | 'confirm'): void {
    this.showPw.update((s) => ({ ...s, [key]: !s[key] }));
  }

  protected focusField(id: string): void {
    const el = this.host.querySelector<HTMLElement>(`#${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.focus({ preventScroll: true });
  }

  protected discard(): void {
    const me = this.me();
    if (me) this.fill(me);
    this.submitted.set(false);
  }

  protected async save(): Promise<void> {
    if (this.saving()) return;
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.tick.update((n) => n + 1);
      this.toast.error(this.i18n.t('profile.fixErrors'), this.i18n.t('profile.fixErrorsBody'));
      this.focusFirstInvalid();
      return;
    }
    const v = this.form.getRawValue();
    const p = v.personal;
    const e = v.emergency;
    const h = v.health;
    const ins = v.insurance;
    const clean = (s: string) => s.trim().replace(/\s+/g, ' ');
    this.saving.set(true);
    try {
      const updated = await this.patients.updateProfile({
        name: clean(p.name),
        email: p.email.trim().toLowerCase(),
        phone: formatPhone(p.phone),
        gender: p.gender,
        dob: p.dob,
        city: clean(p.city),
        address: clean(p.address) || undefined,
        emergencyContact: clean(e.name)
          ? { name: clean(e.name), relation: clean(e.relation), phone: formatPhone(e.phone) }
          : undefined,
        bloodGroup: h.bloodGroup || undefined,
        heightCm: h.heightCm ? Math.round(h.heightCm) : undefined,
        weightKg: h.weightKg ? Math.round(h.weightKg * 10) / 10 : undefined,
        allergies: h.allergies,
        conditions: h.conditions,
        currentMedications: h.currentMedications,
        insurance: clean(ins.provider)
          ? { provider: clean(ins.provider), policyNo: clean(ins.policyNo), validTill: ins.validTill || undefined }
          : undefined,
      });
      this.fill(updated);
      this.submitted.set(false);
      this.toast.success(this.i18n.t('profile.saved'), this.i18n.t('profile.savedBody'));
    } catch (err) {
      if (showServerErrors(this.form, err, SERVER_FIELDS)) {
        this.tick.update((n) => n + 1);
        this.focusFirstInvalid();
      }
      if (isApiError(err) && err.code === 'email-taken') {
        const email = this.c.personal.email;
        email.setErrors({ ...(email.errors ?? {}), taken: { message: this.i18n.t('profile.email.taken') } });
        email.markAsTouched();
        this.tick.update((n) => n + 1);
        this.focusField('pf-email');
      }
      this.toast.error(this.i18n.t('profile.saveFailed'), isApiError(err) ? this.i18n.l(err.text) : undefined);
    } finally {
      this.saving.set(false);
    }
  }

  protected async changePassword(): Promise<void> {
    if (this.pwBusy()) return;
    this.pwSubmitted.set(true);
    if (this.pw.invalid) {
      this.pw.markAllAsTouched();
      return;
    }
    const { current, next } = this.pw.getRawValue();
    this.pwBusy.set(true);
    try {
      await this.auth.changePassword(current, next);
      this.pw.reset();
      this.pwSubmitted.set(false);
      this.showPw.set({ current: false, next: false, confirm: false });
      this.toast.success(this.i18n.t('profile.pw.done'), this.i18n.t('profile.pw.doneBody'));
    } catch (err) {
      if (isApiError(err) && err.code === 'wrong-password') {
        const ctrl = this.pw.controls.current;
        ctrl.setErrors({ wrong: { message: this.i18n.l(err.text) } });
        ctrl.markAsTouched();
        this.focusField('pw-current');
      }
      this.toast.error(this.i18n.t('profile.pw.failed'), isApiError(err) ? this.i18n.l(err.text) : undefined);
    } finally {
      this.pwBusy.set(false);
    }
  }

  // ── Helpers ────────────────────────────────────────────────
  private fill(me: Patient): void {
    this.form.reset({
      personal: {
        name: me.name,
        email: me.email,
        phone: me.phone,
        gender: me.gender,
        dob: me.dob,
        city: me.city,
        address: me.address ?? '',
      },
      emergency: {
        name: me.emergencyContact?.name ?? '',
        relation: me.emergencyContact?.relation ?? '',
        phone: me.emergencyContact?.phone ?? '',
      },
      health: {
        bloodGroup: me.bloodGroup ?? '',
        heightCm: me.heightCm ?? null,
        weightKg: me.weightKg ?? null,
        allergies: [...me.allergies],
        conditions: [...me.conditions],
        currentMedications: [...me.currentMedications],
      },
      insurance: {
        provider: me.insurance?.provider ?? '',
        policyNo: me.insurance?.policyNo ?? '',
        validTill: me.insurance?.validTill ?? '',
      },
    });
  }

  private focusFirstInvalid(): void {
    queueMicrotask(() => {
      const root = this.host.querySelector('.profile-form');
      const field = root?.querySelector<HTMLElement>('input.ng-invalid, select.ng-invalid, textarea.ng-invalid');
      const group = root?.querySelector('.group-error .msg')?.closest('.card')?.querySelector<HTMLElement>('input, select');
      const target = field ?? group;
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target?.focus({ preventScroll: true });
    });
  }
}
