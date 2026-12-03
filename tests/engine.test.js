import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatHours,
  formatMtpd,
  computeMetrics,
  isComplete,
  peaks,
  tierFor,
  rankProcesses,
  fillForward,
  dependencySummary,
  contrastText,
  validateOrganization,
  approvalAfterChange,
  tierThresholds,
  tierThresholdsValid,
  tierParams,
  validateSettings
} from '../js/engine.js';
import { settings, proc, ratingsFrom } from './helpers.js';

describe('formatHours', () => {
  test('default bucket labels and decimals', () => {
    assert.equal(formatHours(1), '1h');
    assert.equal(formatHours(4), '4h');
    assert.equal(formatHours(24), '24h');
    assert.equal(formatHours(72), '72h');
    assert.equal(formatHours(168), '1w');
    assert.equal(formatHours(336), '2w');
    assert.equal(formatHours(720), '30d');
    assert.equal(formatHours(0.5), '0.5h');
  });
  test('other values', () => {
    assert.equal(formatHours(48), '48h');
    assert.equal(formatHours(744), '31d');
    assert.equal(formatHours(1344), '8w');
    assert.equal(formatHours(2.5), '2.5h');
  });
});

describe('MTPD', () => {
  test('first bucket with peak >= T', () => {
    const m = computeMetrics(proc('a', '1123455', '1111111'), settings());
    assert.equal(m.mtpdIndex, 4);
    assert.equal(m.mtpdHours, 168);
    assert.equal(m.beyondHorizon, false);
  });
  test('MTPD at bucket 0', () => {
    const m = computeMetrics(proc('a', '4555555', '1111111'), settings());
    assert.equal(m.mtpdIndex, 0);
    assert.equal(m.mtpdHours, 1);
  });
  test('beyond the horizon', () => {
    const s = settings();
    const m = computeMetrics(proc('a', '1233333', '1111111'), s);
    assert.equal(m.complete, true);
    assert.equal(m.mtpdHours, Infinity);
    assert.equal(m.mtpdIndex, null);
    assert.equal(m.beyondHorizon, true);
    assert.equal(formatMtpd(m, s.buckets), '> 30d');
  });
  test('threshold 3 and 5', () => {
    const p = proc('a', '1234555', '1111111');
    assert.equal(computeMetrics(p, settings({ threshold: 3 })).mtpdHours, 24);
    assert.equal(computeMetrics(p, settings({ threshold: 4 })).mtpdHours, 72);
    assert.equal(computeMetrics(p, settings({ threshold: 5 })).mtpdHours, 168);
  });
  test('peaks is the max over categories', () => {
    const r = ratingsFrom(['1111111', '2222222', '1111115', '1111111', '1111111', '1300000']);
    assert.deepEqual(peaks(r, settings().buckets), [2, 3, 2, 2, 2, 2, 5]);
  });
});

describe('Suggested and effective RTO', () => {
  test('b* > 0 -> previous bucket', () => {
    const m = computeMetrics(proc('a', '1123455', '1111111'), settings());
    assert.equal(m.suggestedRto, 72);
    assert.equal(m.effectiveRto, 72);
    assert.equal(m.rtoSource, 'S');
  });
  test('b* = 0 -> half of bucket[0]', () => {
    const m = computeMetrics(proc('a', '4555555', '1111111'), settings());
    assert.equal(m.suggestedRto, 0.5);
    assert.equal(formatHours(m.suggestedRto), '0.5h');
  });
  test('beyond horizon -> last bucket', () => {
    const m = computeMetrics(proc('a', '1111111', '1111111'), settings());
    assert.equal(m.suggestedRto, 720);
  });
  test('custom buckets', () => {
    const s = settings({ buckets: [2, 8, 48, 96, 240] });
    const p = proc('a', '12455', '11111');
    const m = computeMetrics(p, s);
    assert.equal(m.mtpdHours, 48);
    assert.equal(m.suggestedRto, 8);
    const m0 = computeMetrics(proc('b', '45555', '11111'), s);
    assert.equal(m0.suggestedRto, 1);
    const mb = computeMetrics(proc('c', '11111', '11111'), s);
    assert.equal(mb.suggestedRto, 240);
  });
  test('override used with source O, decimals accepted', () => {
    const m = computeMetrics(proc('a', '1123455', '1111111', { rtoOverride: 36.5 }), settings());
    assert.equal(m.effectiveRto, 36.5);
    assert.equal(m.rtoSource, 'O');
    assert.equal(m.suggestedRto, 72);
  });
  test('override of 0 is used', () => {
    const m = computeMetrics(proc('a', '1123455', '1111111', { rtoOverride: 0 }), settings());
    assert.equal(m.effectiveRto, 0);
    assert.equal(m.rtoSource, 'O');
  });
});

describe('Tiers', () => {
  test('boundaries', () => {
    assert.equal(tierFor(0.5).id, 1);
    assert.equal(tierFor(4).id, 1);
    assert.equal(tierFor(4.0001).id, 2);
    assert.equal(tierFor(24).id, 2);
    assert.equal(tierFor(168).id, 3);
    assert.equal(tierFor(169).id, 4);
    assert.equal(tierFor(336).id, 4);
    assert.equal(tierFor(Infinity).id, 4);
    assert.equal(tierFor(4).label, 'T1 Critical');
  });
});

describe('Completeness', () => {
  test('any 0 -> Incomplete; metrics do not throw', () => {
    const p = proc('a', '1234550', '1111111');
    assert.equal(isComplete(p, settings().buckets), false);
    const m = computeMetrics(p, settings());
    assert.equal(m.complete, false);
    assert.equal(m.mtpdHours, null);
    assert.equal(m.tier, null);
    assert.equal(formatMtpd(m, settings().buckets), 'Incomplete');
  });
  test('all filled -> Complete', () => {
    assert.equal(isComplete(proc('a', '1234555', '1111111'), settings().buckets), true);
  });
  test('wrong length or missing ratings -> Incomplete without throwing', () => {
    assert.equal(isComplete(proc('a', '123455', '111111'), settings().buckets), false);
    assert.equal(computeMetrics({ name: 'x' }, settings()).complete, false);
  });
});

describe('Ranking', () => {
  const s = settings();
  const order = (procs) => rankProcesses(procs, s).ranked.map((e) => e.process.name);

  test('level 1: MTPD shortest first', () => {
    // B has the higher cumulative score, so only MTPD can put A first
    const b = proc('B', '1234555', '1111111');
    b.ratings.operational = [3, 3, 3, 3, 3, 3, 3];
    assert.deepEqual(order([b, proc('A', '1145555', '1111111')]), ['A', 'B']);
  });
  test('level 2: peak at MTPD highest first', () => {
    // both MTPD 24h; X peaks 5 at 24h, Y peaks 4
    const y = proc('Y', '1145555', '1111111');
    y.ratings.operational = [3, 3, 3, 3, 3, 3, 3]; // higher cumulative, lower peak
    assert.deepEqual(order([y, proc('X', '1155555', '1111111')]), ['X', 'Y']);
  });
  test('level 3: count of categories >= T at MTPD', () => {
    const one = proc('One', '1145555', '1111111');
    const two = proc('Two', '1145555', '1111111');
    two.ratings.operational = [1, 1, 4, 4, 4, 4, 4];
    // give One the higher cumulative score so only the count decides
    one.ratings.reputational = [3, 3, 3, 3, 3, 3, 3];
    one.ratings.customer = [3, 3, 3, 3, 3, 3, 3];
    assert.deepEqual(order([one, two]), ['Two', 'One']);
  });
  test('level 4: cumulative score', () => {
    const lo = proc('Lo', '1145555', '1111111');
    const hi = proc('Hi', '1145555', '1111111');
    hi.ratings.operational = [1, 1, 3, 3, 3, 3, 3];
    assert.deepEqual(order([lo, hi]), ['Hi', 'Lo']);
  });
  test('level 5: name, case-insensitive', () => {
    assert.deepEqual(
      order([proc('charlie', '1145555', '1111111'), proc('Bravo', '1145555', '1111111'), proc('alpha', '1145555', '1111111')]),
      ['alpha', 'Bravo', 'charlie']
    );
  });
  test('beyond horizon ranks last and uses last bucket for tie-breakers', () => {
    const a = proc('A', '1111113', '1111111');
    const b = proc('B', '1111133', '1111111');
    b.ratings.operational = [1, 1, 1, 1, 1, 3, 3];
    const c = proc('C', '1111145', '1111111');
    assert.deepEqual(order([a, b, c]), ['C', 'B', 'A']);
    const ranked = rankProcesses([a, b], s).ranked;
    assert.equal(ranked[0].metrics.peakAtMtpd, 3);
    assert.equal(ranked[0].metrics.countAtMtpd, 0);
  });
  test('incomplete excluded; ranks sequential from 1 with no shared ranks', () => {
    const procs = [
      proc('P', '1145555', '1111111'),
      proc('Q', '1145555', '1111111'),
      proc('Inc', '1145550', '1111111'),
      proc('R', '4555555', '1111111')
    ];
    const r = rankProcesses(procs, s);
    assert.deepEqual(r.ranked.map((e) => e.rank), [1, 2, 3]);
    assert.deepEqual(r.ranked.map((e) => e.process.name), ['R', 'P', 'Q']);
    assert.deepEqual(r.incomplete.map((e) => e.process.name), ['Inc']);
  });
});

describe('fillForward', () => {
  test('copies into later empty cells only, never overwrites', () => {
    const r = { financial: [0, 2, 0, 0, 4, 0, 3], operational: [0, 0, 0, 0, 0, 0, 0], customer: [5, 0, 1, 0, 0, 0, 0] };
    const out = fillForward(r);
    assert.deepEqual(out.financial, [0, 2, 2, 2, 4, 4, 3]);
    assert.deepEqual(out.operational, [0, 0, 0, 0, 0, 0, 0]);
    assert.deepEqual(out.customer, [5, 5, 1, 1, 1, 1, 1]);
    assert.deepEqual(r.financial, [0, 2, 0, 0, 4, 0, 3], 'input not mutated');
  });
});

describe('dependencySummary', () => {
  const s = settings();
  const mk = (name, row, deps, extra = {}) =>
    proc(name, row, '1111111', {
      dependencies: { people: [], itSystems: deps, suppliers: [], facilities: [], vitalRecords: [] },
      ...extra
    });

  test('case-insensitive trimmed matching, highest tier, min RTO, SPOF', () => {
    const procs = [
      mk('T1 proc', '1455555', ['TMS', ' tms ']), // MTPD 4h, RTO 1h
      mk('T2 proc', '1145555', [' tms']), // MTPD 24h, RTO 4h
      mk('T3 proc', '1114555', ['Tms', 'ERP']), // MTPD 72h
      mk('Inc proc', '1455550', ['TMS', 'ERP', 'Lonely'])
    ];
    const it = dependencySummary(procs, s).find((t) => t.key === 'itSystems');
    const tms = it.rows.find((r) => r.key === 'tms');
    assert.equal(tms.name, 'TMS');
    assert.equal(tms.count, 4);
    assert.equal(tms.highestTier, 1);
    assert.equal(tms.minRto, 1);
    assert.equal(tms.shared, true);
    assert.equal(tms.spof, false, 'alternative unknown -> possible SPOF only');
    assert.equal(tms.possibleSpof, true);
    const erp = it.rows.find((r) => r.key === 'erp');
    assert.equal(erp.count, 2);
    assert.equal(erp.highestTier, 3);
    assert.equal(erp.spof, false);
    const lonely = it.rows.find((r) => r.key === 'lonely');
    assert.equal(lonely.highestTier, null);
    assert.equal(lonely.minRto, null);
    assert.equal(lonely.spof, false);
    assert.deepEqual(it.rows.map((r) => r.key), ['tms', 'erp', 'lonely']);
  });
  test('alternative and capability: SPOF only with no alternative; gap when capability exceeds need', () => {
    const procs = [mk('A', '1455555', ['X']), mk('B', '1145555', ['x'])];
    const get = (res) => dependencySummary(procs, s, res).find((t) => t.key === 'itSystems').rows[0];
    let r = get({ itSystems: { x: { alternative: 'no', capabilityHours: 1 } } });
    assert.deepEqual([r.shared, r.spof, r.possibleSpof, r.gap], [true, true, false, false]);
    r = get({ itSystems: { x: { alternative: 'yes', capabilityHours: 2 } } });
    assert.deepEqual([r.shared, r.spof, r.possibleSpof, r.gap, r.gapHours], [true, false, false, true, 1]);
    r = get({});
    assert.deepEqual([r.alternative, r.spof, r.possibleSpof, r.capabilityHours], ['unknown', false, true, null]);
  });
  test('override changes required recovery time', () => {
    const procs = [mk('A', '1145555', ['X'], { rtoOverride: 2.5 }), mk('B', '1114555', ['X'])];
    const row = dependencySummary(procs, s).find((t) => t.key === 'itSystems').rows[0];
    assert.equal(row.minRto, 2.5);
    assert.equal(row.spof, false);
  });
});

test('contrastText picks readable text', () => {
  assert.equal(contrastText('#7F0000'), '#FFFFFF');
  assert.equal(contrastText('#FFF176'), '#000000');
  assert.equal(contrastText('#A5D6A7'), '#000000');
  assert.equal(contrastText('#E5E7EB'), '#000000');
});

describe('Approval record (Round 3 / C5)', () => {
  const org = (ap, extra = {}) => ({ name: 'Org', assessor: 'A', assessmentDate: '2026-12-01', ...extra, approval: { version: '1.0', status: 'approved', approvedBy: 'B', approverRole: 'COO', approvalDate: '2026-12-02', nextReviewDate: '2027-12-02', ...ap } });
  test('"Approved" requires approver name, role and approval date', () => {
    assert.deepEqual(validateOrganization(org({})).errors, []);
    const v = validateOrganization(org({ approvedBy: ' ', approverRole: '', approvalDate: '' }));
    assert.deepEqual(v.errors.map((e) => e.field), ['approval.approvedBy', 'approval.approverRole', 'approval.approvalDate']);
    assert.deepEqual(validateOrganization(org({ status: 'draft', approvedBy: '', approverRole: '', approvalDate: '' })).errors, []);
  });
  test('contradictory dates are warnings', () => {
    const codes = (o) => validateOrganization(o).warnings.map((w) => w.code);
    assert.deepEqual(codes(org({ approvalDate: '2026-11-30' })), ['APPROVAL_BEFORE_ASSESSMENT']);
    assert.deepEqual(codes(org({ nextReviewDate: '2026-12-01' })), ['REVIEW_BEFORE_APPROVAL']);
    assert.deepEqual(codes(org({})), []);
  });
  test('a data change after approval makes it "Draft (changed since approval vX)"', () => {
    const prev = { organization: org({ version: '2.1' }), settings: { threshold: 4 }, processes: [{ id: 'a', name: 'P' }], resources: {} };
    // approval-only edits keep it approved
    const apEdit = { ...prev, organization: { ...prev.organization, approval: { ...prev.organization.approval, nextReviewDate: '2027-06-01' } } };
    assert.equal(approvalAfterChange(prev, apEdit), apEdit);
    // data edits turn it into a draft
    const dataEdit = { ...prev, processes: [{ id: 'a', name: 'P2' }] };
    const out = approvalAfterChange(prev, dataEdit);
    assert.equal(out.organization.approval.status, 'draft');
    assert.equal(out.organization.approval.changedSince, '2.1');
    assert.deepEqual(out.processes, dataEdit.processes);
    // a draft stays a draft
    assert.equal(approvalAfterChange(out, { ...out, processes: [] }).organization.approval.status, 'draft');
  });
});

describe('Editable tier thresholds (Round 3 / C6)', () => {
  test('defaults 4h / 24h / 168h; custom limits change the tier', () => {
    assert.deepEqual(tierThresholds({}), [4, 24, 168]);
    assert.equal(tierFor(8, [8, 48, 336]).id, 1);
    assert.equal(tierFor(48, [8, 48, 336]).id, 2);
    assert.equal(tierFor(72, [8, 48, 336]).id, 3);
    assert.equal(tierFor(337, [8, 48, 336]).id, 4);
    const s = settings();
    const p = proc('P', '1145555', '1111111');
    assert.equal(computeMetrics(p, s).tier, 2); // MTPD 24h
    assert.equal(computeMetrics(p, { ...s, tierThresholds: [24, 72, 168] }).tier, 1);
  });
  test('validated ascending; invalid limits fall back to the defaults', () => {
    assert.equal(tierThresholdsValid([4, 24, 168]), true);
    for (const bad of [[24, 4, 168], [4, 4, 168], [0, 24, 168], [4, 24], [4, 24, NaN], '4,24,168']) assert.equal(tierThresholdsValid(bad), false, String(bad));
    assert.deepEqual(validateSettings({ ...settings(), tierThresholds: [24, 4, 168] }).errors.map((e) => e.code), ['TIERS_INVALID']);
    assert.deepEqual(tierThresholds({ tierThresholds: [24, 4, 168] }), [4, 24, 168]);
    assert.deepEqual(tierParams({ tierThresholds: [8, 48, 336] }), { t1Hours: 8, t2Hours: 48, t3Hours: 336 });
  });
});
