import { ChangeDetectionStrategy, Component, computed, inject, input, model, viewChild } from '@angular/core';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import type { MedicalRecord, RecordType } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { formatBytes, formatDate } from '@shared/utils/format';
import { ClinicalData } from './clinical-data';
import { ClinicalRxSheet, printSheet } from './clinical-rx-sheet';
import './portal-clinical.i18n';

export const RECORD_ICONS: Record<RecordType, string> = {
  prescription: 'pill',
  'lab-report': 'flask-conical',
  imaging: 'scan-line',
  'discharge-summary': 'clipboard-list',
  vaccination: 'syringe',
  insurance: 'shield-check',
  other: 'file',
};

export const RECORD_TONES: Record<RecordType, string> = {
  prescription: 'teal',
  'lab-report': 'blue',
  imaging: 'purple',
  'discharge-summary': 'amber',
  vaccination: 'green',
  insurance: 'navy',
  other: 'navy',
};

/** Read-only viewer for a record a patient shared: image / PDF preview, generated prescription, lab values. */
@Component({
  selector: 'me-clinical-record-viewer',
  imports: [Modal, Icon, TPipe, ClinicalRxSheet],
  template: `
    <me-modal
      [(open)]="open"
      [title]="record()?.title ?? ''"
      [subtitle]="subtitle()"
      [icon]="record() ? icons[record()!.type] : 'file'"
      [tone]="$any(record() ? tones[record()!.type] : 'teal')"
      size="xl"
    >
      @if (record(); as r) {
        <div class="meta-row">
          <span class="badge">{{ 'drc.recType.' + r.type | t }}</span>
          @if (r.doctorName) {
            <span class="meta"><me-icon name="stethoscope" [size]="15" />{{ r.doctorName }}</span>
          }
          @if (r.facility) {
            <span class="meta"><me-icon name="hospital" [size]="15" />{{ r.facility }}</span>
          }
          @for (tag of r.tags; track tag) {
            <span class="chip sm">{{ tag }}</span>
          }
        </div>

        @if (rxDoc(); as doc) {
          <me-clinical-rx-sheet [rx]="doc" />
        } @else if (imageUrl()) {
          <figure class="preview">
            <img [src]="imageUrl()" [alt]="r.title" />
          </figure>
        } @else if (pdfUrl()) {
          <iframe class="pdf" [src]="pdfUrl()" [title]="r.title"></iframe>
        } @else if (r.file) {
          <div class="file-card">
            <span class="icon-tile" [class]="tones[r.type]"><me-icon [name]="icons[r.type]" /></span>
            <div>
              <p class="strong">{{ r.file.name }}</p>
              <p class="small muted">{{ size(r.file.size) }} · {{ r.file.mime }}</p>
              <p class="small muted">{{ 'drc.rec.noPreview' | t }}</p>
            </div>
          </div>
        } @else if (r.source === 'generated') {
          <p class="alert neutral"><me-icon name="info" [size]="18" />{{ 'drc.rec.rxMissing' | t }}</p>
        }

        @if (r.values?.length) {
          <h3 class="sub">{{ 'drc.rec.values' | t }}</h3>
          <div class="table-wrap">
            <table class="table">
              <thead>
                <tr>
                  <th scope="col">{{ 'drc.rec.test' | t }}</th>
                  <th scope="col">{{ 'drc.rec.result' | t }}</th>
                  <th scope="col">{{ 'drc.rec.range' | t }}</th>
                </tr>
              </thead>
              <tbody>
                @for (v of r.values; track v.label) {
                  <tr>
                    <td>{{ v.label }}</td>
                    <td class="tabular">
                      <span [class.flag-high]="v.flag === 'high'" [class.flag-low]="v.flag === 'low'">{{ v.value }} {{ v.unit }}</span>
                      @if (v.flag && v.flag !== 'normal') {
                        <span class="badge" [class.danger]="v.flag === 'high'" [class.warning]="v.flag === 'low'">{{ 'drc.rec.flag.' + v.flag | t }}</span>
                      }
                    </td>
                    <td class="muted tabular">{{ v.range }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        @if (r.notes && !rxDoc()) {
          <h3 class="sub">{{ 'drc.rec.notes' | t }}</h3>
          <p>{{ r.notes }}</p>
        }
        <p class="tiny muted storage"><me-icon name="info" [size]="14" />{{ 'drc.rec.demoStorage' | t }}</p>
      }
      <div modal-footer class="foot-row">
        <button type="button" class="btn btn-ghost" (click)="open.set(false)">{{ 'common.close' | t }}</button>
        @if (rxDoc()) {
          <button type="button" class="btn btn-primary" (click)="print()"><me-icon name="printer" [size]="18" />{{ 'common.print' | t }}</button>
        } @else if (record()?.file?.dataUrl) {
          <a class="btn btn-primary" [href]="record()!.file!.dataUrl" [attr.download]="record()!.file!.name">
            <me-icon name="download" [size]="18" />{{ 'common.download' | t }}
          </a>
        }
      </div>
    </me-modal>
  `,
  styles: `
    .meta-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 0.9rem;
      margin-bottom: 1rem;
    }
    .chip.sm {
      min-height: 1.6rem;
      padding: 0.1rem 0.6rem;
      font-size: 0.78rem;
    }
    .preview {
      margin: 0;
      border-radius: var(--radius);
      overflow: hidden;
      border: 1px solid var(--border);
      background: var(--surface-2);
      display: grid;
      place-items: center;
    }
    .preview img {
      max-width: 100%;
      max-height: 70vh;
      object-fit: contain;
    }
    .pdf {
      width: 100%;
      height: 70vh;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface-2);
    }
    .file-card {
      display: flex;
      gap: 0.9rem;
      align-items: flex-start;
      padding: 1rem;
      border: 1px dashed var(--border-strong);
      border-radius: var(--radius);
      background: var(--surface-2);
    }
    .file-card p {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .sub {
      font-size: 0.95rem;
      margin: 1.25rem 0 0.6rem;
    }
    .flag-high {
      color: var(--danger);
      font-weight: 700;
    }
    .flag-low {
      color: var(--warning);
      font-weight: 700;
    }
    td .badge {
      margin-left: 0.4rem;
    }
    .storage {
      display: flex;
      gap: 0.35rem;
      align-items: center;
      margin: 1.25rem 0 0;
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
export class ClinicalRecordViewer {
  private readonly sanitizer = inject(DomSanitizer);
  private readonly appts = inject(AppointmentService);
  private readonly data = inject(ClinicalData);
  private readonly i18n = inject(I18nService);

  readonly open = model(false);
  readonly record = input<MedicalRecord | null>(null);

  protected readonly icons = RECORD_ICONS;
  protected readonly tones = RECORD_TONES;
  private readonly sheet = viewChild(ClinicalRxSheet);

  protected readonly subtitle = computed(() => {
    const r = this.record();
    return r ? this.i18n.t('drc.rec.subtitle', { date: formatDate(r.date, 'medium', this.i18n.lang()) }) : '';
  });

  /** Generated prescription records render the actual prescription. */
  protected readonly rxDoc = computed(() => {
    const r = this.record();
    if (!r || r.type !== 'prescription' || !r.appointmentId) return null;
    const a = this.appts.byId(r.appointmentId);
    const rx = this.appts.prescription(a?.prescriptionId);
    return rx ? this.data.rxDoc(rx) : null;
  });

  protected readonly imageUrl = computed(() => {
    const f = this.record()?.file;
    return f?.dataUrl && f.mime.startsWith('image/') ? f.dataUrl : null;
  });

  protected readonly pdfUrl = computed<SafeResourceUrl | null>(() => {
    const f = this.record()?.file;
    // Only data URLs created from the patient's own upload reach here.
    return f?.dataUrl && f.mime === 'application/pdf' && f.dataUrl.startsWith('data:application/pdf')
      ? this.sanitizer.bypassSecurityTrustResourceUrl(f.dataUrl)
      : null;
  });

  protected size(bytes: number): string {
    return formatBytes(bytes);
  }

  protected print(): void {
    const el = this.sheet()?.sheet().nativeElement;
    const r = this.record();
    if (el && r) printSheet(el, r.title, this.i18n.lang());
  }
}

