// Copies the minified UMD dist files of the vendored libraries from
// node_modules into /lib and writes lib/VERSIONS.md.
// Run with: npm run vendor (after npm install).
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const libDir = join(root, 'lib');
mkdirSync(libDir, { recursive: true });

const libs = [
  { pkg: 'chart.js', file: 'dist/chart.umd.min.js', out: 'chart.umd.min.js', name: 'Chart.js' },
  { pkg: 'jspdf', file: 'dist/jspdf.umd.min.js', out: 'jspdf.umd.min.js', name: 'jsPDF' },
  { pkg: 'jspdf-autotable', file: 'dist/jspdf.plugin.autotable.min.js', out: 'jspdf.plugin.autotable.min.js', name: 'jsPDF-AutoTable' }
];

const rows = [];
for (const lib of libs) {
  const pkgDir = join(root, 'node_modules', lib.pkg);
  const pkgJson = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
  let src = readFileSync(join(pkgDir, lib.file), 'utf8');
  // Source maps are not vendored; drop the reference so browsers never request them.
  src = src.replace(/\n?\/\/# sourceMappingURL=\S+\s*$/, '\n');
  writeFileSync(join(libDir, lib.out), src);
  rows.push(`| ${lib.name} | \`${lib.pkg}\` | ${pkgJson.version} | ${pkgJson.license} | \`lib/${lib.out}\` (from \`${lib.file}\`) |`);
  console.log(`vendored ${lib.pkg}@${pkgJson.version} -> lib/${lib.out}`);
}

writeFileSync(join(libDir, 'VERSIONS.md'), `# Vendored libraries

These files are copied unmodified (apart from removing the \`sourceMappingURL\`
comment) from the npm packages by \`npm run vendor\` (\`scripts/vendor.mjs\`).
Each file keeps its original licence header. All three libraries are MIT-licensed.

| Library | npm package | Version | Licence | File |
|---|---|---|---|---|
${rows.join('\n')}

Licence texts: see each project's repository
(https://github.com/chartjs/Chart.js, https://github.com/parallax/jsPDF,
https://github.com/simonbengtsson/jsPDF-AutoTable).
`);
