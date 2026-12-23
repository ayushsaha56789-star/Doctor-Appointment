import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, OnInit, afterNextRender, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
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

/**
 * - `form`: a token is here; choose the new password.
 * - `missing`: the address has no token (the link was cut short).
 * - `invalid`: the server refused the token (expired or used).
 * - `local`: no server, so no reset links: the browser demo resets on the forgot-password page.
 * - `done`: changed; every sign-in of the account has ended.
 */
type State = 'form' | 'missing' | 'invalid' | 'local' | 'done';

/**
 * The page a reset link opens: `/reset-password#token=…`. The token is in the
 * fragment so it is never sent to a server in a request or a Referer header, and
 * it is removed from the address as soon as the page has read it.
 *
 * A link pasted into a tab already on this page changes only the fragment: the
 * page stays, and takes the new token from the router.
 */
@Component({
  selector: 'me-reset-password-page',
  imports: [ReactiveFormsModule, RouterLink, Icon, FieldError, SuccessCheck, PasswordMeter, TPipe, L10nPipe],
  template: `
    @switch (state()) {
      @case ('done') {
        <div class="rp-state" animate.enter="anim-fade-up">
          <me-success-check [size]="84" />
          <h1 class="af-title rp-heading" tabindex="-1">{{ 'auth.rp.doneTitle' | t }}</h1>
          <p class="af-sub">{{ 'auth.rp.doneBody' | t }}</p>
          <a class="btn btn-primary btn-lg af-submit" routerLink="/login"><me-icon name="log-in" [size]="18" />{{ 'auth.fp.toLogin' | t }}</a>
        </div>
      }
      @case ('form') {
        <div class="af-head">
          <h1 class="af-title rp-heading" tabindex="-1">{{ 'auth.rp.title' | t }}</h1>
          <p class="af-sub">{{ 'auth.rp.subtitle' | t }}</p>
        </div>

        @if (error(); as e) {
          <div class="alert danger af-error" role="alert">
            <me-icon name="circle-alert" [size]="20" />
            <div>
              <strong>{{ 'auth.rp.errorTitle' | t }}</strong>
              <div>{{ e | l10n }}</div>
            </div>
          </div>
        }

        <form class="af-form" [formGroup]="form" (ngSubmit)="save()" novalidate>
          <div class="field">
            <label class="field-label" for="rp-password">{{ 'auth.fp.newPassword' | t }}</label>
            <div class="input-wrap has-trail">
              <me-icon class="lead-icon" name="lock" [size]="18" />
              <input
                id="rp-password"
                class="input"
                [type]="showPw() ? 'text' : 'password'"
                formControlName="password"
                autocomplete="new-password"
                aria-describedby="rp-password-err"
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
            <me-password-meter [value]="password()" />
            <me-field-error id="rp-password-err" [control]="form.controls.password" />
          </div>
          <div class="field">
            <label class="field-label" for="rp-confirm">{{ 'auth.fp.confirm' | t }}</label>
            <div class="input-wrap">
              <me-icon class="lead-icon" name="key-round" [size]="18" />
              <input
                id="rp-confirm"
                class="input"
                [type]="showPw() ? 'text' : 'password'"
                formControlName="confirm"
                autocomplete="new-password"
                aria-describedby="rp-confirm-err"
                [attr.aria-invalid]="form.controls.confirm.invalid && form.controls.confirm.touched"
              />
            </div>
            <me-field-error id="rp-confirm-err" [control]="form.controls.confirm" />
          </div>
          <button type="submit" class="btn btn-primary btn-lg af-submit" [disabled]="busy()" [attr.aria-busy]="busy()">
            @if (busy()) {
              <span class="spinner" aria-hidden="true"></span>{{ 'auth.fp.saving' | t }}
            } @else {
              <me-icon name="shield-check" [size]="18" />{{ 'auth.fp.save' | t }}
            }
          </button>
        </form>

        <p class="af-alt">
          {{ 'auth.fp.remembered' | t }}
          <a routerLink="/login">{{ 'auth.fp.backToLogin' | t }}</a>
        </p>
      }
      @default {
        <div class="rp-state" animate.enter="anim-fade-up">
          <span class="icon-tile lg" [class]="state() === 'local' ? 'blue' : 'amber'" aria-hidden="true">
            <me-icon [name]="state() === 'local' ? 'info' : 'triangle-alert'" [size]="28" />
          </span>
          <h1 class="af-title rp-heading" tabindex="-1">{{ 'auth.rp.' + state() + 'Title' | t }}</h1>
          <p class="af-sub">
            @if (state() === 'invalid' && error(); as e) {
              {{ e | l10n }}
            } @else {
              {{ 'auth.rp.' + state() + 'Body' | t }}
            }
          </p>
          <a class="btn btn-primary btn-lg af-submit" routerLink="/forgot-password">
            <me-icon name="key-round" [size]="18" />{{ (state() === 'local' ? 'auth.rp.toForgot' : 'auth.rp.newLink') | t }}
          </a>
          <a class="btn btn-ghost" routerLink="/login"><me-icon name="arrow-left" [size]="16" />{{ 'auth.fp.backToLogin' | t }}</a>
        </div>
      }
    }
  `,
  styleUrls: ['./auth-form.scss'],
  styles: `
    .rp-heading:focus {
      outline: none;
    }
    .rp-state {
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
export class ResetPasswordPage implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly backend = inject(BackendService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly form = inject(NonNullableFormBuilder).group({
    password: ['', [Validators.required, strongPassword]],
    confirm: ['', [Validators.required, matchOther('password')]],
  });
  protected readonly state = signal<State>('form');
  protected readonly busy = signal(false);
  protected readonly error = signal<L10n | null>(null);
  protected readonly showPw = signal(false);
  protected readonly password = toSignal(this.form.controls.password.valueChanges, { initialValue: '' });

  /** Taken from the address, then kept only here. */
  private token = '';

  constructor() {
    this.form.controls.password.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.form.controls.confirm.value) this.form.controls.confirm.updateValueAndValidity();
    });
  }

  ngOnInit(): void {
    // The link this page opened with, then each one opened in this tab while it stays.
    this.route.fragment.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((fragment) => {
      const token = tokenIn(fragment);
      if (!token) return;
      // Out of the address bar, the browser history and the router's own record: the link works
      // once, and only for 30 minutes. Through the router, so that pasting the same link again is
      // a change it acts on (it would ignore an address it thinks it is already at).
      void this.router.navigate([], { relativeTo: this.route, replaceUrl: true });
      // While a new password is being saved, that request decides what the page shows.
      if (!this.busy()) this.open(token);
    });
    if (!this.token) this.open('');
  }

  private open(token: string): void {
    this.token = token;
    this.error.set(null);
    this.form.reset();
    this.showPw.set(false);
    this.state.set(!this.backend.isApi() ? 'local' : token ? 'form' : 'missing');
    this.focus(this.state() === 'form' ? '#rp-password' : '.rp-heading');
  }

  protected async save(): Promise<void> {
    if (this.busy()) return;
    this.error.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.focus(this.form.controls.password.invalid ? '#rp-password' : '#rp-confirm');
      return;
    }
    this.busy.set(true);
    try {
      await this.auth.resetWithToken(this.token, this.form.controls.password.value);
      this.token = '';
      this.toast.success(this.i18n.t('auth.rp.doneTitle'));
      this.show('done');
    } catch (err) {
      this.fail(err);
    } finally {
      this.busy.set(false);
    }
  }

  private fail(err: unknown): void {
    const text = isApiError(err) ? err.text : null;
    if (isApiError(err) && err.code === 'reset-link-invalid') {
      this.token = '';
      this.error.set(text);
      this.show('invalid');
      return;
    }
    const field = showServerErrors(this.form, err, { newPassword: 'password' });
    this.error.set(text);
    this.toast.error(this.i18n.t('auth.rp.errorTitle'), text ? this.i18n.l(text) : this.i18n.t('error.generic'));
    this.focus(field === 'password' ? '#rp-password' : '.rp-heading');
  }

  private show(state: State): void {
    this.state.set(state);
    this.showPw.set(false);
    this.focus('.rp-heading');
  }

  private focus(selector: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector: this.injector });
  }
}

function tokenIn(fragment: string | null): string {
  return new URLSearchParams(fragment ?? '').get('token')?.trim() ?? '';
}
