import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  ViewEncapsulation,
  booleanAttribute,
  computed,
  inject,
  input,
  model,
  viewChild,
} from '@angular/core';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import { DoctorService } from '@services/doctor.service';
import { DateLabelPipe } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import type { RxDoc } from './clinical-data';
import './portal-clinical.i18n';

/**
 * Paper styles for the prescription letterhead. Used both on screen (the component
 * has no view encapsulation, so every class is prefixed `rxs-`) and in the print frame.
 * The sheet is a printed document, so it keeps paper colours in every theme.
 */
const SHEET_CSS = `
.rxs { display: block; background: #fff; color: #10223d; font-family: var(--font-sans, system-ui, 'Segoe UI', 'Nirmala UI', sans-serif);
  border: 1px solid #dfe6ee; border-radius: 12px; padding: 1.5rem; font-size: 0.9rem; line-height: 1.5; max-width: 52rem; margin: 0 auto;
  box-shadow: 0 10px 30px -18px rgba(11, 31, 58, 0.35); }
.rxs * { box-sizing: border-box; }
.rxs-head { display: flex; justify-content: space-between; gap: 1rem; flex-wrap: wrap; padding-bottom: 1rem; border-bottom: 3px solid #0b7d76; }
.rxs-doc h2 { margin: 0; font-size: 1.3rem; color: #0b3d3a; font-family: var(--font-display, inherit); }
.rxs-doc p, .rxs-clinic p { margin: 0.1rem 0 0; color: #3d5371; font-size: 0.82rem; }
.rxs-doc .rxs-quals { font-weight: 600; color: #1e3a5f; }
.rxs-clinic { text-align: right; max-width: 18rem; }
.rxs-clinic strong { display: block; color: #0b3d3a; font-size: 0.95rem; }
.rxs-brand { display: inline-flex; align-items: center; gap: 0.35rem; font-weight: 800; color: #0b7d76; font-size: 0.8rem; letter-spacing: 0.03em; margin-bottom: 0.3rem; }
.rxs-brand i { display: inline-grid; place-items: center; width: 1.3rem; height: 1.3rem; border-radius: 6px; background: #0b7d76; color: #fff; font-style: normal; font-size: 0.85rem; }
.rxs-patient { display: grid; grid-template-columns: repeat(auto-fit, minmax(9.5rem, 1fr)); gap: 0.5rem 1rem; padding: 0.85rem 0; border-bottom: 1px dashed #cbd6e2; }
.rxs-patient span { display: block; font-size: 0.7rem; text-transform: uppercase; letter-spacing: 0.06em; color: #5b6f8c; font-weight: 700; }
.rxs-patient b { font-weight: 600; color: #10223d; overflow-wrap: anywhere; }
.rxs-block { margin-top: 1rem; }
.rxs-block h3 { margin: 0 0 0.35rem; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.08em; color: #0b7d76; }
.rxs-block p { margin: 0; }
.rxs-symbol { font-family: Georgia, 'Times New Roman', serif; font-size: 1.9rem; font-weight: 700; color: #0b7d76; line-height: 1; margin-top: 1rem; }
.rxs-table-wrap { overflow-x: auto; }
.rxs-table { width: 100%; border-collapse: collapse; margin-top: 0.4rem; font-size: 0.85rem; }
.rxs-table th { text-align: left; font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.05em; color: #5b6f8c; background: #f3f7fa; padding: 0.5rem 0.6rem; border-bottom: 1px solid #dfe6ee; white-space: nowrap; }
.rxs-table td { padding: 0.55rem 0.6rem; border-bottom: 1px solid #eef2f6; vertical-align: top; }
.rxs-table td.rxs-n { color: #8597b0; width: 1.5rem; }
.rxs-table .rxs-med { font-weight: 700; color: #10223d; }
.rxs-table .rxs-sub { display: block; color: #5b6f8c; font-size: 0.78rem; font-weight: 400; }
.rxs-freq { font-family: ui-monospace, Consolas, monospace; font-weight: 700; letter-spacing: 0.04em; }
.rxs-none { color: #5b6f8c; font-style: italic; }
.rxs-list { margin: 0; padding-left: 1.1rem; }
.rxs-list li { margin: 0.15rem 0; }
.rxs-foot { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem; flex-wrap: wrap; margin-top: 2rem; }
.rxs-follow { padding: 0.5rem 0.8rem; border-radius: 8px; background: #effcfa; border: 1px solid #a7eae1; color: #0b3d3a; font-weight: 600; font-size: 0.85rem; }
.rxs-sign { text-align: center; min-width: 12rem; margin-left: auto; }
.rxs-sign .rxs-line { height: 2.2rem; margin-bottom: 0.3rem; border-bottom: 1px solid #33507a; }
.rxs-sign b { display: block; }
.rxs-sign span { color: #5b6f8c; font-size: 0.78rem; }
.rxs-footer { margin-top: 1.25rem; padding-top: 0.6rem; border-top: 1px solid #dfe6ee; text-align: center; font-size: 0.72rem; color: #5b6f8c; }
.rxs-footer strong { color: #b45309; }
@media (max-width: 34rem) {
  .rxs { padding: 1rem; font-size: 0.85rem; }
  .rxs-clinic { text-align: left; }
}
`;

const PRINT_CSS = `
@page { size: A4; margin: 14mm; }
html, body { margin: 0; background: #fff; }
.rxs { border: 0; box-shadow: none; padding: 0; max-width: none; }
.rxs-table th { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.rxs-head, .rxs-follow, .rxs-brand i { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
`;

/** Prints one rendered sheet through a hidden frame, so the app's layout and dialogs stay out of the page. */
export function printSheet(el: HTMLElement, title: string, lang: string): void {
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('tabindex', '-1');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
  const safeTitle = title.replace(/[<>&"]/g, '');
  frame.srcdoc = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>${safeTitle}</title><style>${SHEET_CSS}${PRINT_CSS}</style></head><body>${el.outerHTML}</body></html>`;
  frame.onload = () => {
    const win = frame.contentWindow;
    if (!win) return;
    win.focus();
    win.print();
    setTimeout(() => frame.remove(), 1500);
  };
  document.body.appendChild(frame);
}

/** The printable prescription (letterhead, patient, Rx table, advice, follow-up, signature). */
@Component({
  selector: 'me-clinical-rx-sheet',
  imports: [TPipe, L10nPipe, DateLabelPipe],
  encapsulation: ViewEncapsulation.None,
  template: `
    <article class="rxs" #sheet [attr.aria-label]="'drc.rx.sheetLabel' | t">
      <header class="rxs-head">
        <div class="rxs-doc">
          <h2>{{ rx().doctor.name }}</h2>
          <p class="rxs-quals">{{ rx().doctor.qualifications.join(', ') }}</p>
          <p>{{ specialization() | l10n }}</p>
          <p>{{ 'drc.rx.regNo' | t }}: {{ rx().doctor.registrationNo }}</p>
        </div>
        <div class="rxs-clinic">
          <span class="rxs-brand"><i aria-hidden="true">+</i>MediEase</span>
          @if (rx().hospital; as h) {
            <strong>{{ h.name }}</strong>
            <p>{{ h.address }}, {{ h.area }}</p>
            <p>{{ h.city }}, {{ h.state }} {{ h.pincode }}</p>
            <p>{{ h.phone }}</p>
          }
        </div>
      </header>

      <div class="rxs-patient">
        <div><span>{{ 'drc.rx.patient' | t }}</span><b>{{ rx().patientName }}</b></div>
        <div>
          <span>{{ 'drc.rx.ageGender' | t }}</span>
          <b>
            @if (rx().age !== undefined) {
              {{ 'drc.yearsShort' | t: { n: rx().age } }}
            }
            @if (rx().gender) {
              · {{ 'gender.' + rx().gender | t }}
            }
          </b>
        </div>
        <div><span>{{ 'common.date' | t }}</span><b>{{ rx().date | dateLabel: 'medium' }}</b></div>
        @if (rx().code) {
          <div><span>{{ 'drc.rx.ref' | t }}</span><b>{{ rx().code }}</b></div>
        }
      </div>

      @if (rx().diagnosis) {
        <section class="rxs-block">
          <h3>{{ 'drc.rx.diagnosis' | t }}</h3>
          <p>{{ rx().diagnosis }}</p>
        </section>
      }

      <div class="rxs-symbol" aria-hidden="true">℞</div>
      @if (rx().medicines.length) {
        <div class="rxs-table-wrap">
          <table class="rxs-table">
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">{{ 'drc.rx.medicine' | t }}</th>
                <th scope="col">{{ 'drc.rx.dosage' | t }}</th>
                <th scope="col">{{ 'drc.rx.frequency' | t }}</th>
                <th scope="col">{{ 'drc.rx.duration' | t }}</th>
                <th scope="col">{{ 'drc.rx.timing' | t }}</th>
              </tr>
            </thead>
            <tbody>
              @for (m of rx().medicines; track $index; let i = $index) {
                <tr>
                  <td class="rxs-n">{{ i + 1 }}</td>
                  <td>
                    <span class="rxs-med">{{ m.name }}</span>
                    @if (m.instructions) {
                      <span class="rxs-sub">{{ m.instructions }}</span>
                    }
                  </td>
                  <td>{{ m.dosage }}</td>
                  <td class="rxs-freq">{{ m.frequency }}</td>
                  <td>{{ 'drc.rx.days' | t: { n: m.durationDays } }}</td>
                  <td>{{ 'drc.timing.' + m.timing | t }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else {
        <p class="rxs-none">{{ 'drc.rx.noMedicines' | t }}</p>
      }

      @if (rx().tests.length) {
        <section class="rxs-block">
          <h3>{{ 'drc.rx.tests' | t }}</h3>
          <ul class="rxs-list">
            @for (x of rx().tests; track $index) {
              <li>{{ x }}</li>
            }
          </ul>
        </section>
      }
      @if (rx().advice.length) {
        <section class="rxs-block">
          <h3>{{ 'drc.rx.advice' | t }}</h3>
          <ul class="rxs-list">
            @for (x of rx().advice; track $index) {
              <li>{{ x }}</li>
            }
          </ul>
        </section>
      }
      @if (rx().notes) {
        <section class="rxs-block">
          <h3>{{ 'drc.rx.notes' | t }}</h3>
          <p>{{ rx().notes }}</p>
        </section>
      }

      <div class="rxs-foot">
        @if (rx().followUpDate) {
          <p class="rxs-follow">{{ 'drc.rx.followUpOn' | t: { date: (rx().followUpDate | dateLabel: 'full') } }}</p>
        }
        <div class="rxs-sign">
          <div class="rxs-line"></div>
          <b>{{ rx().doctor.name }}</b>
          <span>{{ 'drc.rx.signature' | t }}</span>
        </div>
      </div>
      <footer class="rxs-footer"><strong>{{ 'drc.rx.demoFooter' | t }}</strong> · {{ 'drc.rx.demoFooterNote' | t }}</footer>
    </article>
  `,
  styles: SHEET_CSS,
  host: { class: 'me-clinical-rx-sheet' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClinicalRxSheet {
  private readonly doctors = inject(DoctorService);
  readonly rx = input.required<RxDoc>();
  readonly sheet = viewChild.required<ElementRef<HTMLElement>>('sheet');
  protected readonly specialization = computed(() => this.doctors.specialization(this.rx().doctor.specializationId)?.name ?? '');
}

/** Print preview dialog for a prescription, with a Print button. */
@Component({
  selector: 'me-clinical-rx-preview',
  imports: [Modal, ClinicalRxSheet, Icon, TPipe],
  host: { '[attr.title]': 'null' },
  template: `
    <me-modal
      [(open)]="open"
      [title]="title() || ('drc.rx.previewTitle' | t)"
      [subtitle]="subtitle()"
      icon="file-text"
      size="xl"
    >
      @if (rx(); as doc) {
        @if (draft()) {
          <p class="alert neutral preview-note"><me-icon name="info" [size]="18" />{{ 'drc.rx.draftNote' | t }}</p>
        }
        <me-clinical-rx-sheet [rx]="doc" />
      }
      <div modal-footer class="foot-row">
        <button type="button" class="btn btn-ghost" (click)="open.set(false)">{{ 'common.close' | t }}</button>
        <button type="button" class="btn btn-primary" (click)="print()" [disabled]="!rx()">
          <me-icon name="printer" [size]="18" />{{ 'common.print' | t }}
        </button>
      </div>
    </me-modal>
  `,
  styles: `
    .preview-note {
      margin: 0 0 1rem;
    }
    .foot-row {
      display: flex;
      justify-content: flex-end;
      gap: 0.6rem;
      flex-wrap: wrap;
      width: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ClinicalRxPreview {
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  readonly open = model(false);
  readonly rx = input<RxDoc | null>(null);
  readonly title = input('');
  readonly subtitle = input('');
  /** Shows "not saved yet" above the sheet. */
  readonly draft = input(false, { transform: booleanAttribute });
  private readonly sheet = viewChild(ClinicalRxSheet);

  protected print(): void {
    const el = this.sheet()?.sheet().nativeElement;
    const doc = this.rx();
    if (!el || !doc) return;
    try {
      printSheet(el, `${this.i18n.t('drc.rx.printTitle')} · ${doc.patientName}`, this.i18n.lang());
    } catch {
      this.toast.error(this.i18n.t('drc.rx.printFailed'));
    }
  }
}
