import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import type { ProfileView } from '@core/api/api-types';
import { BackendService } from '@core/api/backend.service';
import { ServerStatus } from '@core/api/server-status';
import { toPatient } from '@core/api/mappers';
import type { FamilyMember, Gender, ID, ISODate, Patient, Relation } from '@models';
import { uid } from '@shared/utils/ids';
import { AuthService } from './auth.service';
import { ApiError, DbService, isApiError, latency } from './db.service';

/** Someone the account holder can book for: themselves or a family member. */
export interface Person {
  /** undefined = the account holder. */
  memberId?: ID;
  name: string;
  relation: Relation | 'self';
  gender: Gender;
  dob: ISODate;
}

export type MemberInput = Omit<FamilyMember, 'id' | 'ownerId' | 'createdAt'>;

export type ProfileChanges = Partial<Omit<Patient, 'id' | 'userId' | 'createdAt' | 'status'>>;

/** A family member as the server returns it: with the version to send back when saving. */
type FamilyMemberView = FamilyMember & { version: number };

const SIGNED_OUT = { en: 'Please log in again.', hi: 'कृपया फिर से लॉग इन करें।' };

/** Patient profile and family members (from the server with ?api=1, otherwise this browser's data). */
@Injectable({ providedIn: 'root' })
export class PatientService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly backend = inject(BackendService);
  private readonly api = inject(ApiClient);
  private readonly server = inject(ServerStatus);

  readonly all = this.db.select('patients');
  /** The signed-in patient. */
  readonly me = this.auth.patient;
  private readonly myId = computed(() => this.me()?.id);
  readonly family = computed(() => {
    const id = this.myId();
    return id ? this.db.select('family')().filter((f) => f.ownerId === id) : [];
  });
  /** Self first, then family (for "Who is this visit for?"). */
  readonly people = computed<Person[]>(() => {
    const me = this.me();
    if (!me) return [];
    return [
      { name: me.name, relation: 'self', gender: me.gender, dob: me.dob },
      ...this.family().map((f) => ({ memberId: f.id, name: f.name, relation: f.relation, gender: f.gender, dob: f.dob })),
    ];
  });

  constructor() {
    // With the server: the signed-in patient's family, read once per sign-in (booking and the visit pages use it too),
    // and again when the server answers after it couldn't be reached.
    effect(() => {
      this.server.back();
      const id = this.myId();
      if (id && this.backend.isApi()) {
        untracked(() => void this.loadFamily().catch((err) => console.warn('[MediEase] Could not load the family', err)));
      }
    });
  }

  byId(id: ID | null | undefined): Patient | undefined {
    return id ? this.all().find((p) => p.id === id) : undefined;
  }

  member(id: ID | null | undefined): FamilyMember | undefined {
    return id ? this.db.select('family')().find((f) => f.id === id) : undefined;
  }

  familyOf(patientId: ID): FamilyMember[] {
    return this.db.select('family')().filter((f) => f.ownerId === patientId);
  }

  /** Name for a patient or one of their family members. */
  nameOf(patientId: ID, memberId?: ID): string {
    return (memberId ? this.member(memberId)?.name : undefined) ?? this.byId(patientId)?.name ?? '';
  }

  /** With the server: reads the signed-in patient's profile into the cache again. */
  async loadProfile(): Promise<Patient | undefined> {
    if (!this.backend.isApi() || !this.auth.user()?.patientId) return this.me() ?? undefined;
    const userId = this.auth.user()?.id;
    const view = await this.api.get<ProfileView>('/api/patient/profile');
    if (this.auth.user()?.id !== userId) return undefined;
    return this.db.upsert('patients', toPatient(view));
  }

  /** With the server: reads the signed-in patient's family members into the cache, newest first. */
  async loadFamily(): Promise<void> {
    const ownerId = this.myId();
    if (!this.backend.isApi() || !ownerId) return;
    const views = await this.api.get<FamilyMemberView[]>('/api/patient/family');
    if (this.myId() !== ownerId) return;
    this.db.update('family', (all) => [...[...views].reverse(), ...all.filter((f) => f.ownerId !== ownerId)]);
  }

  /** Saves the profile; with the server, every field is sent (the current value of those not in `changes`). */
  async updateProfile(changes: ProfileChanges): Promise<Patient> {
    if (this.backend.isApi()) {
      const me = this.me();
      if (!me) throw new ApiError('signed-out', SIGNED_OUT);
      const body = { ...profileFields(me), ...changes, version: (me as Partial<ProfileView>).version };
      try {
        const view = await this.api.put<ProfileView>('/api/patient/profile', body);
        const updated = this.db.upsert('patients', toPatient(view));
        // The server copies these to the account.
        this.auth.updateAccount({ name: view.name, email: view.email, phone: view.phone });
        return updated;
      } catch (err) {
        // Changed in another tab: the next save is based on the profile as it is now.
        if (isApiError(err) && err.code === 'conflict') await this.loadProfile().catch(() => undefined);
        throw err;
      }
    }
    await latency();
    const me = this.me();
    if (!me) throw new ApiError('signed-out', SIGNED_OUT);
    if (changes.email && this.db.snapshot('users').some((u) => u.id !== me.userId && u.email.toLowerCase() === changes.email!.toLowerCase())) {
      throw new ApiError('email-taken', { en: 'Another account already uses this email.', hi: 'यह ईमेल किसी और खाते में है।' });
    }
    const updated = this.db.patch('patients', me.id, changes) as Patient;
    const account: { name?: string; email?: string; phone?: string } = {};
    if (changes.name) account.name = changes.name;
    if (changes.email) account.email = changes.email;
    if (changes.phone) account.phone = changes.phone;
    if (Object.keys(account).length) this.auth.updateAccount(account);
    return updated;
  }

  async addMember(input: MemberInput): Promise<FamilyMember> {
    if (this.backend.isApi()) {
      const view = await this.api.post<FamilyMemberView>('/api/patient/family', memberFields(input));
      return this.db.upsert('family', view);
    }
    await latency();
    const me = this.me();
    if (!me) throw new ApiError('signed-out', SIGNED_OUT);
    const member: FamilyMember = { ...input, id: uid('f'), ownerId: me.id, createdAt: new Date().toISOString() };
    this.db.insert('family', member);
    this.db.log({ actor: this.auth.actor(), action: 'family.added', target: member.name });
    return member;
  }

  async updateMember(id: ID, changes: Partial<MemberInput>): Promise<void> {
    if (this.backend.isApi()) {
      const current = this.member(id);
      if (!current) throw new ApiError('not-found', { en: 'That family member was not found.', hi: 'परिवार का यह सदस्य नहीं मिला।' });
      const body = { ...memberFields({ ...current, ...changes }), version: (current as Partial<FamilyMemberView>).version };
      try {
        this.db.upsert('family', await this.api.put<FamilyMemberView>(`/api/patient/family/${encodeURIComponent(id)}`, body));
      } catch (err) {
        if (isApiError(err) && (err.code === 'conflict' || err.code === 'not-found')) await this.loadFamily().catch(() => undefined);
        throw err;
      }
      return;
    }
    await latency();
    this.db.patch('family', id, changes);
  }

  /** Removes a member; their past appointments and records stay on the account. */
  async removeMember(id: ID): Promise<void> {
    if (this.backend.isApi()) {
      try {
        await this.api.delete(`/api/patient/family/${encodeURIComponent(id)}`);
      } catch (err) {
        if (!isApiError(err) || err.code !== 'not-found') throw err;
      }
      this.db.remove('family', id);
      return;
    }
    await latency();
    const m = this.member(id);
    this.db.remove('family', id);
    if (m) this.db.log({ actor: this.auth.actor(), action: 'family.removed', target: m.name });
  }

  /** Admin: activate or deactivate a patient (their login follows). */
  async setStatus(id: ID, status: Patient['status']): Promise<void> {
    await latency();
    const p = this.db.patch('patients', id, { status });
    if (!p) return;
    if (p.userId) this.db.patch('users', p.userId, { status: status === 'active' ? 'active' : 'suspended' });
    this.db.log({ actor: this.auth.actor(), action: status === 'active' ? 'patient.activated' : 'patient.deactivated', target: p.name, level: status === 'active' ? 'info' : 'warning' });
  }
}

/** The fields the server's profile form takes (it replaces them all). */
function profileFields(p: Patient): ProfileChanges {
  return {
    name: p.name,
    email: p.email,
    phone: p.phone,
    gender: p.gender,
    dob: p.dob,
    city: p.city,
    address: p.address,
    bloodGroup: p.bloodGroup,
    heightCm: p.heightCm,
    weightKg: p.weightKg,
    allergies: p.allergies,
    conditions: p.conditions,
    currentMedications: p.currentMedications,
    emergencyContact: p.emergencyContact,
    insurance: p.insurance,
  };
}

/** The fields the server's family form takes (it replaces them all). */
function memberFields(m: MemberInput): MemberInput {
  return {
    name: m.name,
    relation: m.relation,
    gender: m.gender,
    dob: m.dob,
    phone: m.phone,
    bloodGroup: m.bloodGroup,
    allergies: m.allergies,
    conditions: m.conditions,
  };
}
