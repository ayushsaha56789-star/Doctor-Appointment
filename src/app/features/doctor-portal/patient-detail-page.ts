import { ChangeDetectionStrategy, Component, computed, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import type { Appointment, MedicalRecord } from '@models';
import { AppointmentService } from '@services/appointment.service';
import { PatientService } from '@services/patient.service';
import { DateLabelPipe, Time12Pipe } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Crumb, PageHeader } from '@shared/ui/page-header';
import { Segmented, SegmentOption } from '@shared/ui/segmented';
import { StatusBadge } from '@shared/ui/status-badge';
import { ClinicalData, RxDoc } from './clinical-data';
import { ClinicalRecordViewer, RECORD_ICONS, RECORD_TONES } from './clinical-record-viewer';
import { ClinicalRxPreview } from './clinical-rx-sheet';
import './portal-clinical.i18n';

/** /doctor/patients/:id — one patient (and family members who booked this doctor). */
@Component({
  selector: 'me-doctor-patient-detail-page',
  imports: [
    RouterLink,
    TPipe,
    DateLabelPipe,
    Time12Pipe,
    Avatar,
    EmptyState,
    Icon,
    PageHeader,
    Segmented,
    StatusBadge,
    ClinicalRecordViewer,
    ClinicalRxPreview,
  ],
  template: `
    <div class="container">
      @if (person(); as p) {
        <me-page-header [title]="p.name" [crumbs]="crumbs()" [eyebrow]="'drc.detail.eyebrow' | t">
          <p header-meta class="head-meta">
            <span class="meta"><me-icon name="user" [size]="15" />{{ 'drc.yearsShort' | t: { n: p.age } }} · {{ 'gender.' + p.gender | t }}</span>
            @if (p.memberId) {
              <span class="meta"><me-icon name="users" [size]="15" />{{ 'drc.familyOf' | t: { relation: ('drc.relation.' + (p.relation ?? 'other') | t), name: p.ownerName } }}</span>
            }
            @if (p.city) {
              <span class="meta"><me-icon name="map-pin" [size]="15" />{{ p.city }}</span>
            }
          </p>
          @if (p.nextVisit; as n) {
            <a class="btn btn-primary" [routerLink]="['/doctor/consult', n.id]"><me-icon name="notebook-pen" [size]="18" />{{ 'drc.detail.openNext' | t }}</a>
          }
        </me-page-header>

        @if (household().length > 1) {
          <div class="switcher" animate.enter="anim-fade-up">
            <span class="small muted" id="hh-label">{{ 'drc.detail.household' | t }}</span>
            <me-segmented [options]="householdOptions()" [value]="person()!.key" (valueChange)="switchTo($event)" labelledBy="hh-label" size="sm" />
          </div>
        }

        <div class="layout">
          <aside class="side stack">
            <section class="card summary" animate.enter="anim-fade-up">
              <div class="sum-head">
                <me-avatar [name]="p.name" [size]="56" />
                <div>
                  <h2 class="h-name">{{ p.name }}</h2>
                  <p class="small muted">{{ p.phone }}</p>
                </div>
              </div>
              <dl class="facts">
                <div><dt>{{ 'drc.detail.age' | t }}</dt><dd>{{ 'drc.yearsShort' | t: { n: p.age } }}</dd></div>
                <div><dt>{{ 'drc.detail.gender' | t }}</dt><dd>{{ 'gender.' + p.gender | t }}</dd></div>
                <div><dt>{{ 'drc.detail.blood' | t }}</dt><dd>{{ p.bloodGroup ?? '—' }}</dd></div>
                <div><dt>{{ 'drc.detail.visits' | t }}</dt><dd class="tabular">{{ p.visits }}</dd></div>
                @if (owner(); as o) {
                  @if (!p.memberId && (o.heightCm || o.weightKg)) {
                    <div><dt>{{ 'drc.detail.height' | t }}</dt><dd>{{ o.heightCm ? o.heightCm + ' cm' : '—' }}</dd></div>
                    <div><dt>{{ 'drc.detail.weight' | t }}</dt><dd>{{ o.weightKg ? o.weightKg + ' kg' : '—' }}</dd></div>
                  }
                }
              </dl>
              <div class="lists">
                <div>
                  <h3 class="mini">{{ 'drc.detail.allergies' | t }}</h3>
                  @if (p.allergies.length) {
                    <div class="chips">
                      @for (a of p.allergies; track a) {
                        <span class="badge danger"><me-icon name="triangle-alert" [size]="12" />{{ a }}</span>
                      }
                    </div>
                  } @else {
                    <p class="small muted">{{ 'drc.detail.noneReported' | t }}</p>
                  }
                </div>
                <div>
                  <h3 class="mini">{{ 'drc.detail.conditions' | t }}</h3>
                  @if (p.conditions.length) {
                    <div class="chips">
                      @for (c of p.conditions; track c) {
                        <span class="badge warning">{{ c }}</span>
                      }
                    </div>
                  } @else {
                    <p class="small muted">{{ 'drc.detail.noneReported' | t }}</p>
                  }
                </div>
                @if (!p.memberId) {
                  <div>
                    <h3 class="mini">{{ 'drc.detail.medications' | t }}</h3>
                    @if (p.medications.length) {
                      <ul class="list-plain meds">
                        @for (m of p.medications; track m) {
                          <li><me-icon name="pill" [size]="14" />{{ m }}</li>
                        }
                      </ul>
                    } @else {
                      <p class="small muted">{{ 'drc.detail.noneReported' | t }}</p>
                    }
                  </div>
                }
              </div>
              <p class="tiny muted reported">{{ 'drc.detail.reported' | t }}</p>
            </section>

            <section class="card" animate.enter="anim-fade-up" style="--i: 1">
              <div class="card-head">
                <h2>{{ 'drc.detail.upcoming' | t }}</h2>
                <span class="badge">{{ upcoming().length }}</span>
              </div>
              @if (upcoming().length) {
                <ul class="list-plain upcoming">
                  @for (a of upcoming(); track a.id) {
                    <li class="up-item">
                      <div class="up-date">
                        <span class="d">{{ a.date | dateLabel: 'dayMonth' }}</span>
                        <span class="tm">{{ a.time | time12 }}</span>
                      </div>
                      <div class="up-body">
                        <p class="strong small clamp">{{ a.reason }}</p>
                        <p class="row tight">
                          <me-status-badge [status]="a.status" />
                          <span class="meta tiny"><me-icon [name]="a.mode === 'video' ? 'video' : 'hospital'" [size]="13" />{{ 'mode.' + a.mode | t }}</span>
                        </p>
                        <div class="row tight">
                          @if (a.status === 'pending') {
                            <a class="btn btn-soft btn-sm" routerLink="/doctor/requests">{{ 'drc.detail.reviewRequest' | t }}</a>
                          } @else {
                            <a class="btn btn-soft btn-sm" [routerLink]="['/doctor/consult', a.id]">{{ 'drc.openConsult' | t }}</a>
                          }
                          @if (appts.canJoin(a)) {
                            <a class="btn btn-primary btn-sm" [routerLink]="['/consultation', a.id]"><me-icon name="video" [size]="15" />{{ 'drc.join' | t }}</a>
                          }
                        </div>
                      </div>
                    </li>
                  }
                </ul>
              } @else {
                <p class="small muted">{{ 'drc.detail.noUpcoming' | t }}</p>
              }
            </section>

            <section class="card" animate.enter="anim-fade-up" style="--i: 2">
              <div class="card-head">
                <h2>{{ 'drc.detail.records' | t }}</h2>
                <span class="badge">{{ records().length }}</span>
              </div>
              @if (records().length) {
                <ul class="list-plain recs">
                  @for (r of records(); track r.id) {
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
              } @else {
                <p class="small muted">{{ 'drc.detail.noRecords' | t }}</p>
              }
            </section>
          </aside>

          <section class="card history" animate.enter="anim-fade-up" style="--i: 1" aria-labelledby="hist-title">
            <div class="card-head">
              <h2 id="hist-title">{{ 'drc.detail.history' | t }}</h2>
              <span class="small muted">{{ (past().length === 1 ? 'drc.detail.oneEntry' : 'drc.detail.entries') | t: { n: past().length } }}</span>
            </div>
            @if (past().length) {
              <ol class="list-plain timeline">
                @for (a of past(); track a.id; let i = $index) {
                  <li class="visit" [class.open]="expanded() === a.id" animate.enter="anim-fade-up" [style.--i]="i">
                    <span class="tl-dot" [class]="a.status" aria-hidden="true"></span>
                    <button
                      type="button"
                      class="visit-head"
                      [attr.aria-expanded]="expanded() === a.id"
                      [attr.aria-controls]="'v-' + a.id"
                      (click)="toggle(a.id)"
                    >
                      <span class="v-date">
                        <span class="strong">{{ a.date | dateLabel: 'medium' }}</span>
                        <span class="tiny muted">{{ a.time | time12 }} · {{ 'mode.' + a.mode | t }}</span>
                      </span>
                      <span class="v-reason">{{ a.reason }}</span>
                      <span class="v-badges">
                        @if (a.prescriptionId) {
                          <span class="badge primary"><me-icon name="pill" [size]="12" />℞</span>
                        }
                        <me-status-badge [status]="a.status" />
                      </span>
                      <me-icon name="chevron-down" [size]="18" class="chev" />
                    </button>
                    @if (expanded() === a.id) {
                      <div class="visit-body" [id]="'v-' + a.id" animate.enter="anim-fade-down">
                        @if (a.symptoms.length) {
                          <p class="small"><span class="muted">{{ 'drc.symptoms' | t }}:</span> {{ a.symptoms.join(', ') }}</p>
                        }
                        @if (a.status === 'cancelled') {
                          <p class="alert neutral small"><me-icon name="calendar-x" [size]="16" />{{ 'drc.detail.cancelled' | t: { reason: a.cancelReason ?? '—' } }}</p>
                        }
                        @if (a.status === 'no-show') {
                          <p class="alert neutral small"><me-icon name="ban" [size]="16" />{{ 'drc.detail.noShow' | t }}</p>
                        }
                        @if (appts.note(a.consultationNoteId); as n) {
                          <div class="note">
                            <h3 class="mini">{{ 'drc.notes.title' | t }}</h3>
                            <dl class="note-grid">
                              <div><dt>{{ 'drc.notes.complaint' | t }}</dt><dd>{{ n.chiefComplaint }}</dd></div>
                              @if (n.observations) {
                                <div><dt>{{ 'drc.notes.observations' | t }}</dt><dd>{{ n.observations }}</dd></div>
                              }
                              @if (n.plan) {
                                <div><dt>{{ 'drc.notes.plan' | t }}</dt><dd>{{ n.plan }}</dd></div>
                              }
                            </dl>
                            @if (n.vitals; as v) {
                              <div class="vitals">
                                @if (v.bp) {
                                  <span class="chip"><me-icon name="heart-pulse" [size]="14" />{{ 'drc.vitals.bp' | t }} {{ v.bp }}</span>
                                }
                                @if (v.pulse) {
                                  <span class="chip"><me-icon name="activity" [size]="14" />{{ 'drc.vitals.pulse' | t }} {{ v.pulse }}</span>
                                }
                                @if (v.tempF) {
                                  <span class="chip"><me-icon name="thermometer" [size]="14" />{{ v.tempF }}°F</span>
                                }
                                @if (v.spo2) {
                                  <span class="chip"><me-icon name="droplet" [size]="14" />SpO₂ {{ v.spo2 }}%</span>
                                }
                                @if (v.weightKg) {
                                  <span class="chip"><me-icon name="scale" [size]="14" />{{ v.weightKg }} kg</span>
                                }
                              </div>
                            }
                            @if (n.privateNote) {
                              <p class="private small"><me-icon name="lock" [size]="14" /><span><b>{{ 'drc.notes.private' | t }}:</b> {{ n.privateNote }}</span></p>
                            }
                          </div>
                        } @else if (a.status === 'completed') {
                          <p class="small muted">{{ 'drc.detail.noNote' | t }}</p>
                        }
                        @if (appts.prescription(a.prescriptionId); as rx) {
                          <div class="rx-sum">
                            <h3 class="mini">{{ 'drc.rx.title' | t }}</h3>
                            <p class="small"><b>{{ rx.diagnosis }}</b></p>
                            @if (rx.medicines.length) {
                              <ul class="list-plain rx-meds">
                                @for (m of rx.medicines; track $index) {
                                  <li><me-icon name="pill" [size]="14" /><span><b>{{ m.name }}</b> · {{ m.dosage }} · <span class="freq">{{ m.frequency }}</span> · {{ 'drc.rx.days' | t: { n: m.durationDays } }}</span></li>
                                }
                              </ul>
                            }
                          </div>
                        }
                        <div class="row tight actions">
                          @if (a.prescriptionId) {
                            <button type="button" class="btn btn-soft btn-sm" (click)="viewRx(a)"><me-icon name="eye" [size]="15" />{{ 'drc.viewRx' | t }}</button>
                          }
                          @if (a.status === 'completed' || a.status === 'confirmed') {
                            <a class="btn btn-ghost btn-sm" [routerLink]="['/doctor/consult', a.id]"><me-icon name="notebook-pen" [size]="15" />{{ 'drc.openConsult' | t }}</a>
                          }
                          <span class="tiny muted code">{{ a.code }}</span>
                        </div>
                      </div>
                    }
                  </li>
                }
              </ol>
            } @else {
              <me-empty-state icon="history" [title]="'drc.detail.noHistory' | t" [message]="'drc.detail.noHistoryMsg' | t" compact />
            }
          </section>
        </div>

        <me-clinical-rx-preview [(open)]="rxOpen" [rx]="rxDoc()" />
        <me-clinical-record-viewer [(open)]="recordOpen" [record]="record()" />
      } @else {
        <me-page-header [title]="'drc.detail.notFoundTitle' | t" [crumbs]="[{ label: ('drc.patients.title' | t), link: '/doctor/patients' }, { label: ('drc.detail.notFoundTitle' | t) }]" />
        <div class="card">
          <me-empty-state icon="shield-alert" tone="amber" [title]="'drc.detail.noAccessTitle' | t" [message]="'drc.detail.noAccessMsg' | t">
            <a class="btn btn-primary" routerLink="/doctor/patients"><me-icon name="arrow-left" [size]="18" />{{ 'drc.detail.backToPatients' | t }}</a>
          </me-empty-state>
        </div>
      }
    </div>
  `,
  styles: `
    .head-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem 1rem;
      margin: 0.5rem 0 0;
    }
    .switcher {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 0.9rem;
      margin: -0.5rem 0 1.25rem;
      overflow-x: auto;
    }
    .layout {
      display: grid;
      gap: 1.25rem;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
    }
    @media (min-width: 1024px) {
      .layout {
        grid-template-columns: minmax(19rem, 23rem) minmax(0, 1fr);
      }
      .history {
        grid-column: 2;
        grid-row: 1;
      }
      .side {
        grid-column: 1;
        grid-row: 1;
      }
    }
    .side > *,
    .history {
      animation-delay: calc(var(--i, 0) * 70ms);
    }
    .sum-head {
      display: flex;
      gap: 0.85rem;
      align-items: center;
    }
    .h-name {
      font-size: 1.1rem;
      margin: 0;
    }
    .sum-head p {
      margin: 0.15rem 0 0;
    }
    .facts {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0.6rem;
      margin: 1rem 0;
    }
    .facts > div {
      padding: 0.6rem 0.75rem;
      border-radius: var(--radius-sm);
      background: var(--surface-2);
    }
    dt {
      font-size: 0.72rem;
      color: var(--text-muted);
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    dd {
      margin: 0.1rem 0 0;
      font-weight: 600;
    }
    .lists {
      display: grid;
      gap: 0.9rem;
    }
    .mini {
      font-size: 0.78rem;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--text-muted);
      margin: 0 0 0.4rem;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    .chips .badge {
      gap: 0.25rem;
    }
    .meds li {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      font-size: 0.9rem;
      padding: 0.15rem 0;
    }
    .meds me-icon {
      color: var(--primary);
    }
    .lists p {
      margin: 0;
    }
    .reported {
      margin: 1rem 0 0;
    }
    .upcoming {
      display: grid;
      gap: 0.75rem;
    }
    .up-item {
      display: flex;
      gap: 0.85rem;
      padding: 0.75rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      transition:
        border-color var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-out);
    }
    .up-item:hover {
      border-color: var(--primary-soft-2);
      transform: translateY(-1px);
    }
    .up-date {
      display: grid;
      align-content: center;
      text-align: center;
      min-width: 4.25rem;
      padding: 0.4rem;
      border-radius: var(--radius-sm);
      background: var(--primary-soft);
      color: var(--primary-strong);
    }
    .up-date .d {
      font-weight: 800;
      font-size: 0.95rem;
    }
    .up-date .tm {
      font-size: 0.72rem;
      font-weight: 600;
    }
    .up-body {
      display: grid;
      gap: 0.4rem;
      min-width: 0;
    }
    .up-body p {
      margin: 0;
    }
    .row.tight {
      --gap: 0.45rem;
    }
    .clamp {
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .recs {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 0.5rem;
    }
    .rec {
      display: flex;
      align-items: center;
      gap: 0.7rem;
      width: 100%;
      padding: 0.6rem;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      color: var(--text);
      text-align: left;
      cursor: pointer;
      font: inherit;
      transition:
        background-color var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out),
        transform var(--dur-2) var(--ease-out);
    }
    .rec:hover {
      background: var(--surface-2);
      border-color: var(--primary-soft-2);
      transform: translateX(2px);
    }
    .rec:focus-visible {
      outline: none;
      box-shadow: var(--focus-ring);
    }
    .rec-body {
      flex: 1;
      min-width: 0;
    }
    .block {
      display: block;
    }
    .rec-eye {
      color: var(--text-faint);
    }
    .timeline {
      position: relative;
      display: grid;
      gap: 0.6rem;
    }
    .visit {
      position: relative;
      padding-left: 1.5rem;
      animation-delay: calc(var(--i, 0) * 40ms);
    }
    .visit::before {
      content: '';
      position: absolute;
      left: 0.36rem;
      top: 1.6rem;
      bottom: -0.8rem;
      width: 2px;
      background: var(--border);
    }
    .visit:last-child::before {
      display: none;
    }
    .tl-dot {
      position: absolute;
      left: 0;
      top: 1.15rem;
      width: 0.8rem;
      height: 0.8rem;
      border-radius: 50%;
      background: var(--text-faint);
      box-shadow: 0 0 0 3px var(--surface);
    }
    .tl-dot.completed {
      background: var(--success);
    }
    .tl-dot.cancelled,
    .tl-dot.rejected {
      background: var(--danger);
    }
    .tl-dot.no-show {
      background: var(--warning-solid);
    }
    .tl-dot.confirmed {
      background: var(--info);
    }
    .visit-head {
      display: grid;
      grid-template-columns: 1fr auto;
      grid-template-areas: 'date chev' 'reason reason' 'badges badges';
      gap: 0.35rem 0.75rem;
      align-items: center;
      width: 100%;
      padding: 0.8rem 0.9rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      text-align: left;
      cursor: pointer;
      transition:
        background-color var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out);
    }
    @media (min-width: 720px) {
      .visit-head {
        grid-template-columns: 9.5rem 1fr auto auto;
        grid-template-areas: 'date reason badges chev';
      }
    }
    .visit-head:hover {
      background: var(--surface-2);
    }
    .visit-head:focus-visible {
      outline: none;
      box-shadow: var(--focus-ring);
    }
    .visit.open .visit-head {
      border-color: var(--primary-soft-2);
      background: var(--primary-soft);
    }
    .v-date {
      grid-area: date;
      display: grid;
    }
    .v-reason {
      grid-area: reason;
      font-size: 0.92rem;
      min-width: 0;
    }
    .v-badges {
      grid-area: badges;
      display: flex;
      gap: 0.35rem;
      flex-wrap: wrap;
    }
    .v-badges .badge {
      gap: 0.2rem;
    }
    .chev {
      grid-area: chev;
      color: var(--text-muted);
      transition: transform var(--dur-3) var(--ease-out);
    }
    .visit.open .chev {
      transform: rotate(180deg);
    }
    .visit-body {
      display: grid;
      gap: 0.85rem;
      padding: 0.9rem 0.25rem 0.5rem;
    }
    .visit-body p {
      margin: 0;
    }
    .note,
    .rx-sum {
      padding: 0.9rem;
      border-radius: var(--radius);
      background: var(--surface-2);
    }
    .note-grid {
      display: grid;
      gap: 0.6rem;
      margin: 0;
    }
    .note-grid dd {
      font-weight: 400;
      font-size: 0.92rem;
    }
    .vitals {
      display: flex;
      flex-wrap: wrap;
      gap: 0.4rem;
      margin-top: 0.75rem;
    }
    .vitals .chip {
      min-height: 1.9rem;
      font-size: 0.8rem;
      cursor: default;
    }
    .private {
      display: flex;
      gap: 0.4rem;
      align-items: flex-start;
      margin-top: 0.75rem !important;
      padding: 0.55rem 0.7rem;
      border-radius: var(--radius-sm);
      border: 1px dashed var(--border-strong);
      color: var(--text-2);
    }
    .private me-icon {
      margin-top: 0.15rem;
      color: var(--text-muted);
    }
    .rx-meds {
      display: grid;
      gap: 0.35rem;
      margin-top: 0.4rem;
      font-size: 0.88rem;
    }
    .rx-meds li {
      display: flex;
      gap: 0.4rem;
      align-items: flex-start;
    }
    .rx-meds me-icon {
      color: var(--primary);
      margin-top: 0.2rem;
    }
    .freq {
      font-family: var(--font-mono);
      font-weight: 700;
    }
    .actions .code {
      margin-left: auto;
      font-family: var(--font-mono);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorPatientDetailPage {
  private readonly data = inject(ClinicalData);
  private readonly patients = inject(PatientService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  protected readonly appts = inject(AppointmentService);

  /** Route param: the account holder's patient id. */
  readonly id = input('');
  /** Query param: a family member's id. */
  readonly member = input<string | undefined>(undefined);

  protected readonly icons = RECORD_ICONS;
  protected readonly tones = RECORD_TONES;

  protected readonly household = computed(() => this.data.household(this.id()));
  protected readonly person = computed(() => {
    const list = this.household();
    const m = this.member();
    return (m ? list.find((p) => p.memberId === m) : undefined) ?? list.find((p) => !p.memberId) ?? list[0];
  });
  protected readonly owner = computed(() => this.patients.byId(this.id()));

  protected readonly householdOptions = computed<SegmentOption[]>(() =>
    this.household().map((p) => ({
      value: p.key,
      label: p.memberId ? `${p.name} (${this.i18n.t('drc.relation.' + (p.relation ?? 'other'))})` : p.name,
    })),
  );

  protected readonly crumbs = computed<Crumb[]>(() => [
    { label: this.i18n.t('drc.patients.title'), link: '/doctor/patients' },
    { label: this.person()?.name ?? '' },
  ]);

  protected readonly upcoming = computed(() => (this.person()?.bookings ?? []).filter((a) => this.appts.isUpcoming(a)).reverse());
  protected readonly past = computed(() => (this.person()?.bookings ?? []).filter((a) => !this.appts.isUpcoming(a)));
  protected readonly records = computed(() => {
    const p = this.person();
    return p ? this.data.sharedRecords(p.patientId, p.memberId) : [];
  });

  /** The newest visit starts open so the latest notes are visible at once; resets when switching person. */
  protected readonly expanded = linkedSignal<string | undefined, string | null>({
    source: () => this.person()?.key,
    computation: () => untracked(this.past)[0]?.id ?? null,
  });
  protected readonly rxOpen = signal(false);
  protected readonly rxDoc = signal<RxDoc | null>(null);
  protected readonly recordOpen = signal(false);
  protected readonly record = signal<MedicalRecord | null>(null);

  protected toggle(id: string): void {
    this.expanded.update((v) => (v === id ? null : id));
  }

  protected switchTo(key: string | null): void {
    const p = this.household().find((x) => x.key === key);
    if (!p) return;
    void this.router.navigate([], { queryParams: { member: p.memberId ?? null }, replaceUrl: true });
  }

  protected viewRx(a: Appointment): void {
    const rx = this.appts.prescription(a.prescriptionId);
    if (!rx) return;
    this.rxDoc.set(this.data.rxDoc(rx));
    this.rxOpen.set(true);
  }

  protected openRecord(r: MedicalRecord): void {
    this.record.set(r);
    this.recordOpen.set(true);
  }
}
