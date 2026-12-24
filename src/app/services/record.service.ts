import { Injectable, computed, effect, inject, untracked } from '@angular/core';
import { ApiClient } from '@core/api/api-client';
import { BackendService } from '@core/api/backend.service';
import { ServerStatus } from '@core/api/server-status';
import type { ID, MedicalRecord, RecordFile } from '@models';
import { uid } from '@shared/utils/ids';
import { AuthService } from './auth.service';
import { ApiError, DbService, isApiError, latency } from './db.service';

/** Files above this size keep their name and size only (localStorage is small). */
export const MAX_PREVIEW_BYTES = 1.5 * 1024 * 1024;
/** Uploads above this size are refused. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'];

export type RecordInput = Omit<MedicalRecord, 'id' | 'patientId' | 'createdAt' | 'source' | 'sharedWithDoctorIds'> & { sharedWithDoctorIds?: ID[] };

/** A record as the server returns it to its patient: with the version to send back when saving. */
type RecordView = MedicalRecord & { version: number };
/** A record as the server returns it to a doctor it was shared with: it names the person, not who else can see it. */
type DoctorRecordView = Omit<MedicalRecord, 'sharedWithDoctorIds'> & { patientName: string; memberName?: string };

const SIGNED_OUT = { en: 'Please log in again.', hi: 'कृपया फिर से लॉग इन करें।' };
const NOT_FOUND = { en: 'That record was not found.', hi: 'यह रिकॉर्ड नहीं मिला।' };

/**
 * Medical records. Without the server, files are kept in this browser's
 * localStorage; with it (?api=1), on the server, and downloaded when opened.
 * Neither is secure storage for real medical data.
 */
@Injectable({ providedIn: 'root' })
export class RecordService {
  private readonly db = inject(DbService);
  private readonly auth = inject(AuthService);
  private readonly backend = inject(BackendService);
  private readonly api = inject(ApiClient);
  private readonly server = inject(ServerStatus);

  /** The files picked with `readFile`, to upload them; only their details go into the records. */
  private readonly picked = new WeakMap<RecordFile, File>();
  /** With the server: reads in progress, so pages asking at the same time share one. */
  private mineLoad: Promise<void> | null = null;
  private readonly fileLoads = new Map<ID, Promise<MedicalRecord | undefined>>();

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

  private readonly patientId = computed(() => this.auth.patient()?.id);
  private readonly doctorId = computed(() => this.auth.doctor()?.id);

  constructor() {
    // With the server: the signed-in patient's records, or those shared with the signed-in doctor,
    // read once per sign-in (booking, visits and the doctor's clinical pages use them too), and again
    // when the server answers after it couldn't be reached.
    effect(() => {
      if (!this.backend.isApi()) return;
      this.server.back();
      const patientId = this.patientId();
      const doctorId = this.doctorId();
      untracked(() => {
        if (patientId) void this.loadMine().catch((err) => console.warn('[MediEase] Could not load the records', err));
        else if (doctorId) void this.loadSharedWithMe().catch((err) => console.warn('[MediEase] Could not load the shared records', err));
      });
    });
  }

  byId(id: ID | null | undefined): MedicalRecord | undefined {
    return id ? this.all().find((r) => r.id === id) : undefined;
  }

  forPatient(patientId: ID, memberId?: ID | null): MedicalRecord[] {
    return this.all().filter((r) => r.patientId === patientId && (memberId === undefined || (r.memberId ?? null) === (memberId ?? null)));
  }

  sharedWith(doctorId: ID, patientId: ID): MedicalRecord[] {
    return this.all().filter((r) => r.patientId === patientId && r.sharedWithDoctorIds.includes(doctorId));
  }

  /** With the server: reads the signed-in patient's records (family members' included) into the cache. */
  loadMine(): Promise<void> {
    return (this.mineLoad ??= this.fetchMine().finally(() => (this.mineLoad = null)));
  }

  /** With the server: reads the records patients shared with the signed-in doctor (one patient's, with `patientId`). */
  async loadSharedWithMe(patientId?: ID): Promise<void> {
    const doctorId = this.doctorId();
    if (!this.backend.isApi() || !doctorId) return;
    const views = await this.api.get<DoctorRecordView[]>('/api/doctor/records', { query: { patientId } });
    if (this.doctorId() !== doctorId) return;
    const replaced = (r: MedicalRecord) => r.sharedWithDoctorIds.includes(doctorId) && (!patientId || r.patientId === patientId);
    this.replace(
      views.map((v) => ({ ...v, sharedWithDoctorIds: [doctorId] })),
      replaced,
    );
  }

  /**
   * With the server: downloads a record's file, so it can be previewed, printed and saved.
   * It stays with the cached record (in memory only). Resolves to the record, or undefined if it is gone.
   */
  loadFile(id: ID): Promise<MedicalRecord | undefined> {
    const r = this.byId(id);
    if (!this.backend.isApi() || !r?.file?.stored || r.file.dataUrl) return Promise.resolve(r);
    let load = this.fileLoads.get(id);
    if (!load) {
      load = this.fetchFile(r).finally(() => this.fileLoads.delete(id));
      this.fileLoads.set(id, load);
    }
    return load;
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
    const read = file.size > MAX_PREVIEW_BYTES ? base : { ...base, dataUrl: await toDataUrl(file) };
    this.picked.set(read, file);
    return read;
  }

  /** Adds a record; its `file`, if any, comes from `readFile`. */
  async add(input: RecordInput): Promise<MedicalRecord> {
    if (this.backend.isApi()) {
      const { file, ...details } = input;
      const upload = file && this.picked.get(file);
      const body = recordFields(details);
      const view = upload
        ? await this.api.post<RecordView>('/api/patient/records', withFile(upload, body))
        : await this.api.post<RecordView>('/api/patient/records', body);
      return this.db.upsert('records', cached(view, undefined, file?.dataUrl));
    }
    await latency(400, 900);
    const me = this.auth.patient();
    if (!me) throw new ApiError('signed-out', SIGNED_OUT);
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

  /** Changes a record's details; `file` in `changes` replaces its file (from `readFile`) or, left empty, removes it. */
  async update(id: ID, changes: Partial<RecordInput>): Promise<void> {
    if (this.backend.isApi()) {
      const current = this.byId(id);
      if (!current) throw new ApiError('not-found', NOT_FOUND);
      const path = `/api/patient/records/${encodeURIComponent(id)}`;
      const { file, ...details } = changes;
      try {
        // Sharing is left as it is unless the changes set it.
        const body = { ...recordFields({ ...current, ...details, sharedWithDoctorIds: details.sharedWithDoctorIds }), version: versionOf(current) };
        this.db.upsert('records', cached(await this.api.put<RecordView>(path, body), current));
        if (!('file' in changes)) return;
        const upload = file && this.picked.get(file);
        if (upload) {
          this.db.upsert('records', cached(await this.api.put<RecordView>(`${path}/file`, withFile(upload)), undefined, file.dataUrl));
        } else if (!file && current.file) {
          this.db.upsert('records', cached(await this.api.delete<RecordView>(`${path}/file`), undefined));
        }
      } catch (err) {
        // Changed or removed in another tab: the next save is based on the records as they are now.
        if (isApiError(err) && (err.code === 'conflict' || err.code === 'not-found')) await this.loadMine().catch(() => undefined);
        throw err;
      }
      return;
    }
    await latency();
    this.db.patch('records', id, changes);
  }

  async remove(id: ID): Promise<void> {
    if (this.backend.isApi()) {
      try {
        await this.api.delete(`/api/patient/records/${encodeURIComponent(id)}`);
      } catch (err) {
        if (!isApiError(err) || err.code !== 'not-found') throw err;
      }
      this.db.remove('records', id);
      return;
    }
    await latency();
    const r = this.byId(id);
    this.db.remove('records', id);
    if (r) this.db.log({ actor: this.auth.actor(), action: 'record.deleted', target: r.title });
  }

  /** Sets exactly which doctors can see a record. */
  async share(id: ID, doctorIds: ID[]): Promise<void> {
    const ids = [...new Set(doctorIds)];
    if (this.backend.isApi()) {
      const view = await this.api.put<RecordView>(`/api/patient/records/${encodeURIComponent(id)}/shares`, { doctorIds: ids });
      this.db.upsert('records', cached(view, this.byId(id)));
      return;
    }
    await latency();
    this.db.patch('records', id, { sharedWithDoctorIds: ids });
  }

  private async fetchMine(): Promise<void> {
    const patientId = this.patientId();
    if (!this.backend.isApi() || !patientId) return;
    const views = await this.api.get<RecordView[]>('/api/patient/records');
    if (this.patientId() !== patientId) return;
    this.replace(views, (r) => r.patientId === patientId);
  }

  /** Puts records read from the server in place of the cached ones `replaced` picks; downloaded files stay. */
  private replace(views: MedicalRecord[], replaced: (r: MedicalRecord) => boolean): void {
    const ids = new Set(views.map((v) => v.id));
    this.db.update('records', (all) => {
      const before = new Map(all.map((r) => [r.id, r]));
      return [...views.map((v) => cached(v, before.get(v.id))), ...all.filter((r) => !ids.has(r.id) && !replaced(r))];
    });
  }

  private async fetchFile(r: MedicalRecord): Promise<MedicalRecord | undefined> {
    const file = r.file!;
    const own = r.patientId === this.patientId();
    const res = await this.api.raw('GET', `/api/${own ? 'patient' : 'doctor'}/records/${encodeURIComponent(r.id)}/file`);
    const blob = await res.blob();
    const dataUrl = await toDataUrl(blob.slice(0, blob.size, file.mime));
    const now = this.byId(r.id);
    // Replaced or removed while it downloaded.
    if (!now?.file || !sameFile(now.file, file)) return now;
    return this.db.patch('records', r.id, { file: { ...now.file, dataUrl } });
  }
}

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** A record from the server as the cache keeps it; `dataUrl` (or, for the same file, the one downloaded before) stays with its file. */
function cached(view: MedicalRecord, before: MedicalRecord | undefined, dataUrl?: string): MedicalRecord {
  const record: MedicalRecord = { ...view, tags: view.tags ?? [], sharedWithDoctorIds: view.sharedWithDoctorIds ?? [] };
  const kept = dataUrl ?? (before?.file && record.file && sameFile(before.file, record.file) ? before.file.dataUrl : undefined);
  if (record.file && kept) record.file = { ...record.file, dataUrl: kept };
  return record;
}

function sameFile(a: RecordFile, b: RecordFile): boolean {
  return a.name === b.name && a.size === b.size && a.mime === b.mime;
}

function versionOf(r: MedicalRecord): number | undefined {
  return (r as Partial<RecordView>).version;
}

/** The fields the server's record form takes (it replaces them all on edit). */
function recordFields(r: Omit<RecordInput, 'file'>) {
  return {
    title: r.title,
    type: r.type,
    date: r.date,
    memberId: r.memberId,
    doctorName: r.doctorName,
    facility: r.facility,
    tags: r.tags,
    notes: r.notes,
    values: r.values,
    sharedWithDoctorIds: r.sharedWithDoctorIds,
  };
}

/** A multipart upload: the file, and the record's details as a JSON part when adding one. */
function withFile(file: File, record?: object): FormData {
  const form = new FormData();
  if (record) form.append('record', new Blob([JSON.stringify(record)], { type: 'application/json' }));
  form.append('file', file, file.name);
  return form;
}
