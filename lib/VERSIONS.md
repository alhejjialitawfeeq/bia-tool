# Vendored libraries

These files are copied unmodified (apart from removing the `sourceMappingURL`
comment) from the npm packages by `npm run vendor` (`scripts/vendor.mjs`).
Each file keeps its original licence header. All three libraries are MIT-licensed.

| Library | npm package | Version | Licence | File |
|---|---|---|---|---|
| Chart.js | `chart.js` | 4.6.2 | MIT | `lib/chart.umd.min.js` (from `dist/chart.umd.min.js`) |
| jsPDF | `jspdf` | 2.5.2 | MIT | `lib/jspdf.umd.min.js` (from `dist/jspdf.umd.min.js`) |
| jsPDF-AutoTable | `jspdf-autotable` | 3.8.4 | MIT | `lib/jspdf.plugin.autotable.min.js` (from `dist/jspdf.plugin.autotable.min.js`) |

Licence texts: see each project's repository
(https://github.com/chartjs/Chart.js, https://github.com/parallax/jsPDF,
https://github.com/simonbengtsson/jsPDF-AutoTable).
