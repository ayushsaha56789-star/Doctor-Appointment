import { ChangeDetectionStrategy, Component, ElementRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { L10n, Role, User } from '@models';
import { AuthService, DEMO_PASSWORD } from '@services/auth.service';
import { isApiError } from '@services/db.service';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { safeReturnUrl } from './auth-validators';
import './auth.i18n';

interface DemoCard {
  role: Role;
  email: string;
  icon: string;
  tone: string;
  hint: string;
}

const DEMO_META: Record<Role, { icon: string; tone: string; hint: string }> = {
  patient: { icon: 'heart-pulse', tone: '', hint: 'auth.demo.patientHint' },
  doctor: { icon: 'stethoscope', tone: 'blue', hint: 'auth.demo.doctorHint' },
  admin: { icon: 'shield-check', tone: 'navy', hint: 'auth.demo.adminHint' },
};

@Component({
  selector: 'me-login-page',
  imports: [ReactiveFormsModule, RouterLink, Icon, FieldError, TPipe, L10nPipe],
  template: `
    <div class="af-head">
      <h1 class="af-title">{{ 'auth.login.title' | t }}</h1>
      <p class="af-sub">{{ (returnUrl() ? 'auth.login.returnNote' : 'auth.login.subtitle') | t }}</p>
    </div>

    @if (error(); as e) {
      <div class="alert danger af-error" role="alert">
        <me-icon name="circle-alert" [size]="20" />
        <div>
          <strong>{{ 'auth.login.errorTitle' | t }}</strong>
          <div>{{ e === 'generic' ? ('error.generic' | t) : (e | l10n) }}</div>
        </div>
      </div>
    }

    <form class="af-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <div class="field">
        <label class="field-label" for="login-email">{{ 'auth.email' | t }}</label>
        <div class="input-wrap">
          <me-icon class="lead-icon" name="mail" [size]="18" />
          <input
            id="login-email"
            class="input"
            type="email"
            formControlName="email"
            autocomplete="username"
            inputmode="email"
            spellcheck="false"
            [placeholder]="'auth.emailPh' | t"
            aria-describedby="login-email-err"
            [attr.aria-invalid]="form.controls.email.invalid && form.controls.email.touched"
          />
        </div>
        <me-field-error id="login-email-err" [control]="form.controls.email" />
      </div>

      <div class="field">
        <div class="af-label-row">
          <label class="field-label" for="login-password">{{ 'auth.password' | t }}</label>
          <a class="af-link" routerLink="/forgot-password" [queryParams]="{ email: form.controls.email.value || null }">{{
            'auth.login.forgot' | t
          }}</a>
        </div>
        <div class="input-wrap has-trail">
          <me-icon class="lead-icon" name="lock" [size]="18" />
          <input
            id="login-password"
            class="input"
            [type]="showPw() ? 'text' : 'password'"
            formControlName="password"
            autocomplete="current-password"
            [placeholder]="'auth.passwordPh' | t"
            aria-describedby="login-password-err"
            [attr.aria-invalid]="form.controls.password.invalid && form.controls.password.touched"
          />
          <button
            type="button"
            class="icon-btn sm trail pw-toggle"
            [attr.aria-label]="(showPw() ? 'auth.hidePassword' : 'auth.showPassword') | t"
            [attr.aria-pressed]="showPw()"
            (click)="showPw.set(!showPw())"
          >
            <me-icon [name]="showPw() ? 'eye-off' : 'eye'" [size]="18" />
          </button>
        </div>
        <me-field-error id="login-password-err" [control]="form.controls.password" />
      </div>

      <label class="check">
        <input type="checkbox" formControlName="remember" />
        {{ 'auth.login.remember' | t }}
      </label>

      <button type="submit" class="btn btn-primary btn-lg af-submit" [disabled]="busy() !== null" [attr.aria-busy]="busy() === 'form'">
        @if (busy() === 'form') {
          <span class="spinner" aria-hidden="true"></span>{{ 'auth.login.submitting' | t }}
        } @else {
          <me-icon name="log-in" [size]="18" />{{ 'auth.login.submit' | t }}
        }
      </button>
    </form>

    @if (demos().length) {
      <p class="af-divider">{{ 'auth.demo.title' | t }}</p>
      <ul class="demo-list list-plain">
        @for (d of demos(); track d.role; let i = $index) {
          <li [style.--i]="i">
            <button
              type="button"
              class="demo-card"
              [class.busy]="busy() === d.role"
              [attr.data-role]="d.role"
              [disabled]="busy() !== null"
              [attr.aria-label]="demoLabel(d)"
              (click)="demo(d.role)"
            >
              <span class="icon-tile" [class]="d.tone"><me-icon [name]="d.icon" [size]="20" /></span>
              <span class="dc-text">
                <span class="dc-role">
                  {{ 'role.' + d.role | t }}
                  <small>{{ d.hint | t }}</small>
                </span>
                <span class="dc-cred">
                  <code>{{ d.email }}</code>
                  <span aria-hidden="true">·</span>
                  <code>{{ password }}</code>
                </span>
              </span>
              @if (busy() === d.role) {
                <span class="spinner dc-spin" aria-hidden="true"></span>
              } @else {
                <me-icon class="dc-go" name="arrow-right" [size]="18" />
              }
            </button>
          </li>
        }
      </ul>
      <p class="demo-hint"><me-icon name="info" [size]="14" />{{ 'auth.demo.hint' | t }}</p>
    }

    <p class="af-alt">
      {{ 'auth.login.noAccount' | t }}
      <a routerLink="/register" [queryParams]="{ returnUrl: returnUrl() || null }">{{ 'auth.login.createAccount' | t }}</a>
    </p>
  `,
  styleUrls: ['./auth-form.scss'],
  styles: `
    .demo-list {
      display: grid;
      gap: 0.6rem;
      li {
        animation: me-fade-up var(--dur-4) var(--ease-out) both;
        animation-delay: calc(120ms + var(--i, 0) * 60ms);
      }
    }
    .demo-card {
      width: 100%;
      display: flex;
      align-items: center;
      gap: 0.85rem;
      padding: 0.7rem 0.9rem;
      border: 1.5px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      color: var(--text);
      text-align: start;
      cursor: pointer;
      transition:
        border-color var(--dur-2) var(--ease-out),
        box-shadow var(--dur-3) var(--ease-out),
        transform var(--dur-2) var(--ease-out);
      &:hover:not(:disabled) {
        border-color: var(--primary);
        box-shadow: var(--shadow-md);
        transform: translateY(-1px);
        .dc-go {
          color: var(--primary);
          transform: translateX(3px);
        }
      }
      &:focus-visible {
        outline: none;
        border-color: var(--primary);
        box-shadow: var(--focus-ring);
      }
      &:disabled {
        cursor: progress;
        opacity: 0.6;
      }
      &.busy {
        opacity: 1;
        border-color: var(--primary);
        background: var(--primary-soft);
      }
    }
    .dc-text {
      flex: 1;
      min-width: 0;
      display: grid;
      gap: 0.15rem;
    }
    .dc-role {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0.1rem 0.5rem;
      font-weight: 700;
      font-size: 0.95rem;
      small {
        color: var(--text-muted);
        font-size: 0.8rem;
        font-weight: 500;
      }
    }
    .dc-cred {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.1rem 0.35rem;
      color: var(--text-faint);
      font-size: 0.78rem;
      code {
        padding: 0.05rem 0.35rem;
        border-radius: var(--radius-xs);
        background: var(--surface-2);
        color: var(--text-2);
        font-family: var(--font-mono);
        font-size: 0.76rem;
        overflow-wrap: anywhere;
      }
    }
    .dc-go {
      flex-shrink: 0;
      color: var(--text-faint);
      transition:
        transform var(--dur-2) var(--ease-out),
        color var(--dur-2) var(--ease-out);
    }
    .dc-spin {
      color: var(--primary);
    }
    .demo-hint {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.35rem;
      margin: 0.75rem 0 0;
      color: var(--text-muted);
      font-size: 0.8rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginPage implements OnInit {
  /** Query params (router input binding). */
  readonly returnUrl = input<string | undefined>();
  readonly email = input<string | undefined>();

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly form = inject(NonNullableFormBuilder).group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', Validators.required],
    remember: [true],
  });
  protected readonly busy = signal<'form' | Role | null>(null);
  protected readonly error = signal<L10n | 'generic' | null>(null);
  protected readonly showPw = signal(false);
  protected readonly password = DEMO_PASSWORD;
  /** The server's demo sign-ins when it has DEMO DATA (none otherwise), or the browser demo's. */
  protected readonly demos = computed<DemoCard[]>(() =>
    this.auth.demoAccounts().map((a) => ({ role: a.role, email: a.email, ...DEMO_META[a.role] })),
  );

  ngOnInit(): void {
    const email = this.email();
    if (email) this.form.controls.email.setValue(email);
  }

  protected demoLabel(d: DemoCard): string {
    return `${this.i18n.t('auth.demo.as', { role: this.i18n.t('role.' + d.role) })}. ${d.email}, ${this.i18n.t('auth.demo.password')} ${this.password}`;
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.host.nativeElement.querySelector<HTMLElement>('input.ng-invalid')?.focus();
      return;
    }
    const { email, password, remember } = this.form.getRawValue();
    this.busy.set('form');
    try {
      this.finish(await this.auth.login(email, password, remember));
    } catch (err) {
      this.fail(err);
    } finally {
      this.busy.set(null);
    }
  }

  protected async demo(role: Role): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    this.busy.set(role);
    try {
      this.finish(await this.auth.demoLogin(role));
    } catch (err) {
      this.fail(err);
    } finally {
      this.busy.set(null);
    }
  }

  private finish(user: User): void {
    const first = user.role === 'doctor' ? user.name : user.name.split(' ')[0];
    this.toast.success(this.i18n.t('auth.login.welcome', { name: first }), this.i18n.t('auth.login.welcomeHint', { role: this.i18n.t('role.' + user.role) }));
    void this.router.navigateByUrl(safeReturnUrl(this.returnUrl(), user.role, this.auth.homeFor(user.role)));
  }

  private fail(err: unknown): void {
    const text = isApiError(err) ? err.text : null;
    this.error.set(text ?? 'generic');
    this.toast.error(this.i18n.t('auth.login.errorTitle'), text ? this.i18n.l(text) : this.i18n.t('error.generic'));
    if (isApiError(err) && err.code === 'invalid-credentials') {
      this.form.controls.password.reset('');
      this.host.nativeElement.querySelector<HTMLElement>('#login-password')?.focus();
    }
  }
}
