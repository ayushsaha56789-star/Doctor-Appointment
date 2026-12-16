import { ChangeDetectionStrategy, Component, booleanAttribute, input } from '@angular/core';

let nextId = 0;

/** MediEase mark (heart with a pulse line) and wordmark. The pulse redraws on hover. */
@Component({
  selector: 'me-logo',
  template: `
    <svg class="mark" viewBox="0 0 40 40" [attr.width]="size()" [attr.height]="size()" aria-hidden="true">
      <defs>
        <linearGradient [attr.id]="gid" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#1fb8a9" />
          <stop offset="1" stop-color="#0a6c86" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="12" [attr.fill]="'url(#' + gid + ')'" />
      <path
        class="heart"
        fill="#fff"
        d="M10 17.5a5.5 5.5 0 0 1 9.59-3.68.56.56 0 0 0 .82 0A5.5 5.5 0 0 1 30 17.5c0 2.29-1.5 4-3 5.5l-5.49 5.31a2 2 0 0 1-3 .02L13 23c-1.5-1.5-3-3.2-3-5.5"
      />
      <path
        class="pulse"
        d="M11.5 20.5h4.3l1.7-3.6 2.9 7.2 2-4.6h6.1"
        fill="none"
        stroke="#0b7d76"
        stroke-width="1.9"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
    @if (!markOnly()) {
      <span class="word" [style.font-size.px]="size() * 0.58">Medi<span class="accent">Ease</span></span>
    }
  `,
  host: { class: 'me-logo', '[class.inverse]': 'inverse()' },
  styles: `
    :host {
      display: inline-flex;
      align-items: center;
      gap: 0.55rem;
      color: var(--text);
      user-select: none;
    }
    .mark {
      flex-shrink: 0;
      filter: drop-shadow(0 4px 10px rgba(11, 125, 118, 0.28));
    }
    .heart {
      transform-origin: 20px 21px;
    }
    .pulse {
      stroke-dasharray: 26;
      stroke-dashoffset: 0;
    }
    :host(:hover) .pulse,
    :host-context(a:focus-visible) .pulse {
      animation: me-ecg 1.1s var(--ease-out) both;
      --len: 26;
    }
    :host(:hover) .heart {
      animation: me-heartbeat 1.4s var(--ease-in-out) 1;
    }
    .word {
      font-family: var(--font-display);
      font-weight: 800;
      letter-spacing: -0.025em;
      line-height: 1;
    }
    .accent {
      background: var(--primary-gradient);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }
    :host(.inverse) {
      color: #fff;
    }
    :host(.inverse) .accent {
      background: linear-gradient(90deg, #7fe3d6, #9cc8ff);
      -webkit-background-clip: text;
      background-clip: text;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Logo {
  readonly size = input(36);
  readonly markOnly = input(false, { transform: booleanAttribute });
  /** For dark surfaces (footer, video call). */
  readonly inverse = input(false, { transform: booleanAttribute });
  protected readonly gid = `me-logo-${++nextId}`;
}
