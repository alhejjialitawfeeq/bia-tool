// Router state shared by the app shell and the views.
// PURE enough for Node tests: history is only touched when it exists.

export const routerState = { hash: null };

/** '#/processes/abc' -> { key: 'editor', id: 'abc' } etc. */
export function parseRoute(hash) {
  const parts = String(hash || '').replace(/^#\/?/, '').split('/').filter(Boolean);
  const [first, second] = parts;
  if (!first || first === 'home') return { key: 'home' };
  if (first === 'dashboard') return { key: 'dashboard' };
  if (first === 'processes' && second === 'quick') return { key: 'wizard' };
  if (first === 'processes' && second) return { key: 'editor', id: decodeURIComponent(second) };
  if (['processes', 'organization', 'settings', 'about'].includes(first)) return { key: first };
  return { key: 'notfound' };
}

/** The route the app should render now (always derived from the current hash). */
export function currentRoute() {
  return parseRoute(routerState.hash);
}

/**
 * Change the URL without a hashchange re-render, e.g. when a new process is
 * first saved: #/processes/new -> #/processes/<id>. Later re-renders then open
 * the saved process instead of an empty "New process" form.
 */
export function replaceHash(hash) {
  if (typeof history !== 'undefined' && history.replaceState) history.replaceState(null, '', hash);
  routerState.hash = hash;
}

/** Go to a page; the same hash re-renders it. */
export function navigate(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
