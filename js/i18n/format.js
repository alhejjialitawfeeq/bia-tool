// Pure message helpers shared by the engine (English messages) and the UI.

/** Replaces {name} placeholders with values from params. */
export function interpolate(template, params = {}) {
  return String(template).replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
}

/** Sorted list of placeholder names used in a template. */
export function placeholders(template) {
  return [...String(template).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

/**
 * Hour label with configurable units, following the formatHours rules:
 * divisible by 168 -> weeks; else >= 720 and divisible by 24 -> days; else hours.
 */
export function formatHoursUnits(h, units) {
  if (h === Infinity) return units.inf;
  if (typeof h !== 'number' || !Number.isFinite(h)) return '';
  const n = (x) => String(Math.round(x * 10000) / 10000);
  if (h > 0 && h % 168 === 0) return `${n(h / 168)}${units.w}`;
  if (h >= 720 && h % 24 === 0) return `${n(h / 24)}${units.d}`;
  return `${n(h)}${units.h}`;
}

/**
 * Builds a message from a dictionary. Params named `category` are category
 * keys (shown via `cat.<key>`); params ending in `Hours` are formatted as hours.
 */
export function formatMessage(dict, key, params, hoursFormatter) {
  const template = dict[key] !== undefined ? dict[key] : key;
  const p = {};
  for (const [k, v] of Object.entries(params || {})) {
    if (k === 'category') p[k] = dict[`cat.${v}`] || v;
    else if (k.endsWith('Hours')) p[k] = hoursFormatter(v);
    else p[k] = v;
  }
  return interpolate(template, p);
}

const DIGIT_MAP = { '٫': '.', '٬': '', '،': '.' };
for (let i = 0; i < 10; i += 1) {
  DIGIT_MAP[String.fromCharCode(0x0660 + i)] = String(i); // Arabic-Indic ٠–٩
  DIGIT_MAP[String.fromCharCode(0x06f0 + i)] = String(i); // Extended (Persian/Urdu) ۰–۹
}

/**
 * Arabic-Indic and Persian digits to Western digits; the Arabic decimal
 * separator (٫) and an Arabic comma used as a decimal mark become "."; the
 * Arabic thousands separator (٬) is dropped. Other characters are unchanged.
 */
export function normalizeDigits(text) {
  return String(text == null ? '' : text).replace(/[٠-٩۰-۹٫٬،]/g, (c) => DIGIT_MAP[c]);
}

/** Number from user input ('' -> null); accepts Arabic-Indic digits. */
export function parseNumberInput(text) {
  const s = normalizeDigits(text).trim();
  if (s === '') return null;
  return Number(s);
}

/** Plural form used by count keys (Arabic needs all four): one, two, few (3–10), many. */
export function pluralForm(n) {
  if (n === 1) return 'one';
  if (n === 2) return 'two';
  if (Number.isInteger(n) && n >= 3 && n <= 10) return 'few';
  return 'many';
}
