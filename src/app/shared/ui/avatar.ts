import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { Tone } from '@models';
import { initials } from '../utils/format';

const TONES: Tone[] = ['teal', 'blue', 'purple', 'amber', 'green', 'pink', 'navy', 'red'];

/** Stable colour per name, so the same person always gets the same avatar. */
function toneFor(name: string): Tone {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return TONES[Math.abs(hash) % TONES.length];
}

/** Photo with an initials fallback (also used when the photo fails to load). */
@Component({
  selector: 'me-avatar',
  template: `
    @if (src() && !failed()) {
      <img [src]="src()" [alt]="decorative() ? '' : name()" (error)="failed.set(true)" loading="lazy" />
    } @else {
      <span class="initials" [attr.aria-hidden]="decorative() ? 'true' : null">{{ letters() }}</span>
      @if (!decorative()) {
        <span class="sr-only">{{ name() }}</span>
      }
    }
    @if (status()) {
      <span class="presence" [attr.data-status]="status()" aria-hidden="true"></span>
    }
  `,
  host: {
    class: 'avatar',
    '[attr.data-tone]': 'tone()',
    '[style.--size]': 'size() + "px"',
    '[class.square]': 'shape() === "square"',
  },
  styles: `
    :host {
      position: relative;
      overflow: visible;
    }
    :host([data-tone='teal']) { background: var(--teal-100); color: var(--teal-800); }
    :host([data-tone='blue']) { background: #dbe8ff; color: #1e4fa8; }
    :host([data-tone='purple']) { background: var(--purple-soft); color: var(--purple); }
    :host([data-tone='amber']) { background: var(--warning-soft); color: #92560b; }
    :host([data-tone='green']) { background: var(--success-soft); color: var(--success); }
    :host([data-tone='pink']) { background: var(--pink-soft); color: var(--pink); }
    :host([data-tone='navy']) { background: var(--navy-100); color: var(--navy-700); }
    :host([data-tone='red']) { background: var(--danger-soft); color: var(--danger); }
    :host(.square) { border-radius: 28%; }
    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: inherit;
    }
    .initials {
      font-size: calc(var(--size) * 0.38);
      font-weight: 700;
      letter-spacing: 0.02em;
    }
    .presence {
      position: absolute;
      right: 2%;
      bottom: 2%;
      width: max(10px, calc(var(--size) * 0.26));
      height: max(10px, calc(var(--size) * 0.26));
      border-radius: 50%;
      border: 2px solid var(--surface);
      background: var(--text-faint);
    }
    .presence[data-status='online'] { background: var(--success); }
    .presence[data-status='busy'] { background: var(--warning-solid); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Avatar {
  readonly name = input('');
  readonly src = input<string | null | undefined>(null);
  readonly size = input(40);
  readonly shape = input<'circle' | 'square'>('circle');
  readonly status = input<'online' | 'busy' | 'offline' | null>(null);
  readonly toneOverride = input<Tone | null>(null, { alias: 'tone' });
  /** When the name is already visible next to the avatar. */
  readonly decorative = input(true);

  protected readonly failed = signal(false);
  protected readonly letters = computed(() => initials(this.name()));
  protected readonly tone = computed(() => this.toneOverride() ?? toneFor(this.name()));
}
