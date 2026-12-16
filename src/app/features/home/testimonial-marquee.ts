import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { L10nPipe, TPipe } from '@core/i18n/i18n.pipes';
import { SupportService } from '@services/support.service';
import { Avatar } from '@shared/ui/avatar';
import { Icon } from '@shared/ui/icon';
import { Rating } from '@shared/ui/rating';
import './home.i18n';

/**
 * Testimonials as a slow, endless marquee. It pauses on hover, on keyboard focus
 * and with the pause button; with reduced motion it becomes a swipeable row.
 * The second copy of the list exists only for the seamless loop and is hidden.
 */
@Component({
  selector: 'me-testimonial-marquee',
  imports: [TPipe, L10nPipe, Icon, Avatar, Rating],
  template: `
    <div class="controls">
      <span class="note"><me-icon name="info" [size]="15" />{{ 'home.testimonials.note' | t }}</span>
      <button type="button" class="icon-btn toggle" [attr.aria-pressed]="paused()" (click)="paused.set(!paused())">
        <me-icon [name]="paused() ? 'play' : 'pause'" [size]="18" />
        <span class="sr-only">{{ (paused() ? 'home.testimonials.play' : 'home.testimonials.pause') | t }}</span>
      </button>
    </div>

    <div class="viewport" role="region" tabindex="0" [attr.aria-label]="'home.testimonials.region' | t" [class.paused]="paused()">
      <div class="belt">
        @for (copy of copies; track copy) {
          <ul class="list" [attr.aria-hidden]="copy === 1 ? 'true' : null" [class.clone]="copy === 1">
            @for (t of support.testimonials; track t.id) {
              <li class="item">
                <figure class="quote-card" [class.doctor]="t.role === 'doctor'">
                  <me-icon name="quote" [size]="30" class="q-mark" />
                  <me-rating [value]="t.rating" [size]="15" />
                  <blockquote>{{ t.text | l10n }}</blockquote>
                  <figcaption>
                    <me-avatar [name]="t.name" [size]="40" [tone]="t.role === 'doctor' ? 'blue' : 'teal'" />
                    <span class="who">
                      <strong>{{ t.name }}</strong>
                      <span>{{ 'role.' + t.role | t }} · {{ t.city }}</span>
                    </span>
                  </figcaption>
                </figure>
              </li>
            }
          </ul>
        }
      </div>
    </div>
  `,
  styles: `
    @use 'mixins' as *;

    :host {
      display: block;
    }
    .controls {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.75rem;
      margin: -1.25rem 0 1.5rem;
    }
    .note {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      font-size: 0.85rem;
      color: var(--text-muted);
    }
    .toggle {
      border: 1px solid var(--border);
      background: var(--surface);
    }
    .viewport {
      --gap: 1.25rem;
      overflow: hidden;
      padding-block: 0.75rem 1.25rem;
      mask-image: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent);
      -webkit-mask-image: linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent);
      border-radius: var(--radius-lg);
    }
    .viewport:focus-visible {
      outline: 2px solid var(--primary);
      outline-offset: 2px;
    }
    .belt {
      display: flex;
      gap: var(--gap);
      width: max-content;
      animation: marquee 60s linear infinite;
    }
    .viewport:hover .belt,
    .viewport:focus-within .belt,
    .viewport.paused .belt {
      animation-play-state: paused;
    }
    @keyframes marquee {
      to {
        transform: translateX(calc(-50% - var(--gap) / 2));
      }
    }
    .list {
      display: flex;
      gap: var(--gap);
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .item {
      width: min(84vw, 23rem);
      flex-shrink: 0;
    }
    .quote-card {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 0.85rem;
      height: 100%;
      margin: 0;
      padding: 1.5rem;
      border-radius: var(--radius-xl);
      border: 1px solid var(--border);
      background: var(--surface);
      box-shadow: var(--shadow-sm);
      transition:
        transform var(--dur-3) var(--ease-out),
        box-shadow var(--dur-3) var(--ease-out);
    }
    .quote-card:hover {
      transform: translateY(-4px);
      box-shadow: var(--shadow-lg);
    }
    .q-mark {
      position: absolute;
      top: 1.1rem;
      right: 1.2rem;
      color: var(--primary);
      opacity: 0.18;
    }
    .doctor .q-mark {
      color: var(--info);
    }
    blockquote {
      flex: 1;
      margin: 0;
      font-size: 0.98rem;
      line-height: 1.65;
      color: var(--text-2);
    }
    figcaption {
      display: flex;
      align-items: center;
      gap: 0.7rem;
      padding-top: 0.85rem;
      border-top: 1px dashed var(--border);
    }
    .who {
      display: grid;
      line-height: 1.3;
      strong {
        font-size: 0.93rem;
      }
      span {
        font-size: 0.8rem;
        color: var(--text-muted);
      }
    }

    /* Reduced motion: a still, swipeable row instead of a moving belt. */
    :host-context(html[data-motion='reduced']) {
      .toggle {
        display: none;
      }
      .viewport {
        overflow-x: auto;
        scroll-snap-type: x mandatory;
        mask-image: none;
        -webkit-mask-image: none;
        @include thin-scrollbar;
      }
      .belt {
        animation: none;
      }
      .clone {
        display: none;
      }
      .item {
        scroll-snap-align: start;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TestimonialMarquee {
  protected readonly support = inject(SupportService);
  protected readonly paused = signal(false);
  protected readonly copies = [0, 1];
}
