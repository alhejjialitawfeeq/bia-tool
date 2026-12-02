import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoData } from '../js/demo.js';
import { computeMetrics, rankProcesses, validateProcess, dependencySummary, formatHours, validateImport, validateOrganization, validateSettings } from '../js/engine.js';

const state = buildDemoData('2026-12-02');
const s = state.settings;

// Section 8 expected results (T = 4, default buckets).
const expected = [
  { peaks: '2455555', mtpd: 4, tier: 1, rto: 1, peakAt: 4, count: 1, cum: 132, rank: 1 },
  { peaks: '1245555', mtpd: 24, tier: 2, rto: 4, peakAt: 4, count: 1, cum: 126, rank: 2 },
  { peaks: '1345555', mtpd: 24, tier: 2, rto: 4, peakAt: 4, count: 1, cum: 118, rank: 3 },
  { peaks: '1234555', mtpd: 72, tier: 3, rto: 24, peakAt: 4, count: 1, cum: 96, rank: 4 },
  { peaks: '1123455', mtpd: 168, tier: 3, rto: 72, peakAt: 4, count: 1, cum: 81, rank: 5 },
  { peaks: '1112345', mtpd: 336, tier: 4, rto: 168, peakAt: 4, count: 1, cum: 70, rank: 6 }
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
      assert.equal(m.effectiveRto, e.rto);
      assert.equal(m.rtoSource, 'S');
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
  const summary = dependencySummary(state.processes, s);
  const row = (type, name) => summary.find((t) => t.key === type).rows.find((r) => r.name === name);

  test('Telecom provider MPLS/4G', () => {
    const r = row('suppliers', 'Telecom provider MPLS/4G');
    assert.equal(r.count, 4);
    assert.equal(r.highestTier, 1);
    assert.equal(r.minRto, 1);
    assert.equal(r.spof, true);
  });
  test('Second Industrial City Warehouse', () => {
    const r = row('facilities', 'Second Industrial City Warehouse');
    assert.equal(r.count, 2);
    assert.equal(r.highestTier, 1);
    assert.equal(r.minRto, 1);
    assert.equal(r.spof, true);
  });
  test('Dammam HQ', () => {
    const r = row('facilities', 'Dammam HQ');
    assert.equal(r.count, 4);
    assert.equal(r.highestTier, 2);
    assert.equal(r.minRto, 4);
    assert.equal(r.spof, false);
  });
  test('TMS', () => {
    const r = row('itSystems', 'TMS');
    assert.equal(r.count, 2);
    assert.equal(r.highestTier, 1);
    assert.equal(r.minRto, 1);
    assert.equal(r.spof, false);
  });
  test('only the two expected SPOF candidates', () => {
    const spofs = summary.flatMap((t) => t.rows.filter((r) => r.spof).map((r) => r.name)).sort();
    assert.deepEqual(spofs, ['Second Industrial City Warehouse', 'Telecom provider MPLS/4G']);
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
  test('organisation and settings valid; import schema valid', () => {
    assert.deepEqual(validateOrganization(state.organization).errors, []);
    assert.deepEqual(validateSettings(s).errors, []);
    assert.deepEqual(validateImport(JSON.parse(JSON.stringify(state))), { ok: true, errors: [], issues: [] });
  });
});
