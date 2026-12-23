import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormControl, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { showServerErrors } from '@core/api/form-errors';
import { ClockService } from '@core/clock.service';
import { ConfirmService } from '@core/confirm.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import type { Appointment, ConsultationNote, MedicalRecord, Prescription, Vitals } from '@models';
import { AppointmentService, NoteInput, PrescriptionInput } from '@services/appointment.service';
import { ClinicalService } from '@services/clinical.service';
import { isApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { RecordService } from '@services/record.service';
import { DateLabelPipe, Time12Pipe } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { EmptyState } from '@shared/ui/empty-state';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { Crumb, PageHeader } from '@shared/ui/page-header';
import { StatusBadge } from '@shared/ui/status-badge';
import { SuccessCheck } from '@shared/ui/success-check';
import { addDays } from '@shared/utils/dates';
import { ClinicalData, RxDoc } from './clinical-data';
import { ClinicalRecordViewer, RECORD_ICONS, RECORD_TONES } from './clinical-record-viewer';
import {
  ADVICE_KEYS,
  COMMON_MEDICINES,
  DOSAGE_HINTS,
  FREQUENCY_HINTS,
  MedRow,
  TIMINGS,
  followUpValidator,
  isBlankRow,
  lines,
  medRow,
  rowsToMedicines,
} from './clinical-rx-form';
import { ClinicalRxPreview } from './clinical-rx-sheet';
import './portal-clinical.i18n';

const NOTE_EDITABLE = new Set(['confirmed', 'completed']);

/** The server names fields like `vitals.bp` and `medicines[0].name`; the forms hold them at `bp` and `medicines.0.name`. */
function controlPaths(fields: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.keys(fields).map((f) => [f, f.replace(/^vitals\./, '').replace(/\[(\d+)\]/g, '.$1')]));
}

/** /doctor/consult/:appointmentId — notes, prescription builder, print preview and completion for one visit. */
@Component({
  selector: 'me-doctor-consult-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    TPipe,
    DateLabelPipe,
    Time12Pipe,
    Avatar,
    EmptyState,
    FieldError,
    Icon,
    PageHeader,
    StatusBadge,
    SuccessCheck,
    ClinicalRecordViewer,
    ClinicalRxPreview,
  ],
  template: `
    <div class="container">
      @if (appt(); as a) {
        <me-page-header [title]="'drc.consult.title' | t" [crumbs]="crumbs()" [eyebrow]="a.code">
          <p header-meta class="head-meta">
            <span class="meta"><me-icon name="calendar" [size]="15" />{{ a.date | dateLabel: 'full' }}</span>
            <span class="meta"><me-icon name="clock" [size]="15" />{{ a.time | time12 }} · {{ 'drc.mins' | t: { n: a.durationMin } }}</span>
            <span class="meta"><me-icon [name]="a.mode === 'video' ? 'video' : 'hospital'" [size]="15" />{{ 'mode.' + a.mode | t }}</span>
            <me-status-badge [status]="a.status" />
          </p>
          @if (a.mode === 'video' && a.status === 'confirmed') {
            @if (joinable()) {
              <a class="btn btn-primary" [routerLink]="['/consultation', a.id]"><me-icon name="video" [size]="18" />{{ 'drc.join' | t }}</a>
            } @else {
              <button type="button" class="btn btn-soft" disabled [attr.aria-describedby]="'join-hint'">
                <me-icon name="video" [size]="18" />{{ 'drc.join' | t }}
              </button>
            }
          }
        </me-page-header>

        @if (a.mode === 'video' && a.status === 'confirmed' && !joinable()) {
          <p class="small muted join-hint" id="join-hint">
            <me-icon name="info" [size]="15" />{{ 'drc.consult.joinHint' | t: { n: joinEarly } }} <span class="sim-tag">{{ 'drc.consult.simulated' | t }}</span>
          </p>
        }

        @switch (a.status) {
          @case ('pending') {
            <div class="alert warning banner" role="status" animate.enter="anim-fade-up">
              <me-icon name="inbox" [size]="20" />
              <div>
                <p class="strong">{{ 'drc.consult.pendingTitle' | t }}</p>
                <p class="small">{{ 'drc.consult.pendingMsg' | t }}</p>
              </div>
              <a class="btn btn-soft btn-sm" routerLink="/doctor/requests">{{ 'drc.detail.reviewRequest' | t }}</a>
            </div>
          }
          @case ('completed') {
            <div class="alert success banner" role="status" animate.enter="anim-fade-up">
              <me-icon name="circle-check" [size]="20" />
              <div>
                <p class="strong">{{ 'drc.consult.doneTitle' | t }}</p>
                <p class="small">{{ 'drc.consult.doneMsg' | t }}</p>
              </div>
            </div>
          }
          @case ('confirmed') {}
          @default {
            <div class="alert danger banner" role="status" animate.enter="anim-fade-up">
              <me-icon name="ban" [size]="20" />
              <div>
                <p class="strong">{{ 'drc.consult.closedTitle' | t: { status: ('status.' + a.status | t) } }}</p>
                <p class="small">{{ a.cancelReason || ('drc.consult.closedMsg' | t) }}</p>
              </div>
            </div>
          }
        }

        <div class="layout">
          <!-- Patient context -->
          <aside class="side stack">
            <section class="card patient" animate.enter="anim-fade-up" aria-labelledby="pt-name">
              <div class="pt-head">
                <me-avatar [name]="a.patientName" [size]="56" />
                <div class="pt-id">
                  <h2 class="h-name" id="pt-name">{{ a.patientName }}</h2>
                  <p class="small muted">
                    @if (who(); as w) {
                      {{ 'drc.yearsShort' | t: { n: w.age } }} · {{ 'gender.' + w.gender | t }}
                    }
                    @if (person()?.bloodGroup; as bg) {
                      · {{ bg }}
                    }
                  </p>
                  @if (person()?.memberId) {
                    <p class="tiny muted">
                      {{ 'drc.familyOf' | t: { relation: ('drc.relation.' + (person()?.relation ?? 'other') | t), name: person()?.ownerName } }}
                    </p>
                  }
                </div>
              </div>

              @if (person()?.allergies?.length) {
                <div class="alert danger allergy" role="note">
                  <me-icon name="triangle-alert" [size]="18" />
                  <span><span class="strong">{{ 'drc.detail.allergies' | t }}:</span> {{ person()!.allergies.join(', ') }}</span>
                </div>
              }

              <dl class="ctx">
                <div>
                  <dt>{{ 'drc.consult.reason' | t }}</dt>
                  <dd>{{ a.reason || ('drc.consult.noReason' | t) }}</dd>
                </div>
                @if (a.symptoms.length) {
                  <div>
                    <dt>{{ 'drc.symptoms' | t }}</dt>
                    <dd class="chips">
                      @for (s of a.symptoms; track s) {
                        <span class="chip sm">{{ s }}</span>
                      }
                    </dd>
                  </div>
                }
                @if (a.notes) {
                  <div>
                    <dt>{{ 'drc.consult.patientNotes' | t }}</dt>
                    <dd class="quote">{{ a.notes }}</dd>
                  </div>
                }
                @if (person()?.conditions?.length) {
                  <div>
                    <dt>{{ 'drc.detail.conditions' | t }}</dt>
                    <dd class="chips">
                      @for (c of person()!.conditions; track c) {
                        <span class="badge warning">{{ c }}</span>
                      }
                    </dd>
                  </div>
                }
                @if (person()?.medications?.length) {
                  <div>
                    <dt>{{ 'drc.detail.medications' | t }}</dt>
                    <dd>{{ person()!.medications.join(', ') }}</dd>
                  </div>
                }
              </dl>

              @if (previousVisit(); as pv) {
                <div class="prev">
                  <me-icon name="history" [size]="16" />
                  <span class="small">
                    {{ 'drc.consult.lastVisit' | t: { date: (pv.date | dateLabel: 'medium') } }}
                    @if (previousRx(); as prx) {
                      · <button type="button" class="link-btn" (click)="openSavedRx(prx)">{{ 'drc.viewRx' | t }}</button>
                    }
                  </span>
                </div>
              }
              <a class="btn btn-ghost btn-sm block-btn" [routerLink]="['/doctor/patients', a.patientId]" [queryParams]="a.memberId ? { member: a.memberId } : {}">
                <me-icon name="user" [size]="16" />{{ 'drc.consult.fullHistory' | t }}
              </a>
            </section>

            <section class="card" animate.enter="anim-fade-up" style="--i: 1" aria-labelledby="rec-title">
              <div class="card-head">
                <h2 class="card-title" id="rec-title">{{ 'drc.consult.records' | t }}</h2>
                <span class="badge">{{ attached().length + otherRecords().length }}</span>
              </div>
              @if (attached().length || otherRecords().length) {
                @if (attached().length) {
                  <p class="tiny muted group">{{ 'drc.consult.attached' | t }}</p>
                  <ul class="list-plain recs">
                    @for (r of attached(); track r.id) {
                      <li>
                        <button type="button" class="rec" (click)="openRecord(r)">
                          <span class="icon-tile sm" [class]="tones[r.type]"><me-icon [name]="icons[r.type]" [size]="18" /></span>
                          <span class="rec-body">
                            <span class="strong small truncate block">{{ r.title }}</span>
                            <span class="tiny muted">{{ 'drc.recType.' + r.type | t }} · {{ r.date | dateLabel: 'medium' }}</span>
                          </span>
                          <me-icon name="eye" [size]="16" class="rec-eye" />
                        </button>
                      </li>
                    }
                  </ul>
                }
                @if (otherRecords().length) {
                  <p class="tiny muted group">{{ 'drc.consult.otherShared' | t }}</p>
                  <ul class="list-plain recs">
                    @for (r of otherRecords(); track r.id) {
                      <li>
                        <button type="button" class="rec" (click)="openRecord(r)">
                          <span class="icon-tile sm" [class]="tones[r.type]"><me-icon [name]="icons[r.type]" [size]="18" /></span>
                          <span class="rec-body">
                            <span class="strong small truncate block">{{ r.title }}</span>
                            <span class="tiny muted">{{ 'drc.recType.' + r.type | t }} · {{ r.date | dateLabel: 'medium' }}</span>
                          </span>
                          <me-icon name="eye" [size]="16" class="rec-eye" />
                        </button>
                      </li>
                    }
                  </ul>
                }
              } @else {
                <p class="small muted">{{ 'drc.detail.noRecords' | t }}</p>
              }
            </section>
          </aside>

          <div class="main stack">
            <!-- Consultation notes -->
            <form class="card" [formGroup]="notesForm" (ngSubmit)="saveNotes()" animate.enter="anim-fade-up" style="--i: 1" aria-labelledby="notes-title" novalidate>
              <div class="card-head">
                <h2 class="card-title" id="notes-title"><me-icon name="notebook-pen" [size]="20" />{{ 'drc.notes.title' | t }}</h2>
                @if (notesDirty()) {
                  <span class="badge warning dot">{{ 'drc.consult.unsaved' | t }}</span>
                } @else if (a.consultationNoteId) {
                  <span class="badge success"><me-icon name="check" [size]="12" />{{ 'drc.consult.saved' | t }}</span>
                }
              </div>

              <div class="form-grid">
                <div class="field span-2">
                  <label class="field-label" for="cn-complaint">{{ 'drc.notes.complaint' | t }} <span class="req" aria-hidden="true">*</span></label>
                  <input id="cn-complaint" class="input" formControlName="chiefComplaint" maxlength="300" aria-describedby="cn-complaint-err" aria-required="true" />
                  <me-field-error id="cn-complaint-err" [control]="notesForm.controls.chiefComplaint" [force]="notesSubmitted()" />
                </div>

                <fieldset class="vitals span-2">
                  <legend class="field-label">{{ 'drc.consult.vitals' | t }} <span class="muted small">({{ 'common.optional' | t }})</span></legend>
                  <div class="vitals-grid">
                    <div class="field">
                      <label class="field-label sm" for="v-bp">{{ 'drc.vitals.bpL' | t }}</label>
                      <input id="v-bp" class="input" formControlName="bp" placeholder="120/80" inputmode="numeric" aria-describedby="v-bp-err" />
                      <me-field-error id="v-bp-err" [control]="notesForm.controls.bp" [force]="notesSubmitted()" [messages]="{ pattern: ('drc.consult.bpFormat' | t) }" />
                    </div>
                    <div class="field">
                      <label class="field-label sm" for="v-pulse">{{ 'drc.vitals.pulseL' | t }}</label>
                      <input id="v-pulse" class="input" type="number" formControlName="pulse" min="30" max="220" aria-describedby="v-pulse-err" />
                      <me-field-error id="v-pulse-err" [control]="notesForm.controls.pulse" [force]="notesSubmitted()" />
                    </div>
                    <div class="field">
                      <label class="field-label sm" for="v-temp">{{ 'drc.vitals.temp' | t }}</label>
                      <input id="v-temp" class="input" type="number" step="0.1" formControlName="tempF" min="90" max="110" aria-describedby="v-temp-err" />
                      <me-field-error id="v-temp-err" [control]="notesForm.controls.tempF" [force]="notesSubmitted()" />
                    </div>
                    <div class="field">
                      <label class="field-label sm" for="v-spo2">{{ 'drc.vitals.spo2' | t }}</label>
                      <input id="v-spo2" class="input" type="number" formControlName="spo2" min="50" max="100" aria-describedby="v-spo2-err" />
                      <me-field-error id="v-spo2-err" [control]="notesForm.controls.spo2" [force]="notesSubmitted()" />
                    </div>
                    <div class="field">
                      <label class="field-label sm" for="v-wt">{{ 'drc.vitals.weight' | t }}</label>
                      <input id="v-wt" class="input" type="number" step="0.1" formControlName="weightKg" min="1" max="300" aria-describedby="v-wt-err" />
                      <me-field-error id="v-wt-err" [control]="notesForm.controls.weightKg" [force]="notesSubmitted()" />
                    </div>
                  </div>
                </fieldset>

                <div class="field span-2">
                  <label class="field-label" for="cn-obs">{{ 'drc.notes.observations' | t }}</label>
                  <textarea id="cn-obs" class="textarea" rows="3" formControlName="observations" maxlength="1000" aria-describedby="cn-obs-err"></textarea>
                  <me-field-error id="cn-obs-err" [control]="notesForm.controls.observations" [force]="notesSubmitted()" />
                </div>
                <div class="field span-2">
                  <label class="field-label" for="cn-plan">{{ 'drc.notes.plan' | t }} <span class="req" aria-hidden="true">*</span></label>
                  <textarea id="cn-plan" class="textarea" rows="3" formControlName="plan" maxlength="1000" aria-describedby="cn-plan-err" aria-required="true"></textarea>
                  <me-field-error id="cn-plan-err" [control]="notesForm.controls.plan" [force]="notesSubmitted()" />
                </div>
                <div class="field span-2">
                  <label class="field-label" for="cn-private"><me-icon name="lock" [size]="14" />{{ 'drc.notes.private' | t }}</label>
                  <textarea id="cn-private" class="textarea" rows="2" formControlName="privateNote" maxlength="500" aria-describedby="cn-private-hint cn-private-err"></textarea>
                  <p class="field-hint" id="cn-private-hint">{{ 'drc.consult.privateHint' | t }}</p>
                  <me-field-error id="cn-private-err" [control]="notesForm.controls.privateNote" [force]="notesSubmitted()" />
                </div>
              </div>

              <div class="form-foot">
                <button type="submit" class="btn btn-primary" [disabled]="!editable() || busy() !== null" [attr.aria-busy]="busy() === 'notes'">
                  @if (busy() === 'notes') {
                    <me-icon name="loader" [size]="18" class="spin" />{{ 'drc.consult.saving' | t }}
                  } @else {
                    <me-icon name="check" [size]="18" />{{ 'drc.consult.saveNotes' | t }}
                  }
                </button>
              </div>
            </form>

            <!-- Prescription builder -->
            <form class="card" [formGroup]="rxForm" (ngSubmit)="savePrescription()" animate.enter="anim-fade-up" style="--i: 2" aria-labelledby="rx-title" novalidate>
              <div class="card-head">
                <h2 class="card-title" id="rx-title"><me-icon name="pill" [size]="20" />{{ 'drc.consult.rxTitle' | t }}</h2>
                @if (rxDirty()) {
                  <span class="badge warning dot">{{ 'drc.consult.unsaved' | t }}</span>
                } @else if (savedRx(); as srx) {
                  <span class="badge success"><me-icon name="check" [size]="12" />{{ 'drc.consult.rxInRecords' | t: { date: (srx.date | dateLabel: 'medium') } }}</span>
                }
              </div>

              <div class="field">
                <label class="field-label" for="rx-dx">{{ 'drc.rx.diagnosis' | t }} <span class="req" aria-hidden="true">*</span></label>
                <input id="rx-dx" class="input" formControlName="diagnosis" maxlength="300" aria-describedby="rx-dx-err" aria-required="true" />
                <me-field-error id="rx-dx-err" [control]="rxForm.controls.diagnosis" [force]="rxSubmitted()" />
              </div>

              <div class="meds-head">
                <h3 class="mini" id="meds-title">{{ 'drc.consult.medicines' | t }}</h3>
                <span class="tiny muted">{{ 'drc.consult.suggestHint' | t }}</span>
              </div>

              <ol class="list-plain meds" formArrayName="medicines" aria-labelledby="meds-title">
                @for (row of medicines.controls; track row; let i = $index; let first = $first; let last = $last) {
                  <li class="med" [formGroupName]="i" animate.enter="anim-fade-up">
                    <div class="med-top">
                      <span class="med-no" aria-hidden="true">{{ i + 1 }}</span>
                      <span class="sr-only">{{ 'drc.consult.rowN' | t: { n: i + 1 } }}</span>
                      <div class="med-tools">
                        <button type="button" class="btn btn-ghost btn-icon btn-sm" [disabled]="first || !editable()" (click)="move(i, -1)" [attr.aria-label]="'drc.consult.moveUp' | t: { n: i + 1 }">
                          <me-icon name="arrow-up" [size]="16" />
                        </button>
                        <button type="button" class="btn btn-ghost btn-icon btn-sm" [disabled]="last || !editable()" (click)="move(i, 1)" [attr.aria-label]="'drc.consult.moveDown' | t: { n: i + 1 }">
                          <me-icon name="arrow-down" [size]="16" />
                        </button>
                        <button type="button" class="btn btn-ghost btn-icon btn-sm danger-hover" [disabled]="!editable()" (click)="removeRow(i)" [attr.aria-label]="'drc.consult.removeRow' | t: { n: i + 1 }">
                          <me-icon name="trash" [size]="16" />
                        </button>
                      </div>
                    </div>
                    <div class="med-grid">
                      <div class="field f-name">
                        <label class="field-label sm" [for]="'m' + i + '-name'">{{ 'drc.rx.medicine' | t }}</label>
                        <input [id]="'m' + i + '-name'" class="input" formControlName="name" list="drc-med-list" autocomplete="off" maxlength="120" [attr.aria-describedby]="'m' + i + '-name-err'" />
                        <me-field-error [id]="'m' + i + '-name-err'" [control]="row.controls.name" [force]="rxSubmitted()" />
                      </div>
                      <div class="field">
                        <label class="field-label sm" [for]="'m' + i + '-dose'">{{ 'drc.rx.dosage' | t }}</label>
                        <input [id]="'m' + i + '-dose'" class="input" formControlName="dosage" list="drc-dose-list" autocomplete="off" maxlength="60" [attr.aria-describedby]="'m' + i + '-dose-err'" />
                        <me-field-error [id]="'m' + i + '-dose-err'" [control]="row.controls.dosage" [force]="rxSubmitted()" />
                      </div>
                      <div class="field">
                        <label class="field-label sm" [for]="'m' + i + '-freq'">{{ 'drc.rx.frequency' | t }}</label>
                        <input [id]="'m' + i + '-freq'" class="input" formControlName="frequency" list="drc-freq-list" placeholder="1-0-1" autocomplete="off" maxlength="40" [attr.aria-describedby]="'m' + i + '-freq-err'" />
                        <me-field-error [id]="'m' + i + '-freq-err'" [control]="row.controls.frequency" [force]="rxSubmitted()" />
                      </div>
                      <div class="field">
                        <label class="field-label sm" [for]="'m' + i + '-days'">{{ 'drc.consult.days' | t }}</label>
                        <input [id]="'m' + i + '-days'" class="input" type="number" formControlName="durationDays" min="1" max="365" inputmode="numeric" [attr.aria-describedby]="'m' + i + '-days-err'" />
                        <me-field-error [id]="'m' + i + '-days-err'" [control]="row.controls.durationDays" [force]="rxSubmitted()" />
                      </div>
                      <div class="field">
                        <label class="field-label sm" [for]="'m' + i + '-timing'">{{ 'drc.rx.timing' | t }}</label>
                        <select [id]="'m' + i + '-timing'" class="select" formControlName="timing">
                          @for (tm of timings; track tm) {
                            <option [value]="tm">{{ 'drc.timing.' + tm | t }}</option>
                          }
                        </select>
                      </div>
                      <div class="field f-instr">
                        <label class="field-label sm" [for]="'m' + i + '-instr'">{{ 'drc.consult.instructions' | t }}</label>
                        <input [id]="'m' + i + '-instr'" class="input" formControlName="instructions" maxlength="200" [placeholder]="'drc.consult.instructionsPh' | t" />
                      </div>
                    </div>
                  </li>
                } @empty {
                  <li class="small muted no-meds">{{ 'drc.rx.noMedicines' | t }}</li>
                }
              </ol>
              <button type="button" class="btn btn-soft btn-sm add-row" [disabled]="!editable() || medicines.length >= maxRows" (click)="addRow()">
                <me-icon name="plus" [size]="16" />{{ 'drc.consult.addMedicine' | t }}
              </button>

              <datalist id="drc-med-list">
                @for (m of commonMeds; track m) {
                  <option [value]="m"></option>
                }
              </datalist>
              <datalist id="drc-dose-list">
                @for (m of dosageHints; track m) {
                  <option [value]="m"></option>
                }
              </datalist>
              <datalist id="drc-freq-list">
                @for (m of frequencyHints; track m) {
                  <option [value]="m"></option>
                }
              </datalist>

              <div class="form-grid more">
                <div class="field span-2">
                  <label class="field-label" for="rx-advice">{{ 'drc.rx.advice' | t }}</label>
                  <textarea id="rx-advice" class="textarea" rows="3" formControlName="advice" maxlength="1500" aria-describedby="rx-advice-hint"></textarea>
                  <p class="field-hint" id="rx-advice-hint">{{ 'drc.consult.oneLine' | t }}</p>
                  <div class="chips quick" role="group" [attr.aria-label]="'drc.consult.quickAdvice' | t">
                    @for (k of adviceKeys; track k) {
                      <button type="button" class="chip" [disabled]="!editable()" (click)="addAdvice(k)"><me-icon name="plus" [size]="13" />{{ 'drc.adv.' + k | t }}</button>
                    }
                  </div>
                </div>
                <div class="field">
                  <label class="field-label" for="rx-tests">{{ 'drc.rx.tests' | t }}</label>
                  <textarea id="rx-tests" class="textarea" rows="2" formControlName="tests" maxlength="600" aria-describedby="rx-tests-hint"></textarea>
                  <p class="field-hint" id="rx-tests-hint">{{ 'drc.consult.oneLine' | t }}</p>
                </div>
                <div class="field">
                  <label class="field-label" for="rx-notes">{{ 'drc.rx.notes' | t }}</label>
                  <textarea id="rx-notes" class="textarea" rows="2" formControlName="notes" maxlength="500"></textarea>
                </div>
                <div class="field span-2">
                  <label class="field-label" for="rx-fu">{{ 'drc.consult.followUp' | t }}</label>
                  <div class="fu-row">
                    <input id="rx-fu" class="input fu-input" type="date" formControlName="followUpDate" [min]="minFollowUp()" [max]="maxFollowUp()" aria-describedby="rx-fu-hint rx-fu-err" />
                    <div class="chips" role="group" [attr.aria-label]="'drc.consult.quickFollowUp' | t">
                      @for (d of followUpPresets; track d) {
                        <button type="button" class="chip" [disabled]="!editable()" (click)="setFollowUp(d)">{{ 'drc.consult.inDays' | t: { n: d } }}</button>
                      }
                      @if (rxForm.controls.followUpDate.value) {
                        <button type="button" class="chip" [disabled]="!editable()" (click)="setFollowUp(0)"><me-icon name="x" [size]="13" />{{ 'common.clear' | t }}</button>
                      }
                    </div>
                  </div>
                  <p class="field-hint" id="rx-fu-hint">{{ 'drc.consult.followUpHint' | t }}</p>
                  <me-field-error id="rx-fu-err" [control]="rxForm.controls.followUpDate" [force]="rxSubmitted()" [messages]="fuMessages()" />
                </div>
              </div>

              @if (rxEmpty()) {
                <p class="alert danger" role="alert"><me-icon name="circle-alert" [size]="18" />{{ 'drc.consult.rxEmpty' | t }}</p>
              }

              <div class="form-foot">
                <button type="button" class="btn btn-ghost" (click)="openPreview()"><me-icon name="eye" [size]="18" />{{ 'drc.consult.preview' | t }}</button>
                <button type="submit" class="btn btn-primary" [disabled]="!editable() || busy() !== null" [attr.aria-busy]="busy() === 'rx'">
                  @if (busy() === 'rx') {
                    <me-icon name="loader" [size]="18" class="spin" />{{ 'drc.consult.saving' | t }}
                  } @else {
                    <me-icon name="check" [size]="18" />{{ 'drc.consult.saveRx' | t }}
                  }
                </button>
              </div>
            </form>

            <!-- Finish -->
            <section class="card finish" animate.enter="anim-fade-up" style="--i: 3" aria-labelledby="finish-title">
              @if (a.status === 'completed') {
                <div class="done">
                  <me-success-check [size]="56" tone="success" />
                  <div>
                    <h2 class="card-title" id="finish-title">{{ 'drc.consult.doneTitle' | t }}</h2>
                    <p class="small muted">{{ 'drc.consult.doneMsg' | t }}</p>
                  </div>
                  <div class="done-actions">
                    <a class="btn btn-soft btn-sm" routerLink="/doctor"><me-icon name="layout-dashboard" [size]="16" />{{ 'drc.consult.backToday' | t }}</a>
                    <a class="btn btn-ghost btn-sm" routerLink="/doctor/follow-ups"><me-icon name="calendar-plus" [size]="16" />{{ 'drc.fu.title' | t }}</a>
                  </div>
                </div>
              } @else {
                <div class="finish-row">
                  <div>
                    <h2 class="card-title" id="finish-title">{{ 'drc.consult.finishTitle' | t }}</h2>
                    <p class="small muted" id="finish-hint">{{ finishHint() | t }}</p>
                  </div>
                  <button type="button" class="btn btn-primary" [disabled]="!canComplete() || busy() !== null" (click)="markComplete()" aria-describedby="finish-hint" [attr.aria-busy]="busy() === 'complete'">
                    @if (busy() === 'complete') {
                      <me-icon name="loader" [size]="18" class="spin" />{{ 'drc.consult.saving' | t }}
                    } @else {
                      <me-icon name="circle-check" [size]="18" />{{ 'drc.consult.markComplete' | t }}
                    }
                  </button>
                </div>
              }
              <p class="tiny muted inapp"><me-icon name="info" [size]="14" />{{ 'drc.consult.inApp' | t }}</p>
            </section>
          </div>
        </div>

        <me-clinical-record-viewer [(open)]="viewerOpen" [record]="viewing()" />
        <me-clinical-rx-preview
          [(open)]="previewOpen"
          [rx]="previewDoc()"
          [title]="'drc.rx.previewTitle' | t"
          [subtitle]="a.patientName"
          [draft]="previewDraft()"
        />
      } @else {
        <me-page-header [title]="'drc.consult.title' | t" [crumbs]="baseCrumbs()" />
        <me-empty-state icon="shield-alert" tone="amber" [title]="'drc.consult.notMineTitle' | t" [message]="'drc.consult.notMineMsg' | t">
          <a class="btn btn-primary" routerLink="/doctor/appointments"><me-icon name="arrow-left" [size]="18" />{{ 'drc.consult.backAppts' | t }}</a>
        </me-empty-state>
      }
    </div>
  `,
  styles: `
    .head-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem 1rem;
      margin: 0;
    }
    .join-hint {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem;
      margin: -0.5rem 0 1rem;
    }
    .banner {
      display: flex;
      align-items: center;
      gap: 0.8rem;
      flex-wrap: wrap;
      margin-bottom: 1.25rem;
    }
    .banner > div {
      flex: 1 1 14rem;
    }
    .banner p {
      margin: 0;
    }
    .layout {
      display: grid;
      gap: 1.25rem;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
    }
    @media (min-width: 1024px) {
      .layout {
        grid-template-columns: minmax(17rem, 21rem) minmax(0, 1fr);
      }
      .side {
        position: sticky;
        top: calc(var(--header-h, 4rem) + 1rem);
        max-height: calc(100dvh - var(--header-h, 4rem) - 2rem);
        overflow-y: auto;
        overscroll-behavior: contain;
        scrollbar-width: thin;
        /* room for focus rings and card shadows inside the scroll box */
        padding: 4px;
        margin: -4px;
      }
    }
    .stack {
      display: grid;
      gap: 1.25rem;
      min-width: 0;
    }
    .pt-head {
      display: flex;
      gap: 0.85rem;
      align-items: center;
      margin-bottom: 1rem;
    }
    .pt-id {
      min-width: 0;
    }
    .pt-id p {
      margin: 0.1rem 0 0;
    }
    .h-name {
      font-size: 1.15rem;
      margin: 0;
      overflow-wrap: anywhere;
    }
    .allergy {
      margin-bottom: 1rem;
      align-items: flex-start;
    }
    .ctx {
      display: grid;
      gap: 0.85rem;
      margin: 0 0 1rem;
    }
    .ctx dt {
      font-size: 0.75rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--text-muted);
      margin-bottom: 0.25rem;
    }
    .ctx dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    .chip.sm {
      min-height: 1.6rem;
      padding: 0.1rem 0.6rem;
      font-size: 0.8rem;
    }
    .quote {
      padding: 0.55rem 0.75rem;
      border-left: 3px solid var(--primary);
      background: var(--surface-2);
      border-radius: 0 var(--radius-sm, 8px) var(--radius-sm, 8px) 0;
      font-style: italic;
    }
    .prev {
      display: flex;
      gap: 0.45rem;
      align-items: flex-start;
      padding: 0.6rem 0.75rem;
      border-radius: var(--radius-sm, 8px);
      background: var(--surface-2);
      margin-bottom: 0.75rem;
    }
    .link-btn {
      background: none;
      border: 0;
      padding: 0;
      color: var(--primary);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    .block-btn {
      width: 100%;
      justify-content: center;
    }
    .group {
      margin: 0.25rem 0 0.4rem;
      font-weight: 600;
    }
    .recs {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.4rem;
      margin-bottom: 0.5rem;
    }
    .rec {
      display: flex;
      gap: 0.65rem;
      align-items: center;
      width: 100%;
      padding: 0.55rem 0.6rem;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm, 8px);
      background: var(--surface);
      color: inherit;
      text-align: left;
      cursor: pointer;
      transition:
        border-color 0.15s,
        transform 0.15s,
        box-shadow 0.15s;
    }
    .rec:hover {
      border-color: var(--primary);
      transform: translateY(-1px);
      box-shadow: var(--shadow-sm);
    }
    .rec-body {
      flex: 1;
      min-width: 0;
      display: grid;
    }
    .block {
      display: block;
    }
    .rec-eye {
      color: var(--text-muted);
      flex-shrink: 0;
    }
    .card-title {
      display: flex;
      align-items: center;
      gap: 0.5rem;
    }
    .req {
      color: var(--danger);
    }
    .vitals {
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 0.75rem 0.9rem 0.5rem;
      margin: 0;
      min-width: 0;
    }
    .vitals legend {
      padding: 0 0.35rem;
    }
    .vitals-grid {
      display: grid;
      gap: 0.25rem 0.75rem;
      grid-template-columns: repeat(auto-fit, minmax(7.5rem, 1fr));
    }
    .field-label.sm {
      font-size: 0.8rem;
    }
    .field-label me-icon {
      vertical-align: -2px;
      margin-right: 0.3rem;
    }
    .form-foot {
      display: flex;
      justify-content: flex-end;
      gap: 0.6rem;
      flex-wrap: wrap;
      margin-top: 1rem;
      padding-top: 1rem;
      border-top: 1px solid var(--border);
    }
    .meds-head {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      justify-content: space-between;
      gap: 0.25rem 1rem;
      margin: 1rem 0 0.6rem;
    }
    .mini {
      font-size: 0.95rem;
      margin: 0;
    }
    .meds {
      display: grid;
      gap: 0.75rem;
    }
    .med {
      container-type: inline-size;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 0.6rem 0.8rem 0.25rem;
      background: var(--surface-2);
      transition: border-color 0.15s;
    }
    .med:focus-within {
      border-color: var(--primary);
    }
    .med-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 0.25rem;
    }
    .med-no {
      display: inline-grid;
      place-items: center;
      width: 1.7rem;
      height: 1.7rem;
      border-radius: 50%;
      background: var(--primary);
      color: var(--on-primary, #fff);
      font-weight: 700;
      font-size: 0.85rem;
    }
    .med-tools {
      display: flex;
      gap: 0.15rem;
    }
    .danger-hover:hover:not(:disabled) {
      color: var(--danger);
    }
    .med-grid {
      display: grid;
      gap: 0 0.65rem;
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .f-name,
    .f-instr {
      grid-column: 1 / -1;
    }
    @container (min-width: 620px) {
      .med-grid {
        grid-template-columns: 2.2fr 1.2fr 1fr 0.8fr 1.3fr;
      }
      .f-name {
        grid-column: auto;
      }
    }
    .no-meds {
      padding: 0.75rem;
      border: 1px dashed var(--border-strong);
      border-radius: var(--radius);
      text-align: center;
    }
    .add-row {
      margin-top: 0.75rem;
    }
    .more {
      margin-top: 1.25rem;
    }
    .quick {
      margin-top: 0.5rem;
    }
    .quick .chip,
    .fu-row .chip {
      cursor: pointer;
      gap: 0.25rem;
    }
    .fu-row {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem 0.75rem;
      align-items: center;
    }
    .fu-input {
      max-width: 13rem;
    }
    .finish-row {
      display: flex;
      flex-wrap: wrap;
      gap: 1rem;
      align-items: center;
      justify-content: space-between;
    }
    .finish-row p,
    .done p {
      margin: 0.2rem 0 0;
    }
    .finish .card-title {
      margin: 0;
      font-size: 1.075rem;
    }
    .done {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 1rem;
    }
    .done > div:nth-child(2) {
      flex: 1 1 14rem;
    }
    .done-actions {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .inapp {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      margin: 0.9rem 0 0;
    }
    .spin {
      animation: drc-spin 0.9s linear infinite;
    }
    @keyframes drc-spin {
      to {
        transform: rotate(360deg);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .spin {
        animation: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorConsultPage {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly appts = inject(AppointmentService);
  private readonly doctors = inject(DoctorService);
  private readonly recordsSvc = inject(RecordService);
  private readonly clinical = inject(ClinicalService);
  private readonly backend = inject(BackendService);
  private readonly data = inject(ClinicalData);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly confirm = inject(ConfirmService);
  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  /** Route param. */
  readonly appointmentId = input('');

  protected readonly icons = RECORD_ICONS;
  protected readonly tones = RECORD_TONES;
  protected readonly commonMeds = COMMON_MEDICINES;
  protected readonly dosageHints = DOSAGE_HINTS;
  protected readonly frequencyHints = FREQUENCY_HINTS;
  protected readonly timings = TIMINGS;
  protected readonly adviceKeys = ADVICE_KEYS;
  protected readonly followUpPresets = [7, 14, 30];
  protected readonly joinEarly = POLICIES.videoJoinEarlyMinutes;
  protected readonly maxRows = 15;

  /** The appointment, only when it belongs to the signed-in doctor. */
  protected readonly appt = computed<Appointment | undefined>(() => {
    const a = this.appts.byId(this.appointmentId());
    const me = this.data.doctor()?.id;
    return a && me && a.doctorId === me ? a : undefined;
  });
  /** Changes only when a different appointment is opened, so saving one form never resets the other. */
  private readonly loadKey = computed(() => this.appt()?.id ?? null);

  protected readonly person = computed(() => {
    const a = this.appt();
    return a ? this.data.person(a.patientId, a.memberId) : undefined;
  });
  protected readonly who = computed(() => {
    const a = this.appt();
    return a ? this.data.basics(a.patientId, a.memberId) : undefined;
  });
  protected readonly editable = computed(() => NOTE_EDITABLE.has(this.appt()?.status ?? ''));
  protected readonly canComplete = computed(() => {
    const a = this.appt();
    return !!a && a.status === 'confirmed' && a.date <= this.clock.today();
  });
  protected readonly finishHint = computed(() => {
    const a = this.appt();
    if (!a) return '';
    if (a.status === 'confirmed') return a.date > this.clock.today() ? 'drc.consult.finishFuture' : 'drc.consult.finishHint';
    return 'drc.consult.finishClosed';
  });
  protected readonly joinable = computed(() => {
    const a = this.appt();
    return !!a && this.appts.canJoin(a);
  });

  protected readonly crumbs = computed<Crumb[]>(() => [...this.baseCrumbs(), { label: this.appt()?.patientName ?? '' }]);
  protected readonly baseCrumbs = computed<Crumb[]>(() => [
    { label: this.i18n.t('nav.dashboard'), link: '/doctor' },
    { label: this.i18n.t('drc.consult.crumbAppts'), link: '/doctor/appointments' },
  ]);

  protected readonly attached = computed<MedicalRecord[]>(() => {
    const a = this.appt();
    if (!a) return [];
    const shared = new Set(this.data.sharedRecords(a.patientId, a.memberId).map((r) => r.id));
    return a.sharedRecordIds.map((id) => this.recordsSvc.byId(id)).filter((r): r is MedicalRecord => !!r && shared.has(r.id));
  });
  protected readonly otherRecords = computed<MedicalRecord[]>(() => {
    const a = this.appt();
    if (!a) return [];
    const ids = new Set(a.sharedRecordIds);
    return this.data.sharedRecords(a.patientId, a.memberId).filter((r) => !ids.has(r.id) && r.appointmentId !== a.id); // this visit's own prescription is edited on this page
  });

  protected readonly previousVisit = computed(() => {
    const a = this.appt();
    const p = this.person();
    if (!a || !p) return undefined;
    return p.bookings.find((b) => b.id !== a.id && b.status === 'completed' && (b.date < a.date || (b.date === a.date && b.time < a.time)));
  });
  protected readonly previousRx = computed(() => this.appts.prescription(this.previousVisit()?.prescriptionId));
  protected readonly savedRx = computed(() => this.appts.prescription(this.appt()?.prescriptionId));

  protected readonly minFollowUp = computed(() => addDays(this.clock.today(), 1));
  protected readonly maxFollowUp = computed(() => addDays(this.clock.today(), 365));
  protected readonly fuMessages = computed(() => ({
    followUpPast: this.i18n.t('drc.consult.fuPast'),
    followUpFar: this.i18n.t('drc.consult.fuFar'),
  }));

  // ---- Forms --------------------------------------------------------------------

  protected readonly notesForm = this.fb.group({
    chiefComplaint: ['', [Validators.required, Validators.maxLength(300)]],
    observations: ['', [Validators.maxLength(1000)]],
    plan: ['', [Validators.required, Validators.maxLength(1000)]],
    privateNote: ['', [Validators.maxLength(500)]],
    bp: ['', [Validators.pattern(/^\d{2,3}\/\d{2,3}$/)]],
    pulse: new FormControl<number | null>(null, [Validators.min(30), Validators.max(220)]),
    tempF: new FormControl<number | null>(null, [Validators.min(90), Validators.max(110)]),
    spo2: new FormControl<number | null>(null, [Validators.min(50), Validators.max(100)]),
    weightKg: new FormControl<number | null>(null, [Validators.min(1), Validators.max(300)]),
  });

  protected readonly rxForm = this.fb.group({
    diagnosis: ['', [Validators.required, Validators.maxLength(300)]],
    medicines: new FormArray<MedRow>([]),
    advice: ['', [Validators.maxLength(1500)]],
    tests: ['', [Validators.maxLength(600)]],
    notes: ['', [Validators.maxLength(500)]],
    followUpDate: ['', [followUpValidator(() => this.clock.today())]],
  });

  protected get medicines(): FormArray<MedRow> {
    return this.rxForm.controls.medicines;
  }

  /** Bumped on every form event so signals depending on form state recompute. */
  private readonly rev = signal(0);
  protected readonly notesDirty = computed(() => (this.rev(), this.notesForm.dirty));
  protected readonly rxDirty = computed(() => (this.rev(), this.rxForm.dirty));

  protected readonly notesSubmitted = signal(false);
  protected readonly rxSubmitted = signal(false);
  protected readonly rxEmpty = signal(false);
  protected readonly busy = signal<'notes' | 'rx' | 'complete' | null>(null);

  protected readonly viewerOpen = signal(false);
  protected readonly viewing = signal<MedicalRecord | null>(null);
  protected readonly previewOpen = signal(false);
  protected readonly previewDoc = signal<RxDoc | null>(null);
  protected readonly previewDraft = signal(false);

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.notesForm.events.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => this.rev.update((n) => n + 1));
    this.rxForm.events.pipe(takeUntilDestroyed(destroyRef)).subscribe(() => this.rev.update((n) => n + 1));

    effect(() => {
      const id = this.loadKey();
      untracked(() => this.load(id));
    });
    effect(() => {
      const on = this.editable();
      untracked(() => this.applyEditable(on));
    });
  }

  // ---- Loading -----------------------------------------------------------------

  private load(id: string | null): void {
    this.notesSubmitted.set(false);
    this.rxSubmitted.set(false);
    this.rxEmpty.set(false);
    const a = id ? this.appts.byId(id) : undefined;
    if (!a) return;
    const note = this.appts.note(a.consultationNoteId);
    this.resetNotes(note, a);
    this.resetRx(this.appts.prescription(a.prescriptionId), a);
    this.applyEditable(this.editable());
    if (this.backend.isApi() && NOTE_EDITABLE.has(a.status)) void this.fetchSaved(a.id);
  }

  /** With the server: reads the visit's saved notes and prescription, and shows them unless the doctor has started typing. */
  private async fetchSaved(id: string): Promise<void> {
    try {
      await this.clinical.loadConsultation(id);
    } catch (err) {
      console.warn('[MediEase] Could not load the consultation', err);
      return;
    }
    const a = this.appts.byId(id);
    if (!a || this.loadKey() !== id) return;
    if (!this.notesForm.dirty) this.resetNotes(this.appts.note(a.consultationNoteId), a);
    if (!this.rxForm.dirty) this.resetRx(this.appts.prescription(a.prescriptionId), a);
    this.applyEditable(this.editable());
  }

  private resetNotes(note: ConsultationNote | undefined, a: Appointment): void {
    this.notesForm.reset({
      chiefComplaint: note?.chiefComplaint ?? a.reason ?? '',
      observations: note?.observations ?? '',
      plan: note?.plan ?? '',
      privateNote: note?.privateNote ?? '',
      bp: note?.vitals?.bp ?? '',
      pulse: note?.vitals?.pulse ?? null,
      tempF: note?.vitals?.tempF ?? null,
      spo2: note?.vitals?.spo2 ?? null,
      weightKg: note?.vitals?.weightKg ?? null,
    });
  }

  private resetRx(rx: Prescription | undefined, a: Appointment): void {
    const meds = rx?.medicines.length ? rx.medicines : [undefined];
    // Reuse the existing row controls (the rows are tracked by identity), only adding or removing the difference.
    while (this.medicines.length > meds.length) this.medicines.removeAt(this.medicines.length - 1, { emitEvent: false });
    while (this.medicines.length < meds.length) this.medicines.push(medRow(this.fb), { emitEvent: false });
    const fu = rx?.followUpDate ?? (a.followUpDate && a.followUpDate > this.clock.today() ? a.followUpDate : '');
    this.rxForm.reset({
      diagnosis: rx?.diagnosis ?? '',
      medicines: meds.map((m) => ({
        name: m?.name ?? '',
        dosage: m?.dosage ?? '',
        frequency: m?.frequency ?? '',
        durationDays: m?.durationDays ?? null,
        timing: m?.timing ?? 'after-food',
        instructions: m?.instructions ?? '',
      })),
      advice: (rx?.advice ?? []).join('\n'),
      tests: (rx?.tests ?? []).join('\n'),
      notes: rx?.notes ?? '',
      followUpDate: fu ?? '',
    });
  }

  private applyEditable(on: boolean): void {
    for (const f of [this.notesForm, this.rxForm]) {
      if (on && f.disabled) f.enable({ emitEvent: false });
      if (!on && f.enabled) f.disable({ emitEvent: false });
    }
    this.rev.update((n) => n + 1);
  }

  // ---- Prescription rows -----------------------------------------------------

  protected addRow(): void {
    if (this.medicines.length >= this.maxRows) return;
    this.medicines.push(medRow(this.fb));
    this.rxForm.markAsDirty();
    const i = this.medicines.length - 1;
    queueMicrotask(() => setTimeout(() => this.focus(`m${i}-name`)));
  }

  protected removeRow(i: number): void {
    this.medicines.removeAt(i);
    this.rxForm.markAsDirty();
    const next = Math.min(i, this.medicines.length - 1);
    setTimeout(() => (next >= 0 ? this.focus(`m${next}-name`) : this.focus('rx-dx')));
  }

  protected move(i: number, dir: -1 | 1): void {
    const j = i + dir;
    if (j < 0 || j >= this.medicines.length) return;
    const row = this.medicines.at(i);
    this.medicines.removeAt(i, { emitEvent: false });
    this.medicines.insert(j, row);
    this.rxForm.markAsDirty();
    const label = this.i18n.t(dir < 0 ? 'drc.consult.moveUp' : 'drc.consult.moveDown', { n: j + 1 });
    setTimeout(() => this.host.nativeElement.querySelector<HTMLButtonElement>(`[aria-label="${CSS.escape(label)}"]`)?.focus() ?? this.focus(`m${j}-name`));
  }

  protected addAdvice(key: string): void {
    const ctrl = this.rxForm.controls.advice;
    const text = this.i18n.t('drc.adv.' + key);
    const current = lines(ctrl.value);
    if (current.includes(text)) return;
    ctrl.setValue([...current, text].join('\n'));
    ctrl.markAsDirty();
    this.rxEmpty.set(false);
  }

  protected setFollowUp(days: number): void {
    const ctrl = this.rxForm.controls.followUpDate;
    ctrl.setValue(days ? addDays(this.clock.today(), days) : '');
    ctrl.markAsDirty();
    ctrl.markAsTouched();
  }

  // ---- Records & preview -------------------------------------------------------

  protected openRecord(r: MedicalRecord): void {
    this.viewing.set(r);
    this.viewerOpen.set(true);
  }

  protected openSavedRx(rx: Prescription): void {
    this.previewDoc.set(this.data.rxDoc(rx));
    this.previewDraft.set(false);
    this.previewOpen.set(true);
  }

  protected openPreview(): void {
    const a = this.appt();
    const doctor = this.data.doctor();
    if (!a || !doctor) return;
    const v = this.rxForm.getRawValue();
    const who = this.who();
    this.previewDoc.set({
      code: a.code,
      date: this.savedRx()?.date ?? this.clock.today(),
      patientName: a.patientName,
      age: who?.age,
      gender: who?.gender,
      diagnosis: v.diagnosis.trim(),
      medicines: rowsToMedicines(this.medicines.controls.filter((r) => !isBlankRow(r))),
      advice: lines(v.advice),
      tests: lines(v.tests),
      followUpDate: v.followUpDate || undefined,
      notes: v.notes.trim() || undefined,
      doctor,
      hospital: this.doctors.hospital(a.hospitalId),
    });
    this.previewDraft.set(this.rxForm.dirty || !a.prescriptionId);
    this.previewOpen.set(true);
  }

  // ---- Saving ----------------------------------------------------------------------

  protected async saveNotes(): Promise<boolean> {
    const a = this.appt();
    if (!a || !this.editable() || this.busy()) return false;
    this.notesSubmitted.set(true);
    this.notesForm.markAllAsTouched();
    if (this.notesForm.invalid) {
      this.toast.error(this.i18n.t('drc.consult.fixNotes'));
      this.focusFirstInvalid('notes');
      return false;
    }
    const v = this.notesForm.getRawValue();
    const vitals: Vitals = {};
    if (v.bp.trim()) vitals.bp = v.bp.trim();
    if (v.pulse != null) vitals.pulse = Number(v.pulse);
    if (v.tempF != null) vitals.tempF = Number(v.tempF);
    if (v.spo2 != null) vitals.spo2 = Number(v.spo2);
    if (v.weightKg != null) vitals.weightKg = Number(v.weightKg);
    const input: NoteInput = {
      chiefComplaint: v.chiefComplaint.trim(),
      observations: v.observations.trim(),
      plan: v.plan.trim(),
      privateNote: v.privateNote.trim() || undefined,
      vitals: Object.keys(vitals).length ? vitals : undefined,
    };
    this.busy.set('notes');
    try {
      await this.appts.saveNote(a.id, input);
      this.notesForm.markAsPristine();
      this.notesSubmitted.set(false);
      this.toast.success(this.i18n.t('drc.consult.notesSaved'), this.i18n.t('drc.consult.notesSavedMsg'));
      return true;
    } catch (err) {
      this.saveFailed('notes', err);
      return false;
    } finally {
      this.busy.set(null);
    }
  }

  protected async savePrescription(): Promise<boolean> {
    const a = this.appt();
    if (!a || !this.editable() || this.busy()) return false;
    const advice = lines(this.rxForm.controls.advice.value);
    const empty = advice.length === 0 && this.medicines.controls.every(isBlankRow);
    // Untouched blank rows are dropped rather than reported as errors. When nothing is filled in,
    // the first row stays (the same control, so its DOM is kept) for the doctor to fill.
    for (let i = this.medicines.length - 1; i >= 0; i--) {
      if (isBlankRow(this.medicines.at(i)) && !(empty && i === 0)) this.medicines.removeAt(i);
    }
    if (this.medicines.length === 0 && empty) this.medicines.push(medRow(this.fb));
    this.rxSubmitted.set(true);
    this.rxForm.markAllAsTouched();
    const v = this.rxForm.getRawValue();
    this.rxEmpty.set(empty);
    if (this.rxForm.invalid || empty) {
      this.toast.error(this.i18n.t('drc.consult.fixRx'));
      this.focusFirstInvalid('rx');
      return false;
    }
    const input: PrescriptionInput = {
      diagnosis: v.diagnosis.trim(),
      medicines: rowsToMedicines(this.medicines.controls),
      advice,
      tests: lines(v.tests),
      followUpDate: v.followUpDate || undefined,
      notes: v.notes.trim() || undefined,
    };
    const first = !a.prescriptionId;
    this.busy.set('rx');
    try {
      await this.appts.savePrescription(a.id, input);
      this.rxForm.markAsPristine();
      this.rxSubmitted.set(false);
      this.toast.success(
        this.i18n.t(first ? 'drc.consult.rxSaved' : 'drc.consult.rxUpdated'),
        this.i18n.t(input.followUpDate ? 'drc.consult.rxSavedFuMsg' : 'drc.consult.rxSavedMsg'),
      );
      return true;
    } catch (err) {
      this.saveFailed('rx', err);
      return false;
    } finally {
      this.busy.set(null);
    }
  }

  protected async markComplete(): Promise<void> {
    const a = this.appt();
    if (!a || !this.canComplete() || this.busy()) return;
    const noNote = !a.consultationNoteId && !this.notesForm.dirty;
    const ok = await this.confirm.confirm({
      title: this.i18n.t('drc.consult.confirmTitle'),
      message: this.i18n.t(noNote ? 'drc.consult.confirmNoNote' : 'drc.consult.confirmMsg', { name: a.patientName }),
      confirmText: this.i18n.t('drc.consult.markComplete'),
      cancelText: this.i18n.t('common.cancel'),
      tone: 'primary',
      icon: 'circle-check',
    });
    if (!ok) return;
    if (this.notesForm.dirty && !(await this.saveNotes())) return;
    if (this.rxForm.dirty && !(await this.savePrescription())) return;
    this.busy.set('complete');
    try {
      await this.appts.complete(a.id);
      this.toast.success(this.i18n.t('drc.consult.completed'), this.i18n.t('drc.consult.completedMsg', { name: a.patientName }));
    } catch (err) {
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('drc.consult.saveFailed'));
    } finally {
      this.busy.set(null);
    }
  }

  // ---- Focus helpers ---------------------------------------------------------------

  private focus(id: string): void {
    this.host.nativeElement.querySelector<HTMLElement>(`#${CSS.escape(id)}`)?.focus();
  }

  /** Marks the fields the server turned down (when they are on the form), then says why the save failed. */
  private saveFailed(form: 'notes' | 'rx', err: unknown): void {
    if (!isApiError(err)) {
      this.toast.error(this.i18n.t('drc.consult.saveFailed'));
      return;
    }
    const marked = showServerErrors(form === 'notes' ? this.notesForm : this.rxForm, err, controlPaths(err.fields));
    const unshown = Object.values(err.fields)[0];
    this.toast.error(!marked && unshown ? unshown : this.i18n.l(err.text));
    if (marked) {
      this.rev.update((n) => n + 1);
      this.focusFirstInvalid(form);
    }
  }

  private focusFirstInvalid(form: 'notes' | 'rx'): void {
    const scope = this.host.nativeElement.querySelector<HTMLElement>(form === 'notes' ? '[aria-labelledby="notes-title"]' : '[aria-labelledby="rx-title"]');
    setTimeout(() => scope?.querySelector<HTMLElement>('.ng-invalid:not(form):not(fieldset):not([formarrayname]):not([formgroupname])')?.focus());
  }
}
