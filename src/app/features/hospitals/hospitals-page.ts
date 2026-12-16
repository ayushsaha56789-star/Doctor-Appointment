import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { ClockService } from '@core/clock.service';
import { I18nService } from '@core/i18n/i18n.service';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { mediaSignal } from '@core/media';
import { SettingsService } from '@core/settings.service';
import type { Hospital, HospitalKind, L10n } from '@models';
import { AuthService } from '@services/auth.service';
import { DbService } from '@services/db.service';
import { DoctorService } from '@services/doctor.service';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { Rating } from '@shared/ui/rating';
import { SearchInput } from '@shared/ui/search-input';
import { SegmentOption, Segmented } from '@shared/ui/segmented';
import { Skeleton } from '@shared/ui/skeleton';
import { type LatLng, directionsUrl, distanceKm, distanceText, hoursLabel, isOpenNow } from './geo';
import { HospitalMap, type MapItem } from './hospital-map';
import './hospitals.i18n';

type SortKey = 'distance' | 'rating' | 'name';
type LocState = 'idle' | 'locating' | 'on' | 'denied' | 'timeout' | 'unavailable' | 'unsupported';

interface Row extends MapItem {
  departments: L10n[];
  hours: string;
  doctorCount: number;
}

const KIND_ORDER: HospitalKind[] = ['multi-specialty', 'clinic', 'diagnostic', 'maternity', 'eye-care', 'dental'];
const KIND_ICON: Record<HospitalKind, string> = {
  'multi-specialty': 'hospital',
  clinic: 'stethoscope',
  diagnostic: 'microscope',
  maternity: 'baby',
  'eye-care': 'eye',
  dental: 'tooth',
};
const LOC_ERROR: Partial<Record<LocState, string>> = {
  denied: 'hosp.loc.denied',
  timeout: 'hosp.loc.timeout',
  unavailable: 'hosp.loc.unavailable',
  unsupported: 'hosp.loc.unsupported',
};

function norm(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
}

/** Hospitals & clinics: search, filters, a Leaflet map synced with the list, and distance from you. */
@Component({
  selector: 'me-hospitals-page',
  imports: [RouterLink, TPipe, L10nPipe, Icon, PageHeader, SearchInput, Segmented, Skeleton, EmptyState, Rating, HospitalMap],
  templateUrl: './hospitals-page.html',
  styleUrl: './hospitals-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HospitalsPage {
  private readonly doctors = inject(DoctorService);
  private readonly auth = inject(AuthService);
  private readonly db = inject(DbService);
  private readonly clock = inject(ClockService);
  private readonly settings = inject(SettingsService);
  protected readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);
  private readonly injector = inject(Injector);
  private readonly doc = inject(DOCUMENT);
  private readonly mapCmp = viewChild(HospitalMap);

  /** `?hospital=<id>` from doctor profiles: select, highlight and show that place. */
  private readonly linkedId = toSignal(this.route.queryParamMap.pipe(map((p) => p.get('hospital'))), {
    initialValue: this.route.snapshot.queryParamMap.get('hospital'),
  });
  private handledLink: string | null = null;

  protected readonly ready = this.db.ready;
  protected readonly desktop = mediaSignal('(min-width: 1024px)');

  // ---- Filters -------------------------------------------------------------------
  protected readonly q = signal(this.route.snapshot.queryParamMap.get('q') ?? '');
  protected readonly kind = signal<HospitalKind | 'all'>('all');
  protected readonly emergencyOnly = signal(this.route.snapshot.queryParamMap.get('emergency') === '1');
  protected readonly openNow = signal(false);
  protected readonly sort = signal<SortKey>('rating');
  protected readonly view = signal<'list' | 'map'>('list');
  protected readonly selected = signal<string | null>(null);
  protected readonly hovered = signal<string | null>(null);
  protected readonly expanded = signal<ReadonlySet<string>>(new Set());

  // ---- Location --------------------------------------------------------------------
  protected readonly loc = signal<LatLng | null>(null);
  protected readonly locState = signal<LocState>('idle');
  protected readonly locError = computed(() => LOC_ERROR[this.locState()] ?? null);
  private destroyed = false;

  protected readonly doctorsLink = computed(() => (this.auth.role() === 'patient' ? '/patient/doctors' : '/doctors'));

  protected readonly viewOptions = computed<SegmentOption[]>(() => [
    { value: 'list', label: this.i18n.t('hosp.view.list'), icon: 'list' },
    { value: 'map', label: this.i18n.t('hosp.view.map'), icon: 'map' },
  ]);

  private readonly doctorCounts = computed(() => {
    const m = new Map<string, number>();
    for (const d of this.doctors.doctors()) m.set(d.hospitalId, (m.get(d.hospitalId) ?? 0) + 1);
    return m;
  });

  /** Search + emergency + open-now (everything except the type), so type chips can show counts. */
  private readonly base = computed(() => {
    const terms = norm(this.q().trim()).split(/\s+/).filter(Boolean);
    const now = new Date(this.clock.now());
    const user = this.loc();
    this.i18n.lang(); // kind labels are searched in the current language
    return this.doctors
      .hospitals()
      .map((h) => ({ h, open: isOpenNow(h, now), km: user ? distanceKm(user, h) : null }))
      .filter(({ h, open }) => {
        if (this.emergencyOnly() && !h.emergency) return false;
        if (this.openNow() && !open) return false;
        if (!terms.length) return true;
        const hay = norm(
          [
            h.name,
            h.area,
            h.city,
            h.state,
            h.address,
            h.pincode,
            this.i18n.t(`hosp.kind.${h.kind}`),
            ...h.specializations.flatMap((id) => {
              const n = this.doctors.specialization(id)?.name;
              return n ? [n.en, n.hi] : [];
            }),
          ].join(' '),
        );
        return terms.every((t) => hay.includes(t));
      });
  });

  protected readonly kinds = computed(() => {
    const counts = new Map<HospitalKind, number>();
    for (const { h } of this.base()) counts.set(h.kind, (counts.get(h.kind) ?? 0) + 1);
    const present = new Set(this.doctors.hospitals().map((h) => h.kind));
    return KIND_ORDER.filter((k) => present.has(k)).map((k) => ({ id: k, icon: KIND_ICON[k], count: counts.get(k) ?? 0 }));
  });

  protected readonly rows = computed<Row[]>(() => {
    const kind = this.kind();
    const sort = this.sort();
    const list = this.base().filter((r) => kind === 'all' || r.h.kind === kind);
    list.sort((a, b) => {
      if (sort === 'distance' && a.km != null && b.km != null) return a.km - b.km;
      if (sort === 'name') return a.h.name.localeCompare(b.h.name);
      return b.h.rating - a.h.rating || b.h.reviewCount - a.h.reviewCount;
    });
    const counts = this.doctorCounts();
    return list.map((r, i) => ({
      ...r,
      n: i + 1,
      hours: hoursLabel(r.h, this.i18n),
      doctorCount: counts.get(r.h.id) ?? 0,
      departments: r.h.specializations.map((id) => this.doctors.specialization(id)?.name).filter((n): n is L10n => !!n),
    }));
  });

  protected readonly hasFilters = computed(() => !!this.q().trim() || this.kind() !== 'all' || this.emergencyOnly() || this.openNow());
  protected readonly countText = computed(() => {
    const n = this.rows().length;
    return n === 1 ? this.i18n.t('hosp.count1') : this.i18n.t('hosp.count', { n });
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.destroyed = true));

    // When a pin is chosen on the map, bring its card into view.
    effect(() => {
      const id = this.selected();
      if (!id) return;
      untracked(() => {
        if (!this.desktop() && this.view() === 'map') return;
        const el = this.doc.getElementById(`hosp-${id}`);
        el?.scrollIntoView({ block: 'nearest', behavior: this.settings.reducedMotion() ? 'auto' : 'smooth' });
      });
    });

    // Deep link: make sure the place is in the results, select it, then scroll to its card
    // and centre its pin once rendered. Unknown ids are ignored.
    effect(() => {
      const id = this.linkedId();
      if (!id || !this.ready() || id === this.handledLink) return;
      untracked(() => {
        if (!this.doctors.hospital(id)) return;
        this.handledLink = id;
        if (!this.rows().some((r) => r.h.id === id)) this.clearFilters();
        this.selected.set(id);
        afterNextRender(
          () => {
            this.mapCmp()?.focusOn(id);
            // Wait for the router's scroll-to-top after navigation, then bring the card into view.
            setTimeout(() => {
              if (this.destroyed || this.selected() !== id) return;
              this.doc.getElementById(`hosp-${id}`)?.scrollIntoView({ block: 'center', behavior: 'auto' });
            }, 150);
          },
          { injector: this.injector },
        );
      });
    });
  }

  // ---- Actions -----------------------------------------------------------------------
  locate(): void {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      this.locState.set('unsupported');
      return;
    }
    this.locState.set('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (this.destroyed) return;
        this.loc.set({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        this.locState.set('on');
        this.sort.set('distance');
      },
      (err) => {
        if (this.destroyed) return;
        this.locState.set(err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.TIMEOUT ? 'timeout' : 'unavailable');
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 5 * 60_000 },
    );
  }

  clearLocation(): void {
    this.loc.set(null);
    this.locState.set('idle');
    if (this.sort() === 'distance') this.sort.set('rating');
  }

  clearFilters(): void {
    this.q.set('');
    this.kind.set('all');
    this.emergencyOnly.set(false);
    this.openNow.set(false);
  }

  showOnMap(h: Hospital): void {
    this.selected.set(h.id);
    if (!this.desktop()) this.view.set('map');
  }

  toggleDepartments(id: string): void {
    this.expanded.update((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  unhover(id: string): void {
    if (this.hovered() === id) this.hovered.set(null);
  }

  setSort(v: string): void {
    this.sort.set(v as SortKey);
  }

  setView(v: string | null): void {
    if (v === 'list' || v === 'map') this.view.set(v);
  }

  checked(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }

  // ---- Template helpers -------------------------------------------------------------------
  protected directions(h: Hospital): string {
    return directionsUrl(h, this.loc());
  }

  protected distance(km: number): string {
    return distanceText(km, this.i18n);
  }
}
