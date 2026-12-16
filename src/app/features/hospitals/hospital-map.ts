import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  ViewEncapsulation,
  afterNextRender,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { I18nService } from '@core/i18n/i18n.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { SettingsService } from '@core/settings.service';
import type { Hospital } from '@models';
import { Icon } from '@shared/ui/icon';
import { divIcon, latLngBounds, map as createMap, marker as createMarker, tileLayer } from 'leaflet/dist/leaflet-src.esm.js';
import type { LatLngExpression, Map as LeafletMap, Marker, TileLayer } from 'leaflet';
import { type LatLng, directionsUrl, distanceText, hoursLabel } from './geo';
import './hospitals.i18n';

export interface MapItem {
  h: Hospital;
  /** 1-based number shared by the card and its pin. */
  n: number;
  km: number | null;
  open: boolean;
}

const INDIA: LatLngExpression = [21.5, 78.9];
const OSM_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

/**
 * Leaflet map of hospitals with numbered `divIcon` pins (no image icons), popups,
 * hover/selection synced with the list, fit-to-results and a "you are here" dot.
 */
@Component({
  selector: 'me-hospital-map',
  imports: [Icon, TPipe],
  template: `
    <div class="hmap" role="region" [attr.aria-label]="'hosp.map.label' | t">
      <div #canvas class="hmap-canvas"></div>
      @if (tilesFailed()) {
        <p class="hmap-offline" role="status"><me-icon name="wifi-off" [size]="16" />{{ 'hosp.map.tilesOff' | t }}</p>
      }
      <button type="button" class="hmap-fit btn btn-secondary btn-sm" [attr.aria-label]="'hosp.map.recenter' | t" (click)="fit(true)">
        <me-icon name="maximize" [size]="16" /><span>{{ 'hosp.map.recenter' | t }}</span>
      </button>
    </div>
  `,
  styleUrl: './hospital-map.scss',
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'me-hospital-map' },
})
export class HospitalMap {
  readonly items = input.required<readonly MapItem[]>();
  readonly user = input<LatLng | null>(null);
  readonly selected = model<string | null>(null);
  readonly hovered = model<string | null>(null);

  private readonly i18n = inject(I18nService);
  private readonly settings = inject(SettingsService);
  private readonly doc = inject(DOCUMENT);
  private readonly canvas = viewChild.required<ElementRef<HTMLElement>>('canvas');

  protected readonly tilesFailed = signal(false);
  private readonly ready = signal(false);
  private map: LeafletMap | null = null;
  private tiles: TileLayer | null = null;
  private markers = new Map<string, Marker>();
  private userMarker: Marker | null = null;
  private renderedKey = '';
  private tilesLoaded = 0;
  private tileErrors = 0;
  /** A pin to centre on once the map is ready, has its markers and is visible. */
  private pendingFocus: string | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const el = this.canvas().nativeElement;
      const map = createMap(el, { center: INDIA, zoom: 5, zoomControl: true, scrollWheelZoom: false, attributionControl: true });
      this.map = map;
      this.tiles = tileLayer(OSM_URL, { maxZoom: 19, attribution: OSM_ATTRIBUTION, crossOrigin: true })
        .on('tileload', () => {
          this.tilesLoaded++;
          if (this.tilesFailed()) this.tilesFailed.set(false);
        })
        .on('tileerror', () => {
          this.tileErrors++;
          if (this.tileErrors >= 3 && this.tilesLoaded === 0) this.tilesFailed.set(true);
        })
        .addTo(map);
      // Scroll-zoom only once the map has focus, so page scrolling isn't hijacked.
      map.on('focus click', () => map.scrollWheelZoom.enable());
      map.on('blur', () => map.scrollWheelZoom.disable());

      // Re-measure on resize; re-fit when the map is revealed (mobile list/map toggle).
      let hidden = el.clientWidth === 0;
      const ro = new ResizeObserver(() => {
        map.invalidateSize();
        const nowHidden = el.clientWidth === 0;
        if (hidden && !nowHidden) {
          // Revealed (mobile list/map toggle): show the chosen place, else every result.
          const sel = untracked(this.selected) ?? this.pendingFocus;
          if (sel && this.markers.has(sel)) this.focusOn(sel);
          else this.fit(false);
        }
        hidden = nowHidden;
      });
      ro.observe(el);
      const online = () => {
        this.tileErrors = 0;
        this.tiles?.redraw();
      };
      window.addEventListener('online', online);
      destroyRef.onDestroy(() => {
        ro.disconnect();
        window.removeEventListener('online', online);
        map.remove();
        this.map = null;
      });
      this.ready.set(true);
    });

    // Rebuild the pins when the result set, the numbering or the language changes.
    effect(() => {
      const items = this.items();
      const user = this.user();
      const lang = this.i18n.lang();
      if (!this.ready()) return;
      const key = `${lang}|${user ? `${user.lat},${user.lng}` : ''}|${items.map((i) => `${i.h.id}:${i.n}:${i.open ? 1 : 0}`).join(',')}`;
      if (key === this.renderedKey) return;
      const idsChanged = key.split('|')[2] !== this.renderedKey.split('|')[2] || key.split('|')[1] !== this.renderedKey.split('|')[1];
      this.renderedKey = key;
      untracked(() => {
        this.renderMarkers(items, user);
        if (idsChanged) this.fit(false);
        this.syncState(this.selected(), this.hovered(), false);
        if (this.pendingFocus) this.focusOn(this.pendingFocus);
      });
    });

    // Reflect hover/selection on the pins.
    effect(() => {
      const sel = this.selected();
      const hov = this.hovered();
      if (!this.ready()) return;
      untracked(() => this.syncState(sel, hov, true));
    });
  }

  /** Fit the view to every result (and the user's position, when known). */
  fit(animate: boolean): void {
    const map = this.map;
    if (!map) return;
    const pts: [number, number][] = this.items().map((i) => [i.h.lat, i.h.lng]);
    const u = this.user();
    if (u) pts.push([u.lat, u.lng]);
    const anim = animate && !this.settings.reducedMotion();
    if (!pts.length) {
      map.setView(INDIA, 5, { animate: anim });
    } else if (pts.length === 1) {
      map.setView(pts[0], 14, { animate: anim });
    } else {
      map.fitBounds(latLngBounds(pts), { padding: [40, 40], maxZoom: 14, animate: anim });
    }
  }

  /** Centre on one place and open its popup (deep links). Waits until the map can show it. */
  focusOn(id: string): void {
    const map = this.map;
    const m = this.markers.get(id);
    if (!map || !m || this.isHidden()) {
      this.pendingFocus = id;
      return;
    }
    this.pendingFocus = null;
    map.setView(m.getLatLng(), Math.max(map.getZoom(), 13), { animate: false });
    if (!m.isPopupOpen()) m.openPopup();
  }

  private isHidden(): boolean {
    return !this.map || this.map.getContainer().clientWidth === 0;
  }

  private renderMarkers(items: readonly MapItem[], user: LatLng | null): void {
    const map = this.map;
    if (!map) return;
    this.markers.forEach((m) => m.remove());
    this.markers.clear();
    for (const it of items) {
      const icon = divIcon({
        className: 'hmap-marker',
        html: `<span class="hmap-pin${it.h.emergency ? ' is-er' : ''}${it.open ? '' : ' is-closed'}"><span class="hmap-num">${it.n}</span></span>`,
        iconSize: [34, 42],
        iconAnchor: [17, 40],
        popupAnchor: [0, -36],
      });
      const label = this.i18n.t('hosp.map.pin', { n: it.n, name: it.h.name });
      const m = createMarker([it.h.lat, it.h.lng], { icon, title: label, alt: label, keyboard: true, riseOnHover: true });
      m.bindPopup(() => this.popupFor(it), { maxWidth: 260, autoPanPadding: [24, 24], closeButton: true });
      m.on('click', () => this.selected.set(it.h.id));
      m.on('popupclose', () => {
        if (untracked(this.selected) === it.h.id) this.selected.set(null);
      });
      m.on('mouseover', () => this.hovered.set(it.h.id));
      m.on('mouseout', () => {
        if (untracked(this.hovered) === it.h.id) this.hovered.set(null);
      });
      m.addTo(map);
      const el = m.getElement();
      el?.setAttribute('role', 'button');
      el?.setAttribute('aria-label', label);
      this.markers.set(it.h.id, m);
    }

    this.userMarker?.remove();
    this.userMarker = null;
    if (user) {
      const you = this.i18n.t('hosp.loc.you');
      this.userMarker = createMarker([user.lat, user.lng], {
        icon: divIcon({ className: 'hmap-user-icon', html: '<span class="hmap-user"></span>', iconSize: [22, 22], iconAnchor: [11, 11] }),
        title: you,
        keyboard: false,
        interactive: true,
        zIndexOffset: -100,
      })
        .bindTooltip(you, { direction: 'top', offset: [0, -10] })
        .addTo(map);
    }
  }

  private syncState(sel: string | null, hov: string | null, focusSelected: boolean): void {
    const map = this.map;
    if (!map) return;
    this.markers.forEach((m, id) => {
      const el = m.getElement();
      el?.classList.toggle('is-selected', id === sel);
      el?.classList.toggle('is-hover', id === hov);
      el?.setAttribute('aria-pressed', String(id === sel));
      m.setZIndexOffset(id === sel ? 2000 : id === hov ? 1000 : 0);
    });
    if (!focusSelected || this.isHidden()) return;
    const m = sel ? this.markers.get(sel) : undefined;
    if (m) {
      if (!m.isPopupOpen()) m.openPopup();
      const target = m.getLatLng();
      if (!map.getBounds().pad(-0.15).contains(target)) {
        map.setView(target, Math.max(map.getZoom(), 12), { animate: !this.settings.reducedMotion() });
      }
    } else if (!sel) {
      map.closePopup();
    }
  }

  private popupFor(it: MapItem): HTMLElement {
    const d = this.doc;
    const t = (k: string, p?: Record<string, string | number>) => this.i18n.t(k, p);
    const root = d.createElement('div');
    root.className = 'hmap-pop';
    const title = d.createElement('p');
    title.className = 'hmap-pop-title';
    title.textContent = `${it.n}. ${it.h.name}`;
    const meta = d.createElement('p');
    meta.className = 'hmap-pop-meta';
    meta.textContent = `${t(`hosp.kind.${it.h.kind}`)} · ${it.h.area}, ${it.h.city}`;
    const status = d.createElement('p');
    status.className = `hmap-pop-status ${it.open ? 'is-open' : 'is-closed'}`;
    const bits = [it.h.open24x7 ? t('hosp.open24') : t(it.open ? 'hosp.openNow' : 'hosp.closedNow')];
    if (it.km != null) bits.push(distanceText(it.km, this.i18n));
    status.textContent = bits.join(' · ');
    const hours = d.createElement('p');
    hours.className = 'hmap-pop-meta';
    hours.textContent = hoursLabel(it.h, this.i18n);
    const link = d.createElement('a');
    link.className = 'hmap-pop-link';
    link.href = directionsUrl(it.h, this.user());
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = `${t('hosp.directions')} ↗`;
    link.setAttribute('aria-label', t('hosp.directionsAria', { name: it.h.name }));
    root.append(title, meta, status, hours, link);
    if (it.h.emergency) {
      const er = d.createElement('span');
      er.className = 'hmap-pop-er';
      er.textContent = t('hosp.filter.emergency');
      title.after(er);
    }
    return root;
  }
}
