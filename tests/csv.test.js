import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCsv, csvField, BOM } from '../js/csv.js';
import { buildDemoData } from '../js/demo.js';
import { translator } from '../js/i18n/index.js';

test('csvField quotes, escapes and defuses formulas', () => {
  assert.equal(csvField('a"b'), '"a""b"');
  assert.equal(csvField('=SUM(A1)'), `"'=SUM(A1)"`);
  assert.equal(csvField('-1'), `"'-1"`);
  assert.equal(csvField(4.5), '"4.5"');
  assert.equal(csvField(Infinity), '""');
  assert.equal(csvField(null), '""');
});

test('CSV has BOM, CRLF and three sections (English)', () => {
  const state = buildDemoData('2026-12-04', { demo: 'logistics', lang: 'en' });
  const csv = buildCsv(state, translator('en'));
  assert.ok(csv.startsWith(BOM));
  assert.ok(csv.includes('\r\n'));
  assert.ok(!/[^\r]\n/.test(csv), 'every line ends in CRLF');
  for (const s of ['"Prioritised processes"', '"Dependency summary"', '"Impact ratings matrix (0 = not rated)"']) assert.ok(csv.includes(s), s);
  const lines = csv.slice(1).split('\r\n');
  const first = lines[2];
  assert.ok(first.startsWith('"1","Shipment Dispatch'), first);
  // ratings matrix: one row per process and category
  const matrixStart = lines.findIndex((l) => l.startsWith('"Impact ratings'));
  assert.equal(lines.slice(matrixStart + 2).filter(Boolean).length, state.processes.length * 6);
});

test('Arabic CSV uses Arabic headers and keeps Arabic text', () => {
  const state = buildDemoData('2026-12-04', { demo: 'bank', lang: 'ar' });
  const csv = buildCsv(state, translator('ar'));
  assert.ok(csv.includes('"العمليات حسب الأولوية"'));
  assert.ok(csv.includes(state.processes[0].name));
  assert.ok(csv.includes('"نقطة إخفاق منفردة"') || csv.includes('"اعتمادية حرجة مشتركة"'));
});
