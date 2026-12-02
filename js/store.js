// Application state store with subscribe/notify and debounced autosave.

import { loadState, saveState, createInitialState, todayISO } from './storage.js';

const listeners = new Set();
const statusListeners = new Set();

let state = null;
let saveTimer = null;
let storageOk = true;
let loadError = null;
let draftStatus = null; // e.g. "Not saved: fix 2 error(s)" while the editor has errors

export function initStore() {
  const loaded = loadState();
  state = loaded.state;
  loadError = loaded.error;
  storageOk = loaded.error !== 'unavailable';
  return loaded;
}

export function getState() {
  return state;
}

export function isStorageOk() {
  return storageOk;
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

export function setDraftStatus(text) {
  draftStatus = text;
  emitStatus(text ? { kind: 'error', text } : { kind: 'saved', text: storageOk ? 'Saved' : 'Not saved (storage unavailable)' });
}

function scheduleSave() {
  emitStatus({ kind: 'saving', text: 'Saving…' });
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSave, 300);
}

export function flushSave() {
  clearTimeout(saveTimer);
  const ok = saveState(state);
  storageOk = ok;
  if (draftStatus) emitStatus({ kind: 'error', text: draftStatus });
  else emitStatus(ok ? { kind: 'saved', text: 'Saved' } : { kind: 'error', text: 'Not saved (storage unavailable)' });
  for (const fn of listeners) fn(state, { storageOnly: true });
}

/** Replace state via an updater (state => newState). Notifies and autosaves. */
export function update(updater, meta = {}) {
  state = updater(state);
  for (const fn of listeners) fn(state, meta);
  scheduleSave();
}

export function replaceState(newState) {
  update(() => newState, { replaced: true });
}

export function resetState() {
  update(() => createInitialState(todayISO()), { replaced: true });
}
