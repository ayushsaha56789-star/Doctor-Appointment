import { ChangeDetectionStrategy, Component, DOCUMENT, Injector, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { ServerStatus } from '@core/api/server-status';
import { showServerErrors } from '@core/api/form-errors';
import { I18nParams, I18nService } from '@core/i18n/i18n.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import type { FaqCategory, FaqItem, SupportTicket, TicketCategory, Tone } from '@models';
import { AuthService } from '@services/auth.service';
import { isApiError } from '@services/db.service';
import { SupportService } from '@services/support.service';
import { DateTimePipe } from '@shared/pipes/format.pipes';
import { Accordion, AccordionItem } from '@shared/ui/accordion';
import { EmptyState } from '@shared/ui/empty-state';
import { FieldError } from '@shared/ui/field-error';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { SearchInput } from '@shared/ui/search-input';
import { StatusBadge } from '@shared/ui/status-badge';
import { SuccessCheck } from '@shared/ui/success-check';
import './help.i18n';
import { openAssistant, restartTour } from './tour-bridge';

interface Part {
  t: string;
  hit: boolean;
}

interface Guide {
  id: string;
  icon: string;
  tone: Tone;
  /** Ordered steps (true) or a bullet list of rules. */
  steps?: boolean;
  items: { key: string; params?: I18nParams }[];
  /** Extra paragraph after the list. */
  note?: string;
  cta?: { key: string; link: string };
  /** Shown only to these roles (null = guests). Omit for everyone. */
  for?: (string | null)[];
}

interface QuickLink {
  key: string;
  icon: string;
  link: string;
}

const CATEGORY_ORDER: FaqCategory[] = ['getting-started', 'booking', 'payments', 'consultation', 'records', 'account', 'privacy', 'doctors'];
const CATEGORY_ICON: Record<FaqCategory, string> = {
  'getting-started': 'rocket',
  booking: 'calendar-plus',
  payments: 'wallet',
  consultation: 'video',
  records: 'clipboard-list',
  account: 'circle-user',
  privacy: 'shield-check',
  doctors: 'stethoscope',
};
const TICKET_CATEGORIES: TicketCategory[] = ['booking', 'payment', 'account', 'technical', 'feedback', 'other'];
const MESSAGE_MAX = 1000;

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Splits text into plain and matching parts for <mark> highlighting (no innerHTML). */
export function highlightParts(text: string, terms: readonly string[]): Part[] {
  const useful = terms.filter((t) => t.length > 1);
  if (!useful.length) return [{ t: text, hit: false }];
  const re = new RegExp(`(${useful.map(escapeRe).sort((a, b) => b.length - a.length).join('|')})`, 'giu');
  return text
    .split(re)
    .filter(Boolean)
    .map((t) => ({ t, hit: useful.some((u) => u.toLocaleLowerCase() === t.toLocaleLowerCase()) }));
}

/** Help center: FAQ search, guides, contact form, tickets, emergency info, MediAssist and the tour. */
@Component({
  selector: 'me-help-page',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    TPipe,
    L10nPipe,
    DateTimePipe,
    Icon,
    PageHeader,
    SearchInput,
    Accordion,
    AccordionItem,
    EmptyState,
    FieldError,
    StatusBadge,
    SuccessCheck,
  ],
  templateUrl: './help-page.html',
  styleUrl: './help-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HelpPage {
  private readonly support = inject(SupportService);
  private readonly backend = inject(BackendService);
  private readonly server = inject(ServerStatus);
  protected readonly auth = inject(AuthService);
  protected readonly i18n = inject(I18nService);
  private readonly toast = inject(ToastService);
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);
  private readonly fb = inject(NonNullableFormBuilder);

  protected readonly role = this.auth.role;
  protected readonly policies = POLICIES;

  // ---- FAQ search -------------------------------------------------------------------
  protected readonly q = signal('');
  protected readonly cat = signal<FaqCategory | 'all'>('all');
  protected readonly terms = computed(() =>
    this.q()
      .trim()
      .toLocaleLowerCase()
      .split(/\s+/)
      .filter(Boolean),
  );
  private readonly faqs = computed(() => this.support.faqsFor(this.role()));
  private readonly matching = computed(() => {
    const terms = this.terms();
    if (!terms.length) return this.faqs();
    return this.faqs().filter((f) => {
      const hay = `${f.q.en} ${f.q.hi} ${f.a.en} ${f.a.hi} ${this.i18n.t(`help.cat.${f.category}`)}`.toLocaleLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  });
  protected readonly categories = computed(() => {
    const counts = new Map<FaqCategory, number>();
    for (const f of this.matching()) counts.set(f.category, (counts.get(f.category) ?? 0) + 1);
    const present = new Set(this.faqs().map((f) => f.category));
    return CATEGORY_ORDER.filter((c) => present.has(c)).map((c) => ({ id: c, icon: CATEGORY_ICON[c], count: counts.get(c) ?? 0 }));
  });
  protected readonly results = computed(() => {
    const cat = this.cat();
    const list = this.matching().filter((f) => cat === 'all' || f.category === cat);
    return [...list].sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category));
  });
  /** Searching with only a few answers opens them; the user can still toggle each. */
  protected readonly openIds = linkedSignal<ReadonlySet<string>>(() => {
    const r = this.results();
    return this.terms().length && r.length <= 5 ? new Set(r.map((f) => f.id)) : new Set();
  });
  protected readonly countText = computed(() => {
    const n = this.results().length;
    const q = this.q().trim();
    if (q) return n === 1 ? this.i18n.t('help.faq.count1For', { q }) : this.i18n.t('help.faq.countFor', { n, q });
    return n === 1 ? this.i18n.t('help.faq.count1') : this.i18n.t('help.faq.count', { n });
  });
  protected readonly popular = ['cancel', 'refund', 'video', 'records'] as const;
  /** Where a ticket is kept: on the server, or in this browser. */
  protected readonly contactNote = computed(() => (this.backend.isApi() ? 'help.contact.noteApi' : 'help.contact.note'));

  // ---- Guides -------------------------------------------------------------------------
  protected readonly guides = computed<Guide[]>(() => {
    const p = POLICIES;
    // With the server, data is kept there and video calls are real.
    const api = this.backend.isApi();
    const relay = api && this.backend.config()?.videoRelay === true;
    const role = this.role();
    const doctorsLink = role === 'patient' ? '/patient/doctors' : '/doctors';
    const all: Guide[] = [
      {
        id: 'booking',
        icon: 'calendar-plus',
        tone: 'teal',
        steps: true,
        items: [
          { key: 'help.g.booking.s1' },
          { key: 'help.g.booking.s2' },
          { key: 'help.g.booking.s3', params: { days: p.bookingWindowDays } },
          { key: 'help.g.booking.s4' },
          { key: 'help.g.booking.s5', params: { fee: p.platformFee } },
          { key: 'help.g.booking.s6', params: { hours: p.requestResponseHours } },
        ],
        cta: role === 'doctor' || role === 'admin' ? undefined : { key: 'help.g.booking.cta', link: doctorsLink },
        for: [null, 'patient', 'admin'],
      },
      {
        id: 'cancel',
        icon: 'calendar-x',
        tone: 'red',
        items: [
          { key: 'help.g.cancel.r1', params: { hours: p.freeCancelHours } },
          { key: 'help.g.cancel.r2', params: { pct: p.lateCancelRefundPercent } },
          { key: 'help.g.cancel.r3' },
          { key: 'help.g.cancel.r4' },
        ],
        note: 'help.g.cancel.how',
      },
      {
        id: 'reschedule',
        icon: 'calendar-clock',
        tone: 'amber',
        items: [
          { key: 'help.g.reschedule.r1', params: { n: p.maxReschedules } },
          { key: 'help.g.reschedule.r2', params: { hours: p.rescheduleCutoffHours } },
          { key: 'help.g.reschedule.r3' },
        ],
      },
      {
        id: 'video',
        icon: 'video',
        tone: 'blue',
        items: [
          { key: 'help.g.video.r1', params: { min: p.videoJoinEarlyMinutes } },
          { key: 'help.g.video.r2' },
          { key: relay ? 'help.g.video.r3Relay' : api ? 'help.g.video.r3Api' : 'help.g.video.r3' },
          { key: 'help.g.video.r4' },
        ],
      },
      {
        id: 'doctor',
        icon: 'stethoscope',
        tone: 'purple',
        items: [
          { key: 'help.g.doctor.r1' },
          { key: 'help.g.doctor.r2', params: { hours: p.requestResponseHours } },
          { key: 'help.g.doctor.r3' },
        ],
        for: ['doctor', 'admin'],
      },
      {
        id: 'records',
        icon: 'clipboard-list',
        tone: 'green',
        items: [{ key: 'help.g.records.r1' }, { key: 'help.g.records.r2' }, { key: api ? 'help.g.records.r3Api' : 'help.g.records.r3' }],
        for: [null, 'patient', 'admin'],
      },
      {
        id: 'account',
        icon: 'circle-user',
        tone: 'navy',
        items: [{ key: 'help.g.account.r1' }, { key: 'help.g.account.r2' }, { key: 'help.g.account.r3' }],
      },
      {
        id: 'app',
        icon: 'sliders-horizontal',
        tone: 'pink',
        items: [{ key: 'help.g.app.r1' }, { key: 'help.g.app.r2' }, { key: 'help.g.app.r3' }, { key: 'help.g.app.r4' }],
        cta: role ? { key: 'help.g.app.settings', link: `/${role}/settings` } : undefined,
      },
    ];
    return all.filter((g) => !g.for || g.for.includes(role));
  });

  // ---- Side cards -------------------------------------------------------------------------
  protected readonly hospitalsLink = computed(() => (this.role() === 'patient' ? '/patient/hospitals' : '/hospitals'));
  protected readonly quickLinks = computed<QuickLink[]>(() => {
    switch (this.role()) {
      case 'patient':
        return [
          { key: 'help.links.appointments', icon: 'calendar', link: '/patient/appointments' },
          { key: 'help.links.payments', icon: 'wallet', link: '/patient/payments' },
          { key: 'help.links.records', icon: 'clipboard-list', link: '/patient/records' },
          { key: 'help.links.settings', icon: 'accessibility', link: '/patient/settings' },
        ];
      case 'doctor':
        return [
          { key: 'help.links.requests', icon: 'inbox', link: '/doctor/requests' },
          { key: 'help.links.availability', icon: 'calendar-clock', link: '/doctor/availability' },
          { key: 'help.links.appointments', icon: 'calendar', link: '/doctor/appointments' },
          { key: 'help.links.settings', icon: 'accessibility', link: '/doctor/settings' },
        ];
      case 'admin':
        return [
          { key: 'help.links.users', icon: 'users', link: '/admin/users' },
          { key: 'help.links.activity', icon: 'activity', link: '/admin/activity' },
          { key: 'help.links.settings', icon: 'accessibility', link: '/admin/settings' },
        ];
      default:
        return [
          { key: 'nav.findDoctors', icon: 'stethoscope', link: '/doctors' },
          { key: 'help.links.hospitals', icon: 'hospital', link: '/hospitals' },
          { key: 'nav.login', icon: 'log-in', link: '/login' },
        ];
    }
  });

  // ---- Contact form ------------------------------------------------------------------------
  protected readonly ticketCategories = TICKET_CATEGORIES;
  protected readonly messageMax = MESSAGE_MAX;
  protected readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    email: ['', [Validators.required, Validators.email, Validators.maxLength(120)]],
    category: ['booking' as TicketCategory, Validators.required],
    subject: ['', [Validators.required, Validators.minLength(4), Validators.maxLength(120)]],
    message: ['', [Validators.required, Validators.minLength(15), Validators.maxLength(MESSAGE_MAX)]],
  });
  protected readonly messageLength = toSignal(this.form.controls.message.valueChanges, { initialValue: '' });
  protected readonly busy = signal(false);
  protected readonly submitted = signal(false);
  protected readonly sent = signal<SupportTicket | null>(null);
  protected readonly myTickets = this.support.mine;

  constructor() {
    // Prefill name and email from the signed-in user (without overwriting edits).
    effect(() => {
      const u = this.auth.user();
      untracked(() => {
        const c = this.form.controls;
        if (u && !c.name.dirty) c.name.setValue(u.name);
        if (u && !c.email.dirty) c.email.setValue(u.email);
      });
    });
    // With the server: the signed-in account's earlier tickets (the list stays hidden if they can't be read),
    // read again when the server answers after it couldn't be reached.
    effect(() => {
      this.server.back();
      if (this.auth.user()?.id) untracked(() => void this.support.loadMine().catch(() => undefined));
    });
  }

  // ---- FAQ actions ---------------------------------------------------------------------------
  protected parts(text: string): Part[] {
    return highlightParts(text, this.terms());
  }

  protected categoryIcon(c: FaqCategory): string {
    return CATEGORY_ICON[c];
  }

  protected isOpen(id: string): boolean {
    return this.openIds().has(id);
  }

  protected setOpen(f: FaqItem, open: boolean): void {
    this.openIds.update((s) => {
      const next = new Set(s);
      if (open) next.add(f.id);
      else next.delete(f.id);
      return next;
    });
  }

  protected search(term: string): void {
    this.cat.set('all');
    this.q.set(this.i18n.t(`help.search.tag.${term}`));
  }

  protected clearSearch(): void {
    this.q.set('');
    this.cat.set('all');
  }

  protected goToContact(): void {
    const el = this.doc.getElementById('help-contact');
    el?.scrollIntoView({ block: 'start' });
    this.doc.getElementById('help-subject')?.focus({ preventScroll: true });
  }

  // ---- Side actions ----------------------------------------------------------------------------
  protected tour(): void {
    restartTour(this.injector);
  }

  protected askAssistant(): void {
    openAssistant(this.injector);
  }

  // ---- Contact submit ---------------------------------------------------------------------------
  protected async submit(): Promise<void> {
    this.submitted.set(true);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      queueMicrotask(() => this.doc.querySelector<HTMLElement>('#help-form .ng-invalid:not(form)')?.focus());
      return;
    }
    this.busy.set(true);
    try {
      const v = this.form.getRawValue();
      const ticket = await this.support.create({
        name: v.name.trim(),
        email: v.email.trim(),
        category: v.category,
        subject: v.subject.trim(),
        message: v.message.trim(),
      });
      this.sent.set(ticket);
      this.toast.success(this.i18n.t('help.sent.toast', { ref: ticket.reference }), this.i18n.t(this.contactNote()));
      this.form.controls.subject.reset('');
      this.form.controls.message.reset('');
      this.submitted.set(false);
      setTimeout(() => this.doc.getElementById('help-sent-title')?.focus(), 50);
    } catch (err) {
      showServerErrors(this.form, err);
      // The server says why (a guest past the limit, a field it refused, or no connection).
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('help.f.failed'));
    } finally {
      this.busy.set(false);
    }
  }

  protected another(): void {
    this.sent.set(null);
    setTimeout(() => this.doc.getElementById('help-subject')?.focus(), 50);
  }
}
