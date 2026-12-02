// Shared router state so views can update the URL without a re-render.
export const routerState = { hash: null };

/** Change the URL without triggering a hashchange re-render (e.g. a new process was saved). */
export function replaceHash(hash) {
  history.replaceState(null, '', hash);
  routerState.hash = hash;
}
