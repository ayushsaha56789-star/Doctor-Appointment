import { ChangeDetectionStrategy, Component, ElementRef, Injector, OnInit, afterNextRender, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { showServerErrors } from '@core/api/form-errors';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { L10n } from '@models';
import { AuthService } from '@services/auth.service';
import { isApiError } from '@services/db.service';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { SuccessCheck } from '@shared/ui/success-check';
import { matchOther, strongPassword } from './auth-validators';
import './auth.i18n';
import { PasswordMeter } from './password-meter';

/** `sent` is the server's step: the link is in its log, and the reset page takes it from there. */
type Step = 'email' | 'reset' | 'done' | 'sent';

@Component({
  selector: 'me-forgot-password-page',
  imports: [ReactiveFormsModule, RouterLink, Icon, FieldError, SuccessCheck, PasswordMeter, TPipe, L10nPipe],
  template: `
    @if (step() === 'done') {
      <div class="fp-done" animate.enter="anim-fade-up">
        <me-success-check [size]="84" />
        <h1 class="af-title fp-heading" tabindex="-1">{{ 'auth.fp.doneTitle' | t }}</h1>
        <p class="af-sub">{{ 'auth.fp.doneBody' | t: { email: account() } }}</p>
        <a class="btn btn-primary btn-lg af-submit" routerLink="/login" [queryParams]="{ email: account() }">
          <me-icon name="log-in" [size]="18" />{{ 'auth.fp.toLogin' | t }}
        </a>
      </div>
    } @else if (step() === 'sent') {
      <div class="fp-done" animate.enter="anim-fade-up">
        <me-success-check [size]="84" />
        <h1 class="af-title fp-heading" tabindex="-1">{{ 'auth.fp.sentTitle' | t }}</h1>
        <p class="af-sub">{{ sent() | l10n }}</p>
        <a class="btn btn-primary btn-lg af-submit" routerLink="/login" [queryParams]="{ email: account() }">
          <me-icon name="log-in" [size]="18" />{{ 'auth.fp.backToLogin' | t }}
        </a>
        <button type="button" class="btn btn-ghost" (click)="changeEmail()">
          <me-icon name="arrow-left" [size]="16" />{{ 'auth.fp.changeEmail' | t }}
        </button>
      </div>
    } @else {
      <div class="af-head">
        @if (!api()) {
          <p class="eyebrow fp-step">{{ 'auth.fp.step' | t: { n: step() === 'email' ? 1 : 2 } }}</p>
        }
        <h1 class="af-title fp-heading" tabindex="-1">{{ (step() === 'email' ? 'auth.fp.title' : 'auth.fp.resetTitle') | t }}</h1>
        <p class="af-sub">
          @if (step() === 'email') {
            {{ 'auth.fp.subtitle' | t }}
          } @else {
            <me-icon class="fp-found" name="circle-check" [size]="16" />{{ 'auth.fp.resetFor' | t: { email: account() } }}
          }
        </p>
      </div>

      <div class="alert warning fp-demo" role="note">
        <me-icon name="info" [size]="20" />
        <div>
          <strong>{{ 'auth.fp.demoTitle' | t }}</strong>
          <div>{{ (api() ? 'auth.fp.demoBodyApi' : 'auth.fp.demoBody') | t }}</div>
        </div>
      </div>

      @if (step() === 'email') {
        <form class="af-form" [formGroup]="emailForm" (ngSubmit)="find()" novalidate animate.enter="anim-fade-in">
          @if (notFound()) {
            <div class="alert danger af-error" role="alert">
              <me-icon name="circle-alert" [size]="20" />
              <div>
                {{ 'auth.fp.notFound' | t }}
                <a routerLink="/register">{{ 'auth.login.createAccount' | t }}</a>
              </div>
            </div>
          }
          <div class="field">
            <label class="field-label" for="fp-email">{{ 'auth.email' | t }}</label>
            <div class="input-wrap">
              <me-icon class="lead-icon" name="mail" [size]="18" />
              <input
                id="fp-email"
                class="input"
                type="email"
                formControlName="email"
                autocomplete="username"
                inputmode="email"
                spellcheck="false"
                [placeholder]="'auth.emailPh' | t"
                aria-describedby="fp-email-err"
              />
            </div>
            <me-field-error id="fp-email-err" [control]="emailForm.controls.email" />
          </div>
          <button type="submit" class="btn btn-primary btn-lg af-submit" [disabled]="busy()" [attr.aria-busy]="busy()">
            @if (busy()) {
              <span class="spinner" aria-hidden="true"></span>{{ (api() ? 'auth.fp.requesting' : 'auth.fp.finding') | t }}
            } @else if (api()) {
              <me-icon name="key-round" [size]="18" />{{ 'auth.fp.request' | t }}
            } @else {
              <me-icon name="search" [size]="18" />{{ 'auth.fp.find' | t }}
            }
          </button>
        </form>
      } @else {
        <form class="af-form" [formGroup]="resetForm" (ngSubmit)="save()" novalidate animate.enter="anim-fade-in">
          <div class="field">
            <label class="field-label" for="fp-password">{{ 'auth.fp.newPassword' | t }}</label>
            <div class="input-wrap has-trail">
              <me-icon class="lead-icon" name="lock" [size]="18" />
              <input
                id="fp-password"
                class="input"
                [type]="showPw() ? 'text' : 'password'"
                formControlName="password"
                autocomplete="new-password"
                aria-describedby="fp-password-err"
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
            <me-password-meter [value]="password()" />
            <me-field-error id="fp-password-err" [control]="resetForm.controls.password" />
          </div>
          <div class="field">
            <label class="field-label" for="fp-confirm">{{ 'auth.fp.confirm' | t }}</label>
            <div class="input-wrap">
              <me-icon class="lead-icon" name="key-round" [size]="18" />
              <input
                id="fp-confirm"
                class="input"
                [type]="showPw() ? 'text' : 'password'"
                formControlName="confirm"
                autocomplete="new-password"
                aria-describedby="fp-confirm-err"
              />
            </div>
            <me-field-error id="fp-confirm-err" [control]="resetForm.controls.confirm" />
          </div>
          <button type="submit" class="btn btn-primary btn-lg af-submit" [disabled]="busy()" [attr.aria-busy]="busy()">
            @if (busy()) {
              <span class="spinner" aria-hidden="true"></span>{{ 'auth.fp.saving' | t }}
            } @else {
              <me-icon name="shield-check" [size]="18" />{{ 'auth.fp.save' | t }}
            }
          </button>
          <button type="button" class="btn btn-ghost fp-back" [disabled]="busy()" (click)="changeEmail()">
            <me-icon name="arrow-left" [size]="16" />{{ 'auth.fp.changeEmail' | t }}
          </button>
        </form>
      }

      <p class="af-alt">
        {{ 'auth.fp.remembered' | t }}
        <a routerLink="/login" [queryParams]="{ email: emailForm.controls.email.value || null }">{{ 'auth.fp.backToLogin' | t }}</a>
      </p>
    }
  `,
  styleUrls: ['./auth-form.scss'],
  styles: `
    .fp-step {
      margin: 0 0 0.5rem;
      font-size: 0.75rem;
    }
    .fp-heading:focus {
      outline: none;
    }
    .fp-found {
      color: var(--success);
      margin-inline-end: 0.35rem;
      vertical-align: -0.15rem;
    }
    .fp-demo {
      margin-bottom: 1.25rem;
      font-size: 0.88rem;
    }
    .fp-back {
      justify-self: center;
    }
    .fp-done {
      display: grid;
      justify-items: center;
      gap: 0.75rem;
      text-align: center;
      padding-block: 1rem;
      .af-sub {
        max-width: 26rem;
        margin-bottom: 0.75rem;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ForgotPasswordPage implements OnInit {
  /** Query param (router input binding): prefills the email. */
  readonly email = input<string | undefined>();

  private readonly auth = inject(AuthService);
  /** With the server, a reset link is requested instead of a password set on this page. */
  protected readonly api = inject(BackendService).isApi;
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly emailForm = this.fb.group({ email: ['', [Validators.required, Validators.email]] });
  protected readonly resetForm = this.fb.group({
    password: ['', [Validators.required, strongPassword]],
    confirm: ['', [Validators.required, matchOther('password')]],
  });

  protected readonly step = signal<Step>('email');
  protected readonly account = signal('');
  protected readonly busy = signal(false);
  protected readonly notFound = signal(false);
  /** The server's answer to a reset-link request. */
  protected readonly sent = signal<L10n | null>(null);
  protected readonly showPw = signal(false);
  protected readonly password = toSignal(this.resetForm.controls.password.valueChanges, { initialValue: '' });

  constructor() {
    this.resetForm.controls.password.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.resetForm.controls.confirm.value) this.resetForm.controls.confirm.updateValueAndValidity();
    });
    this.emailForm.controls.email.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.notFound.set(false));
  }

  ngOnInit(): void {
    const email = this.email();
    if (email) this.emailForm.controls.email.setValue(email);
  }

  protected async find(): Promise<void> {
    if (this.busy()) return;
    if (this.emailForm.invalid) {
      this.emailForm.markAllAsTouched();
      this.focus('#fp-email');
      return;
    }
    const email = this.emailForm.controls.email.value.trim();
    this.busy.set(true);
    if (this.api()) {
      await this.request(email);
      return;
    }
    try {
      const exists = await this.auth.requestPasswordReset(email);
      if (!exists) {
        this.notFound.set(true);
        this.focus('#fp-email');
        return;
      }
      this.account.set(email.toLowerCase());
      this.resetForm.reset();
      this.go('reset', '#fp-password');
    } catch {
      this.toast.error(this.i18n.t('auth.fp.errorTitle'), this.i18n.t('error.generic'));
    } finally {
      this.busy.set(false);
    }
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    if (this.resetForm.invalid) {
      this.resetForm.markAllAsTouched();
      this.focus(this.resetForm.controls.password.invalid ? '#fp-password' : '#fp-confirm');
      return;
    }
    this.busy.set(true);
    try {
      await this.auth.resetPassword(this.account(), this.resetForm.controls.password.value);
      this.toast.success(this.i18n.t('auth.fp.doneTitle'));
      this.go('done', '.fp-heading');
    } catch (err) {
      this.toast.error(this.i18n.t('auth.fp.errorTitle'), isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.busy.set(false);
    }
  }

  /** Asks the server for a reset link; its answer is the same whether or not the account exists. */
  private async request(email: string): Promise<void> {
    try {
      this.sent.set(await this.auth.requestResetLink(email));
      this.account.set(email.toLowerCase());
      this.go('sent', '.fp-heading');
    } catch (err) {
      if (showServerErrors(this.emailForm, err)) this.focus('#fp-email');
      this.toast.error(this.i18n.t('auth.fp.errorTitle'), isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.busy.set(false);
    }
  }

  protected changeEmail(): void {
    this.go('email', '#fp-email');
  }

  private go(step: Step, focusSelector: string): void {
    this.step.set(step);
    this.showPw.set(false);
    this.focus(focusSelector);
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }
}
