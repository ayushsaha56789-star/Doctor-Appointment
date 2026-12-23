import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal, untracked } from '@angular/core';
import { DomSanitizer, SafeHtml, SafeResourceUrl } from '@angular/platform-browser';
import { BackendService } from '@core/api/backend.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { ToastService } from '@core/toast.service';
import type { ID, MedicalRecord } from '@models';
import { isApiError } from '@services/db.service';
import { MAX_PREVIEW_BYTES, RecordService } from '@services/record.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { RecordDocs, recordTypeMeta } from './records-docs';
import './patient-health.i18n';

function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(',');
  const head = dataUrl.slice(0, comma);
  const mime = /data:([^;,]+)/.exec(head)?.[1] ?? 'application/octet-stream';
  const bin = atob(dataUrl.slice(comma + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/** Full-screen-ish viewer for one record: image, PDF or a generated document, plus details. */
@Component({
  selector: 'me-records-viewer',
  imports: [TPipe, ...FORMAT_PIPES, Icon, Modal],
  template: `
    <me-modal
      [(open)]="open"
      [title]="record()?.title ?? ''"
      [subtitle]="subtitle()"
      [icon]="meta().icon"
      [tone]="meta().tone"
      size="xl"
      (closed)="closed.emit()"
    >
      @if (ctx(); as c) {
        <div class="viewer">
          <div class="preview" [class.paper]="kind() === 'doc'">
            @switch (kind()) {
              @case ('loading') {
                <p class="loading muted" role="status"><span class="spinner" aria-hidden="true"></span> {{ 'records.viewer.loadingFile' | t }}</p>
              }
              @case ('image') {
                <img [src]="c.record.file!.dataUrl" [alt]="'records.viewer.imgAlt' | t: { name: c.record.file!.name }" />
              }
              @case ('pdf') {
                @if (pdfUrl(); as url) {
                  <iframe [src]="url" [title]="'records.viewer.pdfLabel' | t: { name: c.record.file!.name }"></iframe>
                }
              }
              @default {
                <iframe
                  class="doc"
                  sandbox="allow-same-origin"
                  [srcdoc]="docHtml()"
                  [title]="'records.viewer.docLabel' | t: { title: c.record.title }"
                ></iframe>
              }
            }
          </div>

          <aside class="details" [attr.aria-label]="'records.viewer.details' | t">
            @if (c.record.source === 'generated') {
              <p class="badge info"><me-icon name="sparkles" [size]="14" /> {{ 'records.generated' | t }}</p>
            }
            @if (kind() === 'doc' && c.record.file && !c.record.file.dataUrl) {
              <p class="alert neutral small">
                <me-icon name="info" [size]="18" />
                <span>
                  @if (fileFailed()) {
                    {{ 'records.fileFailed' | t }}
                  } @else {
                    {{ !onServer() && c.record.file.size > previewMax ? ('records.viewer.tooBig' | t: { size: size(previewMax) }) : ('records.viewer.noPreview' | t) }}
                  }
                  {{ 'records.viewer.summaryHint' | t }}
                </span>
              </p>
            }
            <dl>
              <div>
                <dt>{{ 'records.viewer.category' | t }}</dt>
                <dd>{{ 'records.type.' + c.record.type | t }}</dd>
              </div>
              <div>
                <dt>{{ 'records.viewer.date' | t }}</dt>
                <dd>{{ c.record.date | dateLabel: 'long' }}</dd>
              </div>
              <div>
                <dt>{{ 'records.viewer.person' | t }}</dt>
                <dd>{{ c.personName }}</dd>
              </div>
              @if (c.doctor?.name ?? c.record.doctorName; as doc) {
                <div>
                  <dt>{{ 'records.viewer.doctor' | t }}</dt>
                  <dd>{{ doc }}</dd>
                </div>
              }
              @if (c.hospital?.name ?? c.record.facility; as fac) {
                <div>
                  <dt>{{ 'records.viewer.facility' | t }}</dt>
                  <dd>{{ fac }}</dd>
                </div>
              }
              @if (c.record.file; as f) {
                <div>
                  <dt>{{ 'records.viewer.file' | t }}</dt>
                  <dd class="file">
                    <span class="truncate">{{ f.name }}</span>
                    <span class="muted tiny">{{ size(f.size) }} · {{ f.dataUrl || f.stored ? ('records.preview' | t) : ('records.detailsOnly' | t) }}</span>
                  </dd>
                </div>
              }
              @if (c.record.tags.length) {
                <div>
                  <dt>{{ 'records.viewer.tags' | t }}</dt>
                  <dd class="tags">
                    @for (tag of c.record.tags; track tag) {
                      <span class="badge">{{ tag }}</span>
                    }
                  </dd>
                </div>
              }
              @if (c.record.notes && kind() !== 'doc') {
                <div>
                  <dt>{{ 'records.viewer.notes' | t }}</dt>
                  <dd>{{ c.record.notes }}</dd>
                </div>
              }
              <div>
                <dt>{{ 'records.viewer.sharedWith' | t }}</dt>
                <dd>
                  @if (c.sharedWith.length) {
                    <ul class="list-plain shared">
                      @for (d of c.sharedWith; track d.id) {
                        <li><me-icon name="user-check" [size]="14" /> {{ d.name }}</li>
                      }
                    </ul>
                  } @else {
                    <span class="muted"><me-icon name="lock" [size]="14" /> {{ 'records.private' | t }}</span>
                  }
                </dd>
              </div>
              <div>
                <dt>{{ 'records.viewer.added' | t }}</dt>
                <dd>{{ c.record.createdAt | dateLabel: 'medium' }}</dd>
              </div>
            </dl>
            @if (kind() === 'pdf' && pdfUrl(); as url) {
              <a class="btn btn-soft btn-sm" [href]="url" target="_blank" rel="noopener">
                <me-icon name="external-link" [size]="16" /> {{ 'records.viewer.openPdf' | t }}
              </a>
            }
            <p class="tiny muted demo"><me-icon name="triangle-alert" [size]="14" /> {{ (onServer() ? 'records.demoTitleApi' : 'records.demoTitle') | t }}</p>
          </aside>
        </div>
      }

      <div modal-footer class="foot">
        @if (stored()) {
          <button type="button" class="btn btn-danger-soft" (click)="remove.emit(record()!)">
            <me-icon name="trash" [size]="18" /> {{ 'common.delete' | t }}
          </button>
        }
        <span class="spacer"></span>
        @if (stored()) {
          <button type="button" class="btn btn-ghost" (click)="share.emit(record()!)">
            <me-icon name="share" [size]="18" /> {{ 'common.share' | t }}
          </button>
        }
        @if (record()?.source === 'uploaded') {
          <button type="button" class="btn btn-ghost" (click)="edit.emit(record()!)">
            <me-icon name="pencil" [size]="18" /> {{ 'common.edit' | t }}
          </button>
        }
        <button type="button" class="btn btn-secondary" (click)="print()">
          <me-icon name="printer" [size]="18" /> {{ 'common.print' | t }}
        </button>
        <button type="button" class="btn btn-primary" (click)="download()" data-autofocus>
          <me-icon name="download" [size]="18" /> {{ 'common.download' | t }}
        </button>
      </div>
    </me-modal>
  `,
  styles: `
    .viewer {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 17rem;
      gap: 1.25rem;
      min-height: 0;
    }
    .preview {
      display: grid;
      place-items: center;
      min-height: 22rem;
      border-radius: var(--radius-lg);
      background: var(--surface-2);
      border: 1px solid var(--border);
      overflow: hidden;
    }
    .preview.paper {
      background: #fff;
    }
    .loading {
      display: inline-flex;
      align-items: center;
      gap: 0.6rem;
    }
    .preview img {
      max-width: 100%;
      max-height: 68vh;
      object-fit: contain;
    }
    .preview iframe {
      width: 100%;
      height: min(68vh, 44rem);
      border: 0;
      display: block;
      background: #fff;
    }
    .details {
      display: grid;
      align-content: start;
      gap: 0.85rem;
      font-size: 0.92rem;
    }
    .details > .badge {
      justify-self: start;
      margin: 0;
    }
    .details .alert {
      margin: 0;
      padding: 0.6rem 0.75rem;
    }
    dl {
      display: grid;
      gap: 0.7rem;
      margin: 0;
    }
    dt {
      font-size: 0.75rem;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--text-muted);
    }
    dd {
      margin: 0.15rem 0 0;
      overflow-wrap: anywhere;
    }
    dd.file {
      display: grid;
    }
    dd.tags {
      display: flex;
      flex-wrap: wrap;
      gap: 0.3rem;
    }
    .shared li,
    dd .muted {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
    }
    .shared {
      display: grid;
      gap: 0.2rem;
    }
    .demo {
      display: flex;
      gap: 0.35rem;
      align-items: center;
      color: var(--warning);
    }
    .foot {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem;
      width: 100%;
      align-items: center;
    }
    .spacer {
      flex: 1;
    }
    @media (max-width: 899.98px) {
      .viewer {
        grid-template-columns: 1fr;
      }
      .preview {
        min-height: 16rem;
      }
      .preview iframe {
        height: 60vh;
      }
    }
    @media (max-width: 639.98px) {
      .foot .spacer {
        display: none;
      }
      .foot .btn {
        flex: 1 1 calc(50% - 0.6rem);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecordsViewer {
  private readonly docs = inject(RecordDocs);
  private readonly records = inject(RecordService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly sanitizer = inject(DomSanitizer);

  readonly record = input<MedicalRecord | null>(null);
  readonly open = model(false);
  readonly closed = output<void>();
  readonly edit = output<MedicalRecord>();
  readonly share = output<MedicalRecord>();
  readonly remove = output<MedicalRecord>();

  protected readonly previewMax = MAX_PREVIEW_BYTES;
  protected readonly onServer = inject(BackendService).isApi;
  /** With the server: the record whose file could not be downloaded (it shows the summary instead). */
  private readonly failedId = signal<ID | null>(null);
  protected readonly fileFailed = computed(() => !!this.failedId() && this.failedId() === this.record()?.id);
  protected readonly ctx = computed(() => {
    const r = this.record();
    return r ? this.docs.context(r) : null;
  });
  protected readonly meta = computed(() => recordTypeMeta(this.record()?.type ?? 'other'));
  /** Synthetic records (a prescription with no stored record) cannot be shared or deleted. */
  protected readonly stored = computed(() => {
    const r = this.record();
    return !!r && !r.id.startsWith('rx-');
  });
  protected readonly kind = computed<'loading' | 'image' | 'pdf' | 'doc'>(() => {
    const f = this.record()?.file;
    if (f?.stored && !f.dataUrl && !this.fileFailed()) return 'loading';
    if (!f?.dataUrl) return 'doc';
    if (f.mime.startsWith('image/')) return 'image';
    if (f.mime === 'application/pdf') return 'pdf';
    return 'doc';
  });
  protected readonly subtitle = computed(() => {
    const c = this.ctx();
    if (!c) return '';
    return [this.i18n.t(`records.type.${c.record.type}`), c.personName].filter(Boolean).join(' · ');
  });
  protected readonly docHtml = computed<SafeHtml>(() => {
    const c = this.ctx();
    return this.sanitizer.bypassSecurityTrustHtml(c && this.kind() === 'doc' ? this.docs.document(c) : '');
  });
  protected readonly pdfUrl = signal<SafeResourceUrl | null>(null);

  constructor() {
    // With the server: the file is downloaded when the record is opened.
    effect(() => {
      const r = this.record();
      if (!this.open() || !r?.file?.stored || r.file.dataUrl) return;
      untracked(() => {
        this.failedId.set(null);
        this.records.loadFile(r.id).catch((err) => {
          console.warn('[MediEase] Could not download the record file', err);
          this.failedId.set(r.id);
        });
      });
    });
    effect((onCleanup) => {
      const f = this.record()?.file;
      if (this.kind() !== 'pdf' || !f?.dataUrl || !this.open()) {
        this.pdfUrl.set(null);
        return;
      }
      let url = '';
      try {
        url = URL.createObjectURL(dataUrlToBlob(f.dataUrl));
        this.pdfUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(url));
      } catch {
        this.pdfUrl.set(null);
      }
      onCleanup(() => {
        if (url) URL.revokeObjectURL(url);
      });
    });
  }

  protected size(bytes: number): string {
    return this.docs.size(bytes);
  }

  protected async download(): Promise<void> {
    const r = await this.withFile();
    if (!r) return;
    this.docs.download(this.docs.context(r));
    this.toast.success(this.i18n.t('records.toast.downloaded'), r.file?.dataUrl ? r.file.name : undefined);
  }

  protected async print(): Promise<void> {
    const r = await this.withFile();
    if (r) this.docs.print(this.docs.context(r));
  }

  /** The record with its file, downloaded from the server first when it keeps one; null if that failed. */
  private async withFile(): Promise<MedicalRecord | null> {
    const r = this.record();
    if (!r) return null;
    try {
      return (await this.records.loadFile(r.id)) ?? r;
    } catch (err) {
      this.toast.error(this.i18n.t('records.fileFailed'), isApiError(err) ? this.i18n.l(err.text) : undefined);
      return null;
    }
  }
}
