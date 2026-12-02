import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pdfText } from '../js/pdf.js';
import { DEFAULT_DESCRIPTORS, DISCLAIMER } from '../js/constants.js';

test('PDF text is sanitised to WinAnsi-safe characters', () => {
  assert.equal(pdfText('peak ≥ T, RTO ≤ MTPD → ok'), 'peak >= T, RTO <= MTPD -> ok');
  assert.equal(pdfText('50K–250K — “x” ‘y’ …'), '50K-250K - "x" \'y\' ...');
  assert.equal(pdfText(null), '');
  for (const row of Object.values(DEFAULT_DESCRIPTORS)) {
    for (const d of row) assert.match(pdfText(d), /^[\x20-\x7e\xa0-\xff]*$/);
  }
  assert.equal(pdfText(DISCLAIMER), DISCLAIMER, 'disclaimer is reproduced verbatim');
});

test('Arabic text becomes a readable placeholder in the PDF', () => {
  assert.equal(pdfText('تخليص جمركي'), '[Arabic text]');
  assert.equal(pdfText('Customs (تخليص جمركي، الدمام)'), 'Customs ([Arabic text])');
  assert.equal(pdfText('ERP / نظام الموارد'), 'ERP / [Arabic text]');
  assert.equal(pdfText('Café 2'), 'Café 2');
});
