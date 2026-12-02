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
  assert.ok(html.includes(`lib/chart.umd.min.js?v=${version}`));
  assert.ok(html.includes(`js/app.js?v=${version}`));
  const map = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]);
  const modules = walk('js').map((p) => `./${p.split('\\').join('/')}`).sort();
  assert.deepEqual(Object.keys(map.imports).sort(), modules, 'a module is missing from the import map: run npm run stamp');
  for (const m of modules) assert.equal(map.imports[m], `${m}?v=${version}`);
  assert.ok(html.indexOf('type="importmap"') < html.indexOf('type="module"'), 'import map must come before module scripts');
  assert.ok(!/(src|href)="\//.test(html), 'paths must be relative for GitHub Pages');
});
