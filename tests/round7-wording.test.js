// Round 7 Part D: one term each, plain rules, a shorter prioritized table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReportHtml } from '../js/report-html.js';
import { buildDemoData } from '../js/demo.js';
import { translator } from '../js/i18n/index.js';
import en from '../js/i18n/en.js';
import ar from '../js/i18n/ar.js';

const state = buildDemoData('logistics');

test('report rules are plain sentences and the prioritized table has no Peak or Cumulative column', () => {
  for (const lang of ['en', 'ar']) {
    const tr = translator(lang);
    const html = buildReportHtml(state, tr, { today: '2026-01-01' });
    assert.ok(!/peak\[b\]|bucket\[b|\bO\/S\b|\(tagged O or S\)/.test(html), lang);
    const prio = html.slice(html.indexOf(tr('rep.prioritized')));
    const head = prio.slice(0, prio.indexOf('</thead>'));
    assert.ok(!head.includes(tr('col.peak')) && !head.includes(tr('col.cumulative')), `${lang}: ${head}`);
    assert.ok(head.includes(tr('col.tier')), lang);
  }
  assert.equal(ar['col.tier'], 'الأولوية');
});

test('one term each: unacceptable level, processes, the Arabic BIA and MTPD names', () => {
  const enText = Object.values(en).filter((v) => typeof v === 'string').join('\n');
  const arText = Object.values(ar).filter((v) => typeof v === 'string').join('\n');
  assert.ok(!/\bactivit(y|ies)\b/i.test(enText), 'no "activities" in English');
  assert.ok(!/intolerable|Threshold T/.test(enText));
  assert.ok(!/الأنشطة|نشاط|حدّ عدم التحمّل|تحليل تأثير الأعمال|الحد الأقصى للتعطل المقبول/.test(arText));
  assert.equal(translator('ar').hours(168), 'أسبوع');
});

test('Part E: standards line, credit footer and share preview', async () => {
  const { readFileSync } = await import('node:fs');
  assert.match(en['home.standards'], /^Informed by ISO 22301, ISO\/TS 22317 and the BCI Good Practice Guidelines\.$/);
  assert.ok(!/complian|certif/i.test(en['home.standards']));
  assert.match(translator('en')('rep.footer', { date: 'x' }), /Prepared with BIA Tool by Ali Alhejji/);
  assert.match(translator('ar')('rep.footer', { date: 'x' }), /أُعدّ باستخدام أداة BIA من تطوير علي آل حجي/);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const tag of ['og:title', 'og:description', 'og:image', 'twitter:card', 'twitter:image']) assert.ok(html.includes(tag), tag);
  const png = readFileSync(new URL('../docs/og-image.png', import.meta.url));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});
