// Excel-compatible CSV export (C5): one UTF-8 file with a byte-order mark so
// Excel shows Arabic correctly, CRLF line ends and every field quoted. Three
// sections: the prioritised process table, the dependency summary and the
// full ratings matrix. Hours are plain numbers so Excel can sort and sum them.

import { CATEGORIES } from './constants.js';
import { rankProcesses, dependencySummary, upstreamIds, ownerValidated } from './engine.js';

export const BOM = '﻿';

/** One quoted CSV field. Text starting with = + - @ (or a tab/CR) gets a leading ' so Excel never runs it as a formula. */
export function csvField(value) {
  if (value === null || value === undefined) return '""';
  let s = typeof value === 'number' ? (Number.isFinite(value) ? String(value) : '') : String(value);
  if (typeof value !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

export function csvRow(values) {
  return values.map(csvField).join(',');
}

/** The whole export as text (BOM included). tr is a translator from i18n/index.js. */
export function buildCsv(state, tr) {
  const s = state.settings;
  const h = (key) => `${tr(key)} (${tr('units.h').trim()})`;
  const rows = [];
  const { ranked, incomplete } = rankProcesses(state.processes, s);
  const nameOf = (id) => (state.processes.find((p) => p.id === id) || {}).name || '';

  rows.push([tr('csv.processes')]);
  rows.push([
    tr('col.rank'), tr('col.process'), tr('col.department'), tr('col.owner'), tr('col.tier'),
    h('col.mtpd'), h('col.rto'), tr('csv.rtoSource'), h('col.rpo'), tr('col.peak'), tr('col.cumulative'),
    tr('f.dependsOn'), tr('rep.validated'), tr('csv.validatedBy'), tr('csv.validatedDate'), tr('term.mbcoShort')
  ]);
  for (const e of [...ranked, ...incomplete]) {
    const p = e.process;
    const m = e.metrics;
    const ok = ownerValidated(p);
    rows.push([
      e.rank || '',
      p.name,
      p.department,
      p.owner,
      m.complete ? tr(`tier.${m.tier}`) : tr('common.incomplete'),
      m.complete ? (m.beyondHorizon ? tr('ed.beyond') : m.mtpdHours) : '',
      m.complete ? m.effectiveRto : '',
      m.complete ? tr(m.rtoSource === 'O' ? 'csv.override' : 'csv.suggested') : '',
      typeof p.rpoHours === 'number' ? p.rpoHours : '',
      m.complete ? m.peakAtMtpd : '',
      m.cumulative,
      upstreamIds(p, state.processes).map(nameOf).join('; '),
      tr(ok ? 'alt.yes' : 'rep.validatedNo'),
      ok ? p.ownerValidation.by : '',
      ok ? p.ownerValidation.date : '',
      p.mbco || ''
    ]);
  }

  rows.push([]);
  rows.push([tr('csv.dependencies')]);
  rows.push([
    tr('csv.type'), tr('deps.col.dependency'), tr('deps.col.count'), tr('deps.col.tier'), h('deps.col.rto'),
    h('deps.col.rpo'), tr('deps.col.alt'), tr('deps.col.cap'), tr('csv.flags'), tr('deps.col.processes')
  ]);
  for (const type of dependencySummary(state.processes, s, state.resources)) {
    for (const r of type.rows) {
      const flags = [r.spof && tr('csv.spof'), r.possibleSpof && tr('csv.possibleSpof'), r.shared && tr('csv.shared'), r.gap && tr('csv.gap')].filter(Boolean);
      rows.push([
        tr(`dep.${type.key}`),
        r.name,
        r.count,
        r.highestTier ? tr(`tier.${r.highestTier}`) : '',
        r.minRto === null ? '' : r.minRto,
        type.key === 'itSystems' && r.minRpo !== null ? r.minRpo : '',
        tr(`alt.${r.alternative}`),
        r.capabilityHours === null ? '' : r.capabilityHours,
        flags.join('; '),
        r.processes.map((d) => d.name).join('; ')
      ]);
    }
  }

  rows.push([]);
  rows.push([tr('csv.matrix')]);
  rows.push([tr('col.process'), tr('col.category'), ...s.buckets.map((b) => tr.hours(b))]);
  for (const e of [...ranked, ...incomplete]) {
    for (const c of CATEGORIES) {
      const vals = (e.process.ratings && e.process.ratings[c.key]) || [];
      rows.push([e.process.name, tr(`cat.${c.key}`), ...s.buckets.map((_, i) => (vals[i] ? vals[i] : ''))]);
    }
  }
  return BOM + rows.map(csvRow).join('\r\n') + '\r\n';
}
