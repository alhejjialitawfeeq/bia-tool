// Round 5 / Part F: plain labels in the app; the printed report keeps its wording.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import en from '../js/i18n/en.js';
import ar from '../js/i18n/ar.js';

const EXPECTED = {
  'lbl.mtpd': ['Max. downtime (MTPD)', 'أقصى مدة توقف (MTPD)'],
  'lbl.rto': ['Recovery target (RTO)', 'هدف الاستعادة (RTO)'],
  'lbl.rpo': ['Max. data loss (RPO)', 'أقصى فقد للبيانات (RPO)'],
  'lbl.tier': ['Priority', 'الأولوية'],
  'lbl.peak': ['Worst impact', 'أسوأ أثر'],
  'lbl.cumulative': ['Total impact score', 'مجموع الأثر'],
  'set.threshold': ['Unacceptable level', 'مستوى عدم القبول'],
  'set.buckets': ['Time periods', 'الفترات الزمنية'],
  'expl.mtpd': ['Max. downtime (MTPD): the longest this can stop before the damage is unacceptable.', 'الحد الأقصى المقبول لفترة التعطل (MTPD): أطول مدة يمكن أن تتوقف فيها العملية قبل أن يصبح الضرر غير مقبول.']
};

test('plain labels exist in both languages with the agreed copy', () => {
  for (const [key, [e, a]] of Object.entries(EXPECTED)) {
    assert.equal(en[key], e, `en ${key}`);
    assert.equal(ar[key], a, `ar ${key}`);
  }
  for (const k of ['expl.rto', 'expl.rpo']) {
    assert.ok(en[k] && ar[k], k);
  }
  assert.match(en['expl.rto'], /how fast you aim to have it running again/);
  assert.match(ar['expl.rto'], /المدة التي تستهدف خلالها إعادة تشغيله/);
  assert.match(en['expl.rpo'], /how much recent data you could afford to lose/);
  assert.match(ar['expl.rpo'], /حجم البيانات الحديثة التي يمكن تحمّل فقدها/);
});

test('the printed report and CSV keep the standard column names', () => {
  assert.equal(en['col.mtpd'], 'MTPD');
  assert.equal(en['col.rto'], 'RTO');
  assert.equal(en['col.tier'], 'Tier');
  assert.equal(en['rep.byTier'], 'Processes by priority'); // Round 6: headings say Priority; T1–T4 stay as codes
});
