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
  if (['processes', 'organization', 'settings', 'about', 'report'].includes(first)) return { key: first };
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
  const stack = readStack();
  if (stack.length) {
    stack[stack.length - 1] = hash;
    writeStack(stack);
  }
}

// ---------------------------------------------------------------------------
// In-app route stack (sessionStorage): lets "Back" buttons use the browser's
// history when the previous page was in the app, and a fallback otherwise.
// ---------------------------------------------------------------------------

export const ROUTES_KEY = 'bia-tool-routes';
const MAX_STACK = 50;

function readStack() {
  try {
    const v = JSON.parse(sessionStorage.getItem(ROUTES_KEY) || '[]');
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
  } catch (e) {
    return [];
  }
}

function writeStack(stack) {
  try {
    sessionStorage.setItem(ROUTES_KEY, JSON.stringify(stack.slice(-MAX_STACK)));
  } catch (e) {
    /* ignore */
  }
}

/** Pure: the stack after visiting `hash` (going back to the previous entry pops). */
export function nextStack(stack, hash) {
  if (stack[stack.length - 1] === hash) return stack;
  if (stack[stack.length - 2] === hash) return stack.slice(0, -1);
  return [...stack, hash].slice(-MAX_STACK);
}

/** Called by the shell on every route change. */
export function recordRoute(hash) {
  writeStack(nextStack(readStack(), hash));
}

/** The in-app page before the current one, or null. */
export function previousRoute() {
  const stack = readStack();
  return stack.length > 1 ? stack[stack.length - 2] : null;
}

/**
 * Back that behaves as expected: the browser's history.back() when the
 * previous in-app page is the one wanted (any one with { any: true }),
 * else the fallback page. Never changes data.
 */
export function goBack(fallbackHash, { any = false } = {}) {
  const prev = previousRoute();
  if (prev && (any || prev === fallbackHash)) history.back();
  else navigate(fallbackHash);
}

/** Go to a page; the same hash re-renders it. */
export function navigate(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
