// Versioned schema migrations (D1). PURE module: runs in Node for tests.
// migrate(json) upgrades saved or imported data from its schemaVersion to the
// current one, one step at a time. It never changes its input.

import { SCHEMA_VERSION, DEFAULT_TIER_THRESHOLDS } from './constants.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * MIGRATIONS[n] turns version n into version n + 1.
 * 1 → 2 (Round 4): processes may carry dependsOn, ownerValidation and
 * rpoUnsure (all optional). Older optional fields are filled with their
 * defaults so every v2 file has the same shape.
 */
export const MIGRATIONS = {
  1: (json) => {
    const out = { ...json, schemaVersion: 2 };
    if (isObj(out.settings) && !Array.isArray(out.settings.tierThresholds)) {
      out.settings = { ...out.settings, tierThresholds: [...DEFAULT_TIER_THRESHOLDS] };
    }
    if (!isObj(out.resources)) out.resources = {};
    if (Array.isArray(out.processes)) {
      out.processes = out.processes.map((p) =>
        isObj(p)
          ? {
              ...p,
              rtoReason: typeof p.rtoReason === 'string' ? p.rtoReason : '',
              rationale: typeof p.rationale === 'string' ? p.rationale : '',
              dependsOn: Array.isArray(p.dependsOn) ? p.dependsOn : []
            }
          : p
      );
    }
    return out;
  }
};

/**
 * Returns { ok, json, from } on success, or { ok: false, from, reason } where
 * reason is 'notObject', 'unknownVersion' or 'newerVersion'.
 */
export function migrate(json, target = SCHEMA_VERSION, steps = MIGRATIONS) {
  if (!isObj(json)) return { ok: false, from: null, reason: 'notObject' };
  const from = json.schemaVersion;
  if (!Number.isInteger(from) || from < 1) return { ok: false, from, reason: 'unknownVersion' };
  if (from > target) return { ok: false, from, reason: 'newerVersion' };
  let out = json;
  for (let v = from; v < target; v++) {
    if (typeof steps[v] !== 'function') return { ok: false, from, reason: 'unknownVersion' };
    out = steps[v](out);
    if (!isObj(out) || out.schemaVersion !== v + 1) throw new Error(`Migration ${v} → ${v + 1} did not produce version ${v + 1}`);
  }
  return { ok: true, json: out, from };
}
