import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '@core/i18n/i18n.pipes';
import { Icon } from './icon';

export interface Crumb {
  label: string;
  link?: string | readonly unknown[];
}

/**
 * Page title block with optional breadcrumbs, eyebrow, description and actions:
 * <me-page-header title="My appointments" [crumbs]="crumbs"><a class="btn">Book</a></me-page-header>
 */
@Component({
  selector: 'me-page-header',
  imports: [RouterLink, Icon, TPipe],
  template: `
    @if (crumbs().length) {
      <nav class="crumbs" [attr.aria-label]="'nav.breadcrumb' | t">
        <ol>
          @for (c of crumbs(); track $index; let last = $last) {
            <li>
              @if (c.link && !last) {
                <a [routerLink]="c.link">{{ c.label }}</a>
                <me-icon name="chevron-right" [size]="14" aria-hidden="true" />
              } @else {
                <span [attr.aria-current]="last ? 'page' : null">{{ c.label }}</span>
              }
            </li>
          }
        </ol>
      </nav>
    }
    <div class="row-main">
      @if (icon()) {
        <span class="icon-tile lg" [class]="tone()"><me-icon [name]="icon()!" [size]="26" /></span>
      }
      <div class="titles">
        @if (eyebrow()) {
          <p class="eyebrow">{{ eyebrow() }}</p>
        }
        <h1>{{ title() }}</h1>
        @if (description()) {
          <p class="desc">{{ description() }}</p>
        }
        <ng-content select="[header-meta]" />
      </div>
      <div class="actions"><ng-content /></div>
    </div>
  `,
  host: { class: 'me-page-header', '[attr.title]': 'null' },
  styles: `
    :host {
      display: block;
      margin-bottom: 1.5rem;
      animation: me-fade-up var(--dur-4) var(--ease-out) both;
    }
    .crumbs ol {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.3rem;
      list-style: none;
      margin: 0 0 0.75rem;
      padding: 0;
      font-size: 0.85rem;
      color: var(--text-muted);
    }
    .crumbs li {
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
    }
    .crumbs a {
      color: var(--text-muted);
      text-decoration: none;
      border-radius: var(--radius-xs);
    }
    .crumbs a:hover {
      color: var(--primary-strong);
      text-decoration: underline;
    }
    .crumbs me-icon {
      color: var(--text-faint);
    }
    .crumbs [aria-current] {
      color: var(--text-2);
      font-weight: 600;
    }
    .row-main {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 1rem 1.25rem;
    }
    .titles {
      flex: 1 1 18rem;
      min-width: 0;
    }
    .eyebrow {
      margin: 0 0 0.3rem;
      color: var(--primary-strong);
      font-size: 0.78rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    h1 {
      margin: 0;
      font-size: clamp(1.5rem, 1.2rem + 1.2vw, 2rem);
      line-height: 1.2;
    }
    .desc {
      margin: 0.4rem 0 0;
      max-width: 46rem;
      color: var(--text-muted);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem;
      &:empty {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PageHeader {
  readonly title = input.required<string>();
  readonly description = input('');
  readonly eyebrow = input('');
  readonly icon = input<string | null>(null);
  readonly tone = input('');
  readonly crumbs = input<readonly Crumb[]>([]);
}
