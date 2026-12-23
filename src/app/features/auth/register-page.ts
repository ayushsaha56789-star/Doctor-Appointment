import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, input, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { showServerErrors } from '@core/api/form-errors';
import { ConfettiService } from '@core/confetti.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { Gender } from '@models';
import { AuthService } from '@services/auth.service';
import { isApiError } from '@services/db.service';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { Segmented, type SegmentOption } from '@shared/ui/segmented';
import { TODAY_ISO, formatMobile, matchOther, mobileNumber, pastDate, safeReturnUrl, strongPassword } from './auth-validators';
import './auth.i18n';
import { PasswordMeter } from './password-meter';

const CITIES = ['Bengaluru', 'Chennai', 'Gurugram', 'Hyderabad', 'Kolkata', 'Mumbai', 'New Delhi', 'Pune'];

@Component({
  selector: 'me-register-page',
  imports: [ReactiveFormsModule, RouterLink, Icon, FieldError, Segmented, PasswordMeter, TPipe],
  template: `
    <div class="af-head">
      <h1 class="af-title">{{ 'auth.reg.title' | t }}</h1>
      <p class="af-sub">{{ 'auth.reg.subtitle' | t }}</p>
    </div>

    <form class="af-form" [formGroup]="form" (ngSubmit)="submit()" novalidate>
      <div class="af-grid">
        <div class="field span-2">
          <label class="field-label" for="reg-name">{{ 'auth.reg.name' | t }}<span class="req" aria-hidden="true">*</span></label>
          <div class="input-wrap">
            <me-icon class="lead-icon" name="user-round" [size]="18" />
            <input
              id="reg-name"
              class="input"
              formControlName="name"
              autocomplete="name"
              [placeholder]="'auth.reg.namePh' | t"
              aria-describedby="reg-name-err"
              aria-required="true"
            />
          </div>
          <me-field-error id="reg-name-err" [control]="c.name" [force]="submitted()" />
        </div>

        <div class="field span-2">
          <label class="field-label" for="reg-email">{{ 'auth.email' | t }}<span class="req" aria-hidden="true">*</span></label>
          <div class="input-wrap">
            <me-icon class="lead-icon" name="mail" [size]="18" />
            <input
              id="reg-email"
              class="input"
              type="email"
              formControlName="email"
              autocomplete="email"
              inputmode="email"
              spellcheck="false"
              [placeholder]="'auth.emailPh' | t"
              aria-describedby="reg-email-err"
              aria-required="true"
            />
          </div>
          <me-field-error id="reg-email-err" [control]="c.email" [force]="submitted()" />
        </div>

        <div class="field">
          <label class="field-label" for="reg-phone">{{ 'auth.reg.phone' | t }}<span class="req" aria-hidden="true">*</span></label>
          <div class="input-wrap phone-wrap">
            <span class="cc" aria-hidden="true">+91</span>
            <input
              id="reg-phone"
              class="input"
              type="tel"
              formControlName="phone"
              autocomplete="tel-national"
              inputmode="numeric"
              maxlength="12"
              [placeholder]="'auth.reg.phonePh' | t"
              aria-describedby="reg-phone-hint reg-phone-err"
              aria-required="true"
            />
          </div>
          <span class="field-hint" id="reg-phone-hint">{{ 'auth.reg.phoneHint' | t }}</span>
          <me-field-error id="reg-phone-err" [control]="c.phone" [force]="submitted()" />
        </div>

        <div class="field">
          <label class="field-label" for="reg-dob">{{ 'auth.reg.dob' | t }}<span class="req" aria-hidden="true">*</span></label>
          <input
            id="reg-dob"
            class="input"
            type="date"
            formControlName="dob"
            autocomplete="bday"
            min="1900-01-01"
            [max]="today"
            aria-describedby="reg-dob-err"
            aria-required="true"
          />
          <me-field-error id="reg-dob-err" [control]="c.dob" [force]="submitted()" />
        </div>

        <div class="field">
          <span class="field-label" id="reg-gender-label">{{ 'auth.reg.gender' | t }}<span class="req" aria-hidden="true">*</span></span>
          <me-segmented class="reg-gender" formControlName="gender" [options]="genders()" labelledBy="reg-gender-label" block aria-describedby="reg-gender-err" />
          <me-field-error id="reg-gender-err" [control]="c.gender" [force]="submitted()" />
        </div>

        <div class="field">
          <label class="field-label" for="reg-city">{{ 'auth.reg.city' | t }}<span class="req" aria-hidden="true">*</span></label>
          <div class="input-wrap">
            <me-icon class="lead-icon" name="map-pin" [size]="18" />
            <input
              id="reg-city"
              class="input"
              formControlName="city"
              list="reg-cities"
              autocomplete="address-level2"
              [placeholder]="'auth.reg.cityPh' | t"
              aria-describedby="reg-city-err"
              aria-required="true"
            />
          </div>
          <datalist id="reg-cities">
            @for (city of cities; track city) {
              <option [value]="city"></option>
            }
          </datalist>
          <me-field-error id="reg-city-err" [control]="c.city" [force]="submitted()" />
        </div>

        <div class="field span-2">
          <label class="field-label" for="reg-password">{{ 'auth.password' | t }}<span class="req" aria-hidden="true">*</span></label>
          <div class="input-wrap has-trail">
            <me-icon class="lead-icon" name="lock" [size]="18" />
            <input
              id="reg-password"
              class="input"
              [type]="showPw() ? 'text' : 'password'"
              formControlName="password"
              autocomplete="new-password"
              [placeholder]="'auth.reg.passwordPh' | t"
              aria-describedby="reg-password-err"
              aria-required="true"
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
          <me-field-error id="reg-password-err" [control]="c.password" [force]="submitted()" />
        </div>

        <div class="field span-2">
          <label class="field-label" for="reg-confirm">{{ 'auth.reg.confirm' | t }}<span class="req" aria-hidden="true">*</span></label>
          <div class="input-wrap">
            <me-icon class="lead-icon" name="key-round" [size]="18" />
            <input
              id="reg-confirm"
              class="input"
              [type]="showPw() ? 'text' : 'password'"
              formControlName="confirm"
              autocomplete="new-password"
              [placeholder]="'auth.reg.confirmPh' | t"
              aria-describedby="reg-confirm-err"
              aria-required="true"
            />
          </div>
          <me-field-error id="reg-confirm-err" [control]="c.confirm" [force]="submitted()" />
        </div>
      </div>

      <div class="field">
        <label class="check">
          <input type="checkbox" formControlName="terms" aria-describedby="reg-terms-err" />
          <span>{{ 'auth.reg.terms' | t }}</span>
        </label>
        <me-field-error id="reg-terms-err" [control]="c.terms" [force]="submitted()" [messages]="{ required: ('auth.reg.termsError' | t) }" />
      </div>

      <button #submitBtn type="submit" class="btn btn-primary btn-lg af-submit" [disabled]="busy()" [attr.aria-busy]="busy()">
        @if (busy()) {
          <span class="spinner" aria-hidden="true"></span>{{ 'auth.reg.submitting' | t }}
        } @else {
          <me-icon name="user-plus" [size]="18" />{{ 'auth.reg.submit' | t }}
        }
      </button>
    </form>

    <p class="reg-note"><me-icon name="stethoscope" [size]="16" />{{ 'auth.reg.doctorNote' | t }}</p>

    <p class="af-alt">
      {{ 'auth.reg.haveAccount' | t }}
      <a routerLink="/login" [queryParams]="{ returnUrl: returnUrl() || null }">{{ 'nav.login' | t }}</a>
    </p>
  `,
  styleUrls: ['./auth-form.scss'],
  styles: `
    /* Three options in a half-width column: tighter padding so "Female" fits. */
    .reg-gender ::ng-deep .seg {
      padding-inline: 0.35rem;
    }
    .reg-note {
      display: flex;
      align-items: flex-start;
      gap: 0.5rem;
      margin: 1.25rem 0 0;
      padding: 0.75rem 0.9rem;
      border-radius: var(--radius);
      background: var(--surface-2);
      color: var(--text-muted);
      font-size: 0.85rem;
      line-height: 1.5;
      me-icon {
        flex-shrink: 0;
        margin-top: 0.1rem;
        color: var(--primary);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegisterPage {
  /** Query param (router input binding). */
  readonly returnUrl = input<string | undefined>();

  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  private readonly confetti = inject(ConfettiService);
  private readonly i18n = inject(I18nService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly submitBtn = viewChild<ElementRef<HTMLButtonElement>>('submitBtn');

  protected readonly form = inject(NonNullableFormBuilder).group({
    name: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(60)]],
    email: ['', [Validators.required, Validators.email]],
    phone: ['', [Validators.required, mobileNumber]],
    gender: ['', Validators.required],
    dob: ['', [Validators.required, pastDate]],
    city: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(40)]],
    password: ['', [Validators.required, strongPassword]],
    confirm: ['', [Validators.required, matchOther('password')]],
    terms: [false, Validators.requiredTrue],
  });
  protected readonly c = this.form.controls;

  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly showPw = signal(false);
  protected readonly today = TODAY_ISO();
  protected readonly cities = CITIES;
  protected readonly password = toSignal(this.c.password.valueChanges, { initialValue: '' });
  protected readonly genders = computed<SegmentOption[]>(() => {
    this.i18n.lang();
    return (['female', 'male', 'other'] as const).map((g) => ({ value: g, label: this.i18n.t('gender.' + g) }));
  });

  constructor() {
    // Re-check "confirm" whenever the password changes.
    this.c.password.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      if (this.c.confirm.value) this.c.confirm.updateValueAndValidity();
    });
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.toast.warning(this.i18n.t('auth.reg.fixErrors'));
      this.focusFirstInvalid();
      return;
    }
    const v = this.form.getRawValue();
    this.busy.set(true);
    try {
      const user = await this.auth.register({
        name: v.name.trim().replace(/\s+/g, ' '),
        email: v.email.trim(),
        phone: formatMobile(v.phone),
        password: v.password,
        gender: v.gender as Gender,
        dob: v.dob,
        city: v.city.trim(),
      });
      const btn = this.submitBtn()?.nativeElement;
      if (btn) {
        const r = btn.getBoundingClientRect();
        this.confetti.burst({ x: r.left + r.width / 2, y: r.top, count: 90 });
      }
      this.toast.success(this.i18n.t('auth.reg.success', { name: user.name.split(' ')[0] }), this.i18n.t('auth.reg.successHint'));
      void this.router.navigateByUrl(safeReturnUrl(this.returnUrl(), 'patient', '/patient/dashboard'));
    } catch (err) {
      const text = isApiError(err) ? err.text : null;
      this.toast.error(this.i18n.t('auth.reg.errorTitle'), text ? this.i18n.l(text) : this.i18n.t('error.generic'));
      if (isApiError(err) && err.code === 'email-taken' && text) {
        this.c.email.setErrors({ taken: { message: this.i18n.l(text) } });
        this.c.email.markAsTouched();
        this.host.nativeElement.querySelector<HTMLElement>('#reg-email')?.focus();
      } else if (showServerErrors(this.form, err)) {
        // The server's own checks (with the server only): shown on the fields they name.
        this.focusFirstInvalid();
      }
    } finally {
      this.busy.set(false);
    }
  }

  private focusFirstInvalid(): void {
    const order = ['name', 'email', 'phone', 'dob', 'gender', 'city', 'password', 'confirm', 'terms'] as const;
    const first = order.find((k) => this.c[k].invalid);
    if (!first) return;
    const el =
      first === 'gender'
        ? this.host.nativeElement.querySelector<HTMLElement>('me-segmented [role="radio"][tabindex="0"], me-segmented [role="radio"]')
        : this.host.nativeElement.querySelector<HTMLElement>(`[formControlName="${first}"]`);
    el?.focus();
  }
}
