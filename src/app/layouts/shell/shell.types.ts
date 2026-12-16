import type { Role } from '@models';

/** One link in a role area's sidebar (and optionally its mobile bottom bar). */
export interface ShellNavItem {
  id: string;
  /** i18n key. */
  label: string;
  /** Shorter i18n key for the mobile bottom bar. */
  short?: string;
  icon: string;
  link: string;
  /** Other path prefixes that also mark this item as the current page. */
  match?: readonly string[];
  /** Count shown as a badge (read inside the template, so signals stay reactive). */
  badge?: () => number;
  /** 'alert' (red, needs attention) or 'info' (teal). */
  badgeTone?: 'alert' | 'info';
  /** i18n key with {n} read by screen readers, e.g. "{n} pending". */
  badgeLabel?: string;
  /** Product tour target (data-tour). */
  tour?: string;
}

export interface ShellNavGroup {
  /** i18n key. */
  label: string;
  items: readonly ShellNavItem[];
}

export interface ShellCta {
  label: string;
  icon: string;
  link: string;
}

export interface ShellConfig {
  role: Role;
  groups: readonly ShellNavGroup[];
  /** Ids of up to four items for the mobile bottom bar ("More" is added). */
  bottom: readonly string[];
  profileLink: string;
  /** Optional primary action in the desktop top bar. */
  cta?: ShellCta;
}
