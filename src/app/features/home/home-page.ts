import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { I18nParams, I18nService } from '@core/i18n/i18n.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { POLICIES } from '@core/policies';
import { AssistantState } from '@features/ai-assistant/assistant-state';
import { DoctorCard } from '@features/doctors/doctor-card';
import { AuthService } from '@services/auth.service';
import { DoctorService } from '@services/doctor.service';
import { SupportService } from '@services/support.service';
import { CountUp } from '@shared/directives/count-up';
import { Reveal } from '@shared/directives/reveal';
import { Accordion, AccordionItem } from '@shared/ui/accordion';
import { Icon } from '@shared/ui/icon';
import { formatNumber } from '@shared/utils/format';
import { HeroSearch } from './hero-search';
import { HeroVisual } from './hero-visual';
import { TestimonialMarquee } from './testimonial-marquee';
import './home.i18n';

interface Step {
  key: string;
  icon: string;
  params?: I18nParams;
}

interface Feature {
  key: string;
  icon: string;
  tone: string;
  params?: I18nParams;
}

interface Service {
  key: string;
  icon: string;
  tone: string;
  link?: string;
  query?: Record<string, string>;
  /** Opens MediAssist instead of navigating. */
  assistant?: boolean;
}

/** The public homepage: hero search, live stats and an overview of everything MediEase offers. */
@Component({
  selector: 'me-home-page',
  imports: [
    RouterLink,
    NgTemplateOutlet,
    TPipe,
    L10nPipe,
    Icon,
    DoctorCard,
    Accordion,
    AccordionItem,
    Reveal,
    CountUp,
    HeroSearch,
    HeroVisual,
    TestimonialMarquee,
  ],
  templateUrl: './home-page.html',
  styleUrl: './home-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomePage {
  protected readonly auth = inject(AuthService);
  protected readonly doctors = inject(DoctorService);
  private readonly support = inject(SupportService);
  private readonly i18n = inject(I18nService);
  private readonly assistant = inject(AssistantState);

  private readonly isPatient = computed(() => this.auth.role() === 'patient');
  protected readonly doctorBase = computed(() => (this.isPatient() ? '/patient/doctors' : '/doctors'));
  protected readonly specBase = computed(() => (this.isPatient() ? '/patient/specializations' : '/specializations'));
  protected readonly dashboard = computed(() => this.auth.homeFor(this.auth.role()));

  protected readonly intFormat = computed(() => {
    const lang = this.i18n.lang();
    return (n: number) => formatNumber(Math.round(n), lang);
  });
  protected readonly ratingFormat = computed(() => {
    const lang = this.i18n.lang();
    return (n: number) => formatNumber(n, lang, 1);
  });

  /** Live numbers from the demo data. The rating ignores doctors with no reviews yet. */
  protected readonly stats = computed(() => {
    const docs = this.doctors.doctors();
    const rated = docs.filter((d) => d.reviewCount > 0);
    const avg = rated.length ? rated.reduce((sum, d) => sum + d.rating, 0) / rated.length : 0;
    return [
      { key: 'home.stats.doctors', icon: 'stethoscope', tone: '', value: docs.length, decimal: false, plus: true },
      { key: 'home.stats.specs', icon: 'layout-grid', tone: 'blue', value: this.doctors.specializations().length, decimal: false, plus: false },
      { key: 'home.stats.cities', icon: 'map-pin', tone: 'green', value: this.doctors.cities().length, decimal: false, plus: false },
      { key: 'home.stats.rating', icon: 'star', tone: 'amber', value: Math.round(avg * 10) / 10, decimal: true, plus: false },
    ];
  });

  protected readonly specs = computed(() =>
    this.doctors.specializations().map((s) => ({ s, count: this.doctors.countFor(s.id) })),
  );

  protected readonly topDoctors = computed(() => this.doctors.featured().slice(0, 8));

  protected readonly faqs = computed(() => this.support.faqsFor(null).slice(0, 6));

  protected readonly steps: readonly Step[] = [
    { key: 'home.how.s1', icon: 'search' },
    { key: 'home.how.s2', icon: 'calendar-check', params: { days: POLICIES.bookingWindowDays } },
    { key: 'home.how.s3', icon: 'credit-card' },
    { key: 'home.how.s4', icon: 'clipboard-check' },
  ];

  protected readonly features: readonly Feature[] = [
    { key: 'home.why.verified', icon: 'badge-check', tone: '' },
    { key: 'home.why.fees', icon: 'indian-rupee', tone: 'green', params: { fee: POLICIES.platformFee } },
    {
      key: 'home.why.reschedule',
      icon: 'repeat',
      tone: 'blue',
      params: { n: POLICIES.maxReschedules, h: POLICIES.rescheduleCutoffHours },
    },
    { key: 'home.why.cancel', icon: 'calendar-x', tone: 'amber', params: { h: POLICIES.freeCancelHours } },
    { key: 'home.why.lang', icon: 'languages', tone: 'purple' },
    { key: 'home.why.access', icon: 'accessibility', tone: 'pink' },
  ];

  protected readonly points: readonly Step[] = [
    { key: 'home.why.point1', icon: 'clock', params: { h: POLICIES.requestResponseHours } },
    { key: 'home.why.point2', icon: 'wallet' },
    { key: 'home.why.point3', icon: 'video', params: { n: POLICIES.videoJoinEarlyMinutes } },
  ];

  protected readonly services = computed<Service[]>(() => [
    { key: 'home.services.video', icon: 'video', tone: '', link: this.doctorBase(), query: { mode: 'video' } },
    { key: 'home.services.clinic', icon: 'hospital', tone: 'blue', link: this.doctorBase(), query: { mode: 'in-person' } },
    { key: 'home.services.records', icon: 'folder', tone: 'purple', link: '/patient/records' },
    { key: 'home.services.reminders', icon: 'alarm-clock', tone: 'amber', link: '/patient/reminders' },
    { key: 'home.services.assist', icon: 'bot', tone: 'green', assistant: true },
    { key: 'home.services.family', icon: 'users', tone: 'pink', link: '/patient/family' },
  ]);

  protected countLabel(n: number): string {
    if (n === 0) return this.i18n.t('home.specs.countNone');
    if (n === 1) return this.i18n.t('home.specs.countOne');
    return this.i18n.t('home.specs.count', { n: formatNumber(n, this.i18n.lang()) });
  }

  protected openAssistant(): void {
    this.assistant.open();
  }

  /** "Start with a search": bring the hero search back into view and focus it. */
  protected focusSearch(): void {
    const input = document.getElementById('hs-q');
    if (!input) return;
    input.scrollIntoView({ behavior: 'smooth', block: 'center' });
    input.focus({ preventScroll: true });
  }
}
