import { test } from 'node:test';
import assert from 'node:assert/strict';
import en from '../js/i18n/en.js';
import ar from '../js/i18n/ar.js';
import { placeholders } from '../js/i18n/format.js';
import { translator, descriptorText } from '../js/i18n/index.js';
import { DISCLAIMER, RTO_OVERRIDE_LABEL, CATEGORY_KEYS, DEPENDENCY_KEYS, SECTORS, DEFAULT_DESCRIPTORS } from '../js/constants.js';

test('every English key exists in Arabic', () => {
  const missing = Object.keys(en).filter((k) => !(k in ar));
  assert.deepEqual(missing, []);
});

test('Arabic has no keys that English lacks', () => {
  const extra = Object.keys(ar).filter((k) => !(k in en));
  assert.deepEqual(extra, []);
});

test('all values are non-empty strings', () => {
  for (const [name, dict] of [['en', en], ['ar', ar]]) {
    for (const [k, v] of Object.entries(dict)) {
      assert.equal(typeof v, 'string', `${name}.${k}`);
      assert.ok(v.trim().length > 0, `${name}.${k} is empty`);
    }
  }
});

test('placeholders match between languages', () => {
  for (const k of Object.keys(en)) {
    assert.deepEqual(placeholders(ar[k]), placeholders(en[k]), `placeholders differ for ${k}`);
  }
});

test('vocabulary keys exist for every category, tier, scale, dependency type, sector and default descriptor', () => {
  const keys = [
    ...CATEGORY_KEYS.map((c) => `cat.${c}`),
    ...[1, 2, 3, 4].map((n) => `tier.${n}`),
    ...[1, 2, 3, 4, 5].map((n) => `scale.${n}`),
    ...DEPENDENCY_KEYS.map((d) => `dep.${d}`),
    ...SECTORS.map((s) => `sector.${s}`),
    ...CATEGORY_KEYS.flatMap((c) => [0, 1, 2, 3, 4].map((i) => `desc.${c}.${i}`))
  ];
  for (const k of keys) assert.ok(k in en && k in ar, k);
  for (const c of CATEGORY_KEYS) DEFAULT_DESCRIPTORS[c].forEach((d, i) => assert.equal(en[`desc.${c}.${i}`], d));
});

test('English keeps the verbatim spec texts', () => {
  assert.equal(en.disclaimer, DISCLAIMER);
  assert.equal(en['f.rtoOverride'], RTO_OVERRIDE_LABEL);
});

test('Arabic explains abbreviations with the agreed terms', () => {
  assert.ok(ar['about.mtpdTerm'].includes('الحد الأقصى المقبول لفترة التعطل (MTPD)'));
  assert.ok(ar['about.rtoTerm'].includes('هدف وقت الاستعادة (RTO)'));
  assert.ok(ar['about.rpoTerm'].includes('هدف نقطة الاستعادة (RPO)'));
});

test('translator formats hours and categories per language', () => {
  const tEn = translator('en');
  const tAr = translator('ar');
  assert.equal(tEn.hours(168), '1w');
  assert.equal(tEn.hours(720), '30d');
  assert.equal(tAr.hours(24), '24 س');
  assert.equal(tAr.hours(336), '2 أسبوع');
  assert.equal(tEn('v.ratingDecrease', { category: 'legal', bucketHours: 72 }), 'Legal/Regulatory at 72h: Lower than the previous period; check this rating.');
  assert.ok(tAr('v.ratingDecrease', { category: 'legal', bucketHours: 72 }).startsWith('قانوني/تنظيمي عند 72 س'));
});

test('default descriptors display translated; edited ones as stored', () => {
  const d = JSON.parse(JSON.stringify(DEFAULT_DESCRIPTORS));
  assert.equal(descriptorText(d, 'healthSafety', 4, translator('ar')), 'وفاة');
  d.healthSafety[4] = 'Multiple fatalities';
  assert.equal(descriptorText(d, 'healthSafety', 4, translator('ar')), 'Multiple fatalities');
});

test('every literal key used in the code exists in both dictionaries', async () => {
  const { readFileSync, readdirSync } = await import('node:fs');
  const files = ['js/app.js', 'js/actions.js', 'js/engine.js', 'js/findings.js', ...readdirSync('js/ui').map((f) => `js/ui/${f}`)];
  const used = new Set();
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/\b(?:t|tr|tCount)\('([a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
    for (const m of src.matchAll(/issue\('[A-Z_]+', [^,]+, '([a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
    for (const m of src.matchAll(/add\([^,]+, '([a-zA-Z0-9_.]+)'/g)) used.add(m[1]);
  }
  const keys = [...used].flatMap((k) => (['issue.errors', 'issue.warnings', 'issue.check', 'deps.count'].includes(k) ? [`${k}.one`, `${k}.other`] : [k]));
  assert.ok(keys.length > 150, `found ${keys.length} keys`);
  const missing = keys.filter((k) => !(k in en) || !(k in ar));
  assert.deepEqual(missing, []);
});

test('first visit follows an Arabic browser language', async () => {
  const { preferredLang } = await import('../js/i18n/index.js');
  assert.equal(preferredLang('ar'), 'ar');
  assert.equal(preferredLang('ar-SA'), 'ar');
  assert.equal(preferredLang('en-US'), 'en');
  assert.equal(preferredLang('arn'), 'en'); // Mapudungun, not Arabic
  assert.equal(preferredLang(undefined), 'en');
});

test('regional context: SAMA BCM Framework and NCA by name only; no NCEMA (a UAE authority)', async () => {
  const { default: en } = await import('../js/i18n/en.js');
  const { default: ar } = await import('../js/i18n/ar.js');
  assert.match(en['lim.regional'], /SAMA Business Continuity Management Framework \(financial sector\) and relevant National Cybersecurity Authority \(NCA\) controls/);
  assert.ok(ar['lim.regional'].includes('إطار إدارة استمرارية الأعمال الصادر عن البنك المركزي السعودي (ساما) للقطاع المالي، والضوابط ذات الصلة الصادرة عن الهيئة الوطنية للأمن السيبراني'));
  for (const d of [en, ar]) assert.ok(!Object.values(d).some((v) => /NCEMA|المركز الوطني لإدارة الطوارئ/.test(String(v))));
});
