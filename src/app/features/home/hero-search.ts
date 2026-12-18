import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { I18nService } from '@core/i18n/i18n.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { AuthService } from '@services/auth.service';
import { DoctorService } from '@services/doctor.service';
import { Icon } from '@shared/ui/icon';
import './home.i18n';

interface QuickSearch {
  key: string;
  icon: string;
  /** Search by the chip's own (translated) label. */
  byLabel?: boolean;
  params?: Record<string, string>;
}

const QUICK: readonly QuickSearch[] = [
  { key: 'home.chip.fever', icon: 'thermometer', byLabel: true },
  { key: 'home.chip.acne', icon: 'scan-face', byLabel: true },
  { key: 'home.chip.backPain', icon: 'bone', byLabel: true },
  { key: 'home.chip.vaccines', icon: 'syringe', byLabel: true },
  { key: 'home.chip.anxiety', icon: 'brain', byLabel: true },
  { key: 'home.chip.toothache', icon: 'tooth', byLabel: true },
  { key: 'home.chip.video', icon: 'video', params: { mode: 'video' } },
];

/** Hero doctor search: keyword, specialization and city, plus popular one-tap searches. */
@Component({
  selector: 'me-hero-search',
  imports: [ReactiveFormsModule, TPipe, L10nPipe, Icon],
  template: `
    <form class="search" role="search" [attr.aria-label]="'home.search.label' | t" [formGroup]="form" (ngSubmit)="submit()">
      <div class="seg seg-q">
        <label class="seg-label" for="hs-q">{{ 'home.search.q' | t }}</label>
        <div class="seg-control">
          <me-icon name="search" [size]="19" />
          <input
            id="hs-q"
            class="seg-input"
            type="search"
            formControlName="q"
            autocomplete="off"
            enterkeyhint="search"
            maxlength="80"
            [placeholder]="'home.search.qPlaceholder' | t"
          />
        </div>
      </div>
      <div class="seg">
        <label class="seg-label" for="hs-spec">{{ 'home.search.spec' | t }}</label>
        <div class="seg-control">
          <me-icon name="stethoscope" [size]="19" />
          <select id="hs-spec" class="seg-input seg-select" formControlName="specialization">
            <option value="">{{ 'home.search.anySpec' | t }}</option>
            @for (s of doctors.specializations(); track s.id) {
              <option [value]="s.id">{{ s.name | l10n }}</option>
            }
          </select>
          <me-icon name="chevron-down" [size]="17" class="caret" />
        </div>
      </div>
      <div class="seg">
        <label class="seg-label" for="hs-city">{{ 'home.search.city' | t }}</label>
        <div class="seg-control">
          <me-icon name="map-pin" [size]="19" />
          <select id="hs-city" class="seg-input seg-select" formControlName="city">
            <option value="">{{ 'home.search.anyCity' | t }}</option>
            @for (c of doctors.cities(); track c) {
              <option [value]="c">{{ c }}</option>
            }
          </select>
          <me-icon name="chevron-down" [size]="17" class="caret" />
        </div>
      </div>
      <button type="submit" class="btn btn-gradient btn-lg submit">
        <me-icon name="search" [size]="19" />
        <span>{{ 'home.search.submit' | t }}</span>
      </button>
    </form>

    <div class="popular">
      <span class="popular-label">{{ 'home.search.popular' | t }}</span>
      <ul class="chips">
        @for (c of quick; track c.key; let i = $index) {
          <li class="chip-item" [style.--i]="i">
            <button type="button" class="chip" (click)="go(c)"><me-icon [name]="c.icon" [size]="15" />{{ c.key | t }}</button>
          </li>
        }
      </ul>
    </div>
  `,
  styles: `
    @use 'mixins' as *;

    :host {
      display: block;
    }
    .search {
      position: relative;
      display: grid;
      gap: 0.25rem;
      padding: 0.5rem;
      border: 1px solid var(--border);
      border-radius: var(--radius-xl);
      background: var(--surface);
      box-shadow:
        var(--shadow-xl),
        0 0 0 6px color-mix(in srgb, var(--primary) 7%, transparent);
      @include up(md) {
        grid-template-columns: 1.35fr 1fr 1fr auto;
        align-items: stretch;
        gap: 0;
        padding: 0.45rem;
        border-radius: var(--radius-full);
      }
    }
    /* A teal-to-green outline lights up while a field is in use. */
    .search::before {
      content: '';
      position: absolute;
      inset: -1px;
      padding: 2px;
      border-radius: inherit;
      background: var(--brand-gradient);
      -webkit-mask:
        linear-gradient(#000 0 0) content-box,
        linear-gradient(#000 0 0);
      -webkit-mask-composite: xor;
      mask-composite: exclude;
      opacity: 0;
      pointer-events: none;
      transition: opacity var(--dur-3) var(--ease-out);
    }
    .search:focus-within {
      box-shadow:
        var(--shadow-xl),
        0 0 0 6px color-mix(in srgb, var(--primary) 11%, transparent),
        0 18px 50px -12px color-mix(in srgb, var(--primary) 45%, transparent);
    }
    .search:focus-within::before {
      opacity: 1;
    }
    :host-context([data-contrast='high']) .search::before {
      display: none;
    }
    .search {
      transition: box-shadow var(--dur-3) var(--ease-out);
    }
    .seg {
      position: relative;
      display: grid;
      gap: 0.1rem;
      padding: 0.55rem 0.9rem 0.5rem;
      border-radius: var(--radius-lg);
      transition: background-color var(--dur-2) var(--ease-out);
      @include up(md) {
        padding: 0.5rem 1.1rem 0.45rem;
        border-radius: var(--radius-full);
      }
    }
    .seg:hover {
      background: var(--surface-2);
    }
    .seg:focus-within {
      background: var(--primary-soft);
    }
    .seg + .seg::before {
      content: '';
      position: absolute;
      left: 0.9rem;
      right: 0.9rem;
      top: -0.15rem;
      height: 1px;
      background: var(--border);
      @include up(md) {
        left: 0;
        right: auto;
        top: 22%;
        bottom: 22%;
        width: 1px;
        height: auto;
      }
    }
    .seg:hover::before,
    .seg:focus-within::before,
    .seg:hover + .seg::before,
    .seg:focus-within + .seg::before {
      opacity: 0;
    }
    .seg-label {
      font-size: 0.74rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--text-muted);
      cursor: pointer;
    }
    .seg-control {
      position: relative;
      display: flex;
      align-items: center;
      gap: 0.55rem;
      color: var(--primary);
    }
    .seg-input {
      flex: 1;
      min-width: 0;
      width: 100%;
      min-height: 2rem;
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--text);
      font: inherit;
      font-weight: 600;
      font-size: 0.98rem;
      outline: none;
      text-overflow: ellipsis;
    }
    .seg-input::placeholder {
      color: var(--text-faint);
      font-weight: 500;
    }
    .seg-input::-webkit-search-cancel-button {
      cursor: pointer;
    }
    .seg-select {
      appearance: none;
      padding-right: 1.5rem;
      cursor: pointer;
    }
    .seg-select option {
      background: var(--surface);
      color: var(--text);
    }
    .caret {
      position: absolute;
      right: 0;
      color: var(--text-muted);
      pointer-events: none;
    }
    .seg:focus-within .seg-input:focus-visible {
      box-shadow: none;
    }
    .seg:has(.seg-input:focus-visible) {
      box-shadow: inset 0 0 0 2px var(--primary);
    }
    .submit {
      margin: 0.35rem 0.1rem 0.1rem;
      border-radius: var(--radius-lg);
      @include up(md) {
        margin: 0;
        padding-inline: 1.6rem;
        border-radius: var(--radius-full);
      }
    }
    .submit me-icon {
      transition: transform var(--dur-3) var(--ease-spring);
    }
    .submit:hover me-icon {
      transform: rotate(-12deg) scale(1.12);
    }

    .popular {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.6rem;
      margin-top: 1.15rem;
    }
    .popular-label {
      font-size: 0.88rem;
      font-weight: 650;
      color: var(--text-muted);
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .chip-item {
      animation: me-fade-up var(--dur-4) var(--ease-out) both;
      animation-delay: calc(500ms + var(--i, 0) * 60ms);
    }
    .chip {
      min-height: 2.1rem;
      padding: 0.25rem 0.8rem;
      font-size: 0.85rem;
      background: color-mix(in srgb, var(--surface) 80%, transparent);
      border-color: var(--border);
      -webkit-backdrop-filter: blur(6px);
      backdrop-filter: blur(6px);
    }
    .chip me-icon {
      color: var(--primary);
    }
    .chip:hover {
      transform: translateY(-2px);
      box-shadow: var(--shadow-sm);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HeroSearch {
  protected readonly doctors = inject(DoctorService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);

  protected readonly quick = QUICK;
  protected readonly form = inject(NonNullableFormBuilder).group({ q: '', specialization: '', city: '' });

  private readonly base = computed(() => (this.auth.role() === 'patient' ? '/patient/doctors' : '/doctors'));

  protected submit(): void {
    const { q, specialization, city } = this.form.getRawValue();
    this.navigate({ q: q.trim(), specialization, city });
  }

  protected go(c: QuickSearch): void {
    this.navigate(c.byLabel ? { q: this.i18n.t(c.key) } : (c.params ?? {}));
  }

  /** Opens doctor search with only the filters that were filled in. */
  private navigate(params: Record<string, string>): void {
    const queryParams = Object.fromEntries(Object.entries(params).filter(([, v]) => !!v));
    void this.router.navigate([this.base()], { queryParams });
  }
}
