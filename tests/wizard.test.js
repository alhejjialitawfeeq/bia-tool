import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CATEGORY_KEYS, DEFAULT_BUCKETS, DEPENDENCY_KEYS } from '../js/constants.js';
import { computeMetrics, isComplete, validateProcess } from '../js/engine.js';
import en from '../js/i18n/en.js';
import ar from '../js/i18n/ar.js';
import {
  TEMPLATES,
  RPO_CHOICES,
  templateOverall,
  templateDependencies,
  switchTemplate,
  minAllowed,
  answerOverall,
  enforceNonDecreasing,
  overallComplete,
  buildRatings,
  templateProfile,
  durationParts,
  pluralForm
} from '../js/wizard.js';
import { settings } from './helpers.js';

const nonDecreasing = (row) => row.every((v, i) => i === 0 || v >= row[i - 1]);

test('selected areas get the overall rating, unselected categories are 1', () => {
  const overall = [1, 2, 3, 4, 5, 5, 5];
  const r = buildRatings(overall, ['customer', 'financial']);
  assert.deepEqual(Object.keys(r), CATEGORY_KEYS);
  assert.deepEqual(r.customer, [1, 2, 3, 4, 5, 5, 5]);
  assert.deepEqual(r.financial, [1, 2, 3, 4, 5, 5, 5]);
  for (const k of ['operational', 'reputational', 'legal', 'healthSafety']) assert.deepEqual(r[k], [1, 1, 1, 1, 1, 1, 1]);
});

test('every area selected copies the overall row; none selected rates every row 1', () => {
  const overall = [3, 3, 4, 5, 5, 5, 5];
  const all = buildRatings(overall, CATEGORY_KEYS);
  for (const k of CATEGORY_KEYS) assert.deepEqual(all[k], overall);
  const none = buildRatings(overall, []);
  for (const k of CATEGORY_KEYS) assert.deepEqual(none[k], [1, 1, 1, 1, 1, 1, 1]);
});

test('a template profile gives unselected categories max(1, overall + offset); selected ones keep the overall', () => {
  const overall = [1, 2, 3, 4, 5, 5, 5];
  const r = buildRatings(overall, ['financial', 'legal'], templateProfile('payroll'));
  assert.deepEqual(templateProfile('payroll'), { reputational: -1, operational: -2 });
  assert.deepEqual(r.financial, overall);
  assert.deepEqual(r.reputational, [1, 1, 2, 3, 4, 4, 4]);
  assert.deepEqual(r.operational, [1, 1, 1, 2, 3, 3, 3]);
  assert.deepEqual(r.customer, [1, 1, 1, 1, 1, 1, 1]);
  // a profiled category the user selects gets the overall rating
  assert.deepEqual(buildRatings(overall, ['reputational'], templateProfile('payroll')).reputational, overall);
  assert.deepEqual(templateProfile(''), {});
  assert.deepEqual(templateProfile('nope'), {});
  for (const tpl of TEMPLATES) for (const [k, off] of Object.entries(tpl.profile || {})) {
    assert.ok(CATEGORY_KEYS.includes(k) && !tpl.areas.includes(k) && off < 0, `${tpl.id} ${k}`);
  }
});

test('the built matrix is complete and the unchanged engine scores it', () => {
  const s = settings();
  const ratings = buildRatings([2, 3, 4, 5, 5, 5, 5], ['operational']);
  const p = { ratings, rtoOverride: null };
  assert.ok(isComplete(p, s.buckets));
  const m = computeMetrics(p, s);
  assert.equal(m.mtpdHours, 24); // first bucket where the peak reaches T = 4
  assert.equal(m.suggestedRto, 4);
  assert.equal(m.tier, 2);
  assert.equal(m.countAtMtpd, 1); // only the selected area reaches T at the MTPD
});

test('answers never decrease: an answer is at least the highest earlier one', () => {
  let o = [0, 0, 0, 0, 0];
  o = answerOverall(o, 0, 3);
  assert.deepEqual(o, [3, 0, 0, 0, 0]);
  assert.equal(minAllowed(o, 1), 3);
  o = answerOverall(o, 1, 2); // lower than the previous answer: clamped up
  assert.deepEqual(o, [3, 3, 0, 0, 0]);
  o = answerOverall(o, 3, 2); // gap at index 2: still clamped by the earlier answers
  assert.deepEqual(o, [3, 3, 0, 3, 0]);
});

test('raising an earlier answer raises later answers below it, unanswered ones stay empty', () => {
  let o = [1, 2, 0, 3, 4];
  o = answerOverall(o, 0, 4);
  assert.deepEqual(o, [4, 4, 0, 4, 4]);
  o = answerOverall(o, 0, 1); // lowering an earlier answer leaves later ones alone
  assert.deepEqual(o, [1, 4, 0, 4, 4]);
  assert.ok(!overallComplete(o));
  o = answerOverall(o, 2, 1);
  assert.deepEqual(o, [1, 4, 4, 4, 4]);
  assert.ok(overallComplete(o));
  assert.ok(nonDecreasing(o));
});

test('enforceNonDecreasing keeps zeros (unanswered) and raises dips', () => {
  assert.deepEqual(enforceNonDecreasing([2, 1, 0, 3, 2]), [2, 2, 0, 3, 3]);
});

test('every template gives complete, non-decreasing ratings for default and custom buckets', () => {
  const bucketSets = [DEFAULT_BUCKETS, [2, 8, 48, 96, 240], [0.5, 1, 2, 4, 8, 12, 24, 1000]];
  for (const tpl of TEMPLATES) {
    for (const buckets of bucketSets) {
      const o = templateOverall(tpl.id, buckets);
      assert.equal(o.length, buckets.length);
      assert.ok(overallComplete(o), `${tpl.id} ${buckets}`);
      assert.ok(nonDecreasing(o), `${tpl.id} ${buckets}`);
      const r = buildRatings(o, tpl.areas, templateProfile(tpl.id));
      for (const k of CATEGORY_KEYS) assert.ok(nonDecreasing(r[k]));
      const m = computeMetrics({ ratings: r, rtoOverride: null }, settings({ buckets }));
      assert.ok(m.complete);
    }
    assert.ok(tpl.areas.length > 0 && tpl.areas.every((a) => CATEGORY_KEYS.includes(a)));
  }
});

test('template values on the default buckets', () => {
  assert.deepEqual(templateOverall('salesPayments', DEFAULT_BUCKETS), [2, 4, 5, 5, 5, 5, 5]);
  assert.deepEqual(templateOverall('payroll', DEFAULT_BUCKETS), [1, 1, 2, 3, 4, 5, 5]);
  assert.deepEqual(templateOverall('finance', DEFAULT_BUCKETS), [1, 1, 2, 3, 4, 4, 5]);
  assert.equal(computeMetrics({ ratings: buildRatings(templateOverall('salesPayments', DEFAULT_BUCKETS), ['financial']), rtoOverride: null }, settings()).tier, 1);
  assert.deepEqual(templateOverall('nope', DEFAULT_BUCKETS), [0, 0, 0, 0, 0, 0, 0]);
});

test('the six requested templates exist, with translated names and dependencies', () => {
  assert.deepEqual(TEMPLATES.map((x) => x.id), ['customerService', 'payroll', 'itWebsite', 'salesPayments', 'warehouse', 'finance', 'healthcare']);
  for (const tpl of TEMPLATES) {
    assert.ok(en[`tpl.${tpl.id}`] && ar[`tpl.${tpl.id}`]);
    const deps = templateDependencies(tpl.id);
    assert.deepEqual(Object.keys(deps), DEPENDENCY_KEYS);
    for (const list of Object.values(deps)) for (const k of list) assert.ok(en[`tpl.dep.${k}`] && ar[`tpl.dep.${k}`], k);
  }
});

test('a wizard process passes validation (no errors) with RPO choices', () => {
  const s = settings();
  for (const rpo of RPO_CHOICES) {
    const p = {
      id: 'w1', name: 'Payroll run', department: 'HR', owner: 'HR Manager', description: '', notes: '', rationale: '', mbco: '',
      ratings: buildRatings(templateOverall('payroll', s.buckets), ['financial', 'legal']),
      rtoOverride: null, rtoReason: '', rpoHours: rpo,
      dependencies: Object.fromEntries(DEPENDENCY_KEYS.map((k) => [k, k === 'people' ? ['Payroll team'] : []]))
    };
    assert.deepEqual(validateProcess(p, { settings: s, processes: [p] }).errors, []);
  }
});

test('duration words: units and plural forms', () => {
  assert.deepEqual(durationParts(1), { unit: 'h', n: 1 });
  assert.deepEqual(durationParts(72), { unit: 'h', n: 72 });
  assert.deepEqual(durationParts(168), { unit: 'w', n: 1 });
  assert.deepEqual(durationParts(336), { unit: 'w', n: 2 });
  assert.deepEqual(durationParts(720), { unit: 'd', n: 30 });
  assert.deepEqual([1, 2, 3, 10, 11, 24, 0.5].map(pluralForm), ['one', 'two', 'few', 'few', 'many', 'many', 'many']);
});

test('the Methodology page documents the same mapping the wizard uses', () => {
  assert.match(en['about.quickRule'], /other categories are rated 1/);
  assert.match(en['about.quickRule'], /max\(1, overall \+ offset\)/);
  assert.match(ar['about.quickRule'], /«الإجمالي \+ الإزاحة» \(ولا تقل عن 1\)/);
  // unselected -> 1 without a template, for every overall value 1..5, as documented
  const r = buildRatings([1, 2, 3, 4, 5], ['financial']);
  assert.deepEqual(r.operational, [1, 1, 1, 1, 1]);
});

test('switchTemplate: canonical dependency keys, extras kept, earlier on/off kept, answers replaced or kept', () => {
  const buckets = [1, 4, 24, 72, 168, 336, 720];
  let w = { template: '', overall: [0, 0, 0, 0, 0, 0, 0], areas: [], deps: [] };
  w = switchTemplate(w, 'payroll', buckets);
  assert.deepEqual(w.areas, ['financial', 'legal']);
  assert.ok(w.deps.every((d) => d.key && !d.label), 'template dependencies are stored as keys, not translated text');
  assert.deepEqual(w.deps.find((d) => d.type === 'suppliers'), { type: 'suppliers', key: 'bank', on: true });
  // the user unticks Bank, adds their own, and edits the answers
  w.deps.find((d) => d.key === 'bank').on = false;
  w.deps.push({ type: 'people', label: 'Ahmed', on: true, extra: true });
  w.overall = [3, 3, 3, 4, 5, 5, 5];
  w.areas = ['financial'];
  // finance also lists the bank: the earlier "off" survives; the extra is kept
  const kept = switchTemplate(w, 'finance', buckets, { keepAnswers: true });
  assert.equal(kept.deps.find((d) => d.key === 'bank').on, false);
  assert.ok(kept.deps.some((d) => d.label === 'Ahmed'));
  assert.ok(!kept.deps.some((d) => d.key === 'payrollTeam'), 'previous template dependencies are removed');
  assert.deepEqual(kept.overall, [3, 3, 3, 4, 5, 5, 5]);
  assert.deepEqual(kept.areas, ['financial']);
  const replaced = switchTemplate(w, 'finance', buckets);
  assert.deepEqual(replaced.overall, templateOverall('finance', buckets));
  assert.deepEqual(replaced.areas, ['financial', 'legal']);
  // "No template": template dependencies go, answers and extras stay
  const none = switchTemplate(w, '', buckets);
  assert.equal(none.template, '');
  assert.deepEqual(none.deps, [{ type: 'people', label: 'Ahmed', on: true, extra: true }]);
  assert.deepEqual(none.overall, w.overall);
  assert.equal(w.deps.length, 5, 'input is not mutated');
});
