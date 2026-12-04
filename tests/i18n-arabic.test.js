// Round 5 / Part B: the Arabic UI must not leak English words. Only names, acronyms,
// key names, file formats and data-field names (in import error messages) may appear.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ar from '../js/i18n/ar.js';

const ALLOWED = new Set([
  // product, people, institutions and libraries
  'BIA', 'Claude', 'Code', 'LinkedIn', 'IBM', 'Plex', 'Sans', 'Arabic', 'Chart.js', 'jsPDF', 'jsPDF-AutoTable', 'MIT', 'SIL', 'OFL',
  'ALI', 'TAWFEEQ', 'RM', 'IAU', 'GRC', 'BCI', 'ISO', 'TS',
  // methodology acronyms and the RTO source tags
  'MTPD', 'RTO', 'RPO', 'MBCO', 'T', 'O', 'S', 'WPS', 'CRM', 'ERP', 'DNS', 'POS',
  // formats, keys and the language switch
  'PDF', 'CSV', 'JSON', 'json', 'Excel', 'Enter', 'Ctrl', 'Shift', 'R', 'Z', 'EN', 'localStorage',
  // formula symbols and data-field names quoted in import messages
  'peak', 'bucket', 'b', 'schemaVersion', 'ownerValidation', 'ratings', 'id', 'true', 'false', 'null'
]);

test('Arabic strings contain no untranslated English words', () => {
  const leaks = [];
  for (const [key, value] of Object.entries(ar)) {
    const text = String(value).replace(/\{[^}]+\}/g, '');
    for (const raw of text.match(/[A-Za-z][A-Za-z.-]*/g) || []) {
      const word = raw.replace(/[.-]+$/, '');
      if (!ALLOWED.has(word)) leaks.push(`${key}: ${word}`);
    }
  }
  assert.deepEqual(leaks, []);
});

test('keyboard shortcuts in Arabic sentences are isolated as left-to-right text', () => {
  for (const [key, value] of Object.entries(ar)) {
    if (!/Ctrl/.test(value)) continue;
    assert.match(value, /⁦Ctrl\+(Shift\+R|Z)⁩/, `${key} isolates the shortcut so the punctuation stays in place`);
  }
});
