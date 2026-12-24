import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { type AbstractControl, NonNullableFormBuilder, ReactiveFormsModule, type ValidationErrors, type ValidatorFn, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { isApiError } from '@core/api/api-error';
import { BackendService } from '@core/api/backend.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import type { ConsultMode, DayKey, Doctor, L10n, PortraitBg, PortraitFacialHair, PortraitHair, PortraitHairColor, PortraitSeed, WeeklySchedule } from '@models';
import { type AdminDoctor, type AdminDoctorForm, AdminService } from '@services/admin.service';
import { DEMO_PASSWORD } from '@services/auth.service';
import { ApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { Segmented } from '@shared/ui/segmented';
import { Skeleton } from '@shared/ui/skeleton';
import { StatusBadge } from '@shared/ui/status-badge';
import { type DoctorAction, injectDoctorActions } from './admin-doctor-actions';
import { AdminLoadFailed } from './admin-load-failed';
import { formatPhone, phoneValidator } from '../patient/profile-validators';
import { serverList } from './admin-server';
import './admin-doctors.i18n';

const WEEK: readonly DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const LANGUAGES = ['English', 'Hindi', 'Bengali', 'Marathi', 'Tamil', 'Telugu', 'Kannada', 'Malayalam', 'Gujarati', 'Punjabi', 'Urdu', 'Odia'];
const MODES: readonly ConsultMode[] = ['in-person', 'video'];
const SKINS: readonly PortraitSeed['skin'][] = [1, 2, 3, 4, 5, 6];
const SKIN_HEX: Record<PortraitSeed['skin'], string> = { 1: '#f6d7c3', 2: '#eec1a0', 3: '#d9a47e', 4: '#b97f58', 5: '#8d5a3b', 6: '#5f3b26' };
const HAIRS: readonly PortraitHair[] = ['short', 'side-part', 'buzz', 'bald', 'curly', 'long', 'bun', 'bob', 'ponytail', 'turban', 'hijab'];
const HAIR_COLORS: readonly PortraitHairColor[] = ['black', 'dark-brown', 'brown', 'grey', 'white'];
const HAIR_HEX: Record<PortraitHairColor, string> = { black: '#1f1a17', 'dark-brown': '#3b2a20', brown: '#6b4a32', grey: '#9aa3ad', white: '#e3e6ea' };
const FACIAL: readonly PortraitFacialHair[] = ['none', 'stubble', 'beard', 'moustache'];
const BGS: readonly PortraitBg[] = ['teal', 'blue', 'green', 'amber', 'purple', 'pink', 'navy'];
const BG_HEX: Record<PortraitBg, string> = { teal: '#a5e3da', blue: '#b3cdf9', green: '#a9e3c1', amber: '#f9d58b', purple: '#cdbcfb', pink: '#f7b6cd', navy: '#b4c3d9' };

/** Array controls (languages, modes) need at least one entry. */
const nonEmpty: ValidatorFn = (c: AbstractControl): ValidationErrors | null => (Array.isArray(c.value) && c.value.length ? null : { required: true });

/** A working day must end after it starts ("HH:MM" compares as text). */
const dayRange: ValidatorFn = (g: AbstractControl): ValidationErrors | null => {
  const v = g.value as { on: boolean; start: string; end: string };
  return v.on && (!v.start || !v.end || v.start >= v.end) ? { range: true } : null;
};

/** At least one working day. */
const someDay: ValidatorFn = (g: AbstractControl): ValidationErrors | null =>
  Object.values(g.value as Record<string, { on: boolean }>).some((d) => d.on) ? null : { noDays: true };

const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/**
 * Admin: add a doctor (with a login) or edit any doctor's profile. With the server, the
 * profile is read from and saved to `/api/admin/doctors/{id}`, and a save made after someone
 * else changed the profile is refused; adding a doctor is only in the browser-only demo.
 */
@Component({
  selector: 'me-admin-doctor-edit-page',
  imports: [ReactiveFormsModule, RouterLink, TPipe, L10nPipe, FORMAT_PIPES, AdminLoadFailed, DoctorPortrait, EmptyState, FieldError, Icon, PageHeader, Segmented, Skeleton, StatusBadge],
  styleUrl: './admin.scss',
  template: `
    <div class="container">
      <me-page-header
        [title]="(isNew() ? 'adm.edit.titleNew' : 'adm.edit.titleEdit') | t"
        [description]="notFound() ? '' : ((isNew() ? (api() ? 'adm.edit.descNewApi' : 'adm.edit.descNew') : 'adm.edit.descEdit') | t)"
        [eyebrow]="'adm.eyebrow' | t"
        [icon]="isNew() ? 'user-plus' : 'pencil'"
        tone="teal"
        [crumbs]="crumbs()"
      >
        @if (doctor()?.status === 'active') {
          <a class="btn btn-secondary" [routerLink]="['/doctors', doctor()!.id]"><me-icon name="external-link" />{{ 'adm.viewPublic' | t }}</a>
        }
      </me-page-header>

      @if (notFound()) {
        <me-empty-state icon="search-x" tone="amber" [title]="'adm.edit.notFound' | t" [message]="'adm.edit.notFoundMsg' | t">
          <a class="btn btn-primary" routerLink="/admin/doctors"><me-icon name="arrow-left" />{{ 'adm.edit.backToList' | t }}</a>
        </me-empty-state>
      } @else if (loadFailed()) {
        <me-admin-load-failed (retry)="retry()" />
      } @else if (waiting()) {
        <div class="card" aria-busy="true"><me-skeleton variant="list" [count]="8" /></div>
      } @else {
        @if (conflict()) {
          <div class="alert warning conflict" role="alert">
            <me-icon name="triangle-alert" [size]="18" />
            <div>
              <strong>{{ 'adm.edit.conflict' | t }}</strong>
              <p>{{ 'adm.edit.conflictMsg' | t }}</p>
            </div>
            <button type="button" class="btn btn-secondary btn-sm alert-action" (click)="loadLatest()">
              <me-icon name="refresh-cw" [size]="15" />{{ 'adm.edit.loadLatest' | t }}
            </button>
          </div>
        }
        <form class="edit" [formGroup]="form" (ngSubmit)="save()" novalidate>
          <div class="main">
            <!-- Basics -->
            <section class="card sec" animate.enter="anim-fade-up" style="--i: 0" aria-labelledby="sec-basics">
              <h2 id="sec-basics" class="sec-title"><span class="icon-tile sm teal"><me-icon name="user-round" [size]="18" /></span>{{ 'adm.edit.sec.basics' | t }}</h2>
              <div class="form-grid">
                <div class="field">
                  <label class="field-label" for="de-name">{{ 'adm.edit.name' | t }}<span class="req" aria-hidden="true">*</span></label>
                  <input id="de-name" class="input" formControlName="name" autocomplete="off" placeholder="Dr. …" aria-describedby="de-name-hint de-name-err" />
                  <span id="de-name-hint" class="field-hint">{{ 'adm.edit.nameHint' | t }}</span>
                  <me-field-error id="de-name-err" [control]="c.name" [force]="submitted()" />
                </div>
                <div class="field">
                  <span class="field-label" id="de-gender-label">{{ 'adm.edit.gender' | t }}</span>
                  <me-segmented formControlName="gender" [options]="genders()" labelledBy="de-gender-label" block />
                </div>
                <div class="field">
                  <label class="field-label" for="de-spec">{{ 'adm.edit.specialization' | t }}<span class="req" aria-hidden="true">*</span></label>
                  <select id="de-spec" class="select" formControlName="specializationId" aria-describedby="de-spec-err">
                    <option value="" disabled>{{ 'adm.edit.choose' | t }}</option>
                    @for (s of specOptions(); track s.id) {
                      <option [value]="s.id">{{ s.name | l10n }}</option>
                    }
                  </select>
                  <me-field-error id="de-spec-err" [control]="c.specializationId" [force]="submitted()" />
                </div>
                <div class="field">
                  <label class="field-label" for="de-sub">{{ 'adm.edit.subSpecialty' | t }}</label>
                  <input id="de-sub" class="input" formControlName="subSpecialty" autocomplete="off" aria-describedby="de-sub-err" />
                  <me-field-error id="de-sub-err" [control]="c.subSpecialty" [force]="submitted()" />
                </div>
                <div class="field">
                  <label class="field-label" for="de-qual">{{ 'adm.edit.qualifications' | t }}<span class="req" aria-hidden="true">*</span></label>
                  <input id="de-qual" class="input" formControlName="qualifications" placeholder="MBBS, MD" autocomplete="off" aria-describedby="de-qual-hint de-qual-err" />
                  <span id="de-qual-hint" class="field-hint">{{ 'adm.edit.commaHint' | t }}</span>
                  <me-field-error id="de-qual-err" [control]="c.qualifications" [force]="submitted()" />
                </div>
                <div class="field">
                  <label class="field-label" for="de-reg">{{ 'adm.edit.registrationNo' | t }}<span class="req" aria-hidden="true">*</span></label>
                  <input id="de-reg" class="input mono" formControlName="registrationNo" autocomplete="off" spellcheck="false" aria-describedby="de-reg-hint de-reg-err" />
                  <span id="de-reg-hint" class="field-hint">{{ 'adm.edit.registrationHint' | t }}</span>
                  <me-field-error id="de-reg-err" [control]="c.registrationNo" [force]="submitted()" />
                </div>
                <div class="field">
                  <label class="field-label" for="de-exp">{{ 'adm.edit.experience' | t }}<span class="req" aria-hidden="true">*</span></label>
                  <input id="de-exp" class="input" type="number" inputmode="numeric" min="0" max="60" formControlName="experienceYears" aria-describedby="de-exp-err" />
                  <me-field-error id="de-exp-err" [control]="c.experienceYears" [force]="submitted()" />
                </div>
                <div class="field span-2" [attr.data-invalid]="showErr(c.languages)">
                  <span class="field-label" id="de-lang-label">{{ 'adm.edit.languages' | t }}<span class="req" aria-hidden="true">*</span></span>
                  <div class="chips" role="group" aria-labelledby="de-lang-label" aria-describedby="de-lang-err">
                    @for (l of languageOptions(); track l) {
                      <button type="button" class="chip" [attr.aria-pressed]="v().languages.includes(l)" (click)="toggle('languages', l)">
                        @if (v().languages.includes(l)) {
                          <me-icon name="check" [size]="14" />
                        }
                        {{ l }}
                      </button>
                    }
                  </div>
                  <me-field-error id="de-lang-err" [control]="c.languages" [force]="submitted()" [messages]="{ required: ('adm.edit.languagesError' | t) }" />
                </div>
              </div>
            </section>

            <!-- Practice -->
            <section class="card sec" animate.enter="anim-fade-up" style="--i: 1" aria-labelledby="sec-practice">
              <h2 id="sec-practice" class="sec-title"><span class="icon-tile sm blue"><me-icon name="building-2" [size]="18" /></span>{{ 'adm.edit.sec.practice' | t }}</h2>
              <div class="form-grid">
                <div class="field span-2">
                  <label class="field-label" for="de-hosp">{{ 'adm.edit.hospital' | t }}<span class="req" aria-hidden="true">*</span></label>
                  <select id="de-hosp" class="select" formControlName="hospitalId" aria-describedby="de-hosp-err">
                    <option value="" disabled>{{ 'adm.edit.choose' | t }}</option>
                    @for (h of hospitalOptions(); track h.id) {
                      <option [value]="h.id">{{ h.name }}, {{ h.city }}</option>
                    }
                  </select>
                  <me-field-error id="de-hosp-err" [control]="c.hospitalId" [force]="submitted()" />
                </div>
                <div class="field span-2" [attr.data-invalid]="showErr(c.modes)">
                  <span class="field-label" id="de-modes-label">{{ 'adm.edit.modes' | t }}<span class="req" aria-hidden="true">*</span></span>
                  <div class="chips" role="group" aria-labelledby="de-modes-label" aria-describedby="de-modes-err">
                    @for (m of modes; track m) {
                      <button type="button" class="chip" [attr.aria-pressed]="v().modes.includes(m)" (click)="toggle('modes', m)">
                        <me-icon [name]="m === 'video' ? 'video' : 'hospital'" [size]="16" />{{ 'mode.' + m | t }}
                      </button>
                    }
                  </div>
                  <me-field-error id="de-modes-err" [control]="c.modes" [force]="submitted()" [messages]="{ required: ('adm.edit.modesError' | t) }" />
                </div>
                <div class="field">
                  <label class="field-label" for="de-fee">{{ 'adm.edit.fee' | t }}<span class="req" aria-hidden="true">*</span></label>
                  <input id="de-fee" class="input" type="number" inputmode="numeric" min="100" max="10000" step="50" formControlName="fee" aria-describedby="de-fee-err" />
                  <me-field-error id="de-fee-err" [control]="c.fee" [force]="submitted()" />
                </div>
                <div class="field">
                  <label class="field-label" for="de-vfee">{{ 'adm.edit.videoFee' | t }}</label>
                  <input id="de-vfee" class="input" type="number" inputmode="numeric" min="100" max="10000" step="50" formControlName="videoFee" [attr.placeholder]="v().fee || ''" aria-describedby="de-vfee-hint de-vfee-err" />
                  <span id="de-vfee-hint" class="field-hint">{{ 'adm.edit.videoFeeHint' | t }}</span>
                  <me-field-error id="de-vfee-err" [control]="c.videoFee" [force]="submitted()" />
                </div>
                <div class="field">
                  <span class="field-label" id="de-slot-label">{{ 'adm.edit.slotMinutes' | t }}</span>
                  <me-segmented formControlName="slotMinutes" [options]="slotOptions()" labelledBy="de-slot-label" block />
                </div>
                <div class="field toggles">
                  <label class="switch">
                    <input type="checkbox" formControlName="instantBooking" aria-describedby="de-instant-hint" />
                    <span class="track"></span>{{ 'adm.edit.instant' | t }}
                  </label>
                  <span id="de-instant-hint" class="field-hint">{{ 'adm.edit.instantHint' | t: { h: responseHours } }}</span>
                  <label class="switch">
                    <input type="checkbox" formControlName="acceptingNewPatients" />
                    <span class="track"></span>{{ 'adm.edit.accepting' | t }}
                  </label>
                  <label class="switch">
                    <input type="checkbox" formControlName="featured" />
                    <span class="track"></span>{{ 'adm.edit.featured' | t }}
                  </label>
                </div>
              </div>
            </section>

            <!-- About -->
            <section class="card sec" animate.enter="anim-fade-up" style="--i: 2" aria-labelledby="sec-about">
              <h2 id="sec-about" class="sec-title"><span class="icon-tile sm purple"><me-icon name="file-text" [size]="18" /></span>{{ 'adm.edit.sec.about' | t }}</h2>
              <div class="form-grid">
                <div class="field">
                  <label class="field-label" for="de-expertise">{{ 'adm.edit.expertise' | t }}</label>
                  <input id="de-expertise" class="input" formControlName="expertise" autocomplete="off" aria-describedby="de-expertise-hint de-expertise-err" />
                  <span id="de-expertise-hint" class="field-hint">{{ 'adm.edit.commaHint' | t }}</span>
                  <me-field-error id="de-expertise-err" [control]="c.expertise" [force]="submitted()" />
                </div>
                <div class="field">
                  <label class="field-label" for="de-services">{{ 'adm.edit.services' | t }}</label>
                  <input id="de-services" class="input" formControlName="services" autocomplete="off" aria-describedby="de-services-hint de-services-err" />
                  <span id="de-services-hint" class="field-hint">{{ 'adm.edit.commaHint' | t }}</span>
                  <me-field-error id="de-services-err" [control]="c.services" [force]="submitted()" />
                </div>
                <div class="field span-2">
                  <label class="field-label" for="de-bio-en">{{ 'adm.edit.bioEn' | t }}<span class="req" aria-hidden="true">*</span></label>
                  <textarea id="de-bio-en" class="textarea" rows="4" formControlName="bioEn" aria-describedby="de-bio-en-err"></textarea>
                  <me-field-error id="de-bio-en-err" [control]="c.bioEn" [force]="submitted()" />
                </div>
                <div class="field span-2">
                  <label class="field-label" for="de-bio-hi">{{ 'adm.edit.bioHi' | t }}</label>
                  <textarea id="de-bio-hi" class="textarea" rows="4" lang="hi" formControlName="bioHi" aria-describedby="de-bio-hi-err"></textarea>
                  <me-field-error id="de-bio-hi-err" [control]="c.bioHi" [force]="submitted()" />
                </div>
              </div>
            </section>

            <!-- Schedule -->
            <section class="card sec" animate.enter="anim-fade-up" style="--i: 3" aria-labelledby="sec-schedule" formGroupName="schedule">
              <div class="sec-head">
                <h2 id="sec-schedule" class="sec-title"><span class="icon-tile sm amber"><me-icon name="calendar-clock" [size]="18" /></span>{{ 'adm.edit.sec.schedule' | t }}</h2>
                @if (firstDay(); as first) {
                  <button type="button" class="btn btn-ghost btn-sm" (click)="copyHours(first)"><me-icon name="copy" [size]="16" />{{ 'adm.edit.applyAll' | t: { day: ('adm.day.' + first | t) } }}</button>
                }
              </div>
              <p class="field-hint sec-hint">{{ 'adm.edit.scheduleHint' | t }}</p>
              <div class="days" role="group" [attr.aria-label]="'adm.edit.workDays' | t" [attr.data-invalid]="submitted() && !!c.schedule.errors?.['noDays']">
                @for (day of week; track day) {
                  <div class="day" [formGroupName]="day" [class.off]="!v().schedule[day].on" [class.bad]="showErr(c.schedule.controls[day])">
                    <label class="switch day-switch">
                      <input type="checkbox" formControlName="on" />
                      <span class="track"></span><span class="day-name">{{ 'adm.day.' + day | t }}</span>
                    </label>
                    @if (v().schedule[day].on) {
                      <div class="times">
                        <label class="sr-only" [attr.for]="'de-' + day + '-start'">{{ 'adm.day.' + day | t }} · {{ 'adm.edit.from' | t }}</label>
                        <input class="input time" type="time" step="900" [id]="'de-' + day + '-start'" formControlName="start" />
                        <span class="dash" aria-hidden="true">–</span>
                        <label class="sr-only" [attr.for]="'de-' + day + '-end'">{{ 'adm.day.' + day | t }} · {{ 'adm.edit.to' | t }}</label>
                        <input class="input time" type="time" step="900" [id]="'de-' + day + '-end'" formControlName="end" />
                        @if (keepsSplit(day)) {
                          <span class="badge info split" [attr.title]="splitTitle(day)">{{ 'adm.edit.splitKept' | t }}</span>
                        }
                      </div>
                      @if (showErr(c.schedule.controls[day])) {
                        <span class="field-error day-err" role="alert"><me-icon name="circle-alert" [size]="15" />{{ 'adm.edit.timeError' | t }}</span>
                      }
                    } @else {
                      <span class="muted small">{{ 'adm.edit.dayOff' | t }}</span>
                    }
                  </div>
                }
              </div>
              @if (submitted() && c.schedule.errors?.['noDays']) {
                <p class="field-error" role="alert"><me-icon name="circle-alert" [size]="15" />{{ 'adm.edit.noDays' | t }}</p>
              } @else if (serverError(c.schedule); as msg) {
                <p class="field-error" role="alert"><me-icon name="circle-alert" [size]="15" />{{ msg }}</p>
              }
            </section>

            <!-- Portrait -->
            <section class="card sec" animate.enter="anim-fade-up" style="--i: 4" aria-labelledby="sec-portrait" formGroupName="portrait">
              <div class="sec-head">
                <h2 id="sec-portrait" class="sec-title"><span class="icon-tile sm pink"><me-icon name="scan-face" [size]="18" /></span>{{ 'adm.edit.sec.portrait' | t }}</h2>
                <button type="button" class="btn btn-ghost btn-sm" (click)="shuffle()"><me-icon name="refresh-cw" [size]="16" />{{ 'adm.edit.shuffle' | t }}</button>
              </div>
              <p class="field-hint sec-hint">{{ 'adm.edit.portraitHint' | t }}</p>
              <div class="portrait-grid">
                <div class="portrait-preview" aria-live="polite">
                  <me-doctor-portrait [seed]="v().portrait" [gender]="v().gender" [size]="132" shape="rounded" [name]="v().name || ('adm.edit.preview' | t)" />
                  <span class="muted small">{{ 'adm.edit.preview' | t }}</span>
                </div>
                <div class="portrait-controls">
                  <fieldset class="swatches">
                    <legend class="field-label">{{ 'adm.edit.skin' | t }}</legend>
                    @for (n of skins; track n) {
                      <label class="swatch" [style.--sw]="skinHex[n]" [attr.title]="'adm.edit.skinN' | t: { n: n }">
                        <input type="radio" formControlName="skin" [value]="n" />
                        <span class="dot" aria-hidden="true"></span>
                        <span class="sr-only">{{ 'adm.edit.skinN' | t: { n: n } }}</span>
                      </label>
                    }
                  </fieldset>
                  <fieldset class="swatches">
                    <legend class="field-label">{{ 'adm.edit.bg' | t }}</legend>
                    @for (b of bgs; track b) {
                      <label class="swatch" [style.--sw]="bgHex[b]" [attr.title]="'adm.bg.' + b | t">
                        <input type="radio" formControlName="bg" [value]="b" />
                        <span class="dot" aria-hidden="true"></span>
                        <span class="sr-only">{{ 'adm.bg.' + b | t }}</span>
                      </label>
                    }
                  </fieldset>
                  <fieldset class="swatches">
                    <legend class="field-label">{{ 'adm.edit.hairColor' | t }}</legend>
                    @for (h of hairColors; track h) {
                      <label class="swatch" [style.--sw]="hairHex[h]" [attr.title]="'adm.hairColor.' + h | t">
                        <input type="radio" formControlName="hairColor" [value]="h" />
                        <span class="dot" aria-hidden="true"></span>
                        <span class="sr-only">{{ 'adm.hairColor.' + h | t }}</span>
                      </label>
                    }
                  </fieldset>
                  <div class="pair">
                    <div class="field">
                      <label class="field-label" for="de-hair">{{ 'adm.edit.hair' | t }}</label>
                      <select id="de-hair" class="select" formControlName="hair">
                        @for (h of hairs; track h) {
                          <option [value]="h">{{ 'adm.hair.' + h | t }}</option>
                        }
                      </select>
                    </div>
                    <div class="field">
                      <label class="field-label" for="de-facial">{{ 'adm.edit.facialHair' | t }}</label>
                      <select id="de-facial" class="select" formControlName="facialHair">
                        @for (f of facial; track f) {
                          <option [value]="f">{{ 'adm.facial.' + f | t }}</option>
                        }
                      </select>
                    </div>
                  </div>
                  <div class="row wrap-gap">
                    <label class="switch"><input type="checkbox" formControlName="glasses" /><span class="track"></span>{{ 'adm.edit.glasses' | t }}</label>
                    <label class="switch"><input type="checkbox" formControlName="bindi" /><span class="track"></span>{{ 'adm.edit.bindi' | t }}</label>
                  </div>
                </div>
              </div>
              @if (serverError(c.portrait); as msg) {
                <p class="field-error" role="alert" [attr.data-invalid]="true"><me-icon name="circle-alert" [size]="15" />{{ msg }}</p>
              }
            </section>

            <!-- Login (new doctors only) -->
            @if (isNew()) {
              <section class="card sec" animate.enter="anim-fade-up" style="--i: 5" aria-labelledby="sec-login">
                <h2 id="sec-login" class="sec-title"><span class="icon-tile sm navy"><me-icon name="key-round" [size]="18" /></span>{{ 'adm.edit.sec.login' | t }}</h2>
                <div class="form-grid">
                  <div class="field">
                    <label class="field-label" for="de-email">{{ 'adm.edit.email' | t }}<span class="req" aria-hidden="true">*</span></label>
                    <input id="de-email" class="input" type="email" formControlName="email" autocomplete="off" spellcheck="false" placeholder="name@mediease.demo" aria-describedby="de-email-hint de-email-err" />
                    <span id="de-email-hint" class="field-hint">{{ 'adm.edit.emailHint' | t }}</span>
                    <me-field-error id="de-email-err" [control]="c.email" [force]="submitted()" />
                  </div>
                  @if (api()) {
                    <!-- With the server there's no password to set: the doctor gets a link to choose one. -->
                    <div class="field">
                      <label class="field-label" for="de-phone">{{ 'adm.edit.phone' | t }}</label>
                      <input id="de-phone" class="input" type="tel" inputmode="tel" formControlName="phone" autocomplete="off" placeholder="+91 98765 43210" aria-describedby="de-phone-hint de-phone-err" />
                      <span id="de-phone-hint" class="field-hint">{{ 'adm.edit.phoneHint' | t }}</span>
                      <me-field-error id="de-phone-err" [control]="c.phone" [force]="submitted()" />
                    </div>
                  } @else {
                    <div class="field">
                      <label class="field-label" for="de-pass">{{ 'adm.edit.password' | t }}<span class="req" aria-hidden="true">*</span></label>
                      <input id="de-pass" class="input mono" type="text" formControlName="password" autocomplete="off" spellcheck="false" aria-describedby="de-pass-hint de-pass-err" />
                      <span id="de-pass-hint" class="field-hint">{{ 'adm.edit.passwordHint' | t }}</span>
                      <me-field-error id="de-pass-err" [control]="c.password" [force]="submitted()" />
                    </div>
                  }
                  <div class="field span-2">
                    <label class="switch">
                      <input type="checkbox" formControlName="publish" aria-describedby="de-publish-hint" />
                      <span class="track"></span>{{ 'adm.edit.publish' | t }}
                    </label>
                    <span id="de-publish-hint" class="field-hint">{{ 'adm.edit.publishHint' | t }}</span>
                  </div>
                </div>
                <p class="alert info login-note"><me-icon [name]="api() ? 'mail' : 'lock'" [size]="18" />{{ (api() ? 'adm.edit.loginNoteApi' : 'adm.edit.loginNote') | t }}</p>
              </section>
            }

            <div class="actions-bar">
              @if (dirty()) {
                <span class="badge warning dot unsaved" animate.enter="anim-fade-in">{{ 'adm.edit.unsaved' | t }}</span>
              }
              <a class="btn btn-ghost" routerLink="/admin/doctors">{{ 'common.cancel' | t }}</a>
              <button type="submit" class="btn btn-primary" [disabled]="saving() || conflict()" [attr.aria-busy]="saving()">
                @if (saving()) {
                  <span class="spinner sm" aria-hidden="true"></span>{{ 'adm.saving' | t }}
                } @else {
                  <me-icon [name]="isNew() ? 'user-plus' : 'check'" [size]="18" />{{ (isNew() ? 'adm.edit.create' : 'common.save') | t }}
                }
              </button>
            </div>
          </div>

          <aside class="side">
            <div class="card profile-card" animate.enter="anim-fade-up" style="--i: 1">
              <p class="eyebrow-sm">{{ 'adm.edit.preview' | t }}</p>
              <div class="profile">
                <me-doctor-portrait [seed]="v().portrait" [gender]="v().gender" [size]="88" [name]="v().name" />
                <div class="min0">
                  <p class="p-name">{{ displayName() }}</p>
                  <p class="p-sub">{{ previewSpec() }}@if (v().subSpecialty) { · {{ v().subSpecialty }}}</p>
                  @if (previewHospital(); as h) {
                    <p class="p-sub"><me-icon name="map-pin" [size]="14" />{{ h }}</p>
                  }
                </div>
              </div>
              <dl class="facts">
                <div><dt>{{ 'adm.col.experience' | t }}</dt><dd>{{ 'adm.doctors.years' | t: { n: v().experienceYears || 0 } }}</dd></div>
                <div><dt>{{ 'adm.col.fee' | t }}</dt><dd>{{ v().fee || 0 | inr }}</dd></div>
                @if (v().modes.includes('video')) {
                  <div><dt>{{ 'mode.video' | t }}</dt><dd>{{ v().videoFee || v().fee || 0 | inr }}</dd></div>
                }
                <div><dt>{{ 'adm.edit.slotMinutes' | t }}</dt><dd>{{ 'adm.edit.minutes' | t: { n: v().slotMinutes } }}</dd></div>
              </dl>
              @if (v().languages.length) {
                <p class="langs"><me-icon name="languages" [size]="16" />{{ v().languages.join(', ') }}</p>
              }
            </div>

            @if (doctor(); as d) {
              <div class="card status-card" animate.enter="anim-fade-up" style="--i: 2">
                <div class="row-between">
                  <span class="field-label">{{ 'adm.edit.statusNow' | t }}</span>
                  <me-status-badge [status]="d.status" live />
                </div>
                <p class="muted small">{{ 'adm.edit.stats' | t: { rating: d.reviewCount ? d.rating.toFixed(1) : '–', reviews: (d.reviewCount | num), served: (d.patientsServed | num) } }}</p>
                <div class="status-actions">
                  @switch (d.status) {
                    @case ('pending') {
                      <button type="button" class="btn btn-success btn-sm" [disabled]="busy()" (click)="act(d, 'verify')"><me-icon name="badge-check" [size]="16" />{{ 'adm.doc.verify' | t }}</button>
                      <button type="button" class="btn btn-danger-soft btn-sm" [disabled]="busy()" (click)="act(d, 'reject')">{{ 'adm.doc.reject' | t }}</button>
                    }
                    @case ('active') {
                      <button type="button" class="btn btn-danger-soft btn-sm" [disabled]="busy()" (click)="act(d, 'deactivate')"><me-icon name="ban" [size]="16" />{{ 'adm.doc.deactivate' | t }}</button>
                    }
                    @default {
                      <button type="button" class="btn btn-secondary btn-sm" [disabled]="busy()" (click)="act(d, 'reactivate')"><me-icon name="user-check" [size]="16" />{{ 'adm.doc.reactivate' | t }}</button>
                    }
                  }
                </div>
                <p class="field-hint">{{ 'adm.edit.manageStatus' | t }}</p>
              </div>
            }
          </aside>
        </form>
      }
    </div>
  `,
  styles: `
    @use 'mixins' as *;
    .conflict {
      margin-bottom: 1.25rem;
      align-items: center;
      p {
        margin: 0.15rem 0 0;
      }
    }
    .edit {
      display: grid;
      gap: 1.25rem;
      grid-template-columns: minmax(0, 1fr);
      align-items: start;
      @include up(lg) {
        grid-template-columns: minmax(0, 1fr) 20rem;
      }
    }
    .main {
      display: grid;
      gap: 1.25rem;
      min-width: 0;
    }
    .side {
      display: grid;
      gap: 1rem;
      order: -1;
      @include up(lg) {
        order: 0;
        position: sticky;
        top: calc(var(--header-h, 4rem) + 1rem);
      }
    }
    .sec-title {
      display: flex;
      align-items: center;
      gap: 0.65rem;
      margin: 0 0 1.1rem;
      font-size: 1.1rem;
    }
    .sec-head {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem 1rem;
      margin-bottom: 0.25rem;
      .sec-title {
        margin: 0;
      }
    }
    .sec-hint {
      display: block;
      margin: 0.35rem 0 1rem;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
    }
    [data-invalid='true'] .chips .chip {
      border-color: color-mix(in srgb, var(--danger) 55%, var(--border));
    }
    .toggles {
      gap: 0.7rem;
      align-content: start;
      .field-hint {
        margin: -0.4rem 0 0 3.5rem;
      }
    }
    .days {
      display: grid;
      gap: 0.5rem;
    }
    .day {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem 1rem;
      min-height: 3.25rem;
      padding: 0.45rem 0.75rem;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--surface);
      transition:
        background-color var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out);
      &.off {
        background: var(--surface-2);
      }
      &.bad {
        border-color: var(--danger);
      }
    }
    .day-switch {
      min-width: 7rem;
    }
    .day-name {
      font-weight: 650;
    }
    .times {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.4rem;
    }
    .input.time {
      width: 9.75rem;
      min-height: 2.4rem;
      padding-block: 0.3rem;
    }
    .dash {
      color: var(--text-muted);
    }
    .split {
      margin-left: 0.25rem;
    }
    @include down(sm) {
      .times {
        flex: 1 1 100%;
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
      }
      .input.time {
        width: 100%;
        padding-inline: 0.6rem;
      }
      .split {
        grid-column: 1 / -1;
        justify-self: start;
        margin-left: 0;
      }
    }
    .day-err {
      flex-basis: 100%;
    }
    .portrait-grid {
      display: grid;
      gap: 1.25rem;
      @include up(md) {
        grid-template-columns: auto minmax(0, 1fr);
      }
    }
    .portrait-preview {
      display: grid;
      justify-items: center;
      align-content: start;
      gap: 0.5rem;
      padding: 1rem;
      border-radius: var(--radius);
      background: var(--surface-2);
    }
    .portrait-controls {
      display: grid;
      gap: 1rem;
      min-width: 0;
    }
    .swatches {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      margin: 0;
      padding: 0;
      border: 0;
      legend {
        margin-bottom: 0.45rem;
        padding: 0;
      }
    }
    .swatch {
      position: relative;
      cursor: pointer;
      input {
        position: absolute;
        opacity: 0;
        inset: 0;
        margin: 0;
        cursor: pointer;
      }
      .dot {
        display: block;
        width: 2.1rem;
        height: 2.1rem;
        border-radius: 50%;
        background: var(--sw);
        border: 2px solid var(--surface);
        box-shadow: 0 0 0 1px var(--border-strong);
        transition:
          transform var(--dur-2) var(--ease-spring),
          box-shadow var(--dur-2) var(--ease-out);
      }
      &:hover .dot {
        transform: scale(1.08);
      }
      input:checked + .dot {
        box-shadow: 0 0 0 2px var(--primary);
        transform: scale(1.1);
      }
      input:focus-visible + .dot {
        box-shadow: var(--focus-ring);
      }
    }
    .pair {
      display: grid;
      gap: 0.85rem;
      grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr));
    }
    .wrap-gap {
      flex-wrap: wrap;
      gap: 0.75rem 1.5rem;
    }
    .login-note {
      margin: 1.1rem 0 0;
      align-items: center;
    }
    .actions-bar {
      position: sticky;
      bottom: 0.75rem;
      z-index: 5;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: flex-end;
      gap: 0.6rem;
      padding: 0.75rem 1rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: color-mix(in srgb, var(--surface) 92%, transparent);
      backdrop-filter: blur(8px);
      box-shadow: var(--shadow-lg);
      .unsaved {
        margin-right: auto;
      }
    }
    .spinner.sm {
      width: 1rem;
      height: 1rem;
    }
    .eyebrow-sm {
      margin: 0 0 0.75rem;
      color: var(--text-muted);
      font-size: 0.74rem;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .profile {
      display: flex;
      gap: 0.9rem;
      align-items: center;
    }
    .min0 {
      min-width: 0;
    }
    .p-name {
      margin: 0;
      font-size: 1.05rem;
      font-weight: 700;
      overflow-wrap: anywhere;
    }
    .p-sub {
      display: flex;
      align-items: center;
      gap: 0.3rem;
      margin: 0.15rem 0 0;
      color: var(--text-muted);
      font-size: 0.85rem;
    }
    .facts {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.6rem;
      margin: 1rem 0 0;
      div {
        padding: 0.55rem 0.7rem;
        border-radius: var(--radius-sm);
        background: var(--surface-2);
      }
      dt {
        color: var(--text-muted);
        font-size: 0.74rem;
      }
      dd {
        margin: 0.1rem 0 0;
        font-weight: 650;
        font-variant-numeric: tabular-nums;
      }
    }
    .langs {
      display: flex;
      align-items: flex-start;
      gap: 0.4rem;
      margin: 0.85rem 0 0;
      color: var(--text-2);
      font-size: 0.85rem;
      me-icon {
        margin-top: 0.1rem;
        color: var(--text-muted);
      }
    }
    .status-card {
      display: grid;
      gap: 0.6rem;
      p {
        margin: 0;
      }
    }
    .status-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminDoctorEditPage {
  /** Route param; absent on /admin/doctors/new. */
  readonly id = input<string>();

  private readonly doctors = inject(DoctorService);
  private readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly admin = inject(AdminService);
  private readonly injector = inject(Injector);
  private readonly actions = injectDoctorActions((d) => this.statusChanged(d));
  protected readonly api = inject(BackendService).isApi;

  protected readonly week = WEEK;
  protected readonly modes = MODES;
  protected readonly skins = SKINS;
  protected readonly skinHex = SKIN_HEX;
  protected readonly hairs = HAIRS;
  protected readonly hairColors = HAIR_COLORS;
  protected readonly hairHex = HAIR_HEX;
  protected readonly facial = FACIAL;
  protected readonly bgs = BGS;
  protected readonly bgHex = BG_HEX;
  protected readonly responseHours = POLICIES.requestResponseHours;

  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  /** With the server: a save was refused because the profile changed since it was read. */
  protected readonly conflict = signal(false);

  /** With the server: the doctor as last read (the one before stays while the next loads). */
  protected readonly server = serverList(
    () => {
      const id = this.id();
      return this.api() && id ? { id } : null;
    },
    (q) => this.admin.doctor(String(q['id'])),
  );
  /** With the server: every specialization, hidden ones too. */
  private readonly serverSpecs = serverList(
    () => (this.api() ? {} : null),
    () => this.admin.specializations(),
  );
  /** With the server: the version the form was filled from, which a save sends back. */
  private version: number | null = null;

  private day(on = false, start = '09:00', end = '17:00') {
    return this.fb.group({ on, start, end }, { validators: dayRange });
  }

  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(60)]],
    gender: this.fb.control<'male' | 'female'>('female'),
    specializationId: ['', Validators.required],
    subSpecialty: ['', Validators.maxLength(60)],
    qualifications: ['', [Validators.required, Validators.maxLength(120)]],
    registrationNo: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9][A-Za-z0-9-]{5,29}$/)]],
    experienceYears: this.fb.control<number>(5, [Validators.required, Validators.min(0), Validators.max(60)]),
    languages: this.fb.control<string[]>(['English', 'Hindi'], nonEmpty),
    hospitalId: ['', Validators.required],
    fee: this.fb.control<number>(600, [Validators.required, Validators.min(100), Validators.max(10000)]),
    videoFee: this.fb.control<number | null>(null, [Validators.min(100), Validators.max(10000)]),
    modes: this.fb.control<ConsultMode[]>(['in-person', 'video'], nonEmpty),
    expertise: [''],
    services: [''],
    bioEn: ['', [Validators.required, Validators.minLength(30), Validators.maxLength(800)]],
    bioHi: ['', Validators.maxLength(800)],
    slotMinutes: this.fb.control<string>('20'),
    instantBooking: true,
    acceptingNewPatients: true,
    featured: false,
    publish: true,
    schedule: this.fb.group(
      {
        mon: this.day(true),
        tue: this.day(true),
        wed: this.day(true),
        thu: this.day(true),
        fri: this.day(true),
        sat: this.day(true, '10:00', '14:00'),
        sun: this.day(false),
      },
      { validators: someDay },
    ),
    portrait: this.fb.group({
      skin: this.fb.control<PortraitSeed['skin']>(3),
      hair: this.fb.control<PortraitHair>('long'),
      hairColor: this.fb.control<PortraitHairColor>('black'),
      facialHair: this.fb.control<PortraitFacialHair>('none'),
      glasses: false,
      bindi: false,
      bg: this.fb.control<PortraitBg>('teal'),
    }),
    email: ['', [Validators.required, Validators.email, Validators.maxLength(80)]],
    password: [DEMO_PASSWORD, [Validators.required, Validators.minLength(8), Validators.maxLength(64)]],
    /** Only with the server, which keeps a phone on the doctor's account. */
    phone: ['', [phoneValidator, Validators.maxLength(20)]],
  });
  protected readonly c = this.form.controls;

  /** Bumped on every form event so signal-based reads of the form stay fresh. */
  private readonly tick = signal(0);
  protected readonly v = computed(() => {
    this.tick();
    return this.form.getRawValue();
  });
  protected readonly dirty = computed(() => {
    this.tick();
    return this.form.dirty;
  });

  protected readonly isNew = computed(() => !this.id());
  protected readonly doctor = computed<Doctor | AdminDoctor | undefined>(() => {
    const id = this.id();
    if (!id) return undefined;
    if (!this.api()) return this.doctors.byId(id);
    const d = this.server.value();
    return d?.id === id ? d : undefined;
  });
  protected readonly notFound = computed(() => {
    if (!this.id() || this.doctor()) return false;
    if (!this.api()) return true;
    const err = this.server.error();
    return isApiError(err) && err.code === 'not-found';
  });
  /** With the server, the form needs the doctor (unless it's a new one) and the specializations. */
  protected readonly loadFailed = computed(
    () => this.api() && ((!!this.id() && !this.doctor() && this.server.failed() && !this.notFound()) || this.serverSpecs.failed()),
  );
  protected readonly waiting = computed(
    () => this.api() && ((!!this.id() && !this.doctor() && !this.server.failed()) || (!this.serverSpecs.value() && !this.serverSpecs.failed())),
  );
  protected readonly busy = computed(() => {
    const d = this.doctor();
    return !!d && this.actions.busy().has(d.id);
  });

  protected readonly crumbs = computed(() => [
    { label: this.i18n.t('adm.crumb.dashboard'), link: '/admin/dashboard' },
    { label: this.i18n.t('adm.doctors.title'), link: '/admin/doctors' },
    // While the doctor loads, or if reading them failed, it's still the edit page.
    { label: this.doctor()?.name ?? this.i18n.t(this.isNew() ? 'adm.edit.titleNew' : this.notFound() ? 'adm.edit.notFound' : 'adm.edit.titleEdit') },
  ]);

  protected readonly genders = computed(() => [
    { value: 'female', label: this.i18n.t('gender.female') },
    { value: 'male', label: this.i18n.t('gender.male') },
  ]);
  protected readonly slotOptions = computed(() => ['15', '20', '30'].map((n) => ({ value: n, label: this.i18n.t('adm.edit.minutes', { n }) })));

  private readonly specs = computed<readonly { id: string; name: L10n }[]>(() =>
    this.api() ? (this.serverSpecs.value() ?? []) : this.doctors.allSpecializations(),
  );
  protected readonly specOptions = computed(() => [...this.specs()].sort((a, b) => this.i18n.l(a.name).localeCompare(this.i18n.l(b.name))));
  /** Every hospital, and the doctor's own even if the list doesn't have it. */
  protected readonly hospitalOptions = computed(() => {
    const list = this.doctors.hospitals().map((h) => ({ id: h.id, name: h.name, city: h.city }));
    const d = this.doctor();
    if (d && 'hospitalName' in d && !list.some((h) => h.id === d.hospitalId)) list.push({ id: d.hospitalId, name: d.hospitalName, city: d.hospitalCity });
    return list.sort((a, b) => a.name.localeCompare(b.name));
  });
  protected readonly languageOptions = computed(() => {
    const extra = this.doctors.all().flatMap((d) => d.languages);
    const chosen = this.v().languages;
    return [...new Set([...LANGUAGES, ...extra, ...chosen])];
  });

  protected readonly displayName = computed(() => normaliseName(this.v().name) || 'Dr. …');
  protected readonly previewSpec = computed(() => this.i18n.l(this.specs().find((s) => s.id === this.v().specializationId)?.name) || '—');
  protected readonly previewHospital = computed(() => {
    const h = this.hospitalOptions().find((o) => o.id === this.v().hospitalId);
    return h ? `${h.name}, ${h.city}` : '';
  });
  /** First working day, offered as the source for "copy hours to all days". */
  protected readonly firstDay = computed(() => WEEK.find((d) => this.v().schedule[d].on) ?? null);

  private loadedFor: string | null = null;

  constructor() {
    const sub = this.form.events.subscribe(() => this.tick.update((n) => n + 1));
    inject(DestroyRef).onDestroy(() => sub.unsubscribe());

    // Video fee only applies when video consults are offered.
    const modesSub = this.c.modes.valueChanges.subscribe((m) => this.syncVideoFee(m));
    inject(DestroyRef).onDestroy(() => modesSub.unsubscribe());

    effect(() => {
      const id = this.id() ?? 'new';
      const d = this.doctor();
      untracked(() => {
        if (this.loadedFor === id || (id !== 'new' && !d)) return;
        this.loadedFor = id;
        this.load(d);
      });
    });
  }

  private syncVideoFee(modes: readonly ConsultMode[]): void {
    const ctrl = this.c.videoFee;
    if (modes.includes('video')) {
      if (ctrl.disabled) ctrl.enable({ emitEvent: false });
    } else if (ctrl.enabled) {
      ctrl.disable({ emitEvent: false });
    }
    this.tick.update((n) => n + 1);
  }

  private load(d: Doctor | AdminDoctor | undefined): void {
    this.version = d && 'version' in d ? d.version : null;
    this.conflict.set(false);
    if (!d) {
      // The server sets no password (the doctor gets a link to choose one) and takes a phone;
      // the browser-only app is the other way round.
      if (this.api()) this.c.password.disable();
      else this.c.phone.disable();
      this.shuffle();
      this.syncVideoFee(this.c.modes.value);
      this.form.markAsPristine();
      return;
    }
    const days = Object.fromEntries(
      WEEK.map((day) => {
        const ranges = d.schedule[day] ?? [];
        return [day, { on: ranges.length > 0, start: ranges[0]?.start ?? '09:00', end: ranges.at(-1)?.end ?? '17:00' }];
      }),
    ) as Record<DayKey, { on: boolean; start: string; end: string }>;
    this.form.patchValue({
      name: d.name,
      gender: d.gender,
      specializationId: d.specializationId,
      subSpecialty: d.subSpecialty ?? '',
      qualifications: d.qualifications.join(', '),
      registrationNo: d.registrationNo,
      experienceYears: d.experienceYears,
      languages: [...d.languages],
      hospitalId: d.hospitalId,
      fee: d.fee,
      videoFee: d.videoFee ?? null,
      modes: [...d.modes],
      expertise: d.expertise.join(', '),
      services: d.services.join(', '),
      bioEn: d.bio.en,
      bioHi: d.bio.hi,
      slotMinutes: String(d.slotMinutes),
      instantBooking: d.instantBooking,
      acceptingNewPatients: d.acceptingNewPatients,
      featured: !!d.featured,
      schedule: days,
      portrait: { ...d.portrait, bindi: !!d.portrait.bindi },
    });
    this.c.email.disable();
    this.c.password.disable();
    this.c.phone.disable();
    this.c.publish.disable();
    this.syncVideoFee(d.modes);
    this.form.markAsPristine();
    this.form.markAsUntouched();
  }

  /** What the server said about a group of fields (the schedule or the portrait), if anything. */
  protected serverError(ctrl: AbstractControl): string | null {
    this.tick();
    const e = ctrl.errors?.['server'] as { message?: string } | undefined;
    return e?.message ?? null;
  }

  protected showErr(ctrl: AbstractControl): boolean {
    this.tick();
    return ctrl.invalid && (ctrl.touched || this.submitted());
  }

  protected toggle(key: 'languages' | 'modes', value: string): void {
    const ctrl = this.c[key] as unknown as AbstractControl<string[]>;
    const list = ctrl.value;
    ctrl.setValue(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
    ctrl.markAsDirty();
    ctrl.markAsTouched();
  }

  /** True when a day had a break and its outer hours are unchanged, so the split ranges are kept on save. */
  protected keepsSplit(day: DayKey): boolean {
    const orig = this.doctor()?.schedule[day];
    const row = this.v().schedule[day];
    return !!orig && orig.length > 1 && row.on && row.start === orig[0].start && row.end === orig[orig.length - 1].end;
  }

  protected splitTitle(day: DayKey): string {
    return (this.doctor()?.schedule[day] ?? []).map((r) => `${r.start}–${r.end}`).join(', ');
  }

  protected copyHours(from: DayKey): void {
    const src = this.c.schedule.controls[from].getRawValue();
    for (const day of WEEK) {
      const g = this.c.schedule.controls[day];
      if (day !== from && g.controls.on.value) g.patchValue({ start: src.start, end: src.end });
    }
    this.c.schedule.markAsDirty();
  }

  protected shuffle(): void {
    const female = this.c.gender.value === 'female';
    const hair = pick<PortraitHair>(female ? ['long', 'bun', 'bob', 'ponytail', 'hijab', 'curly'] : ['short', 'side-part', 'buzz', 'bald', 'curly', 'turban']);
    this.c.portrait.setValue({
      skin: pick(SKINS),
      hair,
      hairColor: pick<PortraitHairColor>(['black', 'black', 'dark-brown', 'brown', 'grey']),
      facialHair: female ? 'none' : pick(FACIAL),
      glasses: Math.random() < 0.35,
      bindi: female && hair !== 'hijab' && Math.random() < 0.4,
      bg: pick(BGS),
    });
    this.c.portrait.markAsDirty();
  }

  protected act(d: Doctor | AdminDoctor, action: DoctorAction): void {
    void this.actions.run(d, action);
  }

  /**
   * With the server, after a status change (or a refusal): the status shown is read again.
   * A change of status counts as a change of the profile, so the form's version moves on
   * with it, unless someone else changed the profile too (then a save is refused).
   */
  private statusChanged(saved?: AdminDoctor): void {
    if (saved && this.version !== null && saved.version <= this.version + 1) this.version = saved.version;
    this.server.reload();
  }

  /** After a failed read: reads again whatever failed. */
  protected retry(): void {
    if (this.server.failed()) this.server.reload();
    if (this.serverSpecs.failed()) this.serverSpecs.reload();
  }

  /** After a refused save: fills the form again from the profile as it is now. */
  protected loadLatest(): void {
    this.loadedFor = null;
    this.server.reload();
  }

  protected async save(): Promise<void> {
    if (this.saving()) return;
    this.submitted.set(true);
    this.form.markAllAsTouched();
    this.tick.update((n) => n + 1);
    if (this.form.invalid) {
      this.toast.error(this.i18n.t('adm.edit.fixErrors'));
      this.focusFirstError();
      return;
    }
    const v = this.form.getRawValue();
    const current = this.doctor();
    const schedule: WeeklySchedule = {};
    for (const day of WEEK) {
      const row = v.schedule[day];
      if (!row.on) continue;
      schedule[day] = this.keepsSplit(day) ? (current?.schedule[day] ?? []).map((r) => ({ ...r })) : [{ start: row.start, end: row.end }];
    }
    const video = v.modes.includes('video');
    const bioEn = v.bioEn.trim();
    const profile = {
      name: normaliseName(v.name),
      gender: v.gender,
      specializationId: v.specializationId,
      subSpecialty: v.subSpecialty.trim() || undefined,
      qualifications: list(v.qualifications),
      registrationNo: v.registrationNo.trim().toUpperCase(),
      experienceYears: Math.round(Number(v.experienceYears) || 0),
      languages: v.languages,
      hospitalId: v.hospitalId,
      fee: Math.round(Number(v.fee) || 0),
      videoFee: video ? Math.round(Number(v.videoFee) || Number(v.fee) || 0) : undefined,
      modes: MODES.filter((m) => v.modes.includes(m)),
      bio: { en: bioEn, hi: v.bioHi.trim() || bioEn },
      expertise: list(v.expertise),
      services: list(v.services),
      schedule,
      slotMinutes: Number(v.slotMinutes) as Doctor['slotMinutes'],
      instantBooking: v.instantBooking,
      acceptingNewPatients: v.acceptingNewPatients,
      featured: v.featured,
      portrait: { ...v.portrait },
    } satisfies Partial<Doctor>;

    this.saving.set(true);
    try {
      if (current && this.api()) {
        // As the server takes it: a Hindi bio left blank uses the English one.
        const { bio, videoFee, ...rest } = profile;
        const form: AdminDoctorForm = { ...rest, videoFee: videoFee ?? null, bioEn: bio.en, bioHi: v.bioHi.trim() || undefined };
        const saved = await this.admin.updateDoctor(current.id, form, this.version ?? ('version' in current ? current.version : 0));
        this.version = saved.version;
        this.server.reload();
        if (saved.status === 'active') void this.doctors.loadProfile(saved.id).catch(() => undefined);
        this.form.markAsPristine();
        this.tick.update((n) => n + 1);
        this.toast.success(this.i18n.t('adm.edit.saved'), saved.name);
      } else if (current) {
        await this.doctors.update(current.id, profile);
        this.form.markAsPristine();
        this.tick.update((n) => n + 1);
        this.toast.success(this.i18n.t('adm.edit.saved'), profile.name);
      } else if (this.api()) {
        const { bio, videoFee, ...rest } = profile;
        const form: AdminDoctorForm = { ...rest, videoFee: videoFee ?? null, bioEn: bio.en, bioHi: v.bioHi.trim() || undefined };
        const email = v.email.trim().toLowerCase();
        const created = await this.admin.createDoctor(form, email, formatPhone(v.phone), v.publish);
        if (created.status === 'active') void this.doctors.loadProfile(created.id).catch(() => undefined);
        this.form.markAsPristine();
        this.toast.success(this.i18n.t('adm.edit.created', { name: created.name }), this.i18n.t('adm.edit.createdMsgApi'));
        void this.router.navigate(['/admin/doctors'], { queryParams: { q: created.name.replace(/^Dr\.?\s*/i, '') } });
      } else {
        const email = v.email.trim().toLowerCase();
        const created = await this.doctors.create(
          { ...profile, education: [], experience: [], awards: [], blockedDates: [], status: v.publish ? 'active' : 'pending' },
          email,
          v.password,
        );
        this.form.markAsPristine();
        this.toast.success(this.i18n.t('adm.edit.created', { name: created.name }), this.i18n.t('adm.edit.createdMsg', { email }));
        void this.router.navigate(['/admin/doctors'], { queryParams: { q: created.name.replace(/^Dr\.?\s*/i, '') } });
      }
    } catch (err) {
      if (isApiError(err) && err.code === 'conflict') {
        // The notice at the top says what happened and offers the latest version.
        this.conflict.set(true);
        afterNextRender(() => this.host.nativeElement.querySelector('.conflict')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), { injector: this.injector });
        return;
      }
      if (isApiError(err) && err.code === 'validation-failed') this.showServerErrors(err.fields);
      if ((err instanceof ApiError || isApiError(err)) && err.code === 'email-taken') {
        // The server's own words are for someone signing up ("try logging in").
        const message = this.i18n.t('adm.edit.emailTaken');
        this.c.email.setErrors({ taken: { message } });
        this.tick.update((n) => n + 1);
        afterNextRender(() => this.focusFirstError(), { injector: this.injector });
        this.toast.error(message);
        return;
      }
      this.toast.error(err instanceof ApiError || isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    } finally {
      this.saving.set(false);
    }
  }

  /** Puts the server's message for each field on its control, for a field the form has. */
  private showServerErrors(fields: Record<string, string>): void {
    const controls = this.form.controls as Record<string, AbstractControl>;
    for (const [field, message] of Object.entries(fields)) {
      controls[field.split('.')[0]]?.setErrors({ server: { message } });
    }
    this.tick.update((n) => n + 1);
    // The fields are marked invalid on the next render.
    afterNextRender(() => this.focusFirstError(), { injector: this.injector });
  }

  private focusFirstError(): void {
    queueMicrotask(() => {
      const root = this.host.nativeElement;
      const el = root.querySelector<HTMLElement>(
        'input.ng-invalid[formcontrolname], select.ng-invalid[formcontrolname], textarea.ng-invalid[formcontrolname], [data-invalid="true"], .day.bad',
      );
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const target = el.matches('input, select, textarea') ? el : el.querySelector<HTMLElement>('input:not([type="checkbox"]), button, input');
      target?.focus({ preventScroll: true });
    });
  }
}

function normaliseName(raw: string): string {
  const n = raw.trim().replace(/\s+/g, ' ');
  if (!n) return '';
  return /^dr\.?\s/i.test(n) ? n.replace(/^dr\.?\s*/i, 'Dr. ') : `Dr. ${n}`;
}

function list(text: string): string[] {
  return [...new Set(text.split(',').map((s) => s.trim()).filter(Boolean))];
}
