import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeDigits, parseNumberInput } from '../js/i18n/format.js';

test('Arabic-Indic and Persian digits become Western digits', () => {
  assert.equal(normalizeDigits('٠١٢٣٤٥٦٧٨٩'), '0123456789');
  assert.equal(normalizeDigits('۰۱۲۳۴۵۶۷۸۹'), '0123456789');
  assert.equal(normalizeDigits('abc 12'), 'abc 12');
});

test('Arabic decimal and thousands separators', () => {
  assert.equal(normalizeDigits('٠٫٥'), '0.5');
  assert.equal(normalizeDigits('١٬٠٠٠'), '1000');
});

test('parseNumberInput accepts Arabic digits and keeps empty as null', () => {
  assert.equal(parseNumberInput('٢٤'), 24);
  assert.equal(parseNumberInput(' ٠٫٥ '), 0.5);
  assert.equal(parseNumberInput('١٦٨'), 168);
  assert.equal(parseNumberInput(''), null);
  assert.ok(Number.isNaN(parseNumberInput('abc')));
});
