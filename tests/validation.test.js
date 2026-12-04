import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { validateProcess, validateSettings, validateOrganization, duplicateName, copyName, MESSAGES } from '../js/engine.js';
import { settings, proc } from './helpers.js';

const codes = (list) => list.map((i) => i.code).sort();
const stateWith = (processes, s = settings()) => ({ settings: s, processes });

describe('Process errors', () => {
  test('required fields', () => {
    const p = proc('', '1145555', '1111111', { department: ' ', owner: '' });
    const v = validateProcess(p, stateWith([]));
    assert.deepEqual(v.errors.map((e) => e.field).sort(), ['department', 'name', 'owner']);
    assert.ok(v.errors.every((e) => e.code === 'REQUIRED'));
  });

  test('duplicate name is case-insensitive and trimmed; own record ignored', () => {
    const a = proc('Customs Clearance', '1145555', '1111111', { id: 'a' });
    const b = proc('  customs CLEARANCE ', '1145555', '1111111', { id: 'b' });
    assert.ok(codes(validateProcess(b, stateWith([a, b])).errors).includes('DUPLICATE_NAME'));
    assert.deepEqual(validateProcess(a, stateWith([a])).errors, []);
  });

  test('RTO override >= MTPD is an error; below is fine; decimals ok', () => {
    const base = { rpoHours: 0 };
    const eq = proc('a', '1145555', '1111111', { ...base, rtoOverride: 24 });
    assert.deepEqual(codes(validateProcess(eq, stateWith([eq])).errors), ['RTO_GE_MTPD']);
    const gt = proc('a', '1145555', '1111111', { ...base, rtoOverride: 30 });
    assert.deepEqual(codes(validateProcess(gt, stateWith([gt])).errors), ['RTO_GE_MTPD']);
    const ok = proc('a', '1145555', '1111111', { ...base, rtoOverride: 23.75 });
    assert.deepEqual(validateProcess(ok, stateWith([ok])).errors, []);
    const zero = proc('a', '1145555', '1111111', { ...base, rtoOverride: 0 });
    assert.deepEqual(validateProcess(zero, stateWith([zero])).errors, []);
  });

  test('override never breaks the rule when MTPD is beyond the horizon', () => {
    const p = proc('a', '1111111', '1111111', { rtoOverride: 5000, rpoHours: 0 });
    assert.deepEqual(validateProcess(p, stateWith([p])).errors, []);
  });

  test('RTO >= MTPD only checked for Complete processes', () => {
    const p = proc('a', '1145550', '1111111', { rtoOverride: 9999 });
    assert.deepEqual(validateProcess(p, stateWith([p])).errors, []);
  });

  test('changing T can create an RTO >= MTPD error on a stored process', () => {
    const p = proc('a', '1345555', '1111111', { rtoOverride: 10 }); // T=4 -> MTPD 24h
    assert.deepEqual(validateProcess(p, stateWith([p])).errors, []);
    const t3 = settings({ threshold: 3 }); // MTPD 4h
    assert.deepEqual(codes(validateProcess(p, stateWith([p], t3)).errors), ['RTO_GE_MTPD']);
  });

  test('RTO or RPO negative or NaN', () => {
    for (const bad of [-1, NaN]) {
      const p = proc('a', '1145555', '1111111', { rtoOverride: bad, rpoHours: bad });
      assert.deepEqual(codes(validateProcess(p, stateWith([p])).errors), ['RPO_INVALID', 'RTO_INVALID']);
    }
  });
});

describe('Process warnings', () => {
  test('rating decrease between adjacent rated cells only', () => {
    const p = proc('a', '1245355', '1111111');
    const v = validateProcess(p, stateWith([p]));
    const dec = v.warnings.filter((w) => w.code === 'RATING_DECREASE');
    assert.equal(dec.length, 1);
    assert.equal(dec[0].field, 'ratings.financial.4');
    assert.ok(dec[0].message.includes(MESSAGES.ratingDecrease));
    const gap = proc('b', '1250300', '1111111'); // 5,0,3: not adjacent rated pair
    assert.equal(validateProcess(gap, stateWith([gap])).warnings.filter((w) => w.code === 'RATING_DECREASE').length, 0);
  });

  test('RPO missing', () => {
    const p = proc('a', '1145555', '1111111', { rpoHours: null });
    assert.ok(codes(validateProcess(p, stateWith([p])).warnings).includes('RPO_MISSING'));
    // "Not sure" (Quick add) is an info note instead
    const unsure = { ...p, rpoUnsure: true };
    assert.ok(!codes(validateProcess(unsure, stateWith([unsure])).warnings).includes('RPO_MISSING'));
    assert.ok(codes(validateProcess(unsure, stateWith([unsure])).infos).includes('RPO_UNSURE'));
  });

  test('RPO greater than effective RTO', () => {
    const p = proc('a', '1145555', '1111111', { rpoHours: 5 }); // RTO 4h
    const w = validateProcess(p, stateWith([p])).warnings.find((x) => x.code === 'RPO_GT_RTO');
    assert.equal(w.message, MESSAGES.rpoGtRto);
    const ok = proc('a', '1145555', '1111111', { rpoHours: 4 });
    assert.ok(!codes(validateProcess(ok, stateWith([ok])).warnings).includes('RPO_GT_RTO'));
  });

  test('Tier 1 with RPO > 4h', () => {
    // MTPD 4h -> T1; override 4.5 is invalid, so use suggested RTO 1h
    const p = proc('a', '1455555', '1111111', { rpoHours: 4.5 });
    const c = codes(validateProcess(p, stateWith([p])).warnings);
    assert.ok(c.includes('RPO_TIER1'));
    const ok = proc('a', '1455555', '1111111', { rpoHours: 4, rtoOverride: 3.5 });
    assert.ok(!codes(validateProcess(ok, stateWith([ok])).warnings).includes('RPO_TIER1'));
  });

  test('MBCO empty on Tier 1/2 only', () => {
    const t2 = proc('a', '1145555', '1111111', { mbco: '  ' });
    assert.ok(codes(validateProcess(t2, stateWith([t2])).infos).includes('MBCO_MISSING'));
    assert.ok(!codes(validateProcess(t2, stateWith([t2])).warnings).includes('MBCO_MISSING'), 'an empty MBCO is an info note, not a warning');
    const t3 = proc('a', '1114555', '1111111', { mbco: '' });
    assert.ok(!codes(validateProcess(t3, stateWith([t3])).infos).includes('MBCO_MISSING'));
  });

  test('beyond horizon', () => {
    const p = proc('a', '1111111', '1111111');
    assert.ok(codes(validateProcess(p, stateWith([p])).warnings).includes('BEYOND_HORIZON'));
  });

  test('no dependencies', () => {
    const p = proc('a', '1145555', '1111111', {
      dependencies: { people: [], itSystems: [], suppliers: [], facilities: [], vitalRecords: [] }
    });
    assert.ok(codes(validateProcess(p, stateWith([p])).warnings).includes('NO_DEPENDENCIES'));
  });

  test('clean process has no warnings', () => {
    const p = proc('a', '1145555', '1111111');
    assert.deepEqual(validateProcess(p, stateWith([p])), { errors: [], warnings: [], infos: [] });
  });
});

describe('Names', () => {
  test('duplicateName', () => {
    assert.equal(duplicateName(' tms ', ['TMS']), true);
    assert.equal(duplicateName('TMS 2', ['TMS']), false);
    assert.equal(duplicateName('', ['']), false);
  });
  test('copy naming', () => {
    assert.equal(copyName('Payroll', ['Payroll']), 'Payroll (copy)');
    assert.equal(copyName('Payroll', ['Payroll', 'payroll (COPY)']), 'Payroll (copy 2)');
    assert.equal(copyName('Payroll', ['Payroll', 'Payroll (copy)', 'Payroll (copy 2)']), 'Payroll (copy 3)');
  });
});

describe('Settings and organisation validation', () => {
  const c = (s) => codes(validateSettings(s).errors);
  test('defaults valid', () => assert.deepEqual(c(settings()), []));
  test('bucket count 5 to 8', () => {
    assert.deepEqual(c(settings({ buckets: [1, 2, 3, 4] })), ['BUCKETS_COUNT']);
    assert.deepEqual(c(settings({ buckets: [1, 2, 3, 4, 5] })), []);
    assert.deepEqual(c(settings({ buckets: [1, 2, 3, 4, 5, 6, 7, 8] })), []);
    assert.deepEqual(c(settings({ buckets: [1, 2, 3, 4, 5, 6, 7, 8, 9] })), ['BUCKETS_COUNT']);
  });
  test('strictly ascending and positive', () => {
    assert.deepEqual(c(settings({ buckets: [1, 4, 4, 72, 168] })), ['BUCKETS_ORDER']);
    assert.deepEqual(c(settings({ buckets: [1, 24, 4, 72, 168] })), ['BUCKETS_ORDER']);
    assert.deepEqual(c(settings({ buckets: [0, 4, 24, 72, 168] })), ['BUCKETS_POSITIVE']);
    assert.deepEqual(c(settings({ buckets: [-1, 4, 24, 72, 168] })), ['BUCKETS_POSITIVE']);
    assert.deepEqual(c(settings({ buckets: [0.5, 4, 24, 72, 168] })), []);
  });
  test('threshold', () => {
    assert.deepEqual(c(settings({ threshold: 2 })), ['THRESHOLD_INVALID']);
  });
  test('organisation name and assessor required', () => {
    assert.deepEqual(validateOrganization({ name: ' ', assessor: '' }).errors.map((e) => e.field), ['name', 'assessor']);
    assert.deepEqual(validateOrganization({ name: 'X', assessor: 'Y' }).errors, []);
  });
});

describe('Empty descriptors', () => {
  test('warn (not block) and never leave a dangling comma', async () => {
    const { describeRating } = await import('../js/engine.js');
    const s = settings();
    s.descriptors.financial[2] = '   ';
    const v = validateSettings(s);
    assert.deepEqual(v.errors, []);
    assert.deepEqual(v.warnings.map((w) => [w.code, w.field]), [['DESCRIPTOR_EMPTY', 'descriptors.financial.2']]);
    assert.equal(describeRating('financial', 3, s.descriptors), '3 Moderate');
    assert.equal(describeRating('financial', 4, s.descriptors), '4 Major, 1M–5M');
  });
});

describe('Round 2 validation', () => {
  test('RTO override needs a reason (warning)', () => {
    const p = proc('a', '1145555', '1111111', { rtoOverride: 3 });
    assert.ok(codes(validateProcess(p, stateWith([p])).warnings).includes('RTO_REASON_MISSING'));
    p.rtoReason = 'Vendor SLA';
    assert.ok(!codes(validateProcess(p, stateWith([p])).warnings).includes('RTO_REASON_MISSING'));
  });
  test('review date overdue warning', () => {
    const org = { name: 'X', assessor: 'Y', approval: { nextReviewDate: '2026-01-31' } };
    assert.deepEqual(codes(validateOrganization(org, '2026-12-02').warnings), ['REVIEW_OVERDUE']);
    assert.deepEqual(validateOrganization(org, '2026-01-31').warnings, []);
  });
  test('addMonths', async () => {
    const { addMonths } = await import('../js/engine.js');
    assert.equal(addMonths('2026-12-02', 12), '2027-12-02');
    assert.equal(addMonths('2024-02-29', 12), '2025-02-28');
    assert.equal(addMonths('bad', 12), '');
  });
});
