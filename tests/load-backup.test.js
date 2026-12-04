// D1: saved data that fails to load is backed up and never overwritten.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { STORAGE_KEY, BACKUP_KEY } from '../js/constants.js';

function fakeStorage(limit = Infinity) {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => {
      if (String(v).length > limit) throw new Error('QuotaExceeded');
      m.set(k, String(v));
    },
    removeItem: (k) => m.delete(k),
    map: m
  };
}

beforeEach(() => {
  globalThis.window = { localStorage: fakeStorage() };
});

test('unreadable data is copied to the backup key and left in place', async () => {
  const { loadState } = await import('../js/storage.js');
  window.localStorage.setItem(STORAGE_KEY, '{"schemaVersion":2,"broken":');
  const r = loadState();
  assert.equal(r.error, 'corrupt');
  assert.equal(r.saveBlocked, false);
  assert.equal(window.localStorage.getItem(BACKUP_KEY), '{"schemaVersion":2,"broken":');
  assert.equal(window.localStorage.getItem(STORAGE_KEY), '{"schemaVersion":2,"broken":');
});

test('an older, different backup is never replaced; saving is blocked instead', async () => {
  const { loadState, readBackupText } = await import('../js/storage.js');
  window.localStorage.setItem(BACKUP_KEY, 'older backup');
  window.localStorage.setItem(STORAGE_KEY, 'new unreadable');
  const r = loadState();
  assert.equal(r.saveBlocked, true);
  assert.equal(window.localStorage.getItem(BACKUP_KEY), 'older backup');
  assert.equal(readBackupText(), 'older backup');
});

test('when the backup cannot be written, saving is blocked', async () => {
  window.localStorage = fakeStorage(20);
  window.localStorage.map.set(STORAGE_KEY, 'x'.repeat(50));
  const { loadState } = await import('../js/storage.js');
  assert.equal(loadState().saveBlocked, true);
});

test('the store does not autosave over unreadable data until the backup is downloaded', async () => {
  window.localStorage = fakeStorage(20);
  window.localStorage.map.set(STORAGE_KEY, 'y'.repeat(50));
  const store = await import('../js/store.js');
  store.initStore();
  assert.equal(store.isSaveBlocked(), true);
  store.flushSave();
  assert.equal(window.localStorage.getItem(STORAGE_KEY), 'y'.repeat(50), 'original kept');
  store.unblockSave();
  window.localStorage = fakeStorage();
  store.flushSave();
  assert.ok(window.localStorage.getItem(STORAGE_KEY).startsWith('{'));
});

test('a version-1 save loads and is migrated', async () => {
  const { loadState, serializeState } = await import('../js/storage.js');
  const { buildDemoData } = await import('../js/demo.js');
  const s = JSON.parse(serializeState(buildDemoData('2026-12-04', { demo: 'logistics', lang: 'en' })));
  s.schemaVersion = 1;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  const r = loadState();
  assert.equal(r.error, null);
  assert.equal(r.migratedFrom, 1);
  assert.equal(r.state.processes.length, 6);
});
