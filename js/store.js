// Application state store with subscribe/notify and debounced autosave.

import { loadState, saveState, createInitialState, todayISO } from './storage.js';
import { approvalAfterChange } from './engine.js';

const listeners = new Set();
const statusListeners = new Set();

let state = null;
let saveTimer = null;
let storageOk = true;
let loadError = null;
let saveBlocked = false; // unreadable saved data with no backup copy: never autosave over it
let draftErrors = null; // error count while an editor draft has errors (not saved)

export function initStore() {
  const loaded = loadState();
  state = loaded.state;
  loadError = loaded.error;
  storageOk = loaded.error !== 'unavailable';
  saveBlocked = Boolean(loaded.saveBlocked);
  if (saveBlocked) storageOk = false;
  return loaded;
}

export function getState() {
  return state;
}

export function isStorageOk() {
  return storageOk;
}

export function isSaveBlocked() {
  return saveBlocked;
}

/** Called once the user has downloaded the unreadable data: autosave may replace it now. */
export function unblockSave() {
  saveBlocked = false;
  storageOk = true;
  emitStatus(currentStatus());
}

export function getLoadError() {
  return loadError;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function onStatus(fn) {
  statusListeners.add(fn);
  return () => statusListeners.delete(fn);
}

function emitStatus(status) {
  for (const fn of statusListeners) fn(status);
}

/** Status events: { kind: 'saved' | 'saving' | 'draft' | 'storage', n? }. The shell translates them. */
export function currentStatus() {
  if (draftErrors) return { kind: 'draft', n: draftErrors };
  return storageOk ? { kind: 'saved' } : { kind: 'storage' };
}

/** n = number of errors in an uncommitted editor draft, or null when there is none. */
export function setDraftStatus(n) {
  draftErrors = n || null;
  emitStatus(currentStatus());
}

function scheduleSave() {
  emitStatus({ kind: 'saving' });
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 300);
}

export function flushSave() {
  clearTimeout(saveTimer);
  if (saveBlocked) {
    emitStatus(currentStatus());
    return;
  }
  const ok = saveState(state);
  storageOk = ok;
  emitStatus(currentStatus());
  for (const fn of listeners) fn(state, { storageOnly: true });
}

/** Replace state via an updater (state => newState). Notifies and autosaves. */
export function update(updater, meta = {}) {
  const prev = state;
  state = updater(state);
  // An approved BIA that changes becomes a draft again (not when data is replaced wholesale).
  if (!meta.replaced) state = approvalAfterChange(prev, state);
  for (const fn of listeners) fn(state, meta);
  scheduleSave();
}

export function replaceState(newState) {
  update(() => newState, { replaced: true });
}

export function resetState() {
  update(() => createInitialState(todayISO()), { replaced: true });
}
