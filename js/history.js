// Undo / redo history. PURE module (no DOM, no storage): tested in Node.
//
// A snapshot is { state, flags: { sample, exported } }: the full app state as
// stored (cleanState) plus the two flags that travel with the data.
// record() is called with the snapshot taken BEFORE a change; undo(current)
// hands back the previous snapshot and keeps `current` for redo.
// Labels are i18n references: { key, params }.

export const HISTORY_LIMIT = 30;
export const COALESCE_MS = 2000;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** A snapshot as stored: the state must look like app data; flags are booleans. */
function normalizeSnapshot(snap, validateState) {
  if (!isObj(snap) || !isObj(snap.state)) return null;
  let state = snap.state;
  try {
    if (validateState) state = validateState(snap.state);
  } catch (e) {
    return null; // a validator that throws rejects the entry
  }
  if (!isObj(state) || !Array.isArray(state.processes) || !isObj(state.organization) || !isObj(state.settings)) return null;
  const f = isObj(snap.flags) ? snap.flags : {};
  return { state, flags: { sample: f.sample === true, exported: f.exported === true } };
}

function normalizeLabel(label) {
  if (isObj(label) && typeof label.key === 'string') return { key: label.key, params: isObj(label.params) ? { ...label.params } : {} };
  return { key: 'undo.l.change', params: {} };
}

function normalizeEntry(e, validateState) {
  if (!isObj(e)) return null;
  const snapshot = normalizeSnapshot(e.snapshot, validateState);
  if (!snapshot) return null;
  return {
    snapshot,
    label: normalizeLabel(e.label),
    coalesceKey: typeof e.coalesceKey === 'string' ? e.coalesceKey : null,
    time: Number.isFinite(e.time) ? e.time : 0
  };
}

export class History {
  constructor({ limit = HISTORY_LIMIT } = {}) {
    this.limit = limit;
    this.past = [];
    this.future = [];
  }

  /**
   * Remember the state before a change. A change with the same coalesceKey
   * as the last one, less than 2 s later, joins it (one undo step for typing
   * in one field): the oldest snapshot is kept and only the time moves on.
   * Returns true when a new entry was added.
   */
  record(snapshot, label, { coalesceKey = null, now = Date.now() } = {}) {
    this.future = [];
    const last = this.past[this.past.length - 1];
    if (coalesceKey && last && last.coalesceKey === coalesceKey && now - last.time < COALESCE_MS) {
      last.time = now;
      return false;
    }
    this.past.push({ snapshot, label: normalizeLabel(label), coalesceKey: coalesceKey || null, time: now });
    while (this.past.length > this.limit) this.past.shift();
    return true;
  }

  /** Step back: returns { snapshot, label } to apply, or null. `current` goes to the redo list. */
  undo(current) {
    const e = this.past.pop();
    if (!e) return null;
    this.future.push({ snapshot: current, label: e.label, coalesceKey: null, time: e.time });
    return { snapshot: e.snapshot, label: e.label };
  }

  /** Step forward again: returns { snapshot, label } to apply, or null. */
  redo(current) {
    const e = this.future.pop();
    if (!e) return null;
    // a redone change never joins later typing
    this.past.push({ snapshot: current, label: e.label, coalesceKey: null, time: 0 });
    while (this.past.length > this.limit) this.past.shift();
    return { snapshot: e.snapshot, label: e.label };
  }

  canUndo() {
    return this.past.length > 0;
  }

  canRedo() {
    return this.future.length > 0;
  }

  /** Label of the change the next undo reverses (or null). */
  peekUndo() {
    const e = this.past[this.past.length - 1];
    return e ? e.label : null;
  }

  peekRedo() {
    const e = this.future[this.future.length - 1];
    return e ? e.label : null;
  }

  clear() {
    this.past = [];
    this.future = [];
  }

  /** The oldest entry goes first when storage is full. Returns false when nothing is left to drop. */
  dropOldest() {
    if (this.past.length) this.past.shift();
    else if (this.future.length) this.future.shift();
    else return false;
    return true;
  }

  toJSON() {
    return { v: 1, past: this.past, future: this.future };
  }

  /**
   * Rebuilds a history from stored JSON. Entries that fail validation are
   * dropped silently. validateState(state) may return a cleaned state, or
   * null to reject the entry.
   */
  static fromJSON(obj, { limit = HISTORY_LIMIT, validateState = null } = {}) {
    const hist = new History({ limit });
    if (!isObj(obj) || obj.v !== 1) return hist;
    const list = (arr) => (Array.isArray(arr) ? arr.map((e) => normalizeEntry(e, validateState)).filter(Boolean) : []);
    hist.past = list(obj.past).slice(-limit);
    hist.future = list(obj.future).slice(-limit);
    return hist;
  }
}

export function createHistory(opts = {}) {
  return new History(opts);
}
createHistory.fromJSON = History.fromJSON;
