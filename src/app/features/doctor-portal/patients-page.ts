import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ClockService } from '@core/clock.service';
import { TPipe } from '@core/i18n/i18n.pipes';
import { I18nService } from '@core/i18n/i18n.service';
import { DateLabelPipe, Time12Pipe } from '@shared/pipes/format.pipes';
import { Avatar } from '@shared/ui/avatar';
import { EmptyState } from '@shared/ui/empty-state';
import { Icon } from '@shared/ui/icon';
import { PageHeader } from '@shared/ui/page-header';
import { Pagination } from '@shared/ui/pagination';
import { SearchInput } from '@shared/ui/search-input';
import { Segmented, SegmentOption } from '@shared/ui/segmented';
import { StatCard } from '@shared/ui/stat-card';
import { addDays } from '@shared/utils/dates';
import { ClinicalData, ClinicalPerson } from './clinical-data';
import './portal-clinical.i18n';

type SortKey = 'last' | 'name' | 'visits' | 'next';
type Show = 'all' | 'upcoming' | 'family';

const PAGE_SIZE = 12;

/** Everyone the signed-in doctor has seen or will see. */
@Component({
  selector: 'me-doctor-patients-page',
  imports: [RouterLink, TPipe, DateLabelPipe, Time12Pipe, Avatar, EmptyState, Icon, PageHeader, Pagination, SearchInput, Segmented, StatCard],
  template: `
    <div class="container">
      <me-page-header [title]="'drc.patients.title' | t" [description]="'drc.patients.desc' | t" icon="users" />

      <div class="stats grid-3">
        <me-stat-card [label]="'drc.patients.statTotal' | t" [value]="data.persons().length" icon="users" tone="teal" [hint]="'drc.patients.statTotalHint' | t" />
        <me-stat-card [label]="'drc.patients.statUpcoming' | t" [value]="upcomingCount()" icon="calendar-clock" tone="blue" [hint]="'drc.patients.statUpcomingHint' | t" />
        <me-stat-card [label]="'drc.patients.statRecent' | t" [value]="recentCount()" icon="stethoscope" tone="green" [hint]="'drc.patients.statRecentHint' | t" />
      </div>

      <section class="card toolbar" [attr.aria-label]="'common.filters' | t">
        <me-search-input
          class="search"
          [(value)]="query"
          [label]="'drc.patients.search' | t"
          [placeholder]="'drc.patients.searchPh' | t"
          controls="patient-results"
          (valueChange)="page.set(1)"
        />
        <div class="field sort">
          <label class="field-label sm" for="pt-sort">{{ 'common.sortBy' | t }}</label>
          <select id="pt-sort" class="select" [value]="sort()" (change)="setSort($any($event.target).value)">
            <option value="last">{{ 'drc.sort.last' | t }}</option>
            <option value="next">{{ 'drc.sort.next' | t }}</option>
            <option value="name">{{ 'drc.sort.name' | t }}</option>
            <option value="visits">{{ 'drc.sort.visits' | t }}</option>
          </select>
        </div>
        <me-segmented class="show" size="sm" [options]="showOptions()" [value]="show()" (valueChange)="setShow($event)" [label]="'drc.patients.show' | t" />
        <me-segmented class="view" size="sm" [options]="viewOptions()" [(value)]="view" [label]="'drc.patients.view' | t" iconOnly />
      </section>

      <p class="muted small count" id="patient-results-count" aria-live="polite">
        {{ (filtered().length === 1 ? 'common.oneResult' : 'common.results') | t: { n: filtered().length } }}
      </p>

      <div id="patient-results">
        @if (!filtered().length) {
          <me-empty-state
            icon="search-x"
            [title]="(data.persons().length ? 'empty.noResults' : 'drc.patients.emptyTitle') | t"
            [message]="(data.persons().length ? 'empty.noResultsHint' : 'drc.patients.emptyMsg') | t"
          >
            @if (data.persons().length) {
              <button type="button" class="btn btn-soft" (click)="clear()">{{ 'common.clearAll' | t }}</button>
            }
          </me-empty-state>
        } @else if (view() === 'cards') {
          <ul class="list-plain cards">
            @for (p of pageItems(); track p.key; let i = $index) {
              <li class="card hoverable person" animate.enter="anim-fade-up" [style.--i]="i">
                <a class="cover" [routerLink]="['/doctor/patients', p.patientId]" [queryParams]="p.memberId ? { member: p.memberId } : {}">
                  <span class="sr-only">{{ 'drc.patients.open' | t: { name: p.name } }}</span>
                </a>
                <div class="person-head">
                  <me-avatar [name]="p.name" [size]="48" />
                  <div class="who">
                    <h2 class="name truncate">{{ p.name }}</h2>
                    <p class="small muted">
                      {{ 'drc.yearsShort' | t: { n: p.age } }} · {{ 'gender.' + p.gender | t }}
                      @if (p.bloodGroup) {
                        · {{ p.bloodGroup }}
                      }
                    </p>
                  </div>
                  <span class="badge primary nowrap">{{ (p.visits === 0 ? 'drc.patients.newPt' : p.visits === 1 ? 'drc.patients.oneVisit' : 'drc.patients.visitsN') | t: { n: p.visits } }}</span>
                </div>
                @if (p.memberId) {
                  <p class="family tiny"><me-icon name="users" [size]="13" />{{ 'drc.familyOf' | t: { relation: ('drc.relation.' + (p.relation ?? 'other') | t), name: p.ownerName } }}</p>
                }
                @if (p.conditions.length || p.allergies.length) {
                  <div class="tags">
                    @for (c of p.conditions.slice(0, 2); track c) {
                      <span class="badge">{{ c }}</span>
                    }
                    @for (al of p.allergies.slice(0, 1); track al) {
                      <span class="badge danger"><me-icon name="triangle-alert" [size]="12" />{{ al }}</span>
                    }
                  </div>
                }
                <dl class="dates">
                  <div>
                    <dt>{{ 'drc.patients.lastVisit' | t }}</dt>
                    <dd>{{ p.lastVisit ? (p.lastVisit.date | dateLabel: 'medium') : ('drc.patients.never' | t) }}</dd>
                  </div>
                  <div>
                    <dt>{{ 'drc.patients.nextVisit' | t }}</dt>
                    <dd [class.next]="p.nextVisit">
                      @if (p.nextVisit; as n) {
                        {{ n.date | dateLabel: 'relative' }}, {{ n.time | time12 }}
                      } @else {
                        {{ 'drc.patients.none' | t }}
                      }
                    </dd>
                  </div>
                </dl>
              </li>
            }
          </ul>
        } @else {
          <div class="table-wrap" animate.enter="anim-fade-in">
            <table class="table">
              <caption class="sr-only">{{ 'drc.patients.title' | t }}</caption>
              <thead>
                <tr>
                  <th scope="col">{{ 'drc.patients.colPatient' | t }}</th>
                  <th scope="col">{{ 'drc.patients.colAge' | t }}</th>
                  <th scope="col">{{ 'drc.patients.colVisits' | t }}</th>
                  <th scope="col">{{ 'drc.patients.lastVisit' | t }}</th>
                  <th scope="col">{{ 'drc.patients.nextVisit' | t }}</th>
                  <th scope="col"><span class="sr-only">{{ 'common.actions' | t }}</span></th>
                </tr>
              </thead>
              <tbody>
                @for (p of pageItems(); track p.key) {
                  <tr>
                    <td>
                      <div class="cell-person">
                        <me-avatar [name]="p.name" [size]="34" />
                        <div>
                          <span class="strong">{{ p.name }}</span>
                          @if (p.memberId) {
                            <span class="tiny muted block">{{ 'drc.familyOf' | t: { relation: ('drc.relation.' + (p.relation ?? 'other') | t), name: p.ownerName } }}</span>
                          }
                        </div>
                      </div>
                    </td>
                    <td class="nowrap">{{ 'drc.yearsShort' | t: { n: p.age } }} · {{ 'gender.' + p.gender | t }}</td>
                    <td class="tabular">{{ p.visits }}</td>
                    <td class="nowrap">{{ p.lastVisit ? (p.lastVisit.date | dateLabel: 'medium') : '—' }}</td>
                    <td class="nowrap">
                      @if (p.nextVisit; as n) {
                        {{ n.date | dateLabel: 'relative' }}, {{ n.time | time12 }}
                      } @else {
                        —
                      }
                    </td>
                    <td class="text-end">
                      <a class="btn btn-soft btn-sm" [routerLink]="['/doctor/patients', p.patientId]" [queryParams]="p.memberId ? { member: p.memberId } : {}">
                        {{ 'common.viewDetails' | t }}<span class="sr-only">: {{ p.name }}</span>
                      </a>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>

      @if (filtered().length > pageSize) {
        <me-pagination class="pager" [total]="filtered().length" [pageSize]="pageSize" [(page)]="page" />
      }
    </div>
  `,
  styles: `
    .stats {
      margin-bottom: 1.25rem;
    }
    .toolbar {
      display: grid;
      grid-template-columns: 1fr;
      gap: 0.9rem;
      align-items: end;
      padding: 1rem;
    }
    @media (min-width: 900px) {
      .toolbar {
        grid-template-columns: minmax(14rem, 1fr) 12rem auto auto;
      }
    }
    .count {
      margin: 1rem 0 0.75rem;
    }
    .cards {
      display: grid;
      gap: 1rem;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 17.5rem), 1fr));
    }
    .person {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
      padding: 1.15rem;
      animation-delay: calc(var(--i, 0) * 40ms);
    }
    .cover {
      position: absolute;
      inset: 0;
      border-radius: inherit;
      z-index: 1;
    }
    .cover:focus-visible {
      outline: none;
      box-shadow: var(--focus-ring);
    }
    .person-head {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .who {
      flex: 1;
      min-width: 0;
    }
    .name {
      font-size: 1rem;
      margin: 0;
    }
    .who p {
      margin: 0.1rem 0 0;
    }
    .family {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
      margin: 0;
      color: var(--text-muted);
    }
    .tags {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
    }
    .tags .badge {
      gap: 0.25rem;
    }
    .dates {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.5rem;
      margin: auto 0 0;
      padding-top: 0.75rem;
      border-top: 1px solid var(--border);
    }
    .dates dt {
      font-size: 0.72rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text-muted);
      font-weight: 700;
    }
    .dates dd {
      margin: 0.1rem 0 0;
      font-size: 0.88rem;
      font-weight: 600;
    }
    .dates dd.next {
      color: var(--primary);
    }
    .cell-person {
      display: flex;
      align-items: center;
      gap: 0.6rem;
    }
    .block {
      display: block;
    }
    .text-end {
      text-align: right;
    }
    .pager {
      margin-top: 1.25rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorPatientsPage {
  protected readonly data = inject(ClinicalData);
  private readonly i18n = inject(I18nService);
  private readonly clock = inject(ClockService);

  protected readonly query = signal('');
  protected readonly sort = signal<SortKey>('last');
  protected readonly show = signal<Show>('all');
  protected readonly view = signal<string | null>('cards');
  protected readonly page = signal(1);
  protected readonly pageSize = PAGE_SIZE;

  protected readonly showOptions = computed<SegmentOption[]>(() => [
    { value: 'all', label: this.i18n.t('common.all') },
    { value: 'upcoming', label: this.i18n.t('drc.patients.withUpcoming') },
    { value: 'family', label: this.i18n.t('drc.patients.family') },
  ]);
  protected readonly viewOptions = computed<SegmentOption[]>(() => [
    { value: 'cards', label: this.i18n.t('drc.patients.cards'), icon: 'layout-grid' },
    { value: 'table', label: this.i18n.t('drc.patients.table'), icon: 'list' },
  ]);

  protected readonly upcomingCount = computed(() => this.data.persons().filter((p) => p.nextVisit).length);
  protected readonly recentCount = computed(() => {
    const from = addDays(this.clock.today(), -30);
    return this.data.persons().filter((p) => p.lastVisit && p.lastVisit.date >= from).length;
  });

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const show = this.show();
    let list = this.data.persons().filter((p) => (show === 'upcoming' ? !!p.nextVisit : show === 'family' ? !!p.memberId : true));
    if (q) {
      list = list.filter((p) =>
        [p.name, p.ownerName ?? '', p.city ?? '', ...p.conditions, ...p.bookings.map((b) => b.reason), ...p.bookings.map((b) => b.code)]
          .join(' ')
          .toLowerCase()
          .includes(q),
      );
    }
    const sort = this.sort();
    const lastKey = (p: ClinicalPerson) => (p.lastVisit ? p.lastVisit.date + p.lastVisit.time : '');
    const nextKey = (p: ClinicalPerson) => (p.nextVisit ? p.nextVisit.date + p.nextVisit.time : '9999');
    return [...list].sort((a, b) => {
      switch (sort) {
        case 'name':
          return a.name.localeCompare(b.name);
        case 'visits':
          return b.visits - a.visits || a.name.localeCompare(b.name);
        case 'next':
          return nextKey(a).localeCompare(nextKey(b)) || a.name.localeCompare(b.name);
        default:
          return lastKey(b).localeCompare(lastKey(a)) || nextKey(a).localeCompare(nextKey(b));
      }
    });
  });

  protected readonly pageItems = computed(() => {
    const start = (this.page() - 1) * PAGE_SIZE;
    return this.filtered().slice(start, start + PAGE_SIZE);
  });

  protected setSort(value: string): void {
    this.sort.set(value as SortKey);
    this.page.set(1);
  }

  protected setShow(value: string | null): void {
    this.show.set((value ?? 'all') as Show);
    this.page.set(1);
  }

  protected clear(): void {
    this.query.set('');
    this.show.set('all');
    this.page.set(1);
  }
}
