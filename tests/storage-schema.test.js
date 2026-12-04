import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoData } from '../js/demo.js';
import { serializeState, parseImportText, createInitialState } from '../js/storage.js';
import { validateImport } from '../js/engine.js';

const demo = () => buildDemoData('2026-12-02');

describe('Import schema validation', () => {
  test('a valid export round-trips', () => {
    const state = demo();
    state.processes[0].rtoOverride = 0.75;
    const text = serializeState(state);
    const parsed = parseImportText(text);
    assert.equal(parsed.ok, true, parsed.errors.join('; '));
    assert.deepEqual(parsed.state, state);
    assert.equal(serializeState(parsed.state), text);
  });

  test('an empty initial state round-trips', () => {
    const s = createInitialState('2026-12-02');
    const parsed = parseImportText(serializeState(s));
    assert.equal(parsed.ok, true);
    assert.deepEqual(parsed.state, s);
  });

  test('invalid JSON text is rejected', () => {
    const r = parseImportText('{not json');
    assert.equal(r.ok, false);
    assert.equal(r.state, null);
  });

  test('wrong schemaVersion is rejected', () => {
    const s = demo();
    s.schemaVersion = 99;
    assert.equal(validateImport(s).ok, false);
    delete s.schemaVersion;
    assert.equal(validateImport(s).ok, false);
  });

  test('missing fields are rejected', () => {
    let s = demo();
    delete s.organization;
    assert.equal(validateImport(s).ok, false);
    s = demo();
    delete s.processes[2].owner;
    assert.equal(validateImport(s).ok, false);
    s = demo();
    delete s.processes[0].ratings.healthSafety;
    assert.equal(validateImport(s).ok, false);
    s = demo();
    delete s.processes[0].dependencies.people;
    assert.equal(validateImport(s).ok, false);
    s = demo();
    delete s.settings.buckets;
    assert.equal(validateImport(s).ok, false);
  });

  test('wrong rating array length is rejected', () => {
    const s = demo();
    s.processes[1].ratings.financial.push(5);
    const r = validateImport(s);
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes('expected 7')));
  });

  test('ratings must be integers 0 to 5', () => {
    for (const bad of [6, -1, 2.5, '3', null]) {
      const s = demo();
      s.processes[0].ratings.customer[3] = bad;
      assert.equal(validateImport(s).ok, false, `value ${bad}`);
    }
  });

  test('invalid buckets, threshold, types and duplicate names are rejected', () => {
    let s = demo();
    s.settings.buckets = [1, 4, 24, 24, 168, 336, 720];
    assert.equal(validateImport(s).ok, false);
    s = demo();
    s.settings.threshold = 6;
    assert.equal(validateImport(s).ok, false);
    s = demo();
    s.processes[1].name = ' shipment dispatch & FLEET routing ';
    assert.equal(validateImport(s).ok, false);
    s = demo();
    s.processes[0].rpoHours = '1';
    assert.equal(validateImport(s).ok, false);
    s = demo();
    s.processes[0].ratings.extra = [1, 1, 1, 1, 1, 1, 1];
    assert.equal(validateImport(s).ok, false);
    assert.equal(validateImport(null).ok, false);
    assert.equal(validateImport([]).ok, false);
  });
});

describe('Optional Round 2 fields', () => {
  test('older exports without approval, resources, rationale still import with defaults', () => {
    const s = demo();
    delete s.resources;
    delete s.organization.approval;
    for (const p of s.processes) { delete p.rationale; delete p.rtoReason; }
    const r = parseImportText(JSON.stringify(s));
    assert.equal(r.ok, true, r.errors.join('; '));
    assert.deepEqual(r.state.resources, {});
    assert.equal(r.state.organization.approval.status, 'draft');
    assert.equal(r.state.processes[0].rationale, '');
  });
  test('invalid optional values are rejected', () => {
    let s = demo();
    s.resources.suppliers['telecom provider mpls/4g'].alternative = 'maybe';
    assert.equal(validateImport(s).ok, false);
    s = demo();
    s.resources.itSystems.tms.capabilityHours = -2;
    assert.equal(validateImport(s).ok, false);
    s = demo();
    s.organization.approval.status = 'done';
    assert.equal(validateImport(s).ok, false);
    s = demo();
    s.processes[0].rationale = 5;
    assert.equal(validateImport(s).ok, false);
  });
});
