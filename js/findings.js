// Plain-language findings and explanations generated from the data.
// PURE module: structured findings + text through a translator (UI language or English for the PDF).

import { rankProcesses, computeMetrics, validateProcess, validateOrganization, dependencySummary, upstreamGaps, ownerValidated } from './engine.js';
import { CATEGORY_KEYS } from './constants.js';

/** Structured key findings for the current state. today (yyyy-mm-dd) enables the review-date check. */
export function keyFindings(state, today = null) {
  const s = state.settings;
  const { ranked, incomplete } = rankProcesses(state.processes, s);
  const out = [];
  if (!state.processes.length) return out;
  if (ranked.length) {
    const top = ranked[0];
    out.push({ type: 'first', name: top.process.name, mtpdHours: top.metrics.mtpdHours, beyond: top.metrics.beyondHorizon, rtoHours: top.metrics.effectiveRto });
  }
  const rows = dependencySummary(state.processes, s, state.resources).flatMap((type) => type.rows);
  const shared = rows
    .filter((r) => r.shared)
    .map((r) => ({ name: r.name, count: r.count, spof: r.spof, possible: r.possibleSpof }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  if (shared.length) out.push({ type: 'shared', items: shared });
  const spofs = rows
    .filter((r) => r.spof)
    .sort((a, b) => b.tier12Count - a.tier12Count || a.name.localeCompare(b.name))
    .map((r) => r.name);
  if (spofs.length) out.push({ type: 'spof', items: spofs });
  const gaps = rows.filter((r) => r.gap).map((r) => ({ name: r.name, capabilityHours: r.capabilityHours, requiredHours: r.minRto }));
  if (gaps.length) out.push({ type: 'gaps', items: gaps });
  const upstream = upstreamGaps(state.processes, s).map((g) => ({ name: g.process.name, upstream: g.upstream.name, rtoHours: g.rto, upstreamRtoHours: g.upstreamRto }));
  if (upstream.length) out.push({ type: 'upstream', items: upstream });
  if (ranked.length) {
    const counts = [0, 0, 0, 0];
    for (const e of ranked) counts[e.metrics.tier - 1] += 1;
    out.push({ type: 'tiers', counts });
  }
  out.push({ type: 'validated', n: state.processes.filter(ownerValidated).length, total: state.processes.length });
  if (incomplete.length) out.push({ type: 'incomplete', n: incomplete.length });
  const withIssues = state.processes.filter((p) => {
    const v = validateProcess(p, state);
    return v.warnings.length || v.errors.length;
  }).length;
  out.push({ type: 'warnings', n: withIssues });
  const overdue = validateOrganization(state.organization, today).warnings.find((w) => w.code === 'REVIEW_OVERDUE');
  if (overdue) out.push({ type: 'review', date: overdue.params.date });
  return out;
}

function joinList(items, tr) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(tr('list.sep'))}${tr('list.and')}${items[items.length - 1]}`;
}

/** Sentence for one finding. tr = translator(lang). */
export function findingText(f, tr) {
  switch (f.type) {
    case 'first':
      return f.beyond
        ? tr('find.firstBeyond', { name: f.name, rto: tr.hours(f.rtoHours) })
        : tr('find.first', { name: f.name, mtpd: tr.hours(f.mtpdHours), rto: tr.hours(f.rtoHours) });
    case 'shared': {
      const items = f.items.map((i) => tr('find.sharedItem', { name: i.name, procs: tr.count('cnt.proc', i.count) }));
      return tr(f.items.length === 1 ? 'find.shared.one' : 'find.shared.other', { n: f.items.length, list: joinList(items, tr) });
    }
    case 'spof':
      return tr(f.items.length === 1 ? 'find.spof.one' : 'find.spof.other', { list: joinList(f.items, tr) });
    case 'gaps':
      return tr('find.gaps', {
        list: joinList(f.items.map((g) => tr('find.gapItem', { name: g.name, cap: tr.hours(g.capabilityHours), need: tr.hours(g.requiredHours) })), tr)
      });
    case 'upstream':
      return tr('find.upstream', {
        list: joinList(f.items.map((g) => tr('find.upstreamItem', { upstream: g.upstream, upRto: tr.hours(g.upstreamRtoHours), name: g.name, rto: tr.hours(g.rtoHours) })), tr)
      });
    case 'validated':
      return tr('find.validated', { n: f.n, total: f.total });
    case 'review':
      return tr('v.reviewOverdue', { date: f.date });
    case 'tiers': {
      // tiers with no activities are left out ("1 Critical, 2 High and 3 Medium")
      const parts = f.counts.map((n, i) => (n ? tr(`find.tier${i + 1}`, { n }) : null)).filter(Boolean);
      return tr('find.tiers', { list: joinList(parts, tr) });
    }
    case 'incomplete':
      return tr(f.n === 1 ? 'find.incomplete.one' : 'find.incomplete.other', { n: f.n });
    case 'warnings':
      return f.n ? tr(f.n === 1 ? 'find.warnings.one' : 'find.warnings.other', { n: f.n }) : tr('find.noWarnings');
    default:
      return '';
  }
}

/**
 * Why a process got its priority, e.g. "Priority T1: Operational impact becomes Major
 * at 4h, so recover within 1h."
 */
/**
 * The categories that reach the level, as one phrase. Arabic merges categories
 * with the same rating («يصبح الأثر كبيراً مالياً وتشغيلياً وعلى العملاء»);
 * English lists each one ("Financial impact becomes Major and …").
 */
function whyCats(cats, ratings, b, tr) {
  if (!tr.rtl) return joinList(cats.map((k) => tr('why.cat', { cat: tr(`why.c.${k}`), label: tr(`why.v.${ratings[k][b]}`) })), tr);
  const groups = new Map();
  for (const k of cats) {
    const v = ratings[k][b];
    if (!groups.has(v)) groups.set(v, []);
    groups.get(v).push(tr(`why.adv.${k}`));
  }
  const parts = [...groups].map(([v, advs]) => `${tr(`why.v.${v}`)} ${advs.join(' و')}`);
  return tr('why.grouped', { groups: parts.join('، و') });
}

export function tierExplanation(process, settings, tr) {
  const m = computeMetrics(process, settings);
  if (!m.complete) return null;
  const last = settings.buckets[settings.buckets.length - 1];
  if (m.beyondHorizon) {
    return tr('why.beyond', { tier: m.tier, t: settings.threshold, last: tr.hours(last), rto: tr.hours(m.suggestedRto) });
  }
  const b = m.mtpdIndex;
  const cats = CATEGORY_KEYS.filter((k) => process.ratings[k][b] >= settings.threshold);
  const base = tr('why.main', { tier: m.tier, cats: whyCats(cats, process.ratings, b, tr), at: tr.hours(m.mtpdHours), rto: tr.hours(m.effectiveRto) });
  return m.rtoSource === 'O' ? `${base} ${tr('why.override', { rto: tr.hours(m.suggestedRto) })}` : base;
}

/**
 * Flag labels for a dependency row: "Single point of failure" and/or a shared
 * critical dependency label (possible SPOF / workaround available). Can be both.
 */
export function depFlags(r, tr) {
  const out = [];
  if (r.spof) out.push(tr('spof'));
  if (r.shared) {
    if (r.spof) out.push(tr('spof.sharedOnly'));
    else if (r.possibleSpof) out.push(tr('spof.possible'));
    else out.push(tr(r.alternative === 'yes' ? 'spof.shared' : 'spof.sharedOnly'));
  }
  return out;
}
