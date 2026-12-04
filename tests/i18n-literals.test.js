// B5: every user-visible string in the UI modules goes through t(); this scans
// the source for text literals placed straight into elements, labels, titles,
// aria-labels and placeholders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Text that is the same in every language (brand, names, symbols, codes).
const ALLOWED = new Set(['BIA', 'Ali Alhejji', 'علي آل حجي', 'EN', 'عربي', 'RESET', 'T', 'MTPD', 'RTO', 'RPO', 'MBCO', 'PDF', 'CSV', 'JSON', ' | ']);

const files = ['js/app.js', 'js/actions.js', 'js/print.js', ...readdirSync('js/ui').filter((f) => f.endsWith('.js')).map((f) => `js/ui/${f}`)];
const hasWords = (s) => /[A-Za-z\u0600-\u06FF]{2,}/.test(s);
// an i18n key passed on to be translated later (e.g. label: 'col.rank')
const isKey = (s) => /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/.test(s);

export function findLiterals(src) {
  const out = [];
  const patterns = [
    // h('tag', {...}|null, 'Text')  or  h('tag', 'Text')
    /\bh\(\s*'[a-z0-9]+'\s*,\s*(?:\{[^{}]*\}|null)\s*,\s*'([^'\\]*(?:\\.[^'\\]*)*)'/g,
    /\bh\(\s*'[a-z0-9]+'\s*,\s*'([^'\\]*(?:\\.[^'\\]*)*)'\s*\)/g,
    // { label: 'Text' }, title: 'Text', 'aria-label': 'Text', placeholder: 'Text'
    /(?:\blabel|\btitle|'aria-label'|\bplaceholder|\bconfirmLabel)\s*[:=]\s*'([^'\\]*(?:\\.[^'\\]*)*)'/g,
    // .textContent = 'Text', toast('Text')
    /\btoast\(\s*'([^'\\]*(?:\\.[^'\\]*)*)'/g,
    /\.textContent\s*=\s*'([^'\\]*(?:\\.[^'\\]*)*)'/g
  ];
  for (const re of patterns) for (const m of src.matchAll(re)) if (hasWords(m[1]) && !isKey(m[1]) && !ALLOWED.has(m[1])) out.push(m[1]);
  return out;
}

test('the scanner finds hard-coded text', () => {
  assert.deepEqual(findLiterals("h('button', { type: 'button' }, 'Close')"), ['Close']);
  assert.deepEqual(findLiterals("{ label: 'Cancel', value: false }"), ['Cancel']);
  assert.deepEqual(findLiterals("h('span', {}, t('x'))"), []);
  assert.deepEqual(findLiterals("h('span', { class: 'brand-mark' }, 'BIA')"), []);
  assert.deepEqual(findLiterals("{ label: 'col.rank' }"), []);
  assert.deepEqual(findLiterals("toast('Saved!')"), ['Saved!']);
});

test('no untranslated literal strings in the UI modules', () => {
  const found = files.flatMap((f) => findLiterals(readFileSync(f, 'utf8')).map((s) => `${f}: ${s}`));
  assert.deepEqual(found, []);
});
