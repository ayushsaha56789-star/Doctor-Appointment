import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { StorageService } from '@core/storage.service';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '@mock-data/index';
import type { Gender, ID, Role, Session, User } from '@models';
import { uid } from '@shared/utils/ids';
import { ApiError, DbService, latency } from './db.service';

const SESSION_KEY = 'session';
const TAB_SESSION_KEY = 'mediease:tab-session';

export interface RegisterInput {
  name: string;
  email: string;
  phone: string;
  password: string;
  gender: Gender;
  dob: string;
  city: string;
}

export { DEMO_ACCOUNTS, DEMO_PASSWORD };

/**
 * Demo authentication. Accounts live in the mock database and the session in
 * localStorage ("remember me") or sessionStorage. A real backend replaces this
 * with server-side auth and hashed passwords.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly db = inject(DbService);
  private readonly storage = inject(StorageService);
  private readonly router = inject(Router);

  readonly session = signal<Session | null>(this.restore());

  readonly user = computed<User | null>(() => {
    const s = this.session();
    if (!s) return null;
    const u = this.db.select('users')().find((x) => x.id === s.userId);
    return u && u.status === 'active' ? u : null;
  });
  readonly role = computed<Role | null>(() => this.user()?.role ?? null);
  readonly isLoggedIn = computed(() => this.user() !== null);
  /** The patient record of a signed-in patient. */
  readonly patient = computed(() => {
    const id = this.user()?.patientId;
    return id ? (this.db.select('patients')().find((p) => p.id === id) ?? null) : null;
  });
  /** The doctor record of a signed-in doctor. */
  readonly doctor = computed(() => {
    const id = this.user()?.doctorId;
    return id ? (this.db.select('doctors')().find((d) => d.id === id) ?? null) : null;
  });
  /** Name, role and id for activity logs. */
  readonly actor = computed(() => {
    const u = this.user();
    return u ? { id: u.id, name: u.name, role: u.role } : null;
  });

  homeFor(role: Role | null | undefined): string {
    return role === 'doctor' ? '/doctor/dashboard' : role === 'admin' ? '/admin/dashboard' : '/patient/dashboard';
  }

  async login(email: string, password: string, remember = true): Promise<User> {
    await latency(400, 800);
    const user = this.db.snapshot('users').find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user || user.password !== password) {
      throw new ApiError('invalid-credentials', {
        en: 'That email and password don’t match. Check them and try again.',
        hi: 'ईमेल और पासवर्ड मेल नहीं खाते। जाँचकर फिर कोशिश करें।',
      });
    }
    if (user.status !== 'active') {
      throw new ApiError('suspended', {
        en: 'This account is suspended. Contact support for help.',
        hi: 'यह खाता निलंबित है। मदद के लिए सहायता से संपर्क करें।',
      });
    }
    this.start(user, remember);
    return user;
  }

  /** One-click sign-in with a demo account. */
  demoLogin(role: Role): Promise<User> {
    const acc = DEMO_ACCOUNTS.find((a) => a.role === role) ?? DEMO_ACCOUNTS[0];
    const user = this.db.snapshot('users').find((u) => u.id === acc.userId);
    // The demo account may have had its password changed; demo login still works.
    return this.login(acc.email, user?.password ?? acc.password, true);
  }

  async register(input: RegisterInput): Promise<User> {
    await latency(500, 900);
    const email = input.email.trim().toLowerCase();
    if (this.db.snapshot('users').some((u) => u.email.toLowerCase() === email)) {
      throw new ApiError('email-taken', {
        en: 'An account with this email already exists. Try logging in.',
        hi: 'इस ईमेल से खाता पहले से है। लॉग इन करके देखें।',
      });
    }
    const now = new Date().toISOString();
    const patientId = uid('p');
    const userId = uid('u');
    this.db.insert('patients', {
      id: patientId,
      userId,
      name: input.name.trim(),
      gender: input.gender,
      dob: input.dob,
      phone: input.phone,
      email,
      city: input.city,
      allergies: [],
      conditions: [],
      currentMedications: [],
      createdAt: now,
      status: 'active',
    });
    const user: User = {
      id: userId,
      role: 'patient',
      name: input.name.trim(),
      email,
      phone: input.phone,
      password: input.password,
      status: 'active',
      createdAt: now,
      patientId,
      onboarded: false,
    };
    this.db.insert('users', user);
    this.db.log({ actor: { id: userId, name: user.name, role: 'patient' }, action: 'user.registered', target: user.name });
    this.start(user, true);
    return user;
  }

  /** Demo only: no email is sent. Confirms the account exists. */
  async requestPasswordReset(email: string): Promise<boolean> {
    await latency();
    return this.db.snapshot('users').some((u) => u.email.toLowerCase() === email.trim().toLowerCase());
  }

  /** Demo only: sets a new password directly (a real app would use an emailed link). */
  async resetPassword(email: string, password: string): Promise<void> {
    await latency();
    const user = this.db.snapshot('users').find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!user) {
      throw new ApiError('no-account', { en: 'No account uses this email.', hi: 'इस ईमेल से कोई खाता नहीं है।' });
    }
    this.db.patch('users', user.id, { password });
    this.db.log({ actor: { id: user.id, name: user.name, role: user.role }, action: 'user.password-reset', target: user.name });
  }

  async changePassword(current: string, next: string): Promise<void> {
    await latency();
    const user = this.user();
    if (!user) throw new ApiError('signed-out', { en: 'Please log in again.', hi: 'कृपया फिर से लॉग इन करें।' });
    if (user.password !== current) {
      throw new ApiError('wrong-password', { en: 'Your current password is not correct.', hi: 'आपका मौजूदा पासवर्ड सही नहीं है।' });
    }
    this.db.patch('users', user.id, { password: next });
  }

  /** Updates the signed-in user's name, email or phone (kept in sync with their patient/doctor record). */
  updateAccount(changes: Partial<Pick<User, 'name' | 'email' | 'phone'>>): void {
    const user = this.user();
    if (!user) return;
    this.db.patch('users', user.id, changes);
    this.session.update((s) => (s && changes.name ? { ...s, name: changes.name } : s));
  }

  markOnboarded(done = true): void {
    const user = this.user();
    if (user) this.db.patch('users', user.id, { onboarded: done });
  }

  logout(redirect = true): void {
    const user = this.user();
    if (user) this.db.log({ actor: { id: user.id, name: user.name, role: user.role }, action: 'user.logout', target: user.name });
    this.session.set(null);
    this.storage.remove(SESSION_KEY);
    try {
      sessionStorage.removeItem(TAB_SESSION_KEY);
    } catch {
      /* storage blocked */
    }
    if (redirect) void this.router.navigateByUrl('/login');
  }

  /** The login id that belongs to a patient or doctor record. */
  userIdFor(ref: { patientId?: ID; doctorId?: ID }): ID | undefined {
    const users = this.db.snapshot('users');
    if (ref.patientId) return users.find((u) => u.patientId === ref.patientId)?.id;
    if (ref.doctorId) return users.find((u) => u.doctorId === ref.doctorId)?.id;
    return undefined;
  }

  private start(user: User, remember: boolean): void {
    const session: Session = { userId: user.id, role: user.role, name: user.name, startedAt: new Date().toISOString(), remember };
    this.db.patch('users', user.id, { lastLoginAt: session.startedAt });
    this.db.log({ actor: { id: user.id, name: user.name, role: user.role }, action: 'user.login', target: user.name });
    if (remember) {
      this.storage.set(SESSION_KEY, session);
    } else {
      this.storage.remove(SESSION_KEY);
      try {
        sessionStorage.setItem(TAB_SESSION_KEY, JSON.stringify(session));
      } catch {
        /* storage blocked: session lasts until reload */
      }
    }
    this.session.set(session);
  }

  private restore(): Session | null {
    const stored = this.storage.get<Session | null>(SESSION_KEY, null);
    if (stored) return stored;
    try {
      const raw = sessionStorage.getItem(TAB_SESSION_KEY);
      return raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      return null;
    }
  }
}
