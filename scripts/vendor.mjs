// Copies the minified UMD dist files of the vendored libraries from
// node_modules into /lib and writes lib/VERSIONS.md.
// Run with: npm run vendor (after npm install).
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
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

// Arabic UI font (SIL Open Font License 1.1): Arabic subset, woff2, weights 400/600/700.
const fontPkg = join(root, 'node_modules', '@fontsource', 'ibm-plex-sans-arabic');
const fontJson = JSON.parse(readFileSync(join(fontPkg, 'package.json'), 'utf8'));
const fontDir = join(root, 'fonts');
mkdirSync(fontDir, { recursive: true });
for (const w of [400, 600, 700]) {
  const name = `ibm-plex-sans-arabic-arabic-${w}-normal.woff2`;
  copyFileSync(join(fontPkg, 'files', name), join(fontDir, name));
  console.log(`vendored font -> fonts/${name}`);
}
copyFileSync(join(fontPkg, 'LICENSE'), join(fontDir, 'OFL-IBM-Plex-Sans-Arabic.txt'));
rows.push(`| IBM Plex Sans Arabic (font) | \`@fontsource/ibm-plex-sans-arabic\` | ${fontJson.version} | OFL-1.1 | \`fonts/*.woff2\` (Arabic subset, 400/600/700) |`);

writeFileSync(join(libDir, 'VERSIONS.md'), `# Vendored libraries

These files are copied unmodified (apart from removing the \`sourceMappingURL\`
comment) from the npm packages, and the Arabic UI font files are copied to \`fonts/\`, by \`npm run vendor\` (\`scripts/vendor.mjs\`).
Each file keeps its original licence header. The three libraries are MIT-licensed; the font is
licensed under the SIL Open Font License 1.1 (\`fonts/OFL-IBM-Plex-Sans-Arabic.txt\`).

| Library | npm package | Version | Licence | File |
|---|---|---|---|---|
${rows.join('\n')}

Licence texts: see each project's repository
(https://github.com/chartjs/Chart.js, https://github.com/parallax/jsPDF,
https://github.com/simonbengtsson/jsPDF-AutoTable).
`);
