import type { I18nService } from '@core/i18n/i18n.service';
import { RefreshCw, WifiOff } from 'lucide';
import type { BackendService, BackendMode } from './backend.service';

/** The first wait between checks; it doubles up to `MOST_MS`, as with the bar shown while the server is down. */
const FIRST_MS = 2000;
const MOST_MS = 30_000;
const SVG_NS = 'http://www.w3.org/2000/svg';

type IconNode = [tag: string, attrs: Record<string, string | number | undefined>][];

/**
 * Start-up when the server was chosen but can't be reached (`detect()` found it `unreachable`).
 * The app isn't shown yet: without the server it has none of the user's data, and the
 * browser-only demo data would look like theirs. Instead a page says it is waiting for the
 * server, which is asked again after a growing wait, at once on "Try again", and when the
 * browser is back online or the tab is shown again.
 *
 * Resolves `api` once the server answers, and start-up goes on as usual; or `local` if the
 * user starts the demo instead, for this visit only. Built without Angular, which starts
 * only after this.
 */
export function waitForServer(backend: BackendService, i18n: I18nService): Promise<BackendMode> {
  return new Promise((resolve) => {
    const t = (key: string) => i18n.t(key);
    let wait = FIRST_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let asking: AbortController | null = null;

    const retryIcon = icon(RefreshCw, 16);
    const retryText = h('span');
    const retry = h('button', { type: 'button', className: 'btn btn-primary' }, retryIcon, retryText);
    const demo = h('button', { type: 'button', className: 'btn btn-ghost' }, t('common.serverWaitDemo'));
    const status = h('p', { className: 'server-wait-status' });
    status.setAttribute('aria-live', 'polite');
    const page = h(
      'main',
      { className: 'server-wait' },
      h(
        'div',
        { className: 'server-wait-card' },
        h('span', { className: 'server-wait-icon' }, icon(WifiOff, 26)),
        h('h1', {}, t('common.serverWaitTitle')),
        h('p', {}, t('common.serverWaitText')),
        status,
        h('div', { className: 'server-wait-actions' }, retry, demo),
        h('p', { className: 'server-wait-note' }, t('common.serverWaitDemoNote')),
      ),
    );

    const show = (checking: boolean) => {
      retry.disabled = checking;
      retryIcon.classList.toggle('spin', checking);
      retryText.textContent = t(checking ? 'common.serverChecking' : 'common.retry');
      status.textContent = checking ? '' : t('common.serverWaitNoAnswer');
    };
    const later = () => {
      timer = setTimeout(() => void check(), wait);
      wait = Math.min(wait * 2, MOST_MS);
    };
    const check = async () => {
      if (asking) return;
      clearTimeout(timer);
      asking = new AbortController();
      show(true);
      const found = await backend.detect(asking.signal);
      if (asking.signal.aborted) return; // the demo was started meanwhile
      asking = null;
      if (found !== 'unreachable') return finish(found);
      show(false);
      later();
    };
    const soon = () => {
      if (document.visibilityState !== 'visible') return;
      wait = FIRST_MS;
      void check();
    };
    const finish = (mode: BackendMode) => {
      asking?.abort();
      clearTimeout(timer);
      removeEventListener('online', soon);
      document.removeEventListener('visibilitychange', soon);
      page.remove();
      resolve(mode);
    };

    retry.addEventListener('click', () => {
      wait = FIRST_MS;
      void check();
    });
    demo.addEventListener('click', () => finish('local'));
    addEventListener('online', soon);
    document.addEventListener('visibilitychange', soon);
    show(false);
    document.body.prepend(page);
    later();
  });
}

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<Pick<HTMLElementTagNameMap[K], 'className'>> & { type?: string } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.className) el.className = props.className;
  if (props.type) el.setAttribute('type', props.type);
  el.append(...children);
  return el;
}

/** A Lucide icon drawn like `me-icon`, which needs Angular. */
function icon(node: IconNode, size: number): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  const attrs = { viewBox: '0 0 24 24', width: size, height: size, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8 };
  for (const [key, value] of Object.entries(attrs)) svg.setAttribute(key, String(value));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const [tag, childAttrs] of node) {
    const child = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(childAttrs)) if (value != null) child.setAttribute(key, String(value));
    svg.append(child);
  }
  return svg;
}
