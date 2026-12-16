/** DOM helpers for finding the elements the tour points at. */

/** True when the element is rendered and takes up space on the page. */
export function isShown(el: Element): boolean {
  if (!el.isConnected) return false;
  if (typeof el.checkVisibility === 'function' && !el.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true })) {
    return false;
  }
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

/**
 * The first visible `[data-tour=name]` element. The app shell renders the same
 * navigation twice (sidebar and phone bottom bar); only one of them is shown.
 */
export function findTarget(name: string): HTMLElement | null {
  const nodes = document.querySelectorAll<HTMLElement>(`[data-tour="${CSS.escape(name)}"]`);
  for (const el of Array.from(nodes)) if (isShown(el)) return el;
  return null;
}

/**
 * Resolves with the target as soon as it is visible, or with null once
 * `deadline()` (a `performance.now()` time, read on every check) has passed or
 * the signal is aborted. Watches DOM changes, plus a slow poll for changes a
 * MutationObserver does not see (layout, media queries, lazy content).
 */
export function waitForTarget(name: string, deadline: () => number, signal: AbortSignal): Promise<HTMLElement | null> {
  return new Promise((resolve) => {
    let done = false;
    let frame = 0;
    const observer = new MutationObserver(() => {
      if (!frame) frame = requestAnimationFrame(check);
    });
    const poll = setInterval(check, 150);

    function finish(el: HTMLElement | null): void {
      if (done) return;
      done = true;
      observer.disconnect();
      clearInterval(poll);
      cancelAnimationFrame(frame);
      signal.removeEventListener('abort', onAbort);
      resolve(el);
    }
    function check(): void {
      frame = 0;
      if (done) return;
      const el = findTarget(name);
      if (el) finish(el);
      else if (performance.now() >= deadline()) finish(null);
    }
    function onAbort(): void {
      finish(null);
    }

    if (signal.aborted) {
      finish(null);
      return;
    }
    signal.addEventListener('abort', onAbort);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-tour', 'hidden', 'class', 'style'],
    });
    check();
  });
}

/** True when the element sits in a fixed or sticky container (always on screen). */
export function isPinned(el: Element): boolean {
  for (let node: Element | null = el; node && node !== document.body; node = node.parentElement) {
    const pos = getComputedStyle(node).position;
    if (pos === 'fixed' || pos === 'sticky') return true;
  }
  return false;
}
