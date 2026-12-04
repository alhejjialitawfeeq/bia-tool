import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoData } from '../js/demo.js';
import { computeMetrics, rankProcesses, validateProcess, dependencySummary, formatHours, validateImport, validateOrganization, validateSettings, upstreamGaps, ownerValidated } from '../js/engine.js';

const state = buildDemoData('2026-12-02');
const s = state.settings;

// Section 8 expected results (T = 4, default buckets), updated for the Round 2
// demo realism changes (P4 no longer reaches 5 by 30 days; P3 has a manual RTO
// override of 8h) and Round 3 / C3: Payroll (P6) is rated at the worst time,
// 2 days before the WPS/Mudad deadline, so legal and reputational impact reach
// Major at 72h -> MTPD 72h, Tier 3 (ranked 5th, ahead of Accounts Payable).
const expected = [
  { peaks: '2455555', mtpd: 4, tier: 1, rto: 1, eff: 1, src: 'S', peakAt: 4, count: 1, cum: 132, rank: 1 },
  { peaks: '1245555', mtpd: 24, tier: 2, rto: 4, eff: 4, src: 'S', peakAt: 4, count: 1, cum: 126, rank: 2 },
  { peaks: '1345555', mtpd: 24, tier: 2, rto: 4, eff: 8, src: 'O', peakAt: 4, count: 1, cum: 118, rank: 3 },
  { peaks: '1234444', mtpd: 72, tier: 3, rto: 24, eff: 24, src: 'S', peakAt: 4, count: 1, cum: 91, rank: 4 },
  { peaks: '1123455', mtpd: 168, tier: 3, rto: 72, eff: 72, src: 'S', peakAt: 4, count: 1, cum: 81, rank: 6 },
  { peaks: '1124455', mtpd: 72, tier: 3, rto: 24, eff: 24, src: 'S', peakAt: 4, count: 1, cum: 80, rank: 5 }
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

  test('ranking order P1..P4, P6, P5 and MTPD labels', () => {
    const ids = state.processes.map((p) => p.id);
    assert.deepEqual(
      ranked.ranked.map((r) => r.process.id),
      [ids[0], ids[1], ids[2], ids[3], ids[5], ids[4]]
    );
    assert.deepEqual(ranked.ranked.map((r) => formatHours(r.metrics.mtpdHours)), ['4h', '24h', '24h', '72h', '72h', '1w']);
    assert.equal(ranked.incomplete.length, 0);
  });

  test('tier counts T1=1, T2=2, T3=3, T4=0', () => {
    const counts = [0, 0, 0, 0];
    for (const r of ranked.ranked) counts[r.metrics.tier - 1] += 1;
    assert.deepEqual(counts, [1, 2, 3, 0]);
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
  test('TMS: no alternative and supports a Tier 1 process -> single point of failure (not shared)', () => {
    const r = row('itSystems', 'TMS');
    assert.equal(r.count, 2);
    assert.equal(r.highestTier, 1);
    assert.equal(r.minRto, 1);
    assert.equal(r.shared, false);
    assert.equal(r.spof, true);
  });
  test('single-person roles count: customs compliance lead is a SPOF; the payroll officer supports only Tier 3', () => {
    assert.equal(row('people', 'Customs compliance lead (1)').spof, true);
    const payroll = row('people', 'Payroll officer (1)');
    assert.equal(payroll.alternative, 'no');
    assert.equal(payroll.highestTier, 3);
    assert.equal(payroll.spof, false);
  });
  test('shared critical dependencies, SPOF and gaps', () => {
    const pick = (f) => summary.flatMap((t) => t.rows.filter(f).map((r) => r.name)).sort();
    assert.deepEqual(pick((r) => r.shared), ['Second Industrial City Warehouse', 'Telecom provider MPLS/4G']);
    assert.deepEqual(pick((r) => r.spof), ['Customs compliance lead (1)', 'TMS', 'Telecom provider MPLS/4G']);
    // a resource can be both shared and a SPOF
    assert.deepEqual(pick((r) => r.spof && r.shared), ['Telecom provider MPLS/4G']);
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
  test('zero errors; the only warning is the deliberate recovery-order conflict', () => {
    for (const p of state.processes) {
      const v = validateProcess(p, state);
      assert.deepEqual(v.errors, [], `${p.name} errors`);
      // Dispatch (RTO 1h) depends on Warehouse Inventory Management (RTO 8h)
      assert.deepEqual(v.warnings.map((w) => w.code), p.name === 'Shipment Dispatch & Fleet Routing' ? ['UPSTREAM_SLOWER'] : [], `${p.name} warnings`);
    }
  });
  test('owner validation, process-to-process dependencies and its own financial scale', () => {
    assert.equal(state.processes.filter(ownerValidated).length, 4);
    assert.deepEqual(state.settings.descriptors.financial, ['<25K', '25K–100K', '100K–500K', '500K–2M', '>2M']);
    const gaps = upstreamGaps(state.processes, s);
    assert.deepEqual(gaps.map((g) => [g.process.name, g.upstream.name, g.rto, g.upstreamRto]), [['Shipment Dispatch & Fleet Routing', 'Warehouse Inventory Management', 1, 8]]);
  });
  test('demo realism: MBCO, rationale, override reason, not all reach 5', () => {
    for (const p of state.processes) assert.ok(p.mbco.trim() && p.rationale.trim(), p.name);
    assert.equal(state.processes[5].rationale, 'Rated at worst time: 2 days before the WPS/Mudad salary deadline; late payment triggers regulatory penalties and employee impact.');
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

describe('Second demo: Al-Wadi Retail Bank (fictional)', () => {
  const bank = buildDemoData('2026-12-02', { demo: 'bank' });
  const bs = bank.settings;
  const summary = dependencySummary(bank.processes, bs, bank.resources);
  const pick = (f) => summary.flatMap((t) => t.rows.filter(f).map((r) => r.name)).sort();

  test('six processes as specified, all complete and warning-free', () => {
    assert.equal(bank.organization.name, 'Al-Wadi Retail Bank (fictional)');
    assert.equal(bank.organization.sector, 'Banking');
    assert.deepEqual(bank.processes.map((p) => p.name), [
      'Core banking transactions',
      'Branch cash services',
      'Card payments (mada) authorisation',
      'SARIE / instant payments',
      'Customer contact centre',
      'Regulatory reporting to SAMA'
    ]);
    for (const p of bank.processes) {
      const v = validateProcess(p, bank);
      // mada authorisation (RTO 0.5h) depends on core banking (RTO 1h)
      assert.deepEqual([v.errors, v.warnings.map((w) => w.code)], [[], p.name === 'Card payments (mada) authorisation' ? ['UPSTREAM_SLOWER'] : []], p.name);
      assert.ok(p.mbco.trim() && p.rationale.trim(), p.name);
    }
    assert.deepEqual(validateImport(JSON.parse(JSON.stringify(bank))), { ok: true, errors: [], issues: [] });
  });
  test('tiers and ranking', () => {
    const r = rankProcesses(bank.processes, bs).ranked;
    assert.deepEqual(r.map((e) => [e.process.name, e.metrics.tier]), [
      ['Card payments (mada) authorisation', 1],
      ['Core banking transactions', 1],
      ['SARIE / instant payments', 1],
      ['Branch cash services', 2],
      ['Customer contact centre', 3],
      ['Regulatory reporting to SAMA', 3]
    ]);
  });
  test('dependencies include the required resources, with at least one SPOF and one capability gap', () => {
    const names = summary.flatMap((t) => t.rows.map((r) => r.name));
    for (const n of ['Core banking system', 'Card switch', 'Primary data centre', 'Telecom provider (dual MPLS)', 'Cash-in-transit supplier']) assert.ok(names.includes(n), n);
    assert.deepEqual(pick((r) => r.spof), ['Cash-in-transit supplier', 'Core banking system']);
    assert.deepEqual(pick((r) => r.gap), ['Core banking system', 'Primary data centre']);
    assert.deepEqual(pick((r) => r.possibleSpof), ['Payment operations team (5)']);
  });
});

describe('Demos are stored in English and Arabic', () => {
  for (const demo of ['logistics', 'bank']) {
    test(`${demo}: same numbers and flags in both languages; Arabic text`, () => {
      const en = buildDemoData('2026-12-02', { demo, lang: 'en' });
      const ar = buildDemoData('2026-12-02', { demo, lang: 'ar' });
      assert.match(ar.organization.name, /[؀-ۿ]/);
      assert.ok(ar.processes.every((p) => /[؀-ۿ]/.test(p.name) && /[؀-ۿ]/.test(p.rationale)));
      assert.deepEqual(ar.processes.map((p) => p.ratings), en.processes.map((p) => p.ratings));
      assert.deepEqual(ar.processes.map((p) => p.id), en.processes.map((p) => p.id));
      const flags = (st) =>
        dependencySummary(st.processes, st.settings, st.resources).map((t) => t.rows.map((r) => [r.count, r.spof, r.shared, r.possibleSpof, r.gap, r.alternative].join()).sort());
      assert.deepEqual(flags(ar), flags(en));
      assert.deepEqual(ar.processes.map((p) => validateProcess(p, ar).warnings.map((w) => w.code)), en.processes.map((p) => validateProcess(p, en).warnings.map((w) => w.code)));
      assert.notDeepEqual(ar.settings.descriptors.financial, en.settings.descriptors.financial, 'financial scale in each language');
    });
  }
});

describe('Language switch: an unedited demo follows the UI language', () => {
  test('unchangedDemo recognises each demo and language; an edit stops it', async () => {
    const { unchangedDemo } = await import('../js/demo.js');
    for (const demo of ['logistics', 'bank']) for (const lang of ['en', 'ar']) {
      assert.deepEqual(unchangedDemo(JSON.parse(JSON.stringify(buildDemoData('2026-12-02', { demo, lang })))), { demo, lang });
    }
    const edited = buildDemoData('2026-12-02');
    edited.processes[0].name = 'My dispatch';
    assert.equal(unchangedDemo(edited), null);
  });
});
