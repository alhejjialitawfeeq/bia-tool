import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoData } from '../js/demo.js';
import { keyFindings, findingText, tierExplanation } from '../js/findings.js';
import { translator } from '../js/i18n/index.js';

const en = translator('en');
const ar = translator('ar');

test('demo key findings (English) are generated from the data', () => {
  const state = buildDemoData('2026-12-02');
  const lines = keyFindings(state).map((f) => findingText(f, en));
  assert.equal(lines[0], 'Recover Shipment Dispatch & Fleet Routing first: it becomes intolerable by 4h (target recovery 1h).');
  assert.equal(lines[1], '2 shared critical dependencies: Telecom provider MPLS/4G (4 processes) and Second Industrial City Warehouse (2 processes).');
  assert.ok(lines.includes('1 Critical, 2 High and 3 Medium priority activities.'), lines.join(' | '));
  assert.ok(lines.includes('1 activity has warnings to review.'), lines.join(' | '));
  assert.ok(lines.includes('Recovery order conflict: Warehouse Inventory Management (RTO 8h) recovers after Shipment Dispatch & Fleet Routing needs it (RTO 1h).'), lines.join(' | '));
  assert.ok(lines.includes('4 of 6 processes validated by owners.'), lines.join(' | '));
  assert.ok(lines.includes('Single points of failure: Telecom provider MPLS/4G, Customs compliance lead (1) and TMS have no alternative or workaround.'), lines.join(' | '));
  assert.ok(lines.includes('Recovery capability gap: Telecom provider MPLS/4G can be restored in 4h but is needed within 1h.'));
  assert.equal(keyFindings(state, '2026-12-02').filter((f) => f.type === 'review').length, 0);
  assert.equal(findingText(keyFindings(state, '2028-01-01').find((f) => f.type === 'review'), en), 'The next review date (2027-12-02) has passed: review and re-approve this BIA.');
});

test('findings update with the data (warnings, incomplete)', () => {
  const state = buildDemoData('2026-12-02');
  state.processes[5].rpoHours = null; // RPO missing -> warning
  state.processes[4].ratings.financial[0] = 0; // incomplete
  const lines = keyFindings(state).map((f) => findingText(f, en));
  assert.ok(lines.includes('1 activity still needs ratings before it can be ranked.'), lines.join(' | '));
  assert.ok(lines.includes('2 activities have warnings to review.'), lines.join(' | '));
  state.processes[3].rpoHours = null;
  assert.ok(keyFindings(state).map((f) => findingText(f, en)).includes('3 activities have warnings to review.'));
  assert.ok(lines.includes('1 Critical, 2 High and 2 Medium priority activities.'), lines.join(' | '));
});

test('findings are translated (Arabic)', () => {
  const state = buildDemoData('2026-12-02');
  const lines = keyFindings(state).map((f) => findingText(f, ar));
  assert.ok(lines[0].startsWith('ابدأ باستعادة Shipment Dispatch & Fleet Routing'));
  assert.ok(lines.some((l) => l.includes('حرجة 1، مرتفعة 2 ومتوسطة 3')), lines.join(' | '));
});

test('no processes -> no findings', () => {
  const state = buildDemoData('2026-12-02');
  state.processes = [];
  assert.deepEqual(keyFindings(state), []);
});

test('"Why this tier?" explanation', () => {
  const state = buildDemoData('2026-12-02');
  assert.equal(
    tierExplanation(state.processes[0], state.settings, en),
    'Priority T1: Operational impact becomes Major at 4h, so recover within 1h.'
  );
  assert.equal(tierExplanation(state.processes[0], state.settings, translator('ar')), 'الأولوية T1: يصبح الأثر التشغيلي كبيراً عند 4 س، لذا استعِد خلال 1 س.');
  const p = JSON.parse(JSON.stringify(state.processes[0]));
  for (const k of Object.keys(p.ratings)) p.ratings[k] = [1, 1, 1, 1, 1, 1, 1];
  assert.match(tierExplanation(p, state.settings, en), /^Priority T4: no impact becomes unacceptable \(level 4\) within 30d/);
  p.ratings.customer = [4, 5, 5, 5, 5, 5, 5];
  assert.match(tierExplanation(p, state.settings, en), /recover within 0\.5h\.$/);
});

test('Arabic counts use dual/plural forms and dates are isolated LTR', () => {
  assert.equal(ar.count('cnt.proc', 1), 'عملية واحدة');
  assert.equal(ar.count('cnt.proc', 2), 'عمليتان');
  assert.equal(ar.count('cnt.proc', 3), '3 عمليات');
  assert.equal(ar.count('cnt.proc', 11), '11 عملية');
  const state = buildDemoData('2026-12-02');
  const shared = findingText(keyFindings(state).find((f) => f.type === 'shared'), ar);
  assert.ok(shared.includes('(4 عمليات)') && shared.includes('(عمليتان)'), shared);
  const review = findingText(keyFindings(state, '2028-01-01').find((f) => f.type === 'review'), ar);
  assert.ok(review.includes('⁦2027-12-02⁩'), review);
});
