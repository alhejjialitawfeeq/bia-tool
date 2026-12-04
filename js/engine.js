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
  DEFAULT_TIER_THRESHOLDS,
  SCHEMA_VERSION,
  SECTORS,
  SCALE
} from './constants.js';
import en from './i18n/en.js';
import { formatMessage } from './i18n/format.js';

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

/** The organisation's tier limits if valid, otherwise the defaults (4h / 24h / 168h). */
export function tierThresholds(settings) {
  const th = settings && settings.tierThresholds;
  return tierThresholdsValid(th) ? th : DEFAULT_TIER_THRESHOLDS;
}

/** Message params for texts that quote the tier limits ({t1Hours}, {t2Hours}, {t3Hours}). */
export function tierParams(settings) {
  const [t1Hours, t2Hours, t3Hours] = tierThresholds(settings);
  return { t1Hours, t2Hours, t3Hours };
}

/** Three positive, finite, strictly ascending hour values. */
export function tierThresholdsValid(th) {
  return Array.isArray(th) && th.length === 3 && th.every((h) => typeof h === 'number' && Number.isFinite(h) && h > 0) && th[0] < th[1] && th[1] < th[2];
}

/**
 * Tier object from MTPD hours: T1 <= t1, T2 <= t2, T3 <= t3, else T4 (incl.
 * Infinity). Default limits 4h / 24h / 168h.
 */
export function tierFor(mtpdHours, thresholds = DEFAULT_TIER_THRESHOLDS) {
  const th = tierThresholdsValid(thresholds) ? thresholds : DEFAULT_TIER_THRESHOLDS;
  for (let i = 0; i < th.length; i += 1) {
    if (mtpdHours <= th[i]) return TIERS[i];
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
    tier: tierFor(mtpdHours, tierThresholds(settings)).id,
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
/** Empty descriptors are omitted, so tooltips never end with a dangling comma. */
export function describeRating(categoryKey, value, descriptors) {
  if (!value) return 'Not rated';
  const scale = SCALE.find((s) => s.value === value);
  const desc = descriptors && descriptors[categoryKey] ? descriptors[categoryKey][value - 1] : '';
  return `${value} ${scale ? scale.label : ''}${desc && String(desc).trim() ? `, ${String(desc).trim()}` : ''}`;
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

/** English message for a dictionary key (UI translates the same key/params). */
export function enMessage(key, params) {
  return formatMessage(en, key, params, formatHours);
}

/** A validation issue: { code, field, key, params, message (English) }. */
function issue(code, field, key, params = {}) {
  return { code, field, key, params, message: enMessage(key, params) };
}

export const MESSAGES = {
  ratingDecrease: en['v.ratingDecreaseShort'],
  rpoGtRto: en['v.rpoGtRto']
};

/** Settings validation: threshold, buckets (5 to 8, positive, strictly ascending), descriptors. */
export function validateSettings(settings) {
  const errors = [];
  const warnings = [];
  if (!settings || typeof settings !== 'object') {
    errors.push(issue('SETTINGS_MISSING', 'settings', 's.missing'));
    return { errors, warnings };
  }
  if (!THRESHOLD_OPTIONS.includes(settings.threshold)) {
    errors.push(issue('THRESHOLD_INVALID', 'threshold', 's.thresholdInvalid'));
  }
  const b = settings.buckets;
  if (!Array.isArray(b)) {
    errors.push(issue('BUCKETS_INVALID', 'buckets', 's.bucketsInvalid'));
  } else {
    if (b.length < MIN_BUCKETS || b.length > MAX_BUCKETS) {
      errors.push(issue('BUCKETS_COUNT', 'buckets', 's.bucketsCount', { min: MIN_BUCKETS, max: MAX_BUCKETS }));
    }
    if (!b.every((h) => typeof h === 'number' && Number.isFinite(h) && h > 0)) {
      errors.push(issue('BUCKETS_POSITIVE', 'buckets', 's.bucketsPositive'));
    } else {
      for (let i = 1; i < b.length; i += 1) {
        if (!(b[i] > b[i - 1])) {
          errors.push(issue('BUCKETS_ORDER', 'buckets', 's.bucketsOrder'));
          break;
        }
      }
    }
  }
  if ('tierThresholds' in settings && !tierThresholdsValid(settings.tierThresholds)) {
    errors.push(issue('TIERS_INVALID', 'tierThresholds', 's.tiersInvalid'));
  }
  const d = settings.descriptors;
  if (!d || typeof d !== 'object') {
    errors.push(issue('DESCRIPTORS_INVALID', 'descriptors', 's.descriptorsMissing'));
  } else {
    for (const cat of CATEGORIES) {
      const row = d[cat.key];
      if (!Array.isArray(row) || row.length !== 5 || !row.every((x) => typeof x === 'string')) {
        errors.push(issue('DESCRIPTORS_INVALID', `descriptors.${cat.key}`, 's.descriptorsInvalid', { category: cat.key }));
      }
      else {
        row.forEach((x, i) => {
          if (!x.trim()) warnings.push(issue('DESCRIPTOR_EMPTY', `descriptors.${cat.key}.${i}`, 's.descriptorEmpty', { category: cat.key, value: i + 1 }));
        });
      }
    }
  }
  return { errors, warnings };
}

export const APPROVAL_STATUSES = ['draft', 'review', 'approved'];

/** today: ISO date (yyyy-mm-dd) used for the review-date check. */
export function validateOrganization(org, today = null) {
  const errors = [];
  const warnings = [];
  const o = org || {};
  if (!String(o.name || '').trim()) errors.push(issue('REQUIRED', 'name', 'v.required.orgName'));
  if (!String(o.assessor || '').trim()) errors.push(issue('REQUIRED', 'assessor', 'v.required.assessor'));
  const ap = o.approval || {};
  const isDate = (d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d);
  const next = ap.nextReviewDate;
  if (today && isDate(next) && next < today) {
    warnings.push(issue('REVIEW_OVERDUE', 'approval.nextReviewDate', 'v.reviewOverdue', { date: next }));
  }
  // "Approved" needs who approved it, in which role, and when.
  if (ap.status === 'approved') {
    if (!String(ap.approvedBy || '').trim()) errors.push(issue('REQUIRED', 'approval.approvedBy', 'v.required.approvedBy'));
    if (!String(ap.approverRole || '').trim()) errors.push(issue('REQUIRED', 'approval.approverRole', 'v.required.approverRole'));
    if (!isDate(ap.approvalDate)) errors.push(issue('REQUIRED', 'approval.approvalDate', 'v.required.approvalDate'));
  }
  // Contradictory dates
  if (isDate(ap.approvalDate) && isDate(o.assessmentDate) && ap.approvalDate < o.assessmentDate) {
    warnings.push(issue('APPROVAL_BEFORE_ASSESSMENT', 'approval.approvalDate', 'v.approvalBeforeAssessment', { approval: ap.approvalDate, assessment: o.assessmentDate }));
  }
  if (isDate(next) && isDate(ap.approvalDate) && next < ap.approvalDate) {
    warnings.push(issue('REVIEW_BEFORE_APPROVAL', 'approval.nextReviewDate', 'v.reviewBeforeApproval', { review: next, approval: ap.approvalDate }));
  }
  return { errors, warnings };
}

/** Everything that the approval covers: the whole state except the approval record itself. */
function approvedContent(state) {
  const org = { ...(state.organization || {}) };
  delete org.approval;
  return JSON.stringify({ organization: org, settings: state.settings, processes: state.processes, resources: state.resources || {} });
}

/**
 * After an edit: if the BIA was Approved and anything it covers changed, it
 * becomes a Draft again, remembering the approved version
 * (status "Draft (changed since approval vX)"). Returns `next` unchanged otherwise.
 */
export function approvalAfterChange(prev, next) {
  const ap = prev && prev.organization && prev.organization.approval;
  const nextAp = next && next.organization && next.organization.approval;
  if (!ap || ap.status !== 'approved' || !nextAp || nextAp.status !== 'approved') return next;
  if (approvedContent(prev) === approvedContent(next)) return next;
  return {
    ...next,
    organization: { ...next.organization, approval: { ...nextAp, status: 'draft', changedSince: String(ap.version || '').trim() || '-' } }
  };
}

/** Adds 12 months to an ISO date (yyyy-mm-dd); '' if the date is invalid. */
export function addMonths(iso, months = 12) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1 + months, 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(+m[3], last));
  return d.toISOString().slice(0, 10);
}

/**
 * Live validation of one process against the whole state
 * ({ settings, processes }). Returns { errors, warnings }.
 */
export function validateProcess(process, state) {
  const errors = [];
  const warnings = [];
  const infos = []; // gentle notes: not counted as warnings anywhere
  const settings = state.settings;
  const buckets = settings.buckets;

  if (!String(process.name || '').trim()) errors.push(issue('REQUIRED', 'name', 'v.required.name'));
  if (!String(process.department || '').trim()) errors.push(issue('REQUIRED', 'department', 'v.required.department'));
  if (!String(process.owner || '').trim()) errors.push(issue('REQUIRED', 'owner', 'v.required.owner'));

  const others = (state.processes || []).filter((p) => p.id !== process.id).map((p) => p.name);
  if (duplicateName(process.name, others)) {
    errors.push(issue('DUPLICATE_NAME', 'name', 'v.duplicateName'));
  }

  const metrics = computeMetrics(process, settings);
  const overrideSet = hasValue(process.rtoOverride);
  if (overrideSet && !isValidHours(process.rtoOverride)) {
    errors.push(issue('RTO_INVALID', 'rtoOverride', 'v.rtoInvalid'));
  } else if (overrideSet && metrics.complete && !metrics.beyondHorizon && process.rtoOverride >= metrics.mtpdHours) {
    errors.push(issue('RTO_GE_MTPD', 'rtoOverride', 'v.rtoGeMtpd', { overrideHours: process.rtoOverride, mtpdHours: metrics.mtpdHours }));
  }

  if (overrideSet && isValidHours(process.rtoOverride) && !String(process.rtoReason || '').trim()) {
    warnings.push(issue('RTO_REASON_MISSING', 'rtoReason', 'v.rtoReasonMissing'));
  }

  const rpoSet = hasValue(process.rpoHours);
  const rpoValid = rpoSet && isValidHours(process.rpoHours);
  if (rpoSet && !rpoValid) {
    errors.push(issue('RPO_INVALID', 'rpoHours', 'v.rpoInvalid'));
  }

  // Warnings
  const ratings = process.ratings || {};
  for (const cat of CATEGORIES) {
    const row = ratings[cat.key] || [];
    for (let b = 1; b < buckets.length; b += 1) {
      if (row[b] > 0 && row[b - 1] > 0 && row[b] < row[b - 1]) {
        warnings.push(issue('RATING_DECREASE', `ratings.${cat.key}.${b}`, 'v.ratingDecrease', { category: cat.key, bucketHours: buckets[b] }));
      }
    }
  }

  // "Not sure" is an answer (an info note to follow up), an RPO never asked about is a warning
  if (!rpoSet) {
    if (process.rpoUnsure === true) infos.push(issue('RPO_UNSURE', 'rpoHours', 'v.rpoUnsure'));
    else warnings.push(issue('RPO_MISSING', 'rpoHours', 'v.rpoMissing'));
  }

  if (metrics.complete && rpoValid) {
    if (process.rpoHours > metrics.effectiveRto) {
      warnings.push(issue('RPO_GT_RTO', 'rpoHours', 'v.rpoGtRto'));
    }
    if (metrics.tier === 1 && process.rpoHours > 4) {
      warnings.push(issue('RPO_TIER1', 'rpoHours', 'v.rpoTier1'));
    }
  }

  if (metrics.complete && (metrics.tier === 1 || metrics.tier === 2) && !String(process.mbco || '').trim()) {
    infos.push(issue('MBCO_MISSING', 'mbco', 'v.mbcoMissing'));
  }

  if (metrics.complete && metrics.beyondHorizon) {
    warnings.push(issue('BEYOND_HORIZON', 'ratings', 'v.beyondHorizon', { lastHours: buckets[buckets.length - 1] }));
  }

  if (metrics.complete && Array.isArray(state.processes)) {
    for (const id of upstreamIds(process, state.processes)) {
      const up = state.processes.find((x) => x.id === id);
      const um = computeMetrics(up, settings);
      if (um.complete && um.effectiveRto > metrics.effectiveRto) {
        warnings.push(issue('UPSTREAM_SLOWER', 'dependsOn', 'v.upstreamSlower', { name: up.name, upRtoHours: um.effectiveRto, rtoHours: metrics.effectiveRto }));
      }
    }
  }

  const ov = process.ownerValidation;
  if (ov && ov.validated === true && !ownerValidated(process)) {
    warnings.push(issue('OWNER_VALIDATION_INCOMPLETE', 'ownerValidation', 'v.ownerValidationIncomplete'));
  }

  const deps = process.dependencies || {};
  if (DEPENDENCY_KEYS.every((k) => !Array.isArray(deps[k]) || deps[k].length === 0)) {
    warnings.push(issue('NO_DEPENDENCIES', 'dependencies', 'v.noDependencies'));
  }

  return { errors, warnings, infos };
}

// ---------------------------------------------------------------------------
// Process-to-process dependencies and owner validation
// ---------------------------------------------------------------------------

/** Ids of the other processes a process depends on (unknown ids and itself ignored). */
export function upstreamIds(process, processes) {
  const ids = new Set((processes || []).map((p) => p.id));
  return [...new Set(Array.isArray(process.dependsOn) ? process.dependsOn : [])].filter((id) => id !== process.id && ids.has(id));
}

/**
 * Upstream processes that recover after this one is needed: this process's
 * effective RTO is shorter than the RTO of a process it depends on.
 * Returns [{ process, upstream, rto, upstreamRto }] (complete processes only).
 */
export function upstreamGaps(processes, settings) {
  const list = processes || [];
  const byId = new Map(list.map((p) => [p.id, p]));
  const metrics = new Map(list.map((p) => [p.id, computeMetrics(p, settings)]));
  const out = [];
  for (const p of list) {
    const m = metrics.get(p.id);
    if (!m.complete) continue;
    for (const id of upstreamIds(p, list)) {
      const um = metrics.get(id);
      if (um.complete && um.effectiveRto > m.effectiveRto) out.push({ process: p, upstream: byId.get(id), rto: m.effectiveRto, upstreamRto: um.effectiveRto });
    }
  }
  return out;
}

/** True when the process owner has validated the results (ticked, with a name and a date). */
export function ownerValidated(process) {
  const v = process.ownerValidation;
  return Boolean(v && v.validated === true && String(v.by || '').trim() && String(v.date || '').trim());
}

// ---------------------------------------------------------------------------
// Dependency summary
// ---------------------------------------------------------------------------

/**
 * One table per dependency type. Each row: { key, name, count, processes,
 * highestTier, minRto, tier12Count, spof }. Tags match case-insensitively
 * after trimming. Only Complete dependents affect tier, RTO and SPOF.
 */
export const ALTERNATIVES = ['yes', 'no', 'unknown'];

/** Stored attributes of one resource (type + normalised tag), with defaults. */
export function resourceInfo(resources, typeKey, tagKey) {
  const r = (resources && resources[typeKey] && resources[typeKey][tagKey]) || {};
  return {
    alternative: ALTERNATIVES.includes(r.alternative) ? r.alternative : 'unknown',
    capabilityHours: isValidHours(r.capabilityHours) ? r.capabilityHours : null
  };
}

/**
 * One table per dependency type. Each row: { key, name, count, processes,
 * highestTier, minRto, tier12Count, shared, alternative, spof, possibleSpof,
 * capabilityHours, gap, gapHours }. Tags match case-insensitively after trimming.
 * Only Complete dependents affect tier, RTO and the flags.
 *
 * - shared: supports >= 2 Tier 1/2 processes ("Shared critical dependency")
 * - spof: alternative/workaround = "No" AND supports >= 1 Tier 1/2 process
 *   ("Single point of failure"; a single-person role counts). A resource can
 *   be both shared and a SPOF.
 * - possibleSpof: shared AND alternative unknown ("possible SPOF")
 * - gap: current recovery capability (hours) exceeds the required recovery time
 */
export function dependencySummary(processes, settings, resources = {}) {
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
          effectiveRto: m.complete ? m.effectiveRto : null,
          rpoHours: isValidHours(p.rpoHours) ? p.rpoHours : null
        });
      }
    }

    const list = [...rows.values()].map((row) => {
      const done = row.processes.filter((d) => d.complete);
      const highestTier = done.length ? Math.min(...done.map((d) => d.tier)) : null;
      const minRto = done.length ? Math.min(...done.map((d) => d.effectiveRto)) : null;
      const tier12Count = done.filter((d) => d.tier === 1 || d.tier === 2).length;
      // strictest (lowest) RPO among the processes using it: the data recovery point it must meet
      const rpos = row.processes.map((d) => d.rpoHours).filter((v) => v !== null);
      const minRpo = rpos.length ? Math.min(...rpos) : null;
      row.processes.sort((a, b) => compareNames(a.name, b.name));
      const info = resourceInfo(resources, type.key, row.key);
      const shared = tier12Count >= 2;
      const gap = info.capabilityHours !== null && minRto !== null && info.capabilityHours > minRto;
      return {
        ...row,
        count: row.processes.length,
        highestTier,
        minRto,
        minRpo,
        tier12Count,
        shared,
        alternative: info.alternative,
        spof: tier12Count >= 1 && info.alternative === 'no',
        possibleSpof: shared && info.alternative === 'unknown',
        capabilityHours: info.capabilityHours,
        gap,
        gapHours: gap ? info.capabilityHours - minRto : 0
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
 * Returns { ok, errors: [English string], issues: [{ where, key, params }] }.
 * Nothing should be imported unless ok.
 */
export function validateImport(json) {
  const issues = [];
  const add = (where, key, params = {}) => issues.push({ where, key, params });
  const done = () => ({
    ok: issues.length === 0,
    errors: issues.map((i) => (i.where ? `${i.where}: ${enMessage(i.key, i.params)}` : enMessage(i.key, i.params))),
    issues
  });

  if (!isPlainObject(json)) {
    add('', 'imp.notObject');
    return done();
  }
  if (json.schemaVersion !== SCHEMA_VERSION) {
    add('', 'imp.schemaVersion', { expected: SCHEMA_VERSION, found: JSON.stringify(json.schemaVersion) });
    return done();
  }

  const org = json.organization;
  if (!isPlainObject(org)) {
    add('', 'imp.missingObject', { path: 'organization' });
  } else {
    for (const f of ORG_FIELDS) {
      if (typeof org[f] !== 'string') add('', 'imp.notText', { path: `organization.${f}` });
    }
    if (typeof org.sector === 'string' && org.sector !== '' && !SECTORS.includes(org.sector)) {
      add('organization', 'imp.unknownSector', { sector: org.sector });
    }
    if ('currency' in org && typeof org.currency !== 'string') add('', 'imp.notText', { path: 'organization.currency' });
    if ('approval' in org) {
      const ap = org.approval;
      if (!isPlainObject(ap)) add('', 'imp.missingObject', { path: 'organization.approval' });
      else {
        for (const f of ['version', 'preparedBy', 'approvedBy', 'approverRole', 'approvalDate', 'nextReviewDate', 'changedSince']) {
          if (f in ap && typeof ap[f] !== 'string') add('', 'imp.notText', { path: `organization.approval.${f}` });
        }
        if ('status' in ap && !APPROVAL_STATUSES.includes(ap.status)) add('', 'imp.badValue', { path: 'organization.approval.status' });
      }
    }
  }

  const settings = json.settings;
  let bucketCount = null;
  if (!isPlainObject(settings)) {
    add('', 'imp.missingObject', { path: 'settings' });
  } else {
    const sv = validateSettings(settings);
    for (const e of sv.errors) add('settings', e.key, e.params);
    if (Array.isArray(settings.buckets)) bucketCount = settings.buckets.length;
  }

  if ('resources' in json) {
    if (!isPlainObject(json.resources)) add('', 'imp.missingObject', { path: 'resources' });
    else {
      for (const [k, group] of Object.entries(json.resources)) {
        if (!DEPENDENCY_KEYS.includes(k) || !isPlainObject(group)) {
          add('', 'imp.badValue', { path: `resources.${k}` });
          continue;
        }
        for (const [tag, v] of Object.entries(group)) {
          const path = `resources.${k}["${tag}"]`;
          if (!isPlainObject(v)) add('', 'imp.missingObject', { path });
          else {
            if ('alternative' in v && !ALTERNATIVES.includes(v.alternative)) add('', 'imp.badValue', { path: `${path}.alternative` });
            if ('capabilityHours' in v && !nullableHours(v.capabilityHours)) add('', 'imp.hours', { path: `${path}.capabilityHours` });
          }
        }
      }
    }
  }

  if (!Array.isArray(json.processes)) {
    add('', 'imp.missingList', { path: 'processes' });
    return done();
  }

  const ids = new Set();
  const names = new Set();
  json.processes.forEach((p, i) => {
    const where = `processes[${i}]`;
    if (!isPlainObject(p)) {
      add(where, 'imp.entryNotObject');
      return;
    }
    const label = typeof p.name === 'string' && p.name.trim() ? `${where} ("${p.name.trim()}")` : where;
    for (const f of PROCESS_STRING_FIELDS) {
      if (typeof p[f] !== 'string') add(label, 'imp.notText', { path: f });
    }
    if (typeof p.id === 'string') {
      if (!p.id) add(label, 'imp.empty', { path: 'id' });
      else if (ids.has(p.id)) add(label, 'imp.duplicateId');
      ids.add(p.id);
    }
    if (typeof p.name === 'string') {
      const n = normalizeName(p.name);
      if (!n) add(label, 'imp.empty', { path: 'name' });
      else if (names.has(n)) add(label, 'imp.duplicateName', { name: p.name.trim() });
      names.add(n);
    }
    if (!('rtoOverride' in p) || !nullableHours(p.rtoOverride)) add(label, 'imp.hours', { path: 'rtoOverride' });
    if (!('rpoHours' in p) || !nullableHours(p.rpoHours)) add(label, 'imp.hours', { path: 'rpoHours' });
    for (const f of ['rationale', 'rtoReason']) {
      if (f in p && typeof p[f] !== 'string') add(label, 'imp.notText', { path: f });
    }
    if ('rpoUnsure' in p && typeof p.rpoUnsure !== 'boolean') add(label, 'imp.notBoolean', { path: 'rpoUnsure' });
    if ('dependsOn' in p && (!Array.isArray(p.dependsOn) || !p.dependsOn.every((x) => typeof x === 'string'))) add(label, 'imp.notList', { path: 'dependsOn' });
    if ('ownerValidation' in p) {
      const ov = p.ownerValidation;
      if (!isPlainObject(ov) || typeof ov.validated !== 'boolean' || ['by', 'date'].some((k) => k in ov && typeof ov[k] !== 'string')) add(label, 'imp.ownerValidation');
    }
    if (!isPlainObject(p.ratings)) {
      add(label, 'imp.missingObject', { path: 'ratings' });
    } else {
      const extra = Object.keys(p.ratings).filter((k) => !CATEGORY_KEYS.includes(k));
      if (extra.length) add(label, 'imp.unknownCategories', { list: extra.join(', ') });
      for (const key of CATEGORY_KEYS) {
        const row = p.ratings[key];
        const path = `ratings.${key}`;
        if (!Array.isArray(row)) {
          add(label, 'imp.missing', { path });
        } else {
          if (bucketCount !== null && row.length !== bucketCount) {
            add(label, 'imp.ratingLength', { path, count: row.length, expected: bucketCount });
          }
          if (!row.every((v) => Number.isInteger(v) && v >= 0 && v <= 5)) add(label, 'imp.ratingValues', { path });
        }
      }
    }
    if (!isPlainObject(p.dependencies)) {
      add(label, 'imp.missingObject', { path: 'dependencies' });
    } else {
      for (const key of DEPENDENCY_KEYS) {
        const arr = p.dependencies[key];
        if (!Array.isArray(arr) || !arr.every((x) => typeof x === 'string')) add(label, 'imp.tagList', { path: `dependencies.${key}` });
      }
    }
  });

  return done();
}
