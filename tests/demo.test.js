import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoData } from '../js/demo.js';
import { computeMetrics, rankProcesses, validateProcess, dependencySummary, formatHours, validateImport, validateOrganization, validateSettings } from '../js/engine.js';

const state = buildDemoData('2026-12-02');
const s = state.settings;

// Section 8 expected results (T = 4, default buckets), updated for the Round 2
// demo realism changes: P4 and P6 no longer reach 5 by 30 days (cumulative 91
// and 69) and P3 has a manual RTO override of 8h. MTPD, tier, suggested RTO and
// rank are unchanged.
const expected = [
  { peaks: '2455555', mtpd: 4, tier: 1, rto: 1, eff: 1, src: 'S', peakAt: 4, count: 1, cum: 132, rank: 1 },
  { peaks: '1245555', mtpd: 24, tier: 2, rto: 4, eff: 4, src: 'S', peakAt: 4, count: 1, cum: 126, rank: 2 },
  { peaks: '1345555', mtpd: 24, tier: 2, rto: 4, eff: 8, src: 'O', peakAt: 4, count: 1, cum: 118, rank: 3 },
  { peaks: '1234444', mtpd: 72, tier: 3, rto: 24, eff: 24, src: 'S', peakAt: 4, count: 1, cum: 91, rank: 4 },
  { peaks: '1123455', mtpd: 168, tier: 3, rto: 72, eff: 72, src: 'S', peakAt: 4, count: 1, cum: 81, rank: 5 },
  { peaks: '1112344', mtpd: 336, tier: 4, rto: 168, eff: 168, src: 'S', peakAt: 4, count: 1, cum: 69, rank: 6 }
];

describe('Demo dataset metrics', () => {
  test('uses default settings and today', () => {
    assert.equal(s.threshold, 4);
    assert.deepEqual(s.buckets, [1, 4, 24, 72, 168, 336, 720]);
    assert.equal(state.organization.assessmentDate, '2026-12-02');
    assert.equal(state.processes.length, 6);
  });

  const ranked = rankProcesses(state.processes, s);
  state.processes.forEach((p, i) => {
    const e = expected[i];
    test(`P${i + 1} ${p.name}`, () => {
      const m = computeMetrics(p, s);
      assert.equal(m.complete, true);
      assert.equal(m.peaks.join(''), e.peaks);
      assert.equal(m.mtpdHours, e.mtpd);
      assert.equal(m.tier, e.tier);
      assert.equal(m.suggestedRto, e.rto);
      assert.equal(m.effectiveRto, e.eff);
      assert.equal(m.rtoSource, e.src);
      assert.equal(m.peakAtMtpd, e.peakAt);
      assert.equal(m.countAtMtpd, e.count);
      assert.equal(m.cumulative, e.cum);
      const r = ranked.ranked.find((x) => x.process.id === p.id);
      assert.equal(r.rank, e.rank);
    });
  });

  test('ranking order P1..P6 and MTPD labels', () => {
    assert.deepEqual(
      ranked.ranked.map((r) => r.process.id),
      state.processes.map((p) => p.id)
    );
    assert.deepEqual(ranked.ranked.map((r) => formatHours(r.metrics.mtpdHours)), ['4h', '24h', '24h', '72h', '1w', '2w']);
    assert.equal(ranked.incomplete.length, 0);
  });

  test('tier counts T1=1, T2=2, T3=2, T4=1', () => {
    const counts = [0, 0, 0, 0];
    for (const r of ranked.ranked) counts[r.metrics.tier - 1] += 1;
    assert.deepEqual(counts, [1, 2, 2, 1]);
  });
});

describe('Demo dependency highlights', () => {
  const summary = dependencySummary(state.processes, s, state.resources);
  const row = (type, name) => summary.find((t) => t.key === type).rows.find((r) => r.name === name);

  test('Telecom provider MPLS/4G: shared, no alternative -> single point of failure, with a gap', () => {
    const r = row('suppliers', 'Telecom provider MPLS/4G');
    assert.equal(r.count, 4);
    assert.equal(r.highestTier, 1);
    assert.equal(r.minRto, 1);
    assert.equal(r.shared, true);
    assert.equal(r.alternative, 'no');
    assert.equal(r.spof, true);
    assert.equal(r.possibleSpof, false);
    assert.equal(r.capabilityHours, 4);
    assert.equal(r.gap, true);
    assert.equal(r.gapHours, 3);
  });
  test('Second Industrial City Warehouse: shared, alternative unknown -> possible SPOF', () => {
    const r = row('facilities', 'Second Industrial City Warehouse');
    assert.equal(r.count, 2);
    assert.equal(r.highestTier, 1);
    assert.equal(r.minRto, 1);
    assert.equal(r.shared, true);
    assert.equal(r.alternative, 'unknown');
    assert.equal(r.spof, false);
    assert.equal(r.possibleSpof, true);
    assert.equal(r.gap, false);
  });
  test('Dammam HQ', () => {
    const r = row('facilities', 'Dammam HQ');
    assert.equal(r.count, 4);
    assert.equal(r.highestTier, 2);
    assert.equal(r.minRto, 4);
    assert.equal(r.shared, false);
    assert.equal(r.spof, false);
  });
  test('TMS', () => {
    const r = row('itSystems', 'TMS');
    assert.equal(r.count, 2);
    assert.equal(r.highestTier, 1);
    assert.equal(r.minRto, 1);
    assert.equal(r.spof, false);
  });
  test('shared critical dependencies, SPOF and gaps', () => {
    const pick = (f) => summary.flatMap((t) => t.rows.filter(f).map((r) => r.name)).sort();
    assert.deepEqual(pick((r) => r.shared), ['Second Industrial City Warehouse', 'Telecom provider MPLS/4G']);
    assert.deepEqual(pick((r) => r.spof), ['Telecom provider MPLS/4G']);
    assert.deepEqual(pick((r) => r.possibleSpof), ['Second Industrial City Warehouse']);
    assert.deepEqual(pick((r) => r.gap), ['Telecom provider MPLS/4G']);
  });
  test('WMS required recovery time follows the 8h override', () => {
    const r = row('itSystems', 'WMS');
    assert.equal(r.minRto, 8);
    assert.equal(r.gap, false);
  });
});

describe('Demo validation', () => {
  test('zero errors and zero warnings for every process', () => {
    for (const p of state.processes) {
      const v = validateProcess(p, state);
      assert.deepEqual(v.errors, [], `${p.name} errors`);
      assert.deepEqual(v.warnings, [], `${p.name} warnings`);
    }
  });
  test('demo realism: MBCO, rationale, override reason, not all reach 5', () => {
    for (const p of state.processes) assert.ok(p.mbco.trim() && p.rationale.trim(), p.name);
    assert.match(state.processes[5].rationale, /WPS/);
    assert.ok(state.processes.filter((p) => p.rtoOverride !== null).every((p) => p.rtoReason.trim()));
    const maxAt30d = state.processes.map((p) => Math.max(...Object.values(p.ratings).map((r) => r[6])));
    assert.ok(maxAt30d.some((v) => v < 5));
  });
  test('organisation and settings valid; import schema valid', () => {
    assert.deepEqual(validateOrganization(state.organization, '2026-12-02'), { errors: [], warnings: [] });
    assert.deepEqual(validateSettings(s).errors, []);
    assert.deepEqual(validateImport(JSON.parse(JSON.stringify(state))), { ok: true, errors: [], issues: [] });
  });
});
