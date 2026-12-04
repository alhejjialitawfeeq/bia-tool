import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : f.endsWith('.js') ? [join(d, f)] : []));

test('index.html versions every asset and maps every ES module (run npm run stamp)', () => {
  const html = readFileSync('index.html', 'utf8');
  const version = /<html[^>]*data-version="([^"]+)"/.exec(html)?.[1];
  assert.ok(version, 'data-version missing');
  assert.ok(html.includes(`css/styles.css?v=${version}`));
  assert.ok(!html.includes('chart.umd.min.js'), 'Chart.js is lazy-loaded (D4), not in index.html');
  assert.ok(html.includes(`js/app.js?v=${version}`));
  const map = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]);
  const modules = walk('js').map((p) => `./${p.split('\\').join('/')}`).sort();
  assert.deepEqual(Object.keys(map.imports).sort(), modules, 'a module is missing from the import map: run npm run stamp');
  for (const m of modules) assert.equal(map.imports[m], `${m}?v=${version}`);
  assert.ok(html.indexOf('type="importmap"') < html.indexOf('type="module"'), 'import map must come before module scripts');
  assert.ok(!/(src|href)="\//.test(html), 'paths must be relative for GitHub Pages');
});

test('stampHtml versions assets and rebuilds the import map; the stamp runs automatically on push to main', async () => {
  const { stampHtml, defaultVersion } = await import('../scripts/stamp-version.mjs');
  const html = '<html lang="en">\n<head><link rel="stylesheet" href="css/styles.css"><script src="lib/chart.umd.min.js"></script></head>\n<body><script type="module" src="js/app.js"></script></body></html>';
  const once = stampHtml(html, ['./js/a.js', './js/app.js'], 'abc1234');
  assert.match(once, /<html lang="en" data-version="abc1234">/);
  assert.ok(once.includes('css/styles.css?v=abc1234') && once.includes('lib/chart.umd.min.js?v=abc1234') && once.includes('js/app.js?v=abc1234'));
  assert.ok(once.includes('"./js/a.js": "./js/a.js?v=abc1234"'));
  // re-stamping replaces (never duplicates) the version and the import map
  const twice = stampHtml(once, ['./js/a.js', './js/app.js', './js/b.js'], 'def5678');
  assert.equal((twice.match(/type="importmap"/g) || []).length, 1);
  assert.ok(!twice.includes('abc1234'));
  assert.ok(twice.includes('"./js/b.js": "./js/b.js?v=def5678"'));
  assert.equal(stampHtml(twice, ['./js/a.js', './js/app.js', './js/b.js'], 'def5678'), twice, 'idempotent');
  assert.equal(defaultVersion(new Date(Date.UTC(2026, 11, 3, 9, 5))), '202612030905');
  const wf = readFileSync('.github/workflows/stamp.yml', 'utf8');
  assert.match(wf, /push:\s*\n\s*branches: \[main\]/);
  assert.match(wf, /scripts\/stamp-version\.mjs/);
  assert.match(wf, /contents: write/);
});

test('D2: CSP meta allows only the import map inline, by its exact hash', async () => {
  const { scriptHash } = await import('../scripts/stamp-version.mjs');
  const html = readFileSync('index.html', 'utf8');
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1];
  assert.ok(csp, 'CSP meta missing');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /img-src 'self' data: blob:/);
  assert.ok(!/script-src[^;]*'unsafe-inline'/.test(csp), 'no inline scripts');
  assert.ok(!/'unsafe-eval'/.test(csp));
  const map = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1];
  assert.ok(csp.includes(`'sha256-${scriptHash(map)}'`), 'import map hash is current (run npm run stamp)');
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<script'), 'CSP comes before every script');
  // the only inline script is the import map
  const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/g)].map((m) => m[1].trim());
  assert.deepEqual(inline, ['type="importmap"']);
  const print = readFileSync('js/print.js', 'utf8');
  assert.match(print, /setAttribute\('sandbox', 'allow-same-origin allow-modals'\)/);
});
