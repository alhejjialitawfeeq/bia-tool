// Part A (Round 5): mixed-version loading must be impossible. Every module,
// stylesheet and library comes from ONE version (<html data-version>), every
// import goes through the import map, and every dynamic import() is guarded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';

const walk = (d, ext) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f), ext) : f.endsWith(ext) ? [join(d, f)] : []));
const html = readFileSync('index.html', 'utf8');
const VERSION = /<html[^>]*data-version="([^"]+)"/.exec(html)[1];
const importMap = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]).imports;
const rel = (p) => `./${relative('.', p).split('\\').join('/')}`;

/** Every module specifier in a source file: static imports, re-exports and import(). */
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

/** Every module specifier in a source file: static imports, re-exports and import() (index: in the comment-free source). */
export function specifiers(src) {
  const out = [];
  const noComments = stripComments(src);
  for (const m of noComments.matchAll(/(?:^|[;\s])(?:import|export)\s[^'"`;]*?from\s*(['"`])([^'"`]+)\1/g)) out.push({ kind: 'static', spec: m[2] });
  for (const m of noComments.matchAll(/(?:^|[;\s])import\s*(['"])([^'"]+)\1/g)) out.push({ kind: 'static', spec: m[2] });
  for (const m of noComments.matchAll(/\bimport\s*\(\s*([^)]*)\)/g)) out.push({ kind: 'dynamic', spec: m[1].trim(), index: m.index });
  return out;
}

test('one version source: index.html, version.json, the import map, CSS and scripts agree', () => {
  assert.match(VERSION, /^[\w.-]+$/);
  assert.equal(JSON.parse(readFileSync('version.json', 'utf8')).version, VERSION, 'version.json matches <html data-version> (run npm run stamp)');
  for (const [k, v] of Object.entries(importMap)) assert.equal(v, `${k}?v=${VERSION}`, `${k} is versioned`);
  // every local stylesheet and script in index.html carries the version
  for (const m of html.matchAll(/<(?:link[^>]*rel="stylesheet"[^>]*href|script[^>]*src)="([^"]+)"/g)) {
    assert.ok(m[1].endsWith(`?v=${VERSION}`), `${m[1]} is versioned`);
  }
  assert.ok(html.includes(`href="css/styles.css?v=${VERSION}"`));
  assert.ok(html.indexOf('js/boot.js') < html.indexOf('type="importmap"'), 'the boot guard runs before the import map and every module');
  assert.ok(html.indexOf('type="importmap"') < html.indexOf('type="module"'));
  // no other stylesheet is pulled in behind the version's back
  for (const css of walk('css', '.css')) assert.ok(!/@import/.test(readFileSync(css, 'utf8')), `${css} has no @import`);
});

test('every module is in the import map and every import resolves through it', () => {
  const modules = walk('js', '.js').map(rel).sort();
  assert.deepEqual(Object.keys(importMap).sort(), modules, 'import map lists exactly the modules (run npm run stamp)');
  let count = 0;
  for (const file of walk('js', '.js')) {
    for (const { kind, spec } of specifiers(readFileSync(file, 'utf8'))) {
      count++;
      const literal = kind === 'dynamic' ? /^(['"])(.+)\1$/.exec(spec)?.[2] : spec;
      assert.ok(literal, `${file}: dynamic import must use a plain string path, found import(${spec})`);
      assert.ok(/^\.\.?\//.test(literal), `${file}: "${literal}" must be a relative path (absolute or bare paths bypass the import map)`);
      assert.ok(!literal.includes('?') && !literal.includes('#'), `${file}: "${literal}" must not carry its own query (it would bypass the import map)`);
      assert.ok(literal.endsWith('.js'), `${file}: "${literal}" must name the .js file`);
      const target = resolve(dirname(file), literal);
      assert.ok(existsSync(target), `${file}: "${literal}" does not exist`);
      assert.ok(importMap[rel(target)], `${file}: "${literal}" is not in the import map`);
    }
  }
  assert.ok(count > 100, `scanned ${count} imports`);
});

test('every dynamic import() goes through loadFeature()', () => {
  let dynamic = 0;
  for (const file of walk('js', '.js')) {
    const raw = readFileSync(file, 'utf8');
    const src = stripComments(raw);
    for (const s of specifiers(raw).filter((x) => x.kind === 'dynamic')) {
      dynamic++;
      const before = src.slice(Math.max(0, s.index - 30), s.index);
      assert.match(before, /loadFeature\(\(\) => $/, `${file}: wrap import(${s.spec}) as loadFeature(() => import(...))`);
    }
  }
  assert.ok(dynamic >= 4, 'print, pdf (twice) and csv are dynamic');
});

test('library scripts (lib/*.js) are loaded only through libUrl(), which adds the version', () => {
  const loader = readFileSync('js/lib-loader.js', 'utf8');
  assert.match(loader, /dataset\.version/);
  for (const file of walk('js', '.js')) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/loadScript\(([^)]*\)?)\)/g)) {
      if (file.endsWith('lib-loader.js')) continue;
      assert.match(m[1], /^libUrl\('[\w.-]+\.js'\)/, `${file}: loadScript(${m[1]}) must use libUrl()`);
      assert.ok(existsSync(join('lib', /libUrl\('([^']+)'\)/.exec(m[1])[1])), `${m[1]} exists`);
    }
    assert.ok(!/['"`]lib\/[\w.-]+\.js/.test(src) || file.endsWith('lib-loader.js'), `${file}: no raw lib/ path`);
  }
});

test('the scanner itself finds every kind of import', () => {
  const s = specifiers("import a from './a.js';\nimport { b } from \"../b.js\";\nexport { c } from './c.js';\nimport './d.js';\nconst e = await loadFeature(() => import('./e.js'));\n// import x from './comment.js'");
  assert.deepEqual(s.map((x) => x.spec), ['./a.js', '../b.js', './c.js', './d.js', "'./e.js'"]);
});

test('the stamp workflow commits version.json with index.html', () => {
  const wf = readFileSync('.github/workflows/stamp.yml', 'utf8');
  assert.match(wf, /git add index\.html version\.json/);
});
