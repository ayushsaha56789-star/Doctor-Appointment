import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { ApiClient } from '@core/api/api-client';
import { isApiError } from '@core/api/api-error';
import type { AccountView, OwnProfileView, ProfileView, SessionResponse } from '@core/api/api-types';
import { BackendService } from '@core/api/backend.service';
import { toDoctor, toPatient, toUser } from '@core/api/mappers';
import { I18nService } from '@core/i18n/i18n.service';
import { StorageService } from '@core/storage.service';
import { ToastService } from '@core/toast.service';
import { DEMO_ACCOUNTS, DEMO_PASSWORD } from '@mock-data/index';
import type { Gender, ID, L10n, Role, Session, User } from '@models';
import { uid } from '@shared/utils/ids';
import { ApiError, DbService, latency } from './db.service';

const SESSION_KEY = 'session';
const TAB_SESSION_KEY = 'mediease:tab-session';
/**
 * With the server: set while this browser may hold a sign-in cookie, which scripts
 * can't see. Without it, start-up skips a renewal that could only be refused.
 */
const SIGNED_IN_HINT = 'api-signed-in';
/** Tells the app's other tabs about a sign-out (API mode). */
const AUTH_CHANNEL = 'mediease:auth';
/** Areas a signed-out visitor is sent away from. */
const SIGNED_IN_AREAS = ['/patient', '/doctor', '/admin', '/consultation'];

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
 * Sign-in, in either of the app's modes (`BackendService`):
 * - Browser-only demo: accounts live in the mock database and the session in
 *   localStorage ("remember me") or sessionStorage.
 * - With the server: the server checks passwords and keeps the sign-in in an
 *   httpOnly cookie; the access token stays in memory (`ApiClient`). The signed-in
 *   account, and their patient profile or doctor record, are put in the
 *   `DbService` cache, so everything that reads them works the same in both modes.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly db = inject(DbService);
  private readonly storage = inject(StorageService);
  private readonly router = inject(Router);
  private readonly backend = inject(BackendService);
  private readonly api = inject(ApiClient);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private channel: BroadcastChannel | null = null;
  /** A sign-out still on its way to the server; a new sign-in waits for it. */
  private signingOut: Promise<unknown> | null = null;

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

  /**
   * Start-up with the server (the cache is empty): carries on the sign-in kept in
   * the cookie, if there is one, before the first page's guards run.
   */
  async resume(): Promise<void> {
    // A session saved by the browser-only demo is not a sign-in to the server.
    this.session.set(null);
    let session: SessionResponse | null = null;
    if (this.storage.get<boolean>(SIGNED_IN_HINT, false)) {
      try {
        session = await this.api.renew();
        if (!session) this.storage.remove(SIGNED_IN_HINT);
      } catch {
        /* the server could not be reached: the next visit tries again */
      }
    }
    this.api.onSession((s, reason) => (s ? this.applySession(s) : this.ended(reason?.text)));
    this.listenToOtherTabs();
    if (session) await this.loadProfile(this.applySession(session));
  }

  async login(email: string, password: string, remember = true): Promise<User> {
    if (this.backend.isApi()) {
      await this.signingOut;
      const session = await this.api.post<SessionResponse>(
        '/api/auth/login',
        { email: email.trim(), password, remember },
        { auth: false },
      );
      return this.begin(session);
    }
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
    if (this.backend.isApi()) {
      const account = this.demoAccounts().find((a) => a.role === role);
      if (!account) {
        return Promise.reject(
          new ApiError('no-demo', {
            en: 'Demo accounts aren’t available on this server.',
            hi: 'इस सर्वर पर डेमो खाते उपलब्ध नहीं हैं।',
          }),
        );
      }
      return this.login(account.email, DEMO_PASSWORD, true);
    }
    const acc = DEMO_ACCOUNTS.find((a) => a.role === role) ?? DEMO_ACCOUNTS[0];
    const user = this.db.snapshot('users').find((u) => u.id === acc.userId);
    // The demo account may have had its password changed; demo login still works.
    return this.login(acc.email, user?.password ?? acc.password, true);
  }

  /** The one-click demo sign-ins: the server's, when it has DEMO DATA, or the browser demo's. */
  demoAccounts(): readonly { role: Role; email: string }[] {
    if (!this.backend.isApi()) return DEMO_ACCOUNTS;
    const demo = this.backend.config()?.demo;
    return demo?.seeded ? demo.accounts : [];
  }

  async register(input: RegisterInput): Promise<User> {
    if (this.backend.isApi()) {
      await this.signingOut;
      const session = await this.api.post<SessionResponse>(
        '/api/auth/register',
        {
          name: input.name.trim(),
          email: input.email.trim(),
          phone: input.phone,
          gender: input.gender,
          dob: input.dob,
          city: input.city.trim(),
          password: input.password,
          remember: true,
        },
        { auth: false },
      );
      return this.begin(session);
    }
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

  /**
   * With the server: asks for a reset link. The answer is the same whether or not
   * an account uses the email; no email is sent (the link is in the server's outbox).
   */
  async requestResetLink(email: string): Promise<L10n> {
    const answer = await this.api.post<{ message: L10n }>('/api/auth/forgot-password', { email: email.trim() }, { auth: false });
    return answer.message;
  }

  /**
   * With the server: a new password with a reset link's token. Every sign-in of the
   * account ends, this browser's too, and no one is signed in.
   */
  async resetWithToken(token: string, newPassword: string): Promise<void> {
    await this.signingOut;
    await this.api.post<void>('/api/auth/reset-password', { token, newPassword }, { auth: false });
    if (this.session()) {
      this.clearSignedIn();
      this.channel?.postMessage('signed-out');
    }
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
    if (this.backend.isApi()) {
      try {
        // Every earlier access token is refused from now on, so use the new one.
        const session = await this.api.post<SessionResponse>('/api/auth/change-password', { currentPassword: current, newPassword: next });
        this.api.useSession(session);
        this.applySession(session);
      } catch (err) {
        // Changed a moment ago by the same request sent twice: nothing more to do.
        if (isApiError(err) && err.code === 'conflict') return;
        throw err;
      }
      return;
    }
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
    if (!user) return;
    this.db.patch('users', user.id, { onboarded: done });
    if (this.backend.isApi()) {
      this.api
        .put<AccountView>('/api/auth/onboarding', { done })
        .then((account) => this.db.upsert('users', toUser(account)))
        .catch((err) => console.warn('[MediEase] Could not save that the tour is done', err));
    }
  }

  logout(redirect = true): void {
    if (this.backend.isApi()) {
      this.clearSignedIn();
      this.channel?.postMessage('signed-out');
      // Ends the sign-in on the server and removes the cookie, even if the page closes now.
      const done: Promise<unknown> = this.api
        .post<void>('/api/auth/logout', undefined, { auth: false, keepalive: true })
        .catch(() => undefined)
        .finally(() => {
          if (this.signingOut === done) this.signingOut = null;
        });
      this.signingOut = done;
      if (redirect) void this.router.navigateByUrl('/login');
      return;
    }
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

  /** A new sign-in to the server: a clean cache, then the account and its profile. */
  private async begin(session: SessionResponse): Promise<User> {
    this.api.useSession(session);
    this.db.useCache();
    const user = this.applySession(session);
    await this.loadProfile(user);
    return user;
  }

  /** The server's account into the cache and the session (sign-in, renewal, password change). */
  private applySession(session: SessionResponse): User {
    const user = toUser(session.user);
    this.db.upsert('users', user);
    this.storage.set(SIGNED_IN_HINT, true);
    const previous = this.session();
    this.session.set({
      userId: user.id,
      role: user.role,
      name: user.name,
      startedAt: previous?.userId === user.id ? previous.startedAt : new Date().toISOString(),
      remember: session.remember,
    });
    return user;
  }

  /** The patient profile or doctor record that `patient` and `doctor` read. */
  private async loadProfile(user: User): Promise<void> {
    try {
      if (user.patientId) {
        this.db.upsert('patients', toPatient(await this.api.get<ProfileView>('/api/patient/profile')));
      }
      if (user.doctorId) {
        // Their own profile, readable while it awaits approval.
        const view = await this.api.get<OwnProfileView>('/api/doctor/profile');
        const known = this.db.snapshot('doctors').find((d) => d.id === view.id);
        const { doctor, hospital } = toDoctor(view, view.status, known);
        this.db.upsert('hospitals', hospital);
        this.db.upsert('doctors', doctor);
      }
    } catch (err) {
      // Signed in all the same; the pages that need it load it again.
      console.warn('[MediEase] Could not load the profile', err);
    }
  }

  /** Forgets the sign-in in this tab: the session, the token and everything cached for the account. */
  private clearSignedIn(): void {
    this.session.set(null);
    this.storage.remove(SIGNED_IN_HINT);
    this.api.clear();
    this.db.useCache();
  }

  /** The sign-in ended elsewhere (it expired, the password changed, another tab signed out). */
  private ended(why?: L10n | string): void {
    if (!this.session()) return;
    this.clearSignedIn();
    const hint = typeof why === 'string' ? why : why ? this.i18n.l(why) : this.i18n.t('session.endedHint');
    this.toast.warning(this.i18n.t('session.ended'), hint);
    const url = this.router.url;
    const path = url.split(/[?#]/)[0];
    if (SIGNED_IN_AREAS.some((area) => path === area || path.startsWith(area + '/'))) {
      void this.router.navigate(['/login'], { queryParams: { returnUrl: url } });
    }
  }

  private listenToOtherTabs(): void {
    if (this.channel || typeof BroadcastChannel === 'undefined') return;
    this.channel = new BroadcastChannel(AUTH_CHANNEL);
    this.channel.onmessage = (e: MessageEvent) => {
      if (e.data === 'signed-out') this.ended(this.i18n.t('session.otherTab'));
    };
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
