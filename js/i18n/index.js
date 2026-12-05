// i18n runtime: current language, t(), hour/label helpers, language persistence.
// Importable in Node (browser APIs are only touched inside functions).

import en from './en.js';
import ar from './ar.js';
import { interpolate, formatHoursUnits, formatMessage, pluralForm } from './format.js';
import { DEFAULT_DESCRIPTORS } from '../constants.js';

export const LANG_KEY = 'bia-tool-lang';
export const DICTS = { en, ar };
export const LANGS = ['en', 'ar'];

let lang = 'en';

export function getLang() {
  return lang;
}

export function isRtl(l = lang) {
  return l === 'ar';
}

/** Language for a browser with no saved choice: Arabic when the browser prefers it. */
export function preferredLang(navLanguage) {
  return /^ar\b/i.test(String(navLanguage || '')) ? 'ar' : 'en';
}

/** Reads the saved language; without one, follows navigator.language (else English). */
export function loadLang() {
  let saved = null;
  try {
    saved = window.localStorage.getItem(LANG_KEY);
  } catch (e) {
    /* storage unavailable */
  }
  if (LANGS.includes(saved)) lang = saved;
  else if (typeof navigator !== 'undefined') lang = preferredLang(navigator.language);
  return lang;
}

/** Sets and persists the language and updates <html lang dir>. */
export function setLang(l) {
  if (!LANGS.includes(l)) return;
  lang = l;
  try {
    window.localStorage.setItem(LANG_KEY, l);
  } catch (e) {
    /* ignore */
  }
  applyDocumentLang();
}

export function applyDocumentLang() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = isRtl() ? 'rtl' : 'ltr';
}

/** A translator bound to one language (the PDF always uses translator('en')). */
export function translator(l) {
  const dict = DICTS[l] || en;
  const fmt = (h) => formatHoursUnits(h, { h: dict['units.h'], d: dict['units.d'], w: dict['units.w'], inf: dict['units.inf'] });
  // Arabic reads one week as «أسبوع», not «1 أسبوع»
  const hours = l === 'ar' ? (h) => (h === 168 ? dict['units.w'].trim() : fmt(h)) : fmt;
  // Arabic: ISO dates (yyyy-mm-dd) are isolated as LTR so they don't read reversed.
  const iso = (params) => {
    if (l !== 'ar' || !params) return params;
    const out = { ...params };
    for (const [k, v] of Object.entries(out)) if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) out[k] = `\u2066${v}\u2069`;
    return out;
  };
  const t = (key, params) => formatMessage(dict, key, iso(params), hours);
  t.lang = l;
  t.hours = hours;
  t.rtl = l === 'ar';
  /** Time-axis label (charts, heat maps). Arabic weeks and days read as words («أسبوعين», «30 يوماً»), not «2 أسبوع». */
  t.axis = (h) => {
    if (l !== 'ar' || !(h > 0)) return hours(h);
    const unit = h % 168 === 0 ? 'w' : h >= 720 && h % 24 === 0 ? 'd' : 'h';
    if (unit === 'h') return hours(h);
    const n = unit === 'w' ? h / 168 : h / 24;
    return t(`dur.${unit}.${pluralForm(n)}`, { n: String(n) });
  };
  /** Counted noun, e.g. cnt.proc + 2 -> "2 processes" / «عمليتان». */
  t.count = (base, n) => t(`${base}.${pluralForm(n)}`, { n });
  t.raw = (key, params) => interpolate(dict[key] !== undefined ? dict[key] : en[key] !== undefined ? en[key] : key, params);
  return t;
}

/** Translate in the current language. */
export function t(key, params) {
  return translator(lang)(key, params);
}

/** Hour label in the current language (e.g. "24h" / "24 س"). */
export function fmtHours(h) {
  return translator(lang).hours(h);
}

/** Plural-safe count text, e.g. issue.errors -> "2 errors" / "الأخطاء: 2". */
export function tCount(base, n) {
  return t(`${base}.${n === 1 ? 'one' : 'other'}`, { n });
}

/** Translated validation issue ({ key, params }) or import issue ({ where, key, params }). */
export function tIssue(issue, tr = translator(lang)) {
  const msg = tr(issue.key, issue.params);
  return issue.where ? `${issue.where}: ${msg}` : msg;
}

/**
 * Descriptor text for display: a default descriptor is shown translated;
 * one the organisation edited is shown exactly as stored.
 */
export function descriptorText(descriptors, cat, i, tr = translator(lang)) {
  const stored = descriptors && descriptors[cat] ? descriptors[cat][i] : '';
  if (stored === DEFAULT_DESCRIPTORS[cat][i]) return tr(`desc.${cat}.${i}`);
  return stored;
}

/** MTPD label in the current language ("Incomplete", "> 30d" / "أكثر من 30 يوم", or the bucket). */
export function tMtpd(metrics, buckets, tr = translator(lang)) {
  if (!metrics || !metrics.complete) return tr('common.incomplete');
  if (metrics.beyondHorizon) return tr('mtpd.beyond', { lastHours: buckets[buckets.length - 1] });
  return tr.hours(metrics.mtpdHours);
}

/** "3 Moderate, 250K–1M" in the current language. */
export function tRating(cat, value, descriptors, tr = translator(lang)) {
  if (!value) return tr('rating.notRated');
  const label = tr(`scale.${value}`);
  const desc = descriptorText(descriptors, cat, value - 1, tr);
  return desc && String(desc).trim() ? tr('rating.withDesc', { value, label, desc: String(desc).trim() }) : tr('rating.full', { value, label });
}
