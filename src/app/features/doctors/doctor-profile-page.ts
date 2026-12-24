import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, input, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ServerStatus } from '@core/api/server-status';
import { ClockService } from '@core/clock.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { Breakpoints } from '@core/media';
import { POLICIES } from '@core/policies';
import { ToastService } from '@core/toast.service';
import type { ConsultMode, DayKey, Doctor, ISODate, Review, TimeHM } from '@models';
import { AuthService } from '@services/auth.service';
import { DbService, isApiError } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { ReviewService } from '@services/review.service';
import { CountUp } from '@shared/directives/count-up';
import { Reveal } from '@shared/directives/reveal';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { Calendar } from '@shared/ui/calendar';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Rating } from '@shared/ui/rating';
import { Segmented, SegmentOption } from '@shared/ui/segmented';
import { SlotPicker } from '@shared/ui/slot-picker';
import { TabItem, TabPanel, Tabs } from '@shared/ui/tabs';
import { Tooltip } from '@shared/ui/tooltip';
import { addDays, dayKeyOf } from '@shared/utils/dates';
import { formatDate, formatINR, formatNumber, formatTime12 } from '@shared/utils/format';
import { DoctorCard } from './doctor-card';
import { CityNamePipe, LangNamePipe, defaultMode } from './doctor-pipes';
import './doctors.i18n';

type ProfileTab = 'about' | 'clinic' | 'reviews';
type ReviewSort = 'newest' | 'highest' | 'lowest';

const TABS: readonly ProfileTab[] = ['about', 'clinic', 'reviews'];
const WEEK: readonly DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const REVIEW_PAGE = 5;

interface HoursRow {
  key: DayKey;
  label: string;
  ranges: string[];
  today: boolean;
}

/** Public doctor profile with availability, clinic details, fees and reviews. */
@Component({
  selector: 'me-doctor-profile-page',
  imports: [
    RouterLink,
    CountUp,
    Reveal,
    Calendar,
    DoctorCard,
    DoctorPortrait,
    EmptyState,
    Icon,
    Rating,
    Segmented,
    SlotPicker,
    Tabs,
    TabPanel,
    Tooltip,
    TPipe,
    L10nPipe,
    LangNamePipe,
    CityNamePipe,
    ...FORMAT_PIPES,
  ],
  templateUrl: './doctor-profile-page.html',
  styleUrl: './doctor-profile-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorProfilePage {
  private readonly doctors = inject(DoctorService);
  private readonly reviewService = inject(ReviewService);
  private readonly server = inject(ServerStatus);
  private readonly db = inject(DbService);
  private readonly clock = inject(ClockService);
  private readonly i18n = inject(I18nService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);
  protected readonly bp = inject(Breakpoints);

  /** Route param :id (component input binding). */
  readonly id = input('');

  private readonly bookPanel = viewChild<ElementRef<HTMLElement>>('bookPanel');

  protected readonly policies = POLICIES;
  /** With the server, once the full profile has been read (a search result has less). */
  protected readonly ready = computed(() => this.db.ready() && this.doctors.profileRead(this.id()));
  protected readonly inPatientArea = this.router.url.startsWith('/patient');
  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });

  /** Only active doctors have a public profile. */
  protected readonly doctor = computed<Doctor | undefined>(() => {
    const d = this.doctors.byId(this.id());
    return d?.status === 'active' ? d : undefined;
  });
  protected readonly spec = computed(() => this.doctors.specialization(this.doctor()?.specializationId));
  protected readonly hospital = computed(() => this.doctors.hospital(this.doctor()?.hospitalId));

  protected readonly searchBase = computed(() => (this.auth.role() === 'patient' ? '/patient/doctors' : '/doctors'));
  protected readonly hospitalsLink = computed(() => (this.auth.role() === 'patient' ? '/patient/hospitals' : '/hospitals'));
  protected readonly bookLink = computed(() => `/patient/book/${this.doctor()?.id ?? ''}`);

  protected readonly crumbs = computed(() => {
    const items: { label: string; link?: string | unknown[]; params?: Record<string, string> }[] = [
      this.inPatientArea
        ? { label: this.i18n.t('nav.dashboard'), link: '/patient/dashboard' }
        : { label: this.i18n.t('nav.home'), link: '/' },
      { label: this.i18n.t('nav.findDoctors'), link: this.searchBase() },
    ];
    const spec = this.spec();
    if (spec) items.push({ label: this.i18n.l(spec.name), link: this.searchBase(), params: { specialization: spec.id } });
    items.push({ label: this.doctor()?.name ?? this.i18n.t('doctors.profile.notFound') });
    return items;
  });

  // ---- Tabs (kept in ?tab=) -----------------------------------------------------

  protected readonly tab = linkedSignal<ProfileTab>(() => {
    const t = this.params().get('tab') as ProfileTab | null;
    return t && TABS.includes(t) ? t : 'about';
  });
  protected readonly tabs = computed<TabItem[]>(() => [
    { id: 'about', label: this.i18n.t('doctors.tab.about'), icon: 'user-round' },
    { id: 'clinic', label: this.i18n.t('doctors.tab.clinic'), icon: 'hospital' },
    { id: 'reviews', label: this.i18n.t('doctors.tab.reviews'), icon: 'star', count: this.reviews().length || null },
  ]);

  protected setTab(id: string | null): void {
    const tab = TABS.find((t) => t === id) ?? 'about';
    this.tab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'about' ? null : tab },
      queryParamsHandling: 'merge',
      replaceUrl: true,
      scroll: 'manual',
    });
  }

  // ---- Stats ------------------------------------------------------------------------

  protected readonly numFormat = computed(() => {
    const lang = this.i18n.lang();
    return (n: number) => formatNumber(Math.round(n), lang);
  });
  protected readonly ratingFormat = computed(() => {
    const lang = this.i18n.lang();
    return (n: number) => formatNumber(n, lang, 1);
  });

  // ---- Booking panel ----------------------------------------------------------------

  protected readonly today = this.clock.today;
  protected readonly maxDate = computed(() => addDays(this.today(), POLICIES.bookingWindowDays - 1));

  protected readonly mode = linkedSignal<ConsultMode>(() => {
    const d = this.doctor();
    if (!d) return 'in-person';
    const asked = this.params().get('mode') as ConsultMode | null;
    return asked && d.modes.includes(asked) ? asked : defaultMode(d);
  });
  protected readonly modeOptions = computed<SegmentOption[]>(() => {
    const d = this.doctor();
    return [
      { value: 'in-person', label: this.i18n.t('doctors.inClinic'), icon: 'hospital', disabled: !d?.modes.includes('in-person') },
      { value: 'video', label: this.i18n.t('doctors.video'), icon: 'video', disabled: !d?.modes.includes('video') },
    ];
  });
  protected readonly fee = computed(() => {
    const d = this.doctor();
    return d ? this.doctors.feeFor(d, this.mode()) : 0;
  });

  protected readonly availability = computed(() => {
    const d = this.doctor();
    this.clock.now();
    return d ? this.doctors.availability(d.id, this.today(), POLICIES.bookingWindowDays) : [];
  });
  /** With the server: the profile, the calendar's days and the chosen day's slots are read as they are shown. */
  private readonly profileLoad = effect(() => {
    const id = this.id();
    if (id) untracked(() => void this.doctors.loadProfile(id).catch((err: unknown) => this.loadFailed(err)));
  });
  private readonly doctorId = computed(() => this.doctor()?.id);
  private readonly daysLoad = effect((onCleanup) => {
    const id = this.doctorId();
    const from = this.today();
    if (!id) return;
    this.doctors.timesVersion(id);
    const ctrl = new AbortController();
    onCleanup(() => ctrl.abort());
    untracked(() => void this.doctors.loadAvailability(id, from, POLICIES.bookingWindowDays, ctrl.signal).catch(() => undefined));
  });
  private readonly slotsLoad = effect((onCleanup) => {
    const id = this.doctorId();
    const date = this.date();
    if (!id || !date) return;
    this.doctors.timesVersion(id);
    const ctrl = new AbortController();
    onCleanup(() => ctrl.abort());
    untracked(() => void this.doctors.loadSlots(id, date, ctrl.signal).catch(() => undefined));
  });
  protected readonly daysFailed = computed(() => {
    const id = this.doctorId();
    return !!id && this.doctors.daysFailed(id);
  });
  protected readonly slotsFailed = computed(() => {
    const id = this.doctorId();
    const date = this.date();
    return !!id && !!date && this.doctors.slotsFailed(id, date);
  });
  protected readonly timesFailed = computed(() => this.daysFailed() || this.slotsFailed());
  protected readonly daysLoading = computed(() => {
    const id = this.doctorId();
    return !!id && !this.doctors.daysRead(id) && !this.daysFailed();
  });
  protected readonly slotsLoading = computed(() => {
    const id = this.doctorId();
    const date = this.date();
    return !!id && !!date && !this.doctors.slotsRead(id, date) && !this.slotsFailed();
  });

  /** After the server couldn't be reached: reads the doctor's days and times again. */
  protected retryTimes(): void {
    const id = this.doctorId();
    if (id) this.doctors.retryTimes(id);
  }
  protected readonly firstFreeDay = computed<ISODate | null>(() => this.availability().find((a) => a.free > 0)?.date ?? null);
  protected readonly date = linkedSignal<ISODate | null>(() => this.firstFreeDay());
  protected readonly slots = computed(() => {
    const d = this.doctor();
    const date = this.date();
    this.clock.now();
    return d && date ? this.doctors.slots(d.id, date) : [];
  });
  protected readonly time = linkedSignal<ISODate | null, TimeHM | null>({ source: this.date, computation: () => null });
  /** First free slots overall, offered as one-tap picks. */
  protected readonly quickSlots = computed(() => {
    const d = this.doctor();
    this.clock.now();
    return d ? this.doctors.nextSlots(d.id, 3) : [];
  });

  protected readonly bookParams = computed(() => {
    const params: Record<string, string> = { mode: this.mode() };
    const date = this.date();
    const time = this.time();
    if (date) params['date'] = date;
    if (date && time) params['time'] = time;
    return params;
  });

  protected readonly selectedLabel = computed(() => {
    const date = this.date();
    const time = this.time();
    if (!date || !time) return '';
    const lang = this.i18n.lang();
    return this.i18n.t('doctors.profile.selectedSlot', { date: formatDate(date, 'medium', lang), time: formatTime12(time, lang) });
  });

  protected pickQuick(date: ISODate, time: TimeHM): void {
    this.date.set(date);
    this.time.set(time);
  }

  protected setMode(value: string | null): void {
    if (value === 'in-person' || value === 'video') this.mode.set(value);
  }

  private loadFailed(err: unknown): void {
    this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
  }

  protected scrollToBooking(): void {
    const el = this.bookPanel()?.nativeElement;
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.focus({ preventScroll: true });
  }

  // ---- Clinic & hours ---------------------------------------------------------------

  protected readonly hours = computed<HoursRow[]>(() => {
    const d = this.doctor();
    if (!d) return [];
    const lang = this.i18n.lang();
    const today = this.today();
    const todayKey = dayKeyOf(today);
    // A date for each weekday in the coming week gives localised day names.
    const dates = new Map<DayKey, ISODate>();
    for (let i = 0; i < 7; i++) {
      const iso = addDays(today, i);
      dates.set(dayKeyOf(iso), iso);
    }
    return WEEK.map((key) => ({
      key,
      label: formatDate(dates.get(key)!, 'weekday', lang),
      ranges: (d.schedule[key] ?? []).map((r) => `${formatTime12(r.start, lang)} – ${formatTime12(r.end, lang)}`),
      today: key === todayKey,
    }));
  });

  protected readonly leave = computed(() => {
    const d = this.doctor();
    if (!d) return '';
    const lang = this.i18n.lang();
    const upcoming = d.blockedDates.filter((x) => x >= this.today()).sort().slice(0, 4);
    return upcoming.map((x) => formatDate(x, 'dayMonth', lang)).join(', ');
  });

  protected readonly platformFee = computed(() => formatINR(POLICIES.platformFee, this.i18n.lang()));

  // ---- Reviews ----------------------------------------------------------------------

  /** With the server: reads the doctor's reviews, and the account's helpful votes, for each doctor shown, and again when the server is back. */
  private readonly shownId = computed(() => this.doctor()?.id);
  private readonly reviewsRead = effect(() => {
    this.server.back();
    const id = this.shownId();
    if (id) untracked(() => void this.reviewService.loadForDoctor(id).catch(() => undefined));
  });
  protected readonly reviews = computed<Review[]>(() => {
    const d = this.doctor();
    return d ? this.reviewService.forDoctor(d.id) : [];
  });
  protected readonly distribution = computed(() => {
    const d = this.doctor();
    return d ? this.reviewService.distribution(d.id) : [];
  });
  protected readonly distTotal = computed(() => this.distribution().reduce((sum, x) => sum + x.count, 0));
  protected readonly reviewSort = signal<ReviewSort>('newest');
  protected readonly reviewLimit = signal(REVIEW_PAGE);
  protected readonly sortedReviews = computed(() => {
    const list = [...this.reviews()];
    switch (this.reviewSort()) {
      case 'highest':
        return list.sort((a, b) => b.rating - a.rating || b.date.localeCompare(a.date));
      case 'lowest':
        return list.sort((a, b) => a.rating - b.rating || b.date.localeCompare(a.date));
      default:
        return list;
    }
  });
  protected readonly visibleReviews = computed(() => this.sortedReviews().slice(0, this.reviewLimit()));
  protected readonly reviewSortOptions = computed<SegmentOption[]>(() => [
    { value: 'newest', label: this.i18n.t('doctors.reviews.newest') },
    { value: 'highest', label: this.i18n.t('doctors.reviews.highest') },
    { value: 'lowest', label: this.i18n.t('doctors.reviews.lowest') },
  ]);
  /** Reviews this account marked as helpful (one vote each). */
  protected readonly helpful = this.reviewService.voted;
  /** Its own reviews, and those of its own profile, show the count without the button. */
  protected canVote(r: Review): boolean {
    return this.reviewService.canVote(r);
  }

  protected setReviewSort(value: string | null): void {
    if (value === 'newest' || value === 'highest' || value === 'lowest') {
      this.reviewSort.set(value);
      this.reviewLimit.set(REVIEW_PAGE);
    }
  }

  protected async markHelpful(review: Review): Promise<void> {
    if (this.helpful().has(review.id)) return;
    try {
      await this.reviewService.markHelpful(review.id);
      this.toast.success(this.i18n.t('doctors.reviews.thanks'));
    } catch (err) {
      // Such as signed out, or the account's own review.
      this.toast.error(isApiError(err) ? this.i18n.l(err.text) : this.i18n.t('error.generic'));
    }
  }

  protected showMoreReviews(): void {
    this.reviewLimit.update((n) => n + REVIEW_PAGE);
  }

  protected barLabel(stars: number, count: number): string {
    return this.i18n.t('doctors.reviews.bar', { stars, count });
  }

  // ---- Similar doctors and share ----------------------------------------------------

  protected readonly similar = computed(() => {
    const d = this.doctor();
    if (!d) return [];
    return this.doctors
      .bySpecialization(d.specializationId)
      .filter((x) => x.id !== d.id && x.status === 'active')
      .sort((a, b) => b.rating - a.rating)
      .slice(0, 3);
  });

  protected async share(): Promise<void> {
    const d = this.doctor();
    if (!d) return;
    const url = `${location.origin}/doctors/${d.id}`;
    try {
      await navigator.clipboard.writeText(url);
      this.toast.success(this.i18n.t('doctors.profile.linkCopied'), url);
    } catch {
      this.toast.error(this.i18n.t('doctors.profile.copyFailed'), url);
    }
  }
}
