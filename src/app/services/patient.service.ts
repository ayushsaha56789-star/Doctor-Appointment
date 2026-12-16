import { Injectable, computed, inject } from '@angular/core';
import type { FamilyMember, Gender, ID, ISODate, Patient, Relation } from '@models';
import { uid } from '@shared/utils/ids';
import { AuthService } from './auth.service';
import { ApiError, DbService, latency } from './db.service';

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

/** Patient profile and family members. */
@Injectable({ providedIn: 'root' })
export class PatientService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);

  readonly all = this.db.select('patients');
  /** The signed-in patient. */
  readonly me = this.auth.patient;
  readonly family = computed(() => {
    const id = this.me()?.id;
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

  async updateProfile(changes: Partial<Omit<Patient, 'id' | 'userId' | 'createdAt' | 'status'>>): Promise<Patient> {
    await latency();
    const me = this.me();
    if (!me) throw new ApiError('signed-out', { en: 'Please log in again.', hi: 'कृपया फिर से लॉग इन करें।' });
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
    await latency();
    const me = this.me();
    if (!me) throw new ApiError('signed-out', { en: 'Please log in again.', hi: 'कृपया फिर से लॉग इन करें।' });
    const member: FamilyMember = { ...input, id: uid('f'), ownerId: me.id, createdAt: new Date().toISOString() };
    this.db.insert('family', member);
    this.db.log({ actor: this.auth.actor(), action: 'family.added', target: member.name });
    return member;
  }

  async updateMember(id: ID, changes: Partial<MemberInput>): Promise<void> {
    await latency();
    this.db.patch('family', id, changes);
  }

  /** Removes a member; their past appointments and records stay on the account. */
  async removeMember(id: ID): Promise<void> {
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
