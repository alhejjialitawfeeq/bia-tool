// BIA calculation engine.
// PURE module: plain data in, plain data out. It must never touch document,
// window, localStorage, Chart.js or jsPDF, so it can be imported and tested in Node.

import {
  CATEGORIES,
  CATEGORY_KEYS,
  DEPENDENCY_TYPES,
  DEPENDENCY_KEYS,
  TIERS,
  MIN_BUCKETS,
  MAX_BUCKETS,
  THRESHOLD_OPTIONS,
  SCHEMA_VERSION,
  SECTORS,
  SCALE
} from './constants.js';

// ---------------------------------------------------------------------------
// Formatting helpers
// ---------------------------------------------------------------------------

function trimNumber(n) {
  // Avoid floating-point noise such as 0.30000000000000004 in labels.
  return String(Math.round(n * 10000) / 10000);
}

/** Bucket / duration label: 168 -> "1w", 720 -> "30d", 24 -> "24h", 0.5 -> "0.5h". */
export function formatHours(h) {
  if (h === Infinity) return '∞';
  if (typeof h !== 'number' || !Number.isFinite(h)) return '';
  if (h > 0 && h % 168 === 0) return `${trimNumber(h / 168)}w`;
  if (h >= 720 && h % 24 === 0) return `${trimNumber(h / 24)}d`;
  return `${trimNumber(h)}h`;
}

/** Label for an MTPD value: bucket label, or "> {last bucket}" beyond the horizon. */
export function formatMtpd(metrics, buckets) {
  if (!metrics || !metrics.complete) return 'Incomplete';
  if (metrics.beyondHorizon) return `> ${formatHours(buckets[buckets.length - 1])}`;
  return formatHours(metrics.mtpdHours);
}

export function slugify(text) {
  const slug = String(text || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'organisation';
}

/** Relative luminance per WCAG 2.x for a #RRGGBB colour. */
export function relativeLuminance(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Black or white text, whichever contrasts more with the background. */
export function contrastText(bgHex) {
  return contrastRatio(bgHex, '#000000') >= contrastRatio(bgHex, '#FFFFFF') ? '#000000' : '#FFFFFF';
}

export function normalizeTag(tag) {
  return String(tag == null ? '' : tag).trim().toLowerCase();
}

export function normalizeName(name) {
  return String(name == null ? '' : name).trim().toLowerCase();
}

// ---------------------------------------------------------------------------
// Factories
// ---------------------------------------------------------------------------

export function emptyRatings(bucketCount) {
  const r = {};
  for (const key of CATEGORY_KEYS) r[key] = new Array(bucketCount).fill(0);
  return r;
}

export function emptyDependencies() {
  const d = {};
  for (const key of DEPENDENCY_KEYS) d[key] = [];
  return d;
}

// ---------------------------------------------------------------------------
// Core calculations
// ---------------------------------------------------------------------------

function isRating(v) {
  return Number.isInteger(v) && v >= 1 && v <= 5;
}

/** Complete when every one of the 6 x N cells holds a rating from 1 to 5. */
export function isComplete(process, buckets) {
  const n = buckets.length;
  const ratings = process && process.ratings;
  if (!ratings) return false;
  return CATEGORY_KEYS.every((key) => {
    const row = ratings[key];
    if (!Array.isArray(row) || row.length !== n) return false;
    return row.every(isRating);
  });
}

/** peak[b] = max over categories of ratings[c][b] (0 where nothing is rated). */
export function peaks(ratings, buckets) {
  const n = buckets.length;
  const out = new Array(n).fill(0);
  for (const key of CATEGORY_KEYS) {
    const row = (ratings && ratings[key]) || [];
    for (let b = 0; b < n; b += 1) {
      const v = Number.isInteger(row[b]) ? row[b] : 0;
      if (v > out[b]) out[b] = v;
    }
  }
  return out;
}

export function cumulativeScore(ratings, buckets) {
  let sum = 0;
  for (const key of CATEGORY_KEYS) {
    const row = (ratings && ratings[key]) || [];
    for (let b = 0; b < buckets.length; b += 1) {
      if (Number.isInteger(row[b])) sum += row[b];
    }
  }
  return sum;
}

/** Tier object from MTPD hours: T1 <= 4h, T2 <= 24h, T3 <= 168h, else T4 (incl. Infinity). */
export function tierFor(mtpdHours) {
  for (const tier of TIERS) {
    if (mtpdHours <= tier.maxHours) return tier;
  }
  return TIERS[TIERS.length - 1];
}

/** True when a value is a usable hour figure (finite and >= 0). */
export function isValidHours(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

function hasValue(v) {
  return v !== null && v !== undefined && v !== '';
}

/**
 * All derived metrics for one process. Never throws; incomplete processes
 * return complete: false with the outcome fields set to null.
 */
export function computeMetrics(process, settings) {
  const buckets = settings.buckets;
  const T = settings.threshold;
  const ratings = (process && process.ratings) || {};
  const complete = isComplete(process, buckets);
  const pk = peaks(ratings, buckets);
  const cumulative = cumulativeScore(ratings, buckets);

  if (!complete) {
    return {
      complete: false,
      peaks: pk,
      mtpdIndex: null,
      mtpdHours: null,
      beyondHorizon: false,
      suggestedRto: null,
      effectiveRto: null,
      rtoSource: null,
      tier: null,
      peakAtMtpd: null,
      countAtMtpd: null,
      cumulative
    };
  }

  const last = buckets.length - 1;
  const idx = pk.findIndex((p) => p >= T);
  const beyondHorizon = idx === -1;
  const mtpdIndex = beyondHorizon ? null : idx;
  const mtpdHours = beyondHorizon ? Infinity : buckets[idx];

  let suggestedRto;
  if (beyondHorizon) suggestedRto = buckets[last];
  else if (idx === 0) suggestedRto = buckets[0] * 0.5;
  else suggestedRto = buckets[idx - 1];

  const override = process.rtoOverride;
  const useOverride = hasValue(override) && isValidHours(override);
  const effectiveRto = useOverride ? override : suggestedRto;

  // Tie-breakers 2 and 3 use the last bucket for beyond-horizon processes.
  const refIndex = beyondHorizon ? last : idx;
  const peakAtMtpd = pk[refIndex];
  const countAtMtpd = CATEGORY_KEYS.filter((key) => ratings[key][refIndex] >= T).length;

  return {
    complete: true,
    peaks: pk,
    mtpdIndex,
    mtpdHours,
    beyondHorizon,
    suggestedRto,
    effectiveRto,
    rtoSource: useOverride ? 'O' : 'S',
    tier: tierFor(mtpdHours).id,
    peakAtMtpd,
    countAtMtpd,
    cumulative
  };
}

export function tierInfo(tierId) {
  return TIERS.find((t) => t.id === tierId) || null;
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

function compareNumbersAsc(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function compareNames(a, b) {
  return String(a || '').trim().localeCompare(String(b || '').trim(), undefined, { sensitivity: 'base' });
}

/** Ranking comparator for two { process, metrics } entries (Complete only). */
export function compareRanked(a, b) {
  return (
    compareNumbersAsc(a.metrics.mtpdHours, b.metrics.mtpdHours) ||
    compareNumbersAsc(b.metrics.peakAtMtpd, a.metrics.peakAtMtpd) ||
    compareNumbersAsc(b.metrics.countAtMtpd, a.metrics.countAtMtpd) ||
    compareNumbersAsc(b.metrics.cumulative, a.metrics.cumulative) ||
    compareNames(a.process.name, b.process.name) ||
    compareNumbersAsc(String(a.process.id), String(b.process.id))
  );
}

/**
 * Ranks Complete processes. Returns { ranked: [{ process, metrics, rank }],
 * incomplete: [{ process, metrics }] }. Ranks are sequential from 1.
 */
export function rankProcesses(processes, settings) {
  const entries = (processes || []).map((process) => ({ process, metrics: computeMetrics(process, settings) }));
  const complete = entries.filter((e) => e.metrics.complete).sort(compareRanked);
  const incomplete = entries
    .filter((e) => !e.metrics.complete)
    .sort((a, b) => compareNames(a.process.name, b.process.name));
  return {
    ranked: complete.map((e, i) => ({ ...e, rank: i + 1 })),
    incomplete
  };
}

// ---------------------------------------------------------------------------
// Ratings helpers
// ---------------------------------------------------------------------------

/**
 * Within each category, each empty (0) cell takes the value of the nearest
 * rated cell before it. Cells before the first rated cell stay empty and
 * rated cells never change. Returns a new ratings object.
 */
export function fillForward(ratings) {
  const out = {};
  for (const key of Object.keys(ratings || {})) {
    const row = Array.isArray(ratings[key]) ? ratings[key] : [];
    let last = 0;
    out[key] = row.map((v) => {
      if (Number.isInteger(v) && v > 0) {
        last = v;
        return v;
      }
      return last > 0 ? last : v;
    });
  }
  return out;
}

/** Text describing one rating, e.g. "3 Moderate, 250K–1M". */
export function describeRating(categoryKey, value, descriptors) {
  if (!value) return 'Not rated';
  const scale = SCALE.find((s) => s.value === value);
  const desc = descriptors && descriptors[categoryKey] ? descriptors[categoryKey][value - 1] : '';
  return `${value} ${scale ? scale.label : ''}${desc ? `, ${desc}` : ''}`;
}

// ---------------------------------------------------------------------------
// Names
// ---------------------------------------------------------------------------

/** True if name matches one of existingNames (case-insensitive, trimmed). */
export function duplicateName(name, existingNames) {
  const n = normalizeName(name);
  if (!n) return false;
  return (existingNames || []).some((e) => normalizeName(e) === n);
}

/** "X (copy)", then "X (copy 2)", "X (copy 3)" ... until the name is unique. */
export function copyName(name, existingNames) {
  const base = String(name || '').trim();
  let candidate = `${base} (copy)`;
  let i = 2;
  while (duplicateName(candidate, existingNames)) {
    candidate = `${base} (copy ${i})`;
    i += 1;
  }
  return candidate;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

function issue(code, field, message) {
  return { code, field, message };
}

export const MESSAGES = {
  ratingDecrease: 'Impacts should be non-decreasing; verify',
  rpoGtRto: 'Data loss tolerance exceeds recovery time; confirm intended'
};

/** Settings validation: threshold, buckets (5 to 8, positive, strictly ascending), descriptors. */
export function validateSettings(settings) {
  const errors = [];
  const warnings = [];
  if (!settings || typeof settings !== 'object') {
    errors.push(issue('SETTINGS_MISSING', 'settings', 'Settings are missing.'));
    return { errors, warnings };
  }
  if (!THRESHOLD_OPTIONS.includes(settings.threshold)) {
    errors.push(issue('THRESHOLD_INVALID', 'threshold', 'Threshold T must be 3, 4 or 5.'));
  }
  const b = settings.buckets;
  if (!Array.isArray(b)) {
    errors.push(issue('BUCKETS_INVALID', 'buckets', 'Time buckets must be a list of hours.'));
  } else {
    if (b.length < MIN_BUCKETS || b.length > MAX_BUCKETS) {
      errors.push(issue('BUCKETS_COUNT', 'buckets', `Use between ${MIN_BUCKETS} and ${MAX_BUCKETS} time buckets.`));
    }
    if (!b.every((h) => typeof h === 'number' && Number.isFinite(h) && h > 0)) {
      errors.push(issue('BUCKETS_POSITIVE', 'buckets', 'Every time bucket must be a positive number of hours.'));
    } else {
      for (let i = 1; i < b.length; i += 1) {
        if (!(b[i] > b[i - 1])) {
          errors.push(issue('BUCKETS_ORDER', 'buckets', 'Time buckets must be strictly ascending.'));
          break;
        }
      }
    }
  }
  const d = settings.descriptors;
  if (!d || typeof d !== 'object') {
    errors.push(issue('DESCRIPTORS_INVALID', 'descriptors', 'Rating descriptors are missing.'));
  } else {
    for (const cat of CATEGORIES) {
      const row = d[cat.key];
      if (!Array.isArray(row) || row.length !== 5 || !row.every((s) => typeof s === 'string')) {
        errors.push(issue('DESCRIPTORS_INVALID', `descriptors.${cat.key}`, `${cat.label} needs 5 text descriptors.`));
      }
    }
  }
  return { errors, warnings };
}

export function validateOrganization(org) {
  const errors = [];
  const o = org || {};
  if (!String(o.name || '').trim()) errors.push(issue('REQUIRED', 'name', 'Organisation name is required.'));
  if (!String(o.assessor || '').trim()) errors.push(issue('REQUIRED', 'assessor', 'Assessor is required.'));
  return { errors, warnings: [] };
}

/**
 * Live validation of one process against the whole state
 * ({ settings, processes }). Returns { errors, warnings }.
 */
export function validateProcess(process, state) {
  const errors = [];
  const warnings = [];
  const settings = state.settings;
  const buckets = settings.buckets;

  if (!String(process.name || '').trim()) errors.push(issue('REQUIRED', 'name', 'Process name is required.'));
  if (!String(process.department || '').trim()) errors.push(issue('REQUIRED', 'department', 'Department is required.'));
  if (!String(process.owner || '').trim()) errors.push(issue('REQUIRED', 'owner', 'Owner is required.'));

  const others = (state.processes || []).filter((p) => p.id !== process.id).map((p) => p.name);
  if (duplicateName(process.name, others)) {
    errors.push(issue('DUPLICATE_NAME', 'name', 'Another process already has this name.'));
  }

  const metrics = computeMetrics(process, settings);
  const overrideSet = hasValue(process.rtoOverride);
  if (overrideSet && !isValidHours(process.rtoOverride)) {
    errors.push(issue('RTO_INVALID', 'rtoOverride', 'RTO override must be a number of hours, 0 or more.'));
  } else if (overrideSet && metrics.complete && !metrics.beyondHorizon && process.rtoOverride >= metrics.mtpdHours) {
    errors.push(
      issue(
        'RTO_GE_MTPD',
        'rtoOverride',
        `RTO override (${formatHours(process.rtoOverride)}) must be less than the MTPD (${formatHours(metrics.mtpdHours)}).`
      )
    );
  }

  const rpoSet = hasValue(process.rpoHours);
  const rpoValid = rpoSet && isValidHours(process.rpoHours);
  if (rpoSet && !rpoValid) {
    errors.push(issue('RPO_INVALID', 'rpoHours', 'RPO must be a number of hours, 0 or more.'));
  }

  // Warnings
  const ratings = process.ratings || {};
  for (const cat of CATEGORIES) {
    const row = ratings[cat.key] || [];
    for (let b = 1; b < buckets.length; b += 1) {
      if (row[b] > 0 && row[b - 1] > 0 && row[b] < row[b - 1]) {
        warnings.push(
          issue('RATING_DECREASE', `ratings.${cat.key}.${b}`, `${cat.label} at ${formatHours(buckets[b])}: ${MESSAGES.ratingDecrease}`)
        );
      }
    }
  }

  if (!rpoSet) warnings.push(issue('RPO_MISSING', 'rpoHours', 'RPO is not set.'));

  if (metrics.complete && rpoValid) {
    if (process.rpoHours > metrics.effectiveRto) {
      warnings.push(issue('RPO_GT_RTO', 'rpoHours', MESSAGES.rpoGtRto));
    }
    if (metrics.tier === 1 && process.rpoHours > 4) {
      warnings.push(issue('RPO_TIER1', 'rpoHours', 'Tier 1 process with an RPO above 4h; confirm the data loss tolerance.'));
    }
  }

  if (metrics.complete && (metrics.tier === 1 || metrics.tier === 2) && !String(process.mbco || '').trim()) {
    warnings.push(issue('MBCO_MISSING', 'mbco', 'MBCO is empty for a Tier 1 or Tier 2 process.'));
  }

  if (metrics.complete && metrics.beyondHorizon) {
    warnings.push(
      issue(
        'BEYOND_HORIZON',
        'ratings',
        `MTPD is beyond the assessment horizon (> ${formatHours(buckets[buckets.length - 1])}).`
      )
    );
  }

  const deps = process.dependencies || {};
  if (DEPENDENCY_KEYS.every((k) => !Array.isArray(deps[k]) || deps[k].length === 0)) {
    warnings.push(issue('NO_DEPENDENCIES', 'dependencies', 'No dependencies recorded.'));
  }

  return { errors, warnings };
}

// ---------------------------------------------------------------------------
// Dependency summary
// ---------------------------------------------------------------------------

/**
 * One table per dependency type. Each row: { key, name, count, processes,
 * highestTier, minRto, tier12Count, spof }. Tags match case-insensitively
 * after trimming. Only Complete dependents affect tier, RTO and SPOF.
 */
export function dependencySummary(processes, settings) {
  const metricsById = new Map();
  for (const p of processes || []) metricsById.set(p.id, computeMetrics(p, settings));

  return DEPENDENCY_TYPES.map((type) => {
    const rows = new Map();
    for (const p of processes || []) {
      const tags = (p.dependencies && p.dependencies[type.key]) || [];
      const seen = new Set();
      for (const raw of tags) {
        const key = normalizeTag(raw);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        if (!rows.has(key)) {
          rows.set(key, { key, name: String(raw).trim(), processes: [] });
        }
        const m = metricsById.get(p.id);
        rows.get(key).processes.push({
          id: p.id,
          name: p.name,
          complete: m.complete,
          tier: m.complete ? m.tier : null,
          effectiveRto: m.complete ? m.effectiveRto : null
        });
      }
    }

    const list = [...rows.values()].map((row) => {
      const done = row.processes.filter((d) => d.complete);
      const highestTier = done.length ? Math.min(...done.map((d) => d.tier)) : null;
      const minRto = done.length ? Math.min(...done.map((d) => d.effectiveRto)) : null;
      const tier12Count = done.filter((d) => d.tier === 1 || d.tier === 2).length;
      row.processes.sort((a, b) => compareNames(a.name, b.name));
      return {
        ...row,
        count: row.processes.length,
        highestTier,
        minRto,
        tier12Count,
        spof: tier12Count >= 2
      };
    });

    list.sort((a, b) => {
      const ta = a.highestTier == null ? 99 : a.highestTier;
      const tb = b.highestTier == null ? 99 : b.highestTier;
      return ta - tb || b.count - a.count || compareNames(a.name, b.name);
    });

    return { key: type.key, label: type.label, rows: list };
  });
}

/** All distinct tags of one type used anywhere in the dataset (first spelling wins). */
export function knownTags(processes, typeKey) {
  const map = new Map();
  for (const p of processes || []) {
    for (const t of (p.dependencies && p.dependencies[typeKey]) || []) {
      const k = normalizeTag(t);
      if (k && !map.has(k)) map.set(k, String(t).trim());
    }
  }
  return [...map.values()].sort(compareNames);
}

// ---------------------------------------------------------------------------
// Import schema validation
// ---------------------------------------------------------------------------

const ORG_FIELDS = ['name', 'sector', 'location', 'assessor', 'assessmentDate', 'scope'];
const PROCESS_STRING_FIELDS = ['id', 'name', 'department', 'owner', 'description', 'mbco', 'notes', 'createdAt', 'updatedAt'];

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function nullableHours(v) {
  return v === null || isValidHours(v);
}

/**
 * Validates an imported (parsed) JSON object against schemaVersion 1.
 * Returns { ok, errors: [string] }. Nothing should be imported unless ok.
 */
export function validateImport(json) {
  const errors = [];
  const fail = (msg) => {
    errors.push(msg);
    return { ok: false, errors };
  };

  if (!isPlainObject(json)) return fail('The file does not contain a BIA Tool data object.');
  if (json.schemaVersion !== SCHEMA_VERSION) {
    return fail(`Unsupported schemaVersion (expected ${SCHEMA_VERSION}, found ${JSON.stringify(json.schemaVersion)}).`);
  }

  const org = json.organization;
  if (!isPlainObject(org)) {
    errors.push('organization is missing or not an object.');
  } else {
    for (const f of ORG_FIELDS) {
      if (typeof org[f] !== 'string') errors.push(`organization.${f} is missing or not text.`);
    }
    if (typeof org.sector === 'string' && org.sector !== '' && !SECTORS.includes(org.sector)) {
      errors.push(`organization.sector "${org.sector}" is not a known sector.`);
    }
    if ('currency' in org && typeof org.currency !== 'string') errors.push('organization.currency is not text.');
  }

  const settings = json.settings;
  let bucketCount = null;
  if (!isPlainObject(settings)) {
    errors.push('settings is missing or not an object.');
  } else {
    const sv = validateSettings(settings);
    for (const e of sv.errors) errors.push(`settings: ${e.message}`);
    if (Array.isArray(settings.buckets)) bucketCount = settings.buckets.length;
  }

  if (!Array.isArray(json.processes)) {
    errors.push('processes is missing or not a list.');
    return { ok: errors.length === 0, errors };
  }

  const ids = new Set();
  const names = new Set();
  json.processes.forEach((p, i) => {
    const where = `processes[${i}]`;
    if (!isPlainObject(p)) {
      errors.push(`${where} is not an object.`);
      return;
    }
    const label = typeof p.name === 'string' && p.name.trim() ? `${where} ("${p.name.trim()}")` : where;
    for (const f of PROCESS_STRING_FIELDS) {
      if (typeof p[f] !== 'string') errors.push(`${label}.${f} is missing or not text.`);
    }
    if (typeof p.id === 'string') {
      if (!p.id) errors.push(`${label}.id is empty.`);
      else if (ids.has(p.id)) errors.push(`${label}.id is duplicated.`);
      ids.add(p.id);
    }
    if (typeof p.name === 'string') {
      const n = normalizeName(p.name);
      if (!n) errors.push(`${label}.name is empty.`);
      else if (names.has(n)) errors.push(`${label}: duplicate process name "${p.name.trim()}".`);
      names.add(n);
    }
    if (!('rtoOverride' in p) || !nullableHours(p.rtoOverride)) {
      errors.push(`${label}.rtoOverride must be null or a number of hours >= 0.`);
    }
    if (!('rpoHours' in p) || !nullableHours(p.rpoHours)) {
      errors.push(`${label}.rpoHours must be null or a number of hours >= 0.`);
    }
    if (!isPlainObject(p.ratings)) {
      errors.push(`${label}.ratings is missing or not an object.`);
    } else {
      const keys = Object.keys(p.ratings);
      const extra = keys.filter((k) => !CATEGORY_KEYS.includes(k));
      if (extra.length) errors.push(`${label}.ratings has unknown categories: ${extra.join(', ')}.`);
      for (const key of CATEGORY_KEYS) {
        const row = p.ratings[key];
        if (!Array.isArray(row)) {
          errors.push(`${label}.ratings.${key} is missing.`);
        } else {
          if (bucketCount !== null && row.length !== bucketCount) {
            errors.push(`${label}.ratings.${key} has ${row.length} values; expected ${bucketCount} (one per time bucket).`);
          }
          if (!row.every((v) => Number.isInteger(v) && v >= 0 && v <= 5)) {
            errors.push(`${label}.ratings.${key} must contain whole numbers from 0 to 5.`);
          }
        }
      }
    }
    if (!isPlainObject(p.dependencies)) {
      errors.push(`${label}.dependencies is missing or not an object.`);
    } else {
      for (const key of DEPENDENCY_KEYS) {
        const arr = p.dependencies[key];
        if (!Array.isArray(arr) || !arr.every((t) => typeof t === 'string')) {
          errors.push(`${label}.dependencies.${key} must be a list of text tags.`);
        }
      }
    }
  });

  return { ok: errors.length === 0, errors };
}
