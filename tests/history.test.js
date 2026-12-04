import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHistory, History } from '../js/history.js';
import { createInitialState } from '../js/storage.js';

const snap = (name) => {
  const state = createInitialState('2026-01-01');
  state.organization.name = name;
  return { state, flags: { sample: false, exported: false } };
};
const nameOf = (r) => r.snapshot.state.organization.name;

test('record / undo / redo keep the right order', () => {
  const h = createHistory();
  assert.equal(h.canUndo(), false);
  assert.equal(h.undo(snap('X')), null);
  h.record(snap('A'), { key: 'undo.l.org' }, { now: 0 });
  h.record(snap('B'), { key: 'undo.l.delete', params: { name: 'P' } }, { now: 10000 });
  assert.deepEqual(h.peekUndo(), { key: 'undo.l.delete', params: { name: 'P' } });
  let r = h.undo(snap('C'));
  assert.equal(nameOf(r), 'B');
  assert.equal(r.label.key, 'undo.l.delete');
  assert.ok(h.canRedo());
  r = h.undo(snap('B'));
  assert.equal(nameOf(r), 'A');
  assert.equal(h.canUndo(), false);
  r = h.redo(snap('A'));
  assert.equal(nameOf(r), 'B');
  r = h.redo(snap('B'));
  assert.equal(nameOf(r), 'C');
  assert.equal(h.canRedo(), false);
  assert.equal(h.redo(snap('C')), null);
});

test('a new change clears the redo list', () => {
  const h = createHistory();
  h.record(snap('A'), null, { now: 0 });
  h.undo(snap('B'));
  assert.ok(h.canRedo());
  h.record(snap('A'), null, { now: 5000 });
  assert.equal(h.canRedo(), false);
  assert.equal(h.peekUndo().key, 'undo.l.change', 'no label: generic label');
});

test('changes with the same coalesce key inside 2 s are one undo step; outside 2 s they are two', () => {
  const h = createHistory();
  h.record(snap('A'), null, { coalesceKey: 'ed:1:name', now: 1000 });
  h.record(snap('Ab'), null, { coalesceKey: 'ed:1:name', now: 2500 });
  h.record(snap('Abc'), null, { coalesceKey: 'ed:1:name', now: 4000 }); // 1.5 s after the last one
  assert.equal(h.past.length, 1);
  assert.equal(nameOf(h.undo(snap('Abcd'))), 'A', 'the oldest snapshot is kept');

  const g = createHistory();
  g.record(snap('A'), null, { coalesceKey: 'ed:1:name', now: 1000 });
  g.record(snap('B'), null, { coalesceKey: 'ed:1:name', now: 3000 }); // exactly 2 s: new step
  g.record(snap('C'), null, { coalesceKey: 'ed:1:dept', now: 3100 }); // other key: new step
  assert.equal(g.past.length, 3);
});

test('at most 30 undo steps (the oldest is dropped)', () => {
  const h = createHistory();
  for (let i = 0; i < 35; i += 1) h.record(snap(`S${i}`), null, { now: i * 10000 });
  assert.equal(h.past.length, 30);
  assert.equal(h.past[0].snapshot.state.organization.name, 'S5');
});

test('JSON round trip; corrupt entries are dropped by fromJSON', () => {
  const h = createHistory();
  h.record(snap('A'), { key: 'undo.l.add', params: { name: 'X' } }, { now: 1 });
  h.record(snap('B'), { key: 'undo.l.org' }, { now: 99999 });
  h.undo(snap('C'));
  const json = JSON.parse(JSON.stringify(h));
  assert.equal(json.v, 1);
  const back = History.fromJSON(json);
  assert.deepEqual(JSON.parse(JSON.stringify(back)), json);
  assert.equal(nameOf(back.redo(snap('B'))), 'C');

  json.past.push({ snapshot: { state: 'nope' }, label: { key: 'x' } }, null, { snapshot: { state: { processes: 1 } } });
  json.future.unshift({ snapshot: { state: { organization: {}, settings: {}, processes: [] }, flags: { sample: 'yes' } } });
  const cleaned = createHistory.fromJSON(json);
  assert.equal(cleaned.past.length, 1);
  assert.equal(cleaned.future.length, 2);
  assert.equal(cleaned.future[0].snapshot.flags.sample, false);
  // a validator can reject a state
  const strict = History.fromJSON(json, { validateState: (s) => (s.organization.name ? s : null) });
  assert.equal(strict.future.length, 1);
  assert.equal(History.fromJSON(null).canUndo(), false);
  assert.equal(History.fromJSON({ v: 2, past: json.past }).canUndo(), false);
});
