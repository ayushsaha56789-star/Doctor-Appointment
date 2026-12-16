import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TPipe } from '@core/i18n/i18n.pipes';
import { AuthService } from '@services/auth.service';
import { Avatar } from '@shared/ui/avatar';
import { DoctorPortrait } from '@shared/ui/doctor-portrait';
import { Icon } from '@shared/ui/icon';
import { Menu } from '@shared/ui/menu';
import './shell.i18n';

/** Avatar for the signed-in user: the illustrated portrait for doctors, initials otherwise. */
@Component({
  selector: 'me-shell-user-avatar',
  imports: [Avatar, DoctorPortrait],
  template: `
    @if (auth.doctor(); as d) {
      <me-doctor-portrait [seed]="d.portrait" [gender]="d.gender === 'female' ? 'female' : 'male'" [size]="size()" [name]="d.name" />
    } @else {
      <me-avatar [name]="auth.user()?.name ?? ''" [size]="size()" [tone]="auth.role() === 'admin' ? 'navy' : null" />
    }
  `,
  host: { style: 'display:inline-flex;flex-shrink:0' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellUserAvatar {
  readonly size = input(36);
  protected readonly auth = inject(AuthService);
}

/** Top-bar profile menu: who is signed in, profile, settings, help and log out. */
@Component({
  selector: 'me-shell-user-menu',
  imports: [Menu, Icon, RouterLink, TPipe, ShellUserAvatar],
  template: `
    <me-menu [label]="'shell.profile.menu' | t" align="end" minWidth="16rem" triggerClass="profile-btn" caret>
      <span menu-trigger class="pt">
        <me-shell-user-avatar [size]="34" />
        <span class="pt-text">
          <span class="pt-name">{{ name() }}</span>
          <span class="pt-role">{{ 'role.' + role() | t }}</span>
        </span>
      </span>
      <div class="pm-head">
        <me-shell-user-avatar [size]="44" />
        <div class="pm-who">
          <strong class="pm-name">{{ name() }}</strong>
          <span class="pm-email">{{ auth.user()?.email }}</span>
          <span class="badge primary pm-role">{{ 'role.' + role() | t }}</span>
        </div>
      </div>
      <hr class="me-menu-sep" />
      <a class="me-menu-item" [routerLink]="profileLink()"><me-icon name="circle-user" [size]="18" />{{ 'shell.profile.myProfile' | t }}</a>
      <a class="me-menu-item" [routerLink]="'/' + role() + '/settings'"><me-icon name="settings" [size]="18" />{{ 'nav.settings' | t }}</a>
      <a class="me-menu-item" [routerLink]="'/' + role() + '/help'"><me-icon name="life-buoy" [size]="18" />{{ 'shell.profile.help' | t }}</a>
      <hr class="me-menu-sep" />
      <button type="button" class="me-menu-item danger" (click)="logout.emit()"><me-icon name="log-out" [size]="18" />{{ 'nav.logout' | t }}</button>
    </me-menu>
  `,
  styles: `
    :host {
      display: inline-flex;
    }
    :host ::ng-deep .profile-btn {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      min-height: 2.75rem;
      padding: 0.2rem 0.45rem 0.2rem 0.2rem;
      border: 1px solid transparent;
      border-radius: var(--radius-full);
      color: var(--text-2);
      transition:
        background-color var(--dur-2) var(--ease-out),
        border-color var(--dur-2) var(--ease-out);
    }
    :host ::ng-deep .profile-btn:hover,
    :host ::ng-deep .profile-btn[aria-expanded='true'] {
      background: var(--surface-2);
      border-color: var(--border);
    }
    .pt {
      display: inline-flex;
      align-items: center;
      gap: 0.6rem;
      min-width: 0;
    }
    .pt-text {
      display: grid;
      text-align: start;
      line-height: 1.2;
      max-width: 10rem;
    }
    .pt-name {
      font-weight: 650;
      font-size: 0.88rem;
      color: var(--text);
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .pt-role {
      font-size: 0.74rem;
      color: var(--text-muted);
    }
    @media (max-width: 1100px) {
      .pt-text {
        display: none;
      }
    }
    .pm-head {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.6rem 0.75rem 0.5rem;
    }
    .pm-who {
      display: grid;
      gap: 0.1rem;
      min-width: 0;
    }
    .pm-name {
      font-size: 0.95rem;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pm-email {
      font-size: 0.8rem;
      color: var(--text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pm-role {
      justify-self: start;
      margin-top: 0.25rem;
      min-height: 1.35rem;
      font-size: 0.72rem;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellUserMenu {
  readonly profileLink = input.required<string>();
  readonly logout = output<void>();

  protected readonly auth = inject(AuthService);
  protected readonly role = computed(() => this.auth.role() ?? 'patient');
  protected readonly name = computed(() => this.auth.user()?.name ?? '');
}
