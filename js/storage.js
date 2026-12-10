// Persistence: localStorage, JSON import/export and schema validation.
// The schema functions (createInitialState, serializeState, parseImportText)
// are pure and tested in Node. Browser APIs are only touched inside the
// load/save/download functions, never at import time.

import { STORAGE_KEY, BACKUP_KEY, SCHEMA_VERSION, CURRENCY, DEFAULT_THRESHOLD, DEFAULT_BUCKETS, DEFAULT_DESCRIPTORS, DEFAULT_TIER_THRESHOLDS, CATEGORY_KEYS, DEPENDENCY_KEYS } from './constants.js';
import { validateImport, enMessage, slugify, addMonths, ALTERNATIVES, APPROVAL_STATUSES, isValidHours, tierThresholds } from './engine.js';
import { migrate } from './migrate.js';

export function todayISO(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function defaultSettings() {
  return {
    threshold: DEFAULT_THRESHOLD,
    buckets: [...DEFAULT_BUCKETS],
    tierThresholds: [...DEFAULT_TIER_THRESHOLDS],
    descriptors: JSON.parse(JSON.stringify(DEFAULT_DESCRIPTORS))
  };
}

export function createInitialState(today) {
  return {
    schemaVersion: SCHEMA_VERSION,
    organization: {
      name: '',
      sector: '',
      location: '',
      assessor: '',
      assessmentDate: today,
      scope: '',
      currency: CURRENCY,
      approval: defaultApproval(today)
    },
    settings: defaultSettings(),
    processes: [],
    resources: {}
  };
}

/** Approval and version record (all optional; next review defaults to +12 months). */
export function defaultApproval(assessmentDate) {
  return {
    version: '1.0',
    status: 'draft',
    preparedBy: '',
    approvedBy: '',
    approverRole: '',
    approvalDate: '',
    nextReviewDate: addMonths(assessmentDate, 12)
  };
}

function cleanApproval(a, assessmentDate) {
  const d = defaultApproval(assessmentDate);
  const src = a && typeof a === 'object' ? a : {};
  const str = (v, fallback) => (typeof v === 'string' ? v : fallback);
  return {
    version: str(src.version, d.version),
    status: APPROVAL_STATUSES.includes(src.status) ? src.status : d.status,
    preparedBy: str(src.preparedBy, d.preparedBy),
    approvedBy: str(src.approvedBy, d.approvedBy),
    approverRole: str(src.approverRole, d.approverRole),
    approvalDate: str(src.approvalDate, d.approvalDate),
    nextReviewDate: str(src.nextReviewDate, d.nextReviewDate),
    // set when an approved BIA was changed: "Draft (changed since approval vX)"
    ...(typeof src.changedSince === 'string' && src.changedSince && src.status !== 'approved' ? { changedSince: src.changedSince } : {})
  };
}

/** Keeps only valid resource attributes ({ type: { tagKey: { alternative, capabilityHours } } }). */
function cleanResources(res) {
  const out = {};
  for (const k of DEPENDENCY_KEYS) {
    const group = res && res[k] && typeof res[k] === 'object' ? res[k] : {};
    const g = {};
    for (const [tag, v] of Object.entries(group)) {
      if (!v || typeof v !== 'object') continue;
      const alt = ALTERNATIVES.includes(v.alternative) ? v.alternative : 'unknown';
      const cap = isValidHours(v.capabilityHours) ? v.capabilityHours : null;
      if (alt !== 'unknown' || cap !== null) g[tag] = { alternative: alt, capabilityHours: cap };
    }
    if (Object.keys(g).length) out[k] = g;
  }
  return out;
}

/** Keeps only the documented input fields (computed metrics are never stored). */
/** dependsOn: only ids of other processes that exist; left out when empty. */
function cleanDependsOn(p, ids) {
  const list = Array.isArray(p.dependsOn) ? [...new Set(p.dependsOn)].filter((id) => id !== p.id && ids.has(id)) : [];
  return list.length ? { dependsOn: list } : {};
}

/** ownerValidation: kept when ticked or partly filled in; left out otherwise. */
function cleanOwnerValidation(v) {
  if (!v || typeof v !== 'object') return {};
  const out = { validated: v.validated === true, by: typeof v.by === 'string' ? v.by : '', date: typeof v.date === 'string' ? v.date : '' };
  return out.validated || out.by || out.date ? { ownerValidation: out } : {};
}

export function cleanState(state) {
  const o = state.organization;
  const ids = new Set(state.processes.map((p) => p.id));
  return {
    schemaVersion: SCHEMA_VERSION,
    organization: {
      name: o.name,
      sector: o.sector,
      location: o.location,
      assessor: o.assessor,
      assessmentDate: o.assessmentDate,
      scope: o.scope,
      currency: CURRENCY,
      approval: cleanApproval(o.approval, o.assessmentDate)
    },
    settings: {
      threshold: state.settings.threshold,
      buckets: [...state.settings.buckets],
      tierThresholds: [...tierThresholds(state.settings)],
      descriptors: Object.fromEntries(CATEGORY_KEYS.map((k) => [k, [...state.settings.descriptors[k]]]))
    },
    processes: state.processes.map((p) => ({
      id: p.id,
      name: p.name,
      department: p.department,
      owner: p.owner,
      description: p.description,
      ratings: Object.fromEntries(CATEGORY_KEYS.map((k) => [k, [...p.ratings[k]]])),
      rtoOverride: p.rtoOverride,
      rtoReason: typeof p.rtoReason === 'string' ? p.rtoReason : '',
      rpoHours: p.rpoHours,
      ...(p.rpoUnsure === true && p.rpoHours === null ? { rpoUnsure: true } : {}),
      mbco: p.mbco,
      rationale: typeof p.rationale === 'string' ? p.rationale : '',
      notes: p.notes,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      dependencies: Object.fromEntries(DEPENDENCY_KEYS.map((k) => [k, [...p.dependencies[k]]])),
      ...cleanDependsOn(p, ids),
      ...cleanOwnerValidation(p.ownerValidation)
    })),
    resources: cleanResources(state.resources)
  };
}

export function serializeState(state) {
  return JSON.stringify(cleanState(state), null, 2);
}

/** Parses, migrates (older schemaVersion -> current) and validates JSON text. Returns { ok, errors, state, migratedFrom }. */
export function parseImportText(text) {
  let json;
  try {
    json = JSON.parse(text);
  } catch (e) {
    return { ok: false, errors: ['The file is not valid JSON.'], issues: [{ where: '', key: 'imp.notJson', params: {} }], state: null };
  }
  const m = migrate(json);
  if (!m.ok && m.reason === 'newerVersion') {
    const issue = { where: '', key: 'imp.newerVersion', params: { expected: SCHEMA_VERSION, found: JSON.stringify(m.from) } };
    return { ok: false, errors: [enMessage(issue.key, issue.params)], issues: [issue], state: null };
  }
  const result = validateImport(m.ok ? m.json : json);
  if (!result.ok) return { ok: false, errors: result.errors, issues: result.issues, state: null };
  return { ok: true, errors: [], issues: [], state: cleanState(m.json), migratedFrom: m.from === SCHEMA_VERSION ? null : m.from };
}

// ---------------------------------------------------------------------------
// Browser-only functions
// ---------------------------------------------------------------------------

/**
 * Returns { state, error } where error is null, 'unavailable' or 'corrupt'.
 * Saved data that fails to load is never thrown away: its raw text is copied
 * to BACKUP_KEY first. If that copy fails (or a different backup is already
 * there), { saveBlocked: true } tells the store not to autosave over it.
 */
export function loadState() {
  let text = null;
  try {
    text = window.localStorage.getItem(STORAGE_KEY);
  } catch (e) {
    return { state: createInitialState(todayISO()), error: 'unavailable' };
  }
  if (!text) return { state: createInitialState(todayISO()), error: null, fresh: true };
  const parsed = parseImportText(text);
  if (!parsed.ok) {
    let backedUp = false;
    try {
      const existing = window.localStorage.getItem(BACKUP_KEY);
      if (existing === null || existing === text) {
        window.localStorage.setItem(BACKUP_KEY, text);
        backedUp = true;
      }
    } catch (e) {
      /* storage full: keep the original in place instead */
    }
    return { state: createInitialState(todayISO()), error: 'corrupt', details: parsed.errors, saveBlocked: !backedUp };
  }
  return { state: parsed.state, error: null, migratedFrom: parsed.migratedFrom };
}

/** The raw text of saved data that could not be loaded (backup first, else the unreadable original). */
export function readBackupText() {
  try {
    return window.localStorage.getItem(BACKUP_KEY) || window.localStorage.getItem(STORAGE_KEY);
  } catch (e) {
    return null;
  }
}

export function hasBackup() {
  try {
    return window.localStorage.getItem(BACKUP_KEY) !== null;
  } catch (e) {
    return false;
  }
}

/** Returns true on success, false when storage is full or unavailable. */
export function saveState(state) {
  try {
    window.localStorage.setItem(STORAGE_KEY, serializeState(state));
    return true;
  } catch (e) {
    return false;
  }
}

export function clearStorage() {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    /* ignore */
  }
}

/** iPhone, iPad, iPod (iPadOS reports itself as a Mac with a touch screen). */
export function isIOS(nav = globalThis.navigator) {
  if (!nav) return false;
  const ua = nav.userAgent || '';
  return /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && nav.maxTouchPoints > 1);
}

/**
 * Phones and tablets. Their browsers cannot print from an iframe, so the
 * Arabic report opens in a new tab there. Desktops (touch laptops included)
 * keep the iframe.
 */
export function isMobileBrowser(nav = globalThis.navigator, matchMedia = globalThis.matchMedia) {
  if (!nav) return false;
  if (isIOS(nav) || (nav.userAgentData && nav.userAgentData.mobile)) return true;
  if (/Android|Mobile|Silk|Kindle|Opera Mini|IEMobile/i.test(nav.userAgent || '')) return true;
  // a tablet asking for the desktop site: touch only, no mouse
  try {
    return Boolean(matchMedia && matchMedia('(hover: none) and (pointer: coarse)').matches);
  } catch (e) {
    return false;
  }
}

/**
 * iOS: a tab for a file that is still being made. Call it inside the tap,
 * before any await, or it is blocked as a pop-up. Elsewhere: undefined
 * (downloadBlob saves the file directly).
 */
export function openDownloadTab() {
  if (!isIOS()) return undefined;
  try {
    return window.open('', '_blank') || undefined;
  } catch (e) {
    return undefined;
  }
}

/**
 * Saves a file. With a tab from openDownloadTab() (iOS), the file opens in
 * that tab instead: iOS shows it with Share → Save to Files, which works in
 * every iOS browser, while a download link fails in some of them.
 */
export function downloadBlob(blob, filename, { tab } = {}) {
  const url = URL.createObjectURL(blob);
  if (tab && !tab.closed) {
    tab.location.href = url;
    // the tab keeps reading the file (preview, Share): free it much later
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60 * 1000);
    return;
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Safari can start the download after a delay: freeing the file sooner cancels it
  setTimeout(() => URL.revokeObjectURL(url), 40 * 1000);
}

export function exportFileName(state, prefix, ext) {
  return `${prefix}-${slugify(state.organization.name)}-${todayISO()}.${ext}`;
}

export function exportJSON(state) {
  const blob = new Blob([serializeState(state)], { type: 'application/json' });
  downloadBlob(blob, exportFileName(state, 'bia', 'json'));
}

export function readFileText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}
