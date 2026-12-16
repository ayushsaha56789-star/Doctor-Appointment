import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';
import type { Tone } from '@models';
import { TPipe } from '@core/i18n/i18n.pipes';
import { Icon } from './icon';

/**
 * Friendly "nothing here" block with a floating icon, a message and optional
 * actions (projected): <me-empty-state icon="calendar" title="…"><a class="btn">…</a></me-empty-state>
 */
@Component({
  selector: 'me-empty-state',
  imports: [Icon, TPipe],
  template: `
    <div class="art" aria-hidden="true">
      <span class="halo"></span>
      <span class="dot d1"></span>
      <span class="dot d2"></span>
      <span class="dot d3"></span>
      <span class="tile" [attr.data-tone]="tone()">
        <me-icon [name]="icon()" [size]="compact() ? 26 : 34" [stroke]="1.6" />
      </span>
    </div>
    <h3 class="title">{{ title() || ('empty.title' | t) }}</h3>
    @if (message()) {
      <p class="message">{{ message() }}</p>
    }
    <div class="actions"><ng-content /></div>
  `,
  host: { class: 'me-empty-state', '[class.compact]': 'compact()', '[attr.title]': 'null' },
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      padding: 2.5rem 1.25rem;
      animation: me-fade-up var(--dur-4) var(--ease-out) both;
    }
    :host(.compact) {
      padding: 1.5rem 1rem;
    }
    .art {
      position: relative;
      display: grid;
      place-items: center;
      width: 8.5rem;
      height: 7rem;
      margin-bottom: 1rem;
    }
    :host(.compact) .art {
      width: 6rem;
      height: 5rem;
      margin-bottom: 0.6rem;
    }
    .halo {
      position: absolute;
      inset: 8% 12%;
      border-radius: 50%;
      background: radial-gradient(circle, var(--primary-soft) 0%, transparent 70%);
      animation: me-pulse-ring 3.2s var(--ease-out) infinite;
      opacity: 0.8;
    }
    .dot {
      position: absolute;
      width: 0.55rem;
      height: 0.55rem;
      border-radius: 50%;
      background: var(--primary-soft-2);
      animation: me-float-slow 5s var(--ease-in-out) infinite;
    }
    .d1 { top: 12%; left: 10%; }
    .d2 { top: 18%; right: 8%; width: 0.4rem; height: 0.4rem; background: var(--success-soft); animation-delay: -1.6s; }
    .d3 { bottom: 10%; left: 24%; width: 0.35rem; height: 0.35rem; background: var(--info-soft); animation-delay: -3.1s; }
    .tile {
      position: relative;
      display: grid;
      place-items: center;
      width: 4.5rem;
      height: 4.5rem;
      border-radius: 1.4rem;
      background: var(--surface);
      color: var(--primary);
      border: 1px solid var(--border);
      box-shadow: var(--shadow-md);
      animation: me-float 4.5s var(--ease-in-out) infinite;
    }
    :host(.compact) .tile {
      width: 3.5rem;
      height: 3.5rem;
      border-radius: 1.1rem;
    }
    .tile[data-tone='amber'] { color: var(--warning); }
    .tile[data-tone='red'] { color: var(--danger); }
    .tile[data-tone='blue'] { color: var(--info); }
    .tile[data-tone='purple'] { color: var(--purple); }
    .tile[data-tone='green'] { color: var(--success); }
    .title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 1.12rem;
      font-weight: 700;
      color: var(--text);
    }
    :host(.compact) .title {
      font-size: 1rem;
    }
    .message {
      max-width: 26rem;
      margin: 0.4rem 0 0;
      color: var(--text-muted);
      font-size: 0.93rem;
      line-height: 1.55;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 0.6rem;
      margin-top: 1.1rem;
      &:empty {
        display: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmptyState {
  readonly icon = input('inbox');
  readonly title = input('');
  readonly message = input('');
  readonly tone = input<Tone>('teal');
  readonly compact = input(false, { transform: booleanAttribute });
}
