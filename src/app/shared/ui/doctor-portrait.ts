import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { PortraitBg, PortraitHairColor, PortraitSeed } from '@models';

const SKIN: Record<PortraitSeed['skin'], readonly [base: string, shade: string]> = {
  1: ['#f6d7c3', '#e9bfa5'],
  2: ['#eec1a0', '#ddaa86'],
  3: ['#d9a47e', '#c48d66'],
  4: ['#b97f58', '#a36c47'],
  5: ['#8d5a3b', '#784a2f'],
  6: ['#5f3b26', '#4e301e'],
};

const HAIR: Record<PortraitHairColor, string> = {
  black: '#1f1a17',
  'dark-brown': '#3b2a20',
  brown: '#6b4a32',
  grey: '#9aa3ad',
  white: '#e3e6ea',
};

/** Background gradient, a deep accent (tie, turban, pen) and a soft cloth colour (blouse, hijab). */
const BG: Record<PortraitBg, { from: string; to: string; deep: string; cloth: string }> = {
  teal: { from: '#d8f3ef', to: '#a5e3da', deep: '#0f766e', cloth: '#2a9d8f' },
  blue: { from: '#dbe8ff', to: '#b3cdf9', deep: '#1d4ed8', cloth: '#3b6fd8' },
  green: { from: '#dcf5e6', to: '#a9e3c1', deep: '#15803d', cloth: '#2f9e66' },
  amber: { from: '#fdecc8', to: '#f9d58b', deep: '#b45309', cloth: '#c98a1b' },
  purple: { from: '#ece4ff', to: '#cdbcfb', deep: '#6d28d9', cloth: '#8e5bd6' },
  pink: { from: '#fde2ec', to: '#f7b6cd', deep: '#be185d', cloth: '#d0578a' },
  navy: { from: '#dde5f0', to: '#b4c3d9', deep: '#1e3a8a', cloth: '#3c5a85' },
};

let nextId = 0;

/**
 * Illustrated doctor portrait drawn from a seed, so every demo doctor has a
 * consistent face without stock photos or external image services.
 */
@Component({
  selector: 'me-doctor-portrait',
  template: `
    @let s = seed();
    @let c = colors();
    <svg
      viewBox="0 0 120 120"
      [attr.width]="size()"
      [attr.height]="size()"
      [attr.role]="name() ? 'img' : null"
      [attr.aria-label]="name() || null"
      [attr.aria-hidden]="name() ? null : 'true'"
    >
      <defs>
        <linearGradient [attr.id]="gid" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" [attr.stop-color]="c.bg.from" />
          <stop offset="1" [attr.stop-color]="c.bg.to" />
        </linearGradient>
      </defs>
      <rect width="120" height="120" [attr.fill]="'url(#' + gid + ')'" />
      <circle cx="96" cy="20" r="28" fill="#fff" opacity="0.28" />
      <circle cx="14" cy="104" r="18" fill="#fff" opacity="0.16" />

      <!-- Hair behind the head -->
      @switch (s.hair) {
        @case ('long') {
          <path [attr.fill]="c.hair" d="M35.5 58C33.5 34 46 25 60 25s26.5 9 24.5 33c-.5 14 1.5 26 6.5 36-11 5-51 5-62 0 5-10 7-22 6.5-36z" />
        }
        @case ('bob') {
          <path [attr.fill]="c.hair" d="M36.5 56C35 35 47 26.5 60 26.5S85 35 83.5 56c0 8-.5 14-2 19.5-5.5 1.5-12.5.5-15.5-1.5H54c-3 2-10 3-15.5 1.5-1.5-5.5-2-11.5-2-19.5z" />
        }
        @case ('bun') {
          <circle cx="60" cy="24.5" r="9" [attr.fill]="c.hair" />
        }
        @case ('ponytail') {
          <path [attr.fill]="c.hair" d="M73 37c15 2 20.5 18.5 15.5 39-2 6-5 10-8 12 2-10 2-22-2-32z" />
        }
      }

      <!-- White coat -->
      <path d="M14 120c0-19 17-29 46-31 29 2 46 12 46 31z" fill="#fff" stroke="#d5dee8" stroke-width="1" />
      <path d="M49 90l11 18 11-18q-11 5-22 0z" [attr.fill]="c.shirt" />
      @if (gender() === 'male') {
        <path d="M58 96h4l1.5 3-2 13-1.5 2-1.5-2-2-13z" [attr.fill]="c.bg.deep" />
      }
      <path d="M49 90l7 14-4 2-8-13z" fill="#eef2f7" />
      <path d="M71 90l-7 14 4 2 8-13z" fill="#eef2f7" />
      <rect x="31" y="99" width="2.2" height="8" rx="1" [attr.fill]="c.bg.deep" />
      <path d="M29.5 105.5h12" stroke="#d5dee8" stroke-width="1.4" stroke-linecap="round" />
      <!-- Stethoscope -->
      <path d="M47.5 90.5c-2.5 7.5-1.5 13.5 1.5 17.5" fill="none" stroke="#334155" stroke-width="2.2" stroke-linecap="round" />
      <path d="M72.5 90.5c2.5 7.5 2 12.5-.5 16.5" fill="none" stroke="#334155" stroke-width="2.2" stroke-linecap="round" />
      <circle cx="49.5" cy="109" r="1.7" fill="#334155" />
      <circle cx="71.8" cy="110" r="3.8" fill="#cbd5e1" stroke="#334155" stroke-width="1.8" />

      @if (s.hair === 'hijab') {
        <path [attr.fill]="c.bg.cloth" d="M35 60c-2-25 11-36 25-36s27 11 25 36c-.5 14-3 26-7 36-6 4-30 4-36 0-4-10-6.5-22-7-36z" />
      } @else {
        <!-- Neck and ears -->
        <path d="M52 72v16q8 6 16 0V72z" [attr.fill]="c.skinShade" />
        <ellipse cx="41.5" cy="57" rx="3.6" ry="5.2" [attr.fill]="c.skin" />
        <ellipse cx="78.5" cy="57" rx="3.6" ry="5.2" [attr.fill]="c.skin" />
      }

      <!-- Face -->
      <ellipse cx="60" cy="54" rx="19" ry="22" [attr.fill]="c.skin" />
      <circle cx="48.5" cy="64" r="3.2" fill="#f06a6a" opacity="0.14" />
      <circle cx="71.5" cy="64" r="3.2" fill="#f06a6a" opacity="0.14" />
      <path d="M48 50q4.5-2.5 8.5-.5M63.5 49.5q4-2 8.5.5" fill="none" [attr.stroke]="c.brow" stroke-width="1.8" stroke-linecap="round" />
      <ellipse cx="52.5" cy="56" rx="2" ry="2.3" fill="#1f2937" />
      <ellipse cx="67.5" cy="56" rx="2" ry="2.3" fill="#1f2937" />
      <circle cx="53.2" cy="55.2" r="0.6" fill="#fff" />
      <circle cx="68.2" cy="55.2" r="0.6" fill="#fff" />
      <path d="M60 58q-2 5.5.5 6.5" fill="none" [attr.stroke]="c.skinShade" stroke-width="1.6" stroke-linecap="round" />
      @if (s.bindi) {
        <circle cx="60" cy="46.3" r="1.5" fill="#d32f2f" />
      }

      @switch (s.facialHair) {
        @case ('stubble') {
          <path [attr.fill]="c.hair" opacity="0.22" d="M43 63c2.5 11.5 9.5 15.5 17 15.5s14.5-4 17-15.5c-4 7-10 9.5-17 9.5s-13-2.5-17-9.5zM54 66.3q6-1.9 12 0-6 1.1-12 0z" />
        }
        @case ('beard') {
          <path [attr.fill]="c.hair" d="M41.5 57c0 17 8.5 25.5 18.5 25.5S78.5 74 78.5 57c-1.5 8-5 13.5-11.5 15-2.5-1.8-4.7-2.4-7-2.4s-4.5.6-7 2.4c-6.5-1.5-10-7-11.5-15z" />
        }
      }
      <path [attr.d]="gender() === 'female' ? 'M54.5 68.5q5.5 5.5 11 0-5.5 2-11 0z' : 'M55 68.6q5 4.6 10 0-5 1.6-10 0z'" [attr.fill]="gender() === 'female' ? '#c75b64' : '#a8524a'" />
      @if (s.facialHair === 'moustache' || s.facialHair === 'beard') {
        <path [attr.fill]="c.hair" d="M53.5 66.8c2-2.2 5-2.2 6.5-.8 1.5-1.4 4.5-1.4 6.5.8-2 1.2-4.5 1-6.5.3-2 .7-4.5.9-6.5-.3z" />
      }

      <!-- Hair in front -->
      @switch (s.hair) {
        @case ('short') {
          <path [attr.fill]="c.hair" d="M40.5 54C39 37 48 29 60.5 29S81.5 37 79.5 54c-1-7-3.5-11.5-8-13.5-6.5 2.5-16.5 2-23.5 1-3.5 2.5-6 6.5-7.5 12.5z" />
        }
        @case ('side-part') {
          <path [attr.fill]="c.hair" d="M40.5 54c-2-18 8.5-25.5 20.5-25.5S82 37 79.5 54c-.7-7-2.5-11-6-13.5-7.5 2-16.5-1.5-21.5-4-4 4-9 9.5-11.5 17.5z" />
        }
        @case ('buzz') {
          <path [attr.fill]="c.hair" opacity="0.9" d="M41.5 50c0-13 8.5-19.5 18.5-19.5S78.5 37 78.5 50c-2.5-8-9.5-12.5-18.5-12.5S44 42 41.5 50z" />
        }
        @case ('bald') {
          <path [attr.fill]="c.hair" d="M40.6 49c-.4 4 .1 8 1.4 10.5l1.2-9c-.6-1.1-1.6-1.5-2.6-1.5zM79.4 49c.4 4-.1 8-1.4 10.5l-1.2-9c.6-1.1 1.6-1.5 2.6-1.5z" />
          <ellipse cx="52" cy="38" rx="5" ry="2.4" fill="#fff" opacity="0.22" />
        }
        @case ('curly') {
          <g [attr.fill]="c.hair">
            <path d="M41 52c-1-10 5-17 19-18 14 1 20 8 19 18-3-7-9-11-19-11s-16 4-19 11z" />
            <circle cx="45" cy="42" r="6" />
            <circle cx="50" cy="35.5" r="6.5" />
            <circle cx="58" cy="31.5" r="7" />
            <circle cx="66.5" cy="32" r="7" />
            <circle cx="73.5" cy="36.5" r="6.5" />
            <circle cx="77" cy="43.5" r="5.5" />
            <circle cx="41.8" cy="48.5" r="4.3" />
            <circle cx="78.2" cy="48.5" r="4.3" />
          </g>
        }
        @case ('long') {
          <path [attr.fill]="c.hair" d="M40.5 55c-1-19 8.5-26.5 20-26.5S81 36 79.5 55c-1.5-8-5-14-10.5-16.5-6 4-17 7-28.5 16.5z" />
        }
        @case ('bob') {
          <path [attr.fill]="c.hair" d="M41.5 50c-.5-13.5 8-20.5 18.5-20.5S79 36.5 78.5 50c-5.5-4.5-11.5-6-18.5-6s-13 1.5-18.5 6z" />
        }
        @case ('bun') {
          <path [attr.fill]="c.hair" d="M40.5 54c-1-17 8-24.5 19.5-24.5S80.5 37 79.5 54c-2-8-6.5-13.5-13.5-15.5-3 1.5-5 2.5-6 4.5-1-2-3-3-6-4.5-7 2-11.5 7.5-13.5 15.5z" />
        }
        @case ('ponytail') {
          <path [attr.fill]="c.hair" d="M40.5 54c-1-17 8-24.5 19.5-24.5S80.5 37 79.5 54c-2-8-6.5-13.5-13.5-15.5-3 1.5-5 2.5-6 4.5-1-2-3-3-6-4.5-7 2-11.5 7.5-13.5 15.5z" />
          <circle cx="76.5" cy="38.5" r="2.4" [attr.fill]="c.bg.deep" />
        }
        @case ('turban') {
          <path [attr.fill]="c.bg.deep" d="M38.5 50C36 31 47 21 60 21s24 10 21.5 29c-5-6.5-13-10-21.5-10s-16.5 3.5-21.5 10z" />
          <path d="M42 41.5c7-8 29-8 36 0M45 33c8-6 22-6 30 0M60 40l-4-15" fill="none" stroke="#000" stroke-opacity="0.22" stroke-width="1.6" stroke-linecap="round" />
        }
        @case ('hijab') {
          <path [attr.fill]="c.bg.cloth" d="M40.5 58c0-17 8.5-25 19.5-25s19.5 8 19.5 25c-1-13-8.5-20.5-19.5-20.5S41.5 45 40.5 58z" />
          <path d="M40.5 58c0-17 8.5-25 19.5-25s19.5 8 19.5 25" fill="none" stroke="#000" stroke-opacity="0.12" stroke-width="1.4" />
        }
      }

      @if (s.glasses) {
        <g fill="#fff" fill-opacity="0.18" stroke="#1f2937" stroke-width="1.5">
          <rect x="46" y="51.5" width="12" height="9" rx="3.5" />
          <rect x="62" y="51.5" width="12" height="9" rx="3.5" />
        </g>
        <path d="M58 55q2-1.2 4 0M46 55l-4-1M74 55l4-1" fill="none" stroke="#1f2937" stroke-width="1.5" stroke-linecap="round" />
      }
    </svg>
  `,
  host: { class: 'me-doctor-portrait', '[class.rounded]': 'shape() === "rounded"' },
  styles: `
    :host {
      display: inline-block;
      flex-shrink: 0;
      line-height: 0;
      border-radius: 50%;
      overflow: hidden;
      isolation: isolate;
      box-shadow: inset 0 0 0 1px rgba(15, 23, 42, 0.04);
    }
    :host(.rounded) {
      border-radius: 24%;
    }
    svg {
      display: block;
      width: 100%;
      height: auto;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DoctorPortrait {
  readonly seed = input.required<PortraitSeed>();
  readonly gender = input<'male' | 'female'>('male');
  readonly size = input<number | string>(96);
  readonly shape = input<'circle' | 'rounded'>('circle');
  /** Accessible name; omit when the doctor's name is shown alongside. */
  readonly name = input('');

  protected readonly gid = `me-portrait-${++nextId}`;

  protected readonly colors = computed(() => {
    const s = this.seed();
    const [skin, skinShade] = SKIN[s.skin] ?? SKIN[3];
    const hair = HAIR[s.hairColor] ?? HAIR.black;
    const bg = BG[s.bg] ?? BG.teal;
    return {
      skin,
      skinShade,
      hair,
      brow: s.hairColor === 'white' ? '#aab3bd' : s.hairColor === 'grey' ? '#7d8792' : hair,
      bg,
      shirt: this.gender() === 'male' ? '#cfe0ff' : bg.to,
    };
  });
}
