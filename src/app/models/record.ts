import { ID, ISODate, ISODateTime } from './common';

export type RecordType =
  | 'prescription'
  | 'lab-report'
  | 'imaging'
  | 'discharge-summary'
  | 'vaccination'
  | 'insurance'
  | 'other';

export interface RecordFile {
  name: string;
  /** Bytes. */
  size: number;
  mime: string;
  /** Small uploads are kept as a data URL so they can be previewed offline. With the server: the downloaded file, kept in memory. */
  dataUrl?: string;
  /** With the server: whether it holds the file itself (sample records list a file but hold none). */
  stored?: boolean;
}

export interface LabValue {
  label: string;
  value: string;
  unit?: string;
  /** Reference range as printed on the report, e.g. "70–100". */
  range?: string;
  flag?: 'low' | 'normal' | 'high';
}

export interface MedicalRecord {
  id: ID;
  patientId: ID;
  memberId?: ID;
  title: string;
  type: RecordType;
  date: ISODate;
  doctorName?: string;
  facility?: string;
  tags: string[];
  notes?: string;
  file?: RecordFile;
  /** Structured values for lab reports (shown as a table). */
  values?: LabValue[];
  /** Doctors this record has been shared with. */
  sharedWithDoctorIds: ID[];
  source: 'uploaded' | 'generated';
  appointmentId?: ID;
  createdAt: ISODateTime;
}
