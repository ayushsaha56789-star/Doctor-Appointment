import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BackendService } from '@core/api/backend.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { Breakpoints } from '@core/media';
import type { Doctor, L10n, Specialization } from '@models';
import { AuthService } from '@services/auth.service';
import { DbService, isApiError } from '@services/db.service';
import { DoctorService, DoctorSort, SearchPage } from '@services/doctor.service';
import { PatientService } from '@services/patient.service';
import { FORMAT_PIPES } from '@shared/pipes/format.pipes';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { Modal } from '@shared/ui/modal';
import { Crumb, PageHeader } from '@shared/ui/page-header';
import { Pagination, pageSlice } from '@shared/ui/pagination';
import { SearchInput } from '@shared/ui/search-input';
import { formatINR, formatNumber } from '@shared/utils/format';
import { DoctorCard } from './doctor-card';
import { DoctorFilters } from './doctor-filters';
import { cityName, langName } from './doctor-pipes';
import {
  EMPTY_SEARCH,
  FilterKey,
  PAGE_SIZE,
  SORTS,
  SearchState,
  activeKeys,
  parseSearch,
  runSearch,
  toFilters,
  toParams,
  without,
} from './search-state';
import './doctors.i18n';

/** How long the filter sheet waits after a change before counting its results with the server. */
const DRAFT_COUNT_DELAY_MS = 300;

interface ActiveChip {
  key: FilterKey;
  label: string;
}

/** Find Doctors: search, filters and sorting, all kept in the URL. */
@Component({
  selector: 'me-doctor-search-page',
  imports: [
    RouterLink,
    DoctorCard,
    DoctorFilters,
    EmptyState,
    Icon,
    Modal,
    PageHeader,
    Pagination,
    SearchInput,
    TPipe,
    L10nPipe,
    ...FORMAT_PIPES,
  ],
  templateUrl: './doctor-search-page.html',
  styleUrl: './doctor-search-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorSearchPage {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly doctors = inject(DoctorService);
  private readonly db = inject(DbService);
  private readonly i18n = inject(I18nService);
  private readonly auth = inject(AuthService);
  private readonly patients = inject(PatientService);
  protected readonly bp = inject(Breakpoints);

  private readonly resultsTop = viewChild<ElementRef<HTMLElement>>('resultsTop');

  protected readonly pageSize = PAGE_SIZE;
  protected readonly sorts = SORTS;
  protected readonly inPatientArea = this.router.url.startsWith('/patient');
  /** With the server, it searches; without, the browser-only data is searched here. */
  private readonly withServer = inject(BackendService).isApi();

  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  protected readonly state = computed(() => parseSearch(this.params()));
  /** "Book for <family member>" from the family page: `?memberId=` (patients only). */
  protected readonly member = computed(() => {
    const id = this.params().get('memberId');
    if (!id || this.auth.role() !== 'patient') return undefined;
    return this.patients.people().find((p) => p.memberId === id);
  });

  /** Without the server: every match. */
  private readonly matches = computed(() => (this.withServer ? [] : runSearch(this.doctors, this.state())));
  /** With the server: the page it last sent, kept on screen while the next one loads. */
  private readonly found = signal<SearchPage | null>(null);
  protected readonly searching = signal(false);
  /** With the server: why the search failed, until one succeeds. */
  protected readonly failed = signal<L10n | null>(null);
  private readonly attempt = signal(0);

  protected readonly ready = computed(() => this.db.ready() && (!this.withServer || this.found() !== null || this.failed() !== null));
  protected readonly total = computed(() => (this.withServer ? (this.found()?.total ?? 0) : this.matches().length));
  protected readonly pageCount = computed(() => Math.max(1, Math.ceil(this.total() / PAGE_SIZE)));
  protected readonly page = computed(() => {
    const found = this.found();
    return this.withServer && found ? found.page + 1 : Math.min(this.state().page, this.pageCount());
  });
  protected readonly visible = computed<Doctor[]>(() => {
    if (!this.withServer) return pageSlice(this.matches(), this.page(), PAGE_SIZE);
    return (this.found()?.ids ?? []).flatMap((id) => this.doctors.byId(id) ?? []);
  });

  protected readonly chips = computed<ActiveChip[]>(() => {
    const s = this.state();
    return activeKeys(s).map((key) => ({ key, label: this.chipLabel(key, s) }));
  });
  protected readonly filterCount = computed(() => this.chips().filter((c) => c.key !== 'q').length);

  protected readonly countLabel = computed(() => {
    const n = this.total();
    if (!n) return this.i18n.t('doctors.resultsNone');
    if (n === 1) return this.i18n.t('doctors.resultsOne');
    return this.i18n.t('doctors.results', { n: formatNumber(n, this.i18n.lang()) });
  });

  protected readonly crumbs = computed<Crumb[]>(() => [
    this.inPatientArea
      ? { label: this.i18n.t('nav.dashboard'), link: '/patient/dashboard' }
      : { label: this.i18n.t('nav.home'), link: '/' },
    { label: this.i18n.t('nav.findDoctors') },
  ]);

  protected readonly specsLink = computed(() => (this.auth.role() === 'patient' ? '/patient/specializations' : '/specializations'));

  /** Specialties with the most doctors, offered when nothing matches. */
  protected readonly popular = computed<{ spec: Specialization; count: number }[]>(() =>
    this.doctors
      .specializations()
      .map((spec) => ({ spec, count: this.doctors.countFor(spec.id) }))
      .filter((x) => x.count > 0 && x.spec.id !== this.state().specialization)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6),
  );

  // Mobile filter sheet works on a draft that is applied in one go.
  protected readonly drawerOpen = signal(false);
  protected readonly draft = signal<SearchState>(EMPTY_SEARCH);
  /** With the server: how many the filter sheet's draft finds, once counted. */
  private readonly draftTotal = signal<number | null>(null);
  protected readonly draftCount = computed(() =>
    this.withServer ? (this.draftTotal() ?? this.total()) : runSearch(this.doctors, this.draft()).length,
  );
  protected readonly draftLabel = computed(() => {
    const n = this.draftCount();
    if (!n) return this.i18n.t('doctors.filter.showNone');
    if (n === 1) return this.i18n.t('doctors.filter.showOne');
    return this.i18n.t('doctors.filter.show', { n: formatNumber(n, this.i18n.lang()) });
  });
  protected readonly draftHasFilters = computed(() => activeKeys(this.draft()).some((k) => k !== 'q'));

  constructor() {
    if (!this.withServer) return;
    // Each change of the search (or a retry) asks the server again; an answer that
    // arrives after the next change is dropped.
    effect((onCleanup) => {
      const s = this.state();
      this.attempt();
      const ctrl = new AbortController();
      onCleanup(() => ctrl.abort());
      untracked(() => void this.find(s, ctrl.signal));
    });
    // The filter sheet's "Show N doctors", counted once its draft stops changing.
    effect((onCleanup) => {
      if (!this.drawerOpen()) return;
      const draft = this.draft();
      const ctrl = new AbortController();
      const timer = setTimeout(() => {
        this.doctors.searchPage(toFilters(draft), 0, 1, ctrl.signal).then(
          (res) => this.draftTotal.set(res.total),
          () => undefined,
        );
      }, DRAFT_COUNT_DELAY_MS);
      onCleanup(() => {
        clearTimeout(timer);
        ctrl.abort();
      });
    });
  }

  protected retry(): void {
    this.attempt.update((n) => n + 1);
  }

  private async find(s: SearchState, signal: AbortSignal): Promise<void> {
    this.searching.set(true);
    try {
      const filters = toFilters(s);
      let res = await this.doctors.searchPage(filters, s.page - 1, PAGE_SIZE, signal);
      // A page past the end (an old link, or fewer results now): show the last one.
      const last = Math.max(0, Math.ceil(res.total / PAGE_SIZE) - 1);
      if (res.page > last && res.total > 0) res = await this.doctors.searchPage(filters, last, PAGE_SIZE, signal);
      if (signal.aborted) return;
      this.found.set(res);
      this.failed.set(null);
    } catch (err) {
      if (signal.aborted) return;
      this.failed.set(isApiError(err) ? err.text : { en: this.i18n.t('error.generic'), hi: this.i18n.t('error.generic') });
    } finally {
      if (!signal.aborted) this.searching.set(false);
    }
  }

  // ---- Actions ---------------------------------------------------------------

  protected setQuery(q: string): void {
    const s = this.state();
    if (q.trim() === s.q.trim()) return;
    this.go({ ...s, q, page: 1 }, true);
  }

  protected submitQuery(q: string): void {
    const s = this.state();
    if (q.trim() === s.q.trim()) return;
    this.go({ ...s, q, page: 1 });
  }

  protected applyFilters(next: SearchState): void {
    this.go({ ...next, page: 1 });
  }

  protected setSort(e: Event): void {
    const sort = (e.target as HTMLSelectElement).value as DoctorSort;
    this.go({ ...this.state(), sort, page: 1 });
  }

  protected setPage(page: number): void {
    if (page === this.page()) return;
    this.go({ ...this.state(), page });
    this.resultsTop()?.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected remove(key: FilterKey): void {
    this.go(without(this.state(), key));
  }

  /** Clears every filter but keeps the search text and the sort. */
  protected clearFilters(): void {
    const s = this.state();
    this.go({ ...EMPTY_SEARCH, q: s.q, sort: s.sort });
  }

  protected clearAll(): void {
    this.go({ ...EMPTY_SEARCH, sort: this.state().sort });
  }

  protected openDrawer(): void {
    this.draftTotal.set(null);
    this.draft.set(this.state());
    this.drawerOpen.set(true);
  }

  protected resetDraft(): void {
    const d = this.draft();
    this.draft.set({ ...EMPTY_SEARCH, q: d.q, sort: d.sort });
  }

  protected applyDraft(): void {
    this.drawerOpen.set(false);
    this.go({ ...this.draft(), page: 1 });
  }

  protected removeLabel(chip: ActiveChip): string {
    return this.i18n.t('doctors.filter.remove', { label: chip.label });
  }

  private go(next: SearchState, replaceUrl = false): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      // Keep the raw param: the family list may not have loaded yet.
      queryParams: { ...toParams(next), memberId: this.params().get('memberId') },
      replaceUrl,
      scroll: 'manual',
    });
  }

  private chipLabel(key: FilterKey, s: SearchState): string {
    const lang = this.i18n.lang();
    switch (key) {
      case 'q':
        return `“${s.q.trim()}”`;
      case 'specialization': {
        const spec = this.doctors.specialization(s.specialization);
        return spec ? this.i18n.l(spec.name) : s.specialization;
      }
      case 'city':
        return cityName(this.i18n, s.city);
      case 'hospital':
        return this.doctors.hospital(s.hospital)?.name ?? s.hospital;
      case 'mode':
        return this.i18n.t(`mode.${s.mode}`);
      case 'avail':
        return this.i18n.t(`doctors.availChip.${s.avail}`);
      case 'exp':
        return this.i18n.t('doctors.chip.exp', { n: s.exp });
      case 'fee':
        return this.i18n.t('doctors.chip.fee', { fee: formatINR(s.fee, lang) });
      case 'rating':
        return this.i18n.t('doctors.filter.ratingPlus', { n: formatNumber(s.rating, lang, 1) });
      case 'gender':
        return this.i18n.t(`doctors.chip.${s.gender}`);
      case 'lang':
        return this.i18n.t('doctors.chip.lang', { lang: langName(this.i18n, s.lang) });
    }
  }
}
