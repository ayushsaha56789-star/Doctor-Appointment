import { Injectable, computed, inject } from '@angular/core';
import type { ID, MedicalRecord, RecordFile } from '@models';
import { uid } from '@shared/utils/ids';
import { AuthService } from './auth.service';
import { ApiError, DbService, latency } from './db.service';

/** Files above this size keep their name and size only (localStorage is small). */
export const MAX_PREVIEW_BYTES = 1.5 * 1024 * 1024;
/** Uploads above this size are refused. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

export type RecordInput = Omit<MedicalRecord, 'id' | 'patientId' | 'createdAt' | 'source' | 'sharedWithDoctorIds'> & { sharedWithDoctorIds?: ID[] };

/**
 * Medical records. Prototype only: files are kept in this browser's
 * localStorage, which is not secure storage for real medical data.
 */
@Injectable({ providedIn: 'root' })
export class RecordService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);

  readonly all = this.db.select('records');
  readonly mine = computed(() => {
    const id = this.auth.patient()?.id;
    return id ? this.all().filter((r) => r.patientId === id).sort((a, b) => b.date.localeCompare(a.date)) : [];
  });
  /** Records patients have shared with the signed-in doctor. */
  readonly sharedWithMe = computed(() => {
    const id = this.auth.doctor()?.id;
    return id ? this.all().filter((r) => r.sharedWithDoctorIds.includes(id)) : [];
  });

  byId(id: ID | null | undefined): MedicalRecord | undefined {
    return id ? this.all().find((r) => r.id === id) : undefined;
  }

  forPatient(patientId: ID, memberId?: ID | null): MedicalRecord[] {
    return this.all().filter((r) => r.patientId === patientId && (memberId === undefined || (r.memberId ?? null) === (memberId ?? null)));
  }

  sharedWith(doctorId: ID, patientId: ID): MedicalRecord[] {
    return this.all().filter((r) => r.patientId === patientId && r.sharedWithDoctorIds.includes(doctorId));
  }

  /** Reads a picked file; small files get a data URL for offline preview. */
  async readFile(file: File): Promise<RecordFile> {
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new ApiError('too-large', { en: 'Files must be 10 MB or smaller.', hi: 'फ़ाइल 10 MB या उससे छोटी होनी चाहिए।' });
    }
    if (!ACCEPTED_TYPES.includes(file.type)) {
      throw new ApiError('bad-type', { en: 'Upload a PDF, PNG, JPG or WebP file.', hi: 'PDF, PNG, JPG या WebP फ़ाइल अपलोड करें।' });
    }
    const base: RecordFile = { name: file.name, size: file.size, mime: file.type };
    if (file.size > MAX_PREVIEW_BYTES) return base;
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
    return { ...base, dataUrl };
  }

  async add(input: RecordInput): Promise<MedicalRecord> {
    await latency(400, 900);
    const me = this.auth.patient();
    if (!me) throw new ApiError('signed-out', { en: 'Please log in again.', hi: 'कृपया फिर से लॉग इन करें।' });
    const record: MedicalRecord = {
      ...input,
      id: uid('rec'),
      patientId: me.id,
      sharedWithDoctorIds: input.sharedWithDoctorIds ?? [],
      source: 'uploaded',
      createdAt: new Date().toISOString(),
    };
    // The file is stored inline, so this write is the one most likely to exceed the
    // browser's quota. Save now and undo the insert if the browser refused it.
    this.db.insert('records', record);
    if (!this.db.flush()) {
      this.db.remove('records', record.id);
      throw new ApiError('storage-full', { en: 'Browser storage is full. Remove some files and try again.', hi: 'ब्राउज़र स्टोरेज भर गया है। कुछ फ़ाइलें हटाकर फिर कोशिश करें।' });
    }
    this.db.log({ actor: this.auth.actor(), action: 'record.uploaded', target: record.title });
    return record;
  }

  async update(id: ID, changes: Partial<RecordInput>): Promise<void> {
    await latency();
    this.db.patch('records', id, changes);
  }

  async remove(id: ID): Promise<void> {
    await latency();
    const r = this.byId(id);
    this.db.remove('records', id);
    if (r) this.db.log({ actor: this.auth.actor(), action: 'record.deleted', target: r.title });
  }

  /** Sets exactly which doctors can see a record. */
  async share(id: ID, doctorIds: ID[]): Promise<void> {
    await latency();
    this.db.patch('records', id, { sharedWithDoctorIds: [...new Set(doctorIds)] });
  }
}
