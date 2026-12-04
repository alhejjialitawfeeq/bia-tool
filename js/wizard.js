// Quick add wizard: templates and the mapping from plain answers to the full
// 6 x N ratings matrix. PURE module (no DOM), tested in Node.
//
// The engine and its formulas are unchanged: the wizard only produces an
// ordinary process whose ratings the engine scores like any other.

import { CATEGORY_KEYS, DEPENDENCY_KEYS } from './constants.js';

/**
 * Templates. `curve` is a step function over hours: [[fromHours, rating], ...];
 * the rating at a bucket is the one of the last breakpoint at or below it
 * (1 before the first breakpoint), so templates fit any bucket set.
 * `profile` (optional): for categories NOT among the areas hit hardest, an
 * offset from the overall rating, i.e. max(1, overall + offset); any other
 * unselected category is rated 1 (not applicable / negligible).
 * Dependencies are canonical keys (`tpl.dep.<key>`), translated only when shown.
 */
export const TEMPLATES = [
  {
    id: 'customerService',
    curve: [[1, 2], [4, 3], [24, 4], [72, 5]],
    areas: ['customer', 'reputational', 'operational'],
    profile: { financial: -2 },
    dependencies: { people: ['agents'], itSystems: ['crm', 'phone'], suppliers: ['telecom'] }
  },
  {
    id: 'payroll',
    curve: [[1, 1], [24, 2], [72, 3], [168, 4], [336, 5]],
    areas: ['financial', 'legal'],
    profile: { reputational: -1, operational: -2 },
    dependencies: { people: ['payrollTeam'], itSystems: ['payrollSystem'], suppliers: ['bank'], vitalRecords: ['employeeData'] }
  },
  {
    id: 'itWebsite', // "Online sales & website operations"
    curve: [[1, 2], [4, 3], [24, 4], [72, 5]],
    areas: ['operational', 'customer', 'reputational'],
    profile: { financial: -1 },
    dependencies: { people: ['itSupport'], itSystems: ['hosting', 'dns'], suppliers: ['cloudProvider'] }
  },
  {
    id: 'salesPayments',
    curve: [[1, 2], [4, 4], [24, 5]],
    areas: ['financial', 'customer', 'reputational'],
    profile: { operational: -1 },
    dependencies: { people: ['salesTeam'], itSystems: ['paymentGateway', 'pos'], suppliers: ['bank', 'paymentProvider'] }
  },
  {
    id: 'warehouse',
    curve: [[1, 1], [4, 2], [24, 3], [72, 4], [168, 5]],
    areas: ['operational', 'customer', 'financial'],
    profile: { reputational: -2 },
    dependencies: { people: ['warehouseStaff', 'drivers'], itSystems: ['wms'], suppliers: ['transport'], facilities: ['warehouse'] }
  },
  {
    id: 'finance',
    curve: [[1, 1], [24, 2], [72, 3], [168, 4], [720, 5]],
    areas: ['financial', 'legal'],
    profile: { reputational: -2 },
    dependencies: { people: ['financeTeam'], itSystems: ['erp'], suppliers: ['bank'], vitalRecords: ['financialRecords'] }
  },
  {
    // patient appointments and registration, consultations, pharmacy dispensing, medical records access
    id: 'healthcare',
    curve: [[1, 2], [4, 3], [24, 4], [168, 5]],
    areas: ['healthSafety', 'customer', 'legal'],
    profile: { operational: -1, reputational: -1, financial: -2 },
    dependencies: {
      people: ['clinicalStaff', 'receptionists', 'pharmacist'],
      itSystems: ['clinicSystem', 'appointmentSystem'],
      suppliers: ['pharmaSupplier'],
      vitalRecords: ['medicalRecords'],
      facilities: ['clinic']
    }
  }
];

export const TEMPLATE_IDS = TEMPLATES.map((tpl) => tpl.id);

/** RPO choices in hours; null = "Not sure" (left empty, the editor warns later). */
export const RPO_CHOICES = [0, 1, 4, 24, null];

export function getTemplate(id) {
  return TEMPLATES.find((tpl) => tpl.id === id) || null;
}

/** Overall rating per bucket from a template's curve (always 1–5, non-decreasing). */
export function templateOverall(id, buckets) {
  const tpl = getTemplate(id);
  if (!tpl) return new Array(buckets.length).fill(0);
  const ratings = buckets.map((hours) => {
    let v = 1;
    for (const [from, r] of tpl.curve) if (hours >= from) v = r;
    return v;
  });
  return enforceNonDecreasing(ratings);
}

/** Template dependencies as { type: [i18n key, ...] } for every dependency type. */
export function templateDependencies(id) {
  const tpl = getTemplate(id);
  const out = {};
  for (const k of DEPENDENCY_KEYS) out[k] = tpl && tpl.dependencies[k] ? [...tpl.dependencies[k]] : [];
  return out;
}

/**
 * Quick add state after choosing a template (id '' = no template). PURE.
 * Template dependencies are kept as canonical keys ({ type, key, on }) and
 * translated only when shown or saved; dependencies the user typed
 * ({ type, label, on, extra: true }) are always kept. An earlier on/off choice
 * survives for a dependency the new template also lists. The answers and the
 * areas hit hardest come from the template unless keepAnswers is set (the
 * user already edited them and chose to keep them); "No template" never
 * changes them.
 */
export function switchTemplate(wiz, id, buckets, { keepAnswers = false } = {}) {
  const prevOn = new Map(wiz.deps.filter((d) => d.key).map((d) => [`${d.type}:${d.key}`, d.on]));
  const extras = wiz.deps.filter((d) => d.extra);
  const out = { ...wiz, template: id, deps: [...extras] };
  if (!id || !getTemplate(id)) return { ...out, template: '' };
  const deps = templateDependencies(id);
  const fromTpl = DEPENDENCY_KEYS.flatMap((type) => deps[type].map((key) => ({ type, key, on: prevOn.has(`${type}:${key}`) ? prevOn.get(`${type}:${key}`) : true })));
  out.deps = [...fromTpl, ...extras];
  if (!keepAnswers) {
    out.overall = templateOverall(id, buckets);
    out.areas = [...getTemplate(id).areas];
  }
  return out;
}

/** Highest answer before bucket b (0 when none): the lowest allowed answer at b. */
export function minAllowed(overall, b) {
  let min = 0;
  for (let i = 0; i < b; i += 1) if (overall[i] > min) min = overall[i];
  return min;
}

/** Raises every answered value to at least the highest answer before it. */
export function enforceNonDecreasing(overall) {
  let max = 0;
  return overall.map((v) => {
    if (!v) return 0;
    max = Math.max(max, v);
    return max;
  });
}

/**
 * Answer for bucket b. The answer is never lower than an earlier one, and
 * later answers below it are raised to it. Unanswered buckets stay 0.
 */
export function answerOverall(overall, b, value) {
  const out = [...overall];
  out[b] = Math.max(value, minAllowed(overall, b));
  return enforceNonDecreasing(out);
}

export function overallComplete(overall) {
  return overall.length > 0 && overall.every((v) => Number.isInteger(v) && v >= 1 && v <= 5);
}

/** A template's per-category profile ({} when none or no template). */
export function templateProfile(id) {
  const tpl = getTemplate(id);
  return tpl && tpl.profile ? { ...tpl.profile } : {};
}

/**
 * Full matrix: the categories hit hardest get the overall rating; every other
 * category is 1, unless the template's profile gives it an offset
 * (max(1, overall + offset)). Rows stay non-decreasing over time.
 */
export function buildRatings(overall, areas, profile = {}) {
  const hit = new Set(areas);
  const out = {};
  for (const key of CATEGORY_KEYS) {
    const offset = profile[key];
    out[key] = overall.map((v) => (hit.has(key) ? v : Number.isFinite(offset) ? Math.max(1, Math.min(5, v + offset)) : 1));
  }
  return out;
}

/**
 * Duration in words: { unit: 'h' | 'd' | 'w', n } using the same unit rules
 * as the hour labels (weeks when divisible by 168, days from 720h).
 */
export function durationParts(hours) {
  if (hours > 0 && hours % 168 === 0) return { unit: 'w', n: hours / 168 };
  if (hours >= 720 && hours % 24 === 0) return { unit: 'd', n: hours / 24 };
  return { unit: 'h', n: hours };
}

export { pluralForm } from './i18n/format.js';
