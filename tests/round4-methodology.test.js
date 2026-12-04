// Round 4 Part C: process-to-process dependencies, RPO roll-up per IT system,
// owner validation, and their storage / import rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoData } from '../js/demo.js';
import { validateProcess, upstreamGaps, upstreamIds, ownerValidated, dependencySummary, validateImport } from '../js/engine.js';
import { cleanState } from '../js/storage.js';

const demo = () => buildDemoData('2026-12-02');

test('upstream conflict: warning on the dependent process, none when the upstream recovers in time', () => {
  const st = demo();
  const [dispatch, , warehouse, service] = st.processes;
  assert.deepEqual(upstreamIds(dispatch, st.processes), [warehouse.id]);
  const w = validateProcess(dispatch, st).warnings.find((x) => x.code === 'UPSTREAM_SLOWER');
  assert.deepEqual(w.params, { name: warehouse.name, upRtoHours: 8, rtoHours: 1 });
  assert.equal(w.field, 'dependsOn');
  // Customer service (RTO 24h) depends on dispatch (RTO 1h): fine
  assert.ok(!validateProcess(service, st).warnings.some((x) => x.code === 'UPSTREAM_SLOWER'));
  // faster upstream: no conflict
  warehouse.rtoOverride = 1;
  warehouse.rtoReason = 'test';
  assert.deepEqual(upstreamGaps(st.processes, st.settings), []);
});

test('dependsOn ignores itself and unknown ids; storage drops them', () => {
  const st = demo();
  const p = st.processes[1];
  p.dependsOn = [p.id, 'nope', st.processes[0].id, st.processes[0].id];
  assert.deepEqual(upstreamIds(p, st.processes), [st.processes[0].id]);
  assert.deepEqual(cleanState(st).processes[1].dependsOn, [st.processes[0].id]);
  st.processes[1].dependsOn = [];
  assert.ok(!('dependsOn' in cleanState(st).processes[1]), 'left out when empty');
});

test('RPO roll-up: each IT system shows the strictest RPO of the processes using it', () => {
  const st = demo();
  const it = dependencySummary(st.processes, st.settings, st.resources).find((t) => t.key === 'itSystems');
  const tms = it.rows.find((r) => r.name === 'TMS');
  const users = st.processes.filter((p) => p.dependencies.itSystems.includes('TMS'));
  assert.equal(tms.minRpo, Math.min(...users.map((p) => p.rpoHours)));
  // a process with no RPO does not count
  for (const p of users) p.rpoHours = null;
  assert.equal(dependencySummary(st.processes, st.settings, st.resources).find((t) => t.key === 'itSystems').rows.find((r) => r.name === 'TMS').minRpo, null);
});

test('owner validation: needs tick, name and date; a tick alone is a warning', () => {
  const st = demo();
  const p = st.processes[5];
  assert.equal(ownerValidated(p), false);
  p.ownerValidation = { validated: true, by: '', date: '' };
  assert.equal(ownerValidated(p), false);
  assert.ok(validateProcess(p, st).warnings.some((w) => w.code === 'OWNER_VALIDATION_INCOMPLETE'));
  p.ownerValidation = { validated: true, by: 'HR Manager', date: '2026-12-01' };
  assert.equal(ownerValidated(p), true);
  assert.ok(!validateProcess(p, st).warnings.some((w) => w.code === 'OWNER_VALIDATION_INCOMPLETE'));
});

test('import accepts the new optional fields and rejects bad ones', () => {
  const st = JSON.parse(JSON.stringify(cleanState(demo())));
  assert.equal(validateImport(st).ok, true);
  st.processes[0].dependsOn = 'x';
  st.processes[1].ownerValidation = { validated: 'yes' };
  const r = validateImport(st);
  assert.equal(r.ok, false);
  assert.deepEqual(r.issues.map((i) => i.key).sort(), ['imp.notList', 'imp.ownerValidation']);
});
