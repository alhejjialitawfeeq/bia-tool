import { test } from 'node:test';
import assert from 'node:assert/strict';
import { migrate, MIGRATIONS } from '../js/migrate.js';
import { parseImportText, serializeState } from '../js/storage.js';
import { buildDemoData } from '../js/demo.js';
import { SCHEMA_VERSION } from '../js/constants.js';

/** A version-1 file, as Round 3 saved it: no tierThresholds, resources, dependsOn or ownerValidation. */
function v1File() {
  const s = JSON.parse(serializeState(buildDemoData('2026-12-04', { demo: 'logistics', lang: 'en' })));
  s.schemaVersion = 1;
  delete s.settings.tierThresholds;
  delete s.resources;
  for (const p of s.processes) {
    delete p.dependsOn;
    delete p.ownerValidation;
    delete p.rationale;
  }
  return s;
}

test('current version is 2', () => assert.equal(SCHEMA_VERSION, 2));

test('1 → 2 fills defaults and does not change the input', () => {
  const v1 = v1File();
  const copy = JSON.stringify(v1);
  const r = migrate(v1);
  assert.equal(r.ok, true);
  assert.equal(r.from, 1);
  assert.equal(r.json.schemaVersion, 2);
  assert.deepEqual(r.json.settings.tierThresholds, [4, 24, 168]);
  assert.deepEqual(r.json.resources, {});
  assert.ok(r.json.processes.every((p) => Array.isArray(p.dependsOn) && p.rationale === ''));
  assert.equal(JSON.stringify(v1), copy, 'input untouched');
});

test('a version-1 file imports and keeps every process', () => {
  const v1 = v1File();
  const r = parseImportText(JSON.stringify(v1));
  assert.equal(r.ok, true, r.errors.join('\n'));
  assert.equal(r.migratedFrom, 1);
  assert.equal(r.state.schemaVersion, 2);
  assert.deepEqual(r.state.processes.map((p) => p.name), v1.processes.map((p) => p.name));
});

test('current-version data is passed through', () => {
  const s = JSON.parse(serializeState(buildDemoData('2026-12-04', { demo: 'bank', lang: 'ar' })));
  const r = migrate(s);
  assert.equal(r.ok, true);
  assert.equal(r.json, s);
  assert.equal(parseImportText(JSON.stringify(s)).migratedFrom, null);
});

test('unknown, missing and newer versions are refused', () => {
  assert.equal(migrate({ schemaVersion: 0 }).reason, 'unknownVersion');
  assert.equal(migrate({}).reason, 'unknownVersion');
  assert.equal(migrate({ schemaVersion: '1' }).reason, 'unknownVersion');
  assert.equal(migrate([]).reason, 'notObject');
  assert.equal(migrate({ schemaVersion: 3 }).reason, 'newerVersion');
  const r = parseImportText(JSON.stringify({ schemaVersion: 3 }));
  assert.equal(r.ok, false);
  assert.equal(r.issues[0].key, 'imp.newerVersion');
});

test('steps run in order and must produce the next version', () => {
  const steps = { 1: (j) => ({ ...j, schemaVersion: 2, a: 1 }), 2: (j) => ({ ...j, schemaVersion: 3, b: j.a + 1 }) };
  assert.deepEqual(migrate({ schemaVersion: 1 }, 3, steps).json, { schemaVersion: 3, a: 1, b: 2 });
  assert.equal(migrate({ schemaVersion: 1 }, 3, { 1: MIGRATIONS[1] }).reason, 'unknownVersion');
  assert.throws(() => migrate({ schemaVersion: 1 }, 2, { 1: (j) => j }));
});
