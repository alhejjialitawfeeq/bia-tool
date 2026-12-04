// js/boot.js (classic script): module-error detection, reload-once guard, version check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

function load({ version = 'v1', server = 'v1', session = new Map(), lang = 'en' } = {}) {
  const reloads = [];
  const fetched = [];
  const appended = [];
  const el = () => ({ setAttribute() {}, appendChild(c) { appended.push(c); }, addEventListener() {}, set textContent(v) { this._t = v; }, get textContent() { return this._t; } });
  const document = {
    documentElement: { getAttribute: (k) => (k === 'data-version' ? version : k === 'lang' ? lang : null) },
    querySelector: () => ({ textContent: JSON.stringify({ imports: { './js/a.js': './js/a.js?v=' + version } }) }),
    querySelectorAll: () => [{ getAttribute: (k) => (k === 'href' ? 'css/styles.css?v=' + version : null) }],
    getElementById: () => null,
    createElement: el,
    body: el()
  };
  const window = {
    localStorage: { getItem: () => lang },
    sessionStorage: { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => session.set(k, v) },
    location: { protocol: 'https:', reload: () => reloads.push(1) },
    addEventListener() {},
    fetch: async (url, opts) => {
      fetched.push([url, opts && opts.cache]);
      return { ok: true, json: async () => ({ version: server }) };
    }
  };
  window.window = window;
  const ctx = vm.createContext({ window, document, navigator: { language: 'en' }, location: window.location, fetch: window.fetch, setTimeout, Promise, JSON, Date, Object, String, Boolean });
  vm.runInContext(readFileSync('js/boot.js', 'utf8'), ctx);
  return { boot: window.BIA_BOOT, reloads, fetched, appended, session };
}

const tick = () => new Promise((r) => setTimeout(r, 20));

test('recognises module load and link errors only', () => {
  const { boot } = load();
  for (const m of [
    "The requested module './engine.js' does not provide an export named 'ownerValidated'",
    'Failed to fetch dynamically imported module: https://x/js/pdf.js?v=1',
    'error loading dynamically imported module',
    'Importing a module script failed.'
  ]) assert.equal(boot.isModuleLoadError(new Error(m)), true, m);
  assert.equal(boot.isModuleLoadError(new Error('Cannot read properties of undefined')), false);
});

test('same version: no reload; version.json fetched with no-store', async () => {
  const { reloads, fetched } = load();
  await tick();
  assert.equal(reloads.length, 0);
  assert.equal(fetched[0][1], 'no-store');
  assert.match(fetched[0][0], /^version\.json\?t=\d+$/);
});

test('newer server version: refreshes the cached files with cache: reload, reloads once, never twice', async () => {
  const session = new Map();
  const first = load({ version: 'old', server: 'new', session });
  await tick();
  assert.equal(first.reloads.length, 1);
  assert.ok(first.fetched.some(([u, c]) => u === './js/a.js?v=old' && c === 'reload'));
  const second = load({ version: 'old', server: 'new', session }); // the CDN still serves the old page
  await tick();
  assert.equal(second.reloads.length, 0, 'no reload loop');
});

test('recover() reloads once per tab, then reports false so the friendly message shows', async () => {
  const session = new Map();
  const a = load({ session });
  assert.equal(await a.boot.recover('feature'), true);
  await tick();
  assert.equal(a.reloads.length, 1);
  const b = load({ session });
  assert.equal(await b.boot.recover('feature'), false);
  assert.equal(b.boot.text('failed'), "Couldn't load this feature. Please refresh the page (Ctrl+Shift+R).");
  assert.equal(load({ lang: 'ar' }).boot.text('failed'), 'تعذّر تحميل هذه الميزة. يُرجى تحديث الصفحة (\u2066Ctrl+Shift+R\u2069).');
});
