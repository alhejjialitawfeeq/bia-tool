// Application state store with subscribe/notify and debounced autosave.

import { loadState, saveState, createInitialState, todayISO, cleanState, parseImportText } from './storage.js';
import { approvalAfterChange } from './engine.js';
import { History } from './history.js';
import { getFlags, setFlags } from './flags.js';

export const HISTORY_KEY = 'bia-tool-history-v1';

const listeners = new Set();
const statusListeners = new Set();

let state = null;
let saveTimer = null;
let storageOk = true;
let loadError = null;
let saveBlocked = false; // unreadable saved data with no backup copy: never autosave over it
let draftErrors = null; // error count while an editor draft has errors (not saved)
let history = new History();
const historyListeners = new Set();

export function initStore() {
  const loaded = loadState();
  state = loaded.state;
  loadError = loaded.error;
  storageOk = loaded.error !== 'unavailable';
  saveBlocked = Boolean(loaded.saveBlocked);
  if (saveBlocked) storageOk = false;
  history = loadHistory();
  return loaded;
}

// ---------------------------------------------------------------------------
// Undo history (js/history.js), kept in localStorage next to the data
// ---------------------------------------------------------------------------

/** Every stored snapshot goes through the same migrate/clean path as saved data; bad ones are dropped. */
function validSnapshotState(s) {
  const r = parseImportText(JSON.stringify(s));
  return r.ok ? r.state : null;
}

function loadHistory() {
  try {
    const text = window.localStorage.getItem(HISTORY_KEY);
    if (!text) return new History();
    return History.fromJSON(JSON.parse(text), { validateState: validSnapshotState });
  } catch (e) {
    return new History();
  }
}

/** Writes the history; when storage is full the oldest entries are left out until it fits (memory keeps all). */
export const PERSIST_LIMIT = 10;

function saveHistory() {
  // 30 steps in memory; only the last 10 each way are kept in storage (snapshots are whole states)
  const json = history.toJSON();
  let past = json.past.slice(-PERSIST_LIMIT);
  let future = json.future.slice(-PERSIST_LIMIT);
  for (;;) {
    try {
      window.localStorage.setItem(HISTORY_KEY, JSON.stringify({ v: 1, past, future }));
      return true;
    } catch (e) {
      if (past.length) past = past.slice(1);
      else if (future.length) future = future.slice(1);
      else {
        try {
          window.localStorage.removeItem(HISTORY_KEY);
        } catch (e2) {
          /* ignore */
        }
        return false; // memory only, never an error message
      }
    }
  }
}

function emitHistory() {
  for (const fn of historyListeners) fn();
}

export function onHistory(fn) {
  historyListeners.add(fn);
  return () => historyListeners.delete(fn);
}

export function canUndo() {
  return history.canUndo();
}

export function canRedo() {
  return history.canRedo();
}

export function peekUndo() {
  return history.peekUndo();
}

export function peekRedo() {
  return history.peekRedo();
}

/** The current data and flags, as a history snapshot. */
export function currentSnapshot() {
  return { state: cleanState(state), flags: getFlags() };
}

/** Applies a snapshot (undo/redo/restore): not recorded, approval status untouched, flags restored. */
export function restoreSnapshot(snapshot) {
  update(() => JSON.parse(JSON.stringify(snapshot.state)), { replaced: true, noHistory: true, source: 'history', flags: snapshot.flags });
}

/** Undo the last change. Returns its label ({ key, params }) or null. */
export function undo() {
  const r = history.undo(currentSnapshot());
  if (!r) return null;
  restoreSnapshot(r.snapshot);
  emitHistory();
  return r.label;
}

export function redo() {
  const r = history.redo(currentSnapshot());
  if (!r) return null;
  restoreSnapshot(r.snapshot);
  emitHistory();
  return r.label;
}

export function clearHistory() {
  history.clear();
  emitHistory();
  scheduleSave();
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

/** pagehide: write only a save that is still waiting (never rewrites storage for nothing). */
export function flushPendingSave() {
  if (saveTimer !== null) flushSave();
}

export function flushSave() {
  clearTimeout(saveTimer);
  saveTimer = null;
  if (saveBlocked) {
    emitStatus(currentStatus());
    return;
  }
  const ok = saveState(state);
  storageOk = ok;
  if (ok) saveHistory();
  emitStatus(currentStatus());
  for (const fn of listeners) fn(state, { storageOnly: true });
}

function snapshotOrNull(s) {
  try {
    return { state: cleanState(s), flags: getFlags() };
  } catch (e) {
    return null;
  }
}

/**
 * Replace state via an updater (state => newState). Notifies and autosaves.
 * meta.label ({ key, params }) names the change for Undo; meta.coalesceKey
 * joins quick edits of one field into one undo step; meta.noHistory skips
 * the history; meta.flags ({ sample, exported }) are set after the snapshot
 * of the old data was taken. Listeners get meta.recorded = true when the
 * change added a new undo step (typing coalesced into the last step does not).
 */
export function update(updater, meta = {}) {
  const prev = state;
  const before = meta.noHistory ? null : snapshotOrNull(prev);
  state = updater(state);
  // An approved BIA that changes becomes a draft again (not when data is replaced wholesale).
  if (!meta.replaced) state = approvalAfterChange(prev, state);
  let recorded = false;
  if (before) {
    const after = snapshotOrNull(state);
    const changedData = !after || JSON.stringify(after.state) !== JSON.stringify(before.state);
    const changedFlags = meta.flags && Object.keys(meta.flags).some((k) => typeof meta.flags[k] === 'boolean' && meta.flags[k] !== before.flags[k]);
    if (changedData || changedFlags) {
      // typing coalesced into the last undo step is not a new change (the return banner counts steps)
      recorded = history.record(before, meta.label, { coalesceKey: meta.coalesceKey || null });
    }
  }
  if (meta.flags) setFlags(meta.flags);
  const m = recorded ? { ...meta, recorded } : meta;
  for (const fn of listeners) fn(state, m);
  if (recorded) emitHistory();
  scheduleSave();
}

export function replaceState(newState, meta = {}) {
  update(() => newState, { replaced: true, ...meta });
}

export function resetState(meta = {}) {
  update(() => createInitialState(todayISO()), { replaced: true, ...meta });
}
