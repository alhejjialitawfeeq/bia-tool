# BIA Tool

A browser-only Business Impact Analysis (BIA) tool that derives MTPD, suggested RTO, criticality tiers, a ranked priority list and the dependencies of critical activities.

## Overview

BIA Tool helps you run a structured Business Impact Analysis in your browser, informed by ISO 22301:2019 clause 8.2.2, ISO/TS 22317:2021 and the BCI Good Practice Guidelines 2018 (Analysis). You rate how each activity's impact grows over time, and the tool calculates when the disruption becomes intolerable (MTPD), when the activity should be recovered (RTO), how critical it is (tier) and which resources are single points of failure.

It is built for BCM practitioners running quick BIAs for SMEs, for students learning the method, and for anyone who wants to see a finished BIA in under a minute: the first visit opens a fictional logistics company, and a retail bank demo is under **Help ▾ → Advanced settings → Your data**.

It is a static site with no backend. All data stays in your browser.

## Features

- **Organisation and scope**: name, sector, location, assessor, assessment date and scope (currency SAR).
- **Processes**: add, edit, duplicate (" (copy)", " (copy 2)" …) and delete, with live validation.
- **Process editor** with Details, Dependencies, Impact Ratings and Objectives tabs, and a sticky summary of the live MTPD, RTO and tier.
- **Quick add wizard** (default for *Add process*): name, department, owner and an optional template (Customer service, Payroll, Online sales & website operations, Sales & payments, Warehouse / Logistics, Finance, Healthcare / clinic services), then one plain question per time bucket (1–5), the areas hit hardest, optional dependencies, and the result with MTPD, suggested RTO, tier and RPO. Selected areas get the overall rating; the others get 1, except where the template's profile says a category is typically affected (for example Payroll: Reputational = overall − 1); answers never decrease over time. On phones each question is one compact row of 1–5 buttons. *Advanced mode* opens the full editor.
- **Ratings grid** (6 categories × time buckets), coloured with a heat palette, with descriptor tooltips and accessible labels, tap-to-cycle on mobile, a select on desktop, and a **Fill forward** button.
- **Dependencies** (people, IT systems, suppliers, facilities, vital records) as tags with autocomplete. Tags match case-insensitively.
- **Process-to-process dependencies**: *Depends on* (editor and Quick add) records which other processes a process needs. If an upstream process has a longer RTO than the process that needs it, a warning appears in the editor, in Key findings ("Recovery order conflict") and in the report.
- **Required data recovery point**: for each IT system, the strictest RPO of the processes that use it.
- **Owner validation**: per process, a checkbox with the owner's name and date; Key findings and the report show how many processes owners have validated.
- **Prioritized table**: sortable, filterable by department and tier, shown as cards on mobile. Incomplete processes are listed separately.
- **Dashboard**: KPI tiles, tier doughnut, heat map with the MTPD cell outlined, per-process impact-over-time chart with the T line and MTPD marker, and the dependency summary with single point of failure candidates.
- **Validation**: blocking errors and non-blocking warnings, shown inline, in a summary and in the process list.
- **Advanced settings** (under **Help ▾**): collapsed sections with a one-line summary of the current value: unacceptable level T (3/4/5), priority thresholds, time periods (5 to 8; applying new periods clears ratings, and Undo brings them back), editable rating descriptors with "Restore defaults", and **Your data** (save / open a backup file, load a demo, erase all data with one confirmation). Most people never need them.
- **Data**: autosave to localStorage, backup files (JSON) with full schema validation and versioned migrations (older files still open), **Export to Excel (CSV)** (UTF-8 with BOM, so Arabic opens correctly: prioritised table, dependency summary and full ratings matrix). If saved data ever fails to load, it is kept as a backup and a banner offers to download it; it is never overwritten silently.
- **Report** (A4): in English, a PDF (jsPDF) with a cover, scope and context, methodology, results (prioritized table, heat map, tier chart, dependency summary), one sheet per process with its chart, the validation appendix and the disclaimer, with page footers.
- **English and Arabic**: an `EN | عربي` switch in the header translates the whole interface (navigation, buttons, headings, validation messages, the methodology page and the disclaimer). Arabic uses a full right-to-left layout, including tables, lists and charts, and a bundled Arabic font (IBM Plex Sans Arabic, no CDN). The choice is remembered in localStorage. In Arabic, **Print / Save as PDF** opens a print-ready Arabic report with the same sections (charts as images, A4 page header and footer) and the browser's *Save as PDF* produces real Arabic text; the English PDF is still available on the Report page under **Other formats**.
- **Four clear steps**: *Your organization → Your processes → Results → Report*. A step bar on every step page shows where you are (on phones, "Step 2 of 4" with a list that opens on tap), each page opens with "Step n of 4", a title and one sentence, and a **Back / Next** footer (sticky on phones) moves you along. Leaving a half-finished form never asks: it is kept as a draft and offered again.
- **Undo everywhere**: every change (typing, deleting, duplicating, settings, starting a new BIA, opening a backup, erasing) can be undone with the header **Undo** button, the **Undo** in the toast, or Ctrl/⌘+Z (Ctrl/⌘+Shift+Z or Ctrl+Y to redo). The last 30 steps are kept and survive a reload. Deleting a process asks nothing: Undo brings it back with the same id and rank.
- **Back to sample / Restore my previous work**: replacing your data (Start my own BIA, opening a backup, loading a demo over your own work, erasing) keeps the previous data in this browser, and a banner offers **Back to sample** or **Restore my previous work** in one click. Home shows the same offer.
- **Try mode**: the very first visit opens a fictional sample company. A banner says it is a sample you can't break; **Start my own BIA** gives you an empty BIA in one click, and **Reset sample** puts back the original after edits.
- **Report page** (step 4): one big **Download report** button (PDF in English, print-ready report in Arabic), other formats (the other language, Excel CSV, backup file), opening a backup, and a sample PDF.
- **Key findings and executive summary**: plain-language findings generated from the data (what to recover first, shared critical dependencies, single points of failure, recovery capability gaps, tier counts, warnings), on the dashboard and as the PDF's Executive summary page.
- **Plain-language help**: plain labels with the standard term in brackets ("Max. downtime (MTPD)", "Recovery target (RTO)", "Max. data loss (RPO)", "Priority"), a one-line explanation of each under Key findings and the editor summary, "i" tips, and a "Why this tier?" explanation in the editor. The printed report keeps the standard wording.
- **Simple process table**: Rank, Process, Priority, MTPD, RTO and actions by default; **Show all columns** (remembered) adds department, owner, RPO, worst impact and total impact score. Phone cards show the essentials with **More details**.
- **Dependency resilience**: per resource, record whether an alternative/workaround exists and its current recovery capability. A resource with no alternative that supports any Tier 1/2 process is a single point of failure (Unknown = possible SPOF); resources supporting 2+ Tier 1/2 processes are also flagged as shared critical dependencies, and a gap is shown when recovery capability is slower than required.
- **Governance**: approval and version record (shown on the PDF cover, with an overdue-review warning), rating rationale/assumptions per process, and a reason for any RTO override.
- **Guided tour**: never opens by itself; a "New here? Take the 1-minute tour" chip offers it until dismissed, and **Help ▾ → Take the 1-minute tour** restarts it. It points at the step bar, "Why this tier?", Key findings, Undo and the Report page.
- **Accessible and responsive**: keyboard operable throughout (tabs, grid, dialogs, sortable headers, tag inputs), live regions, chart text alternatives and reduced-motion support. Works from 360px wide.

## Methodology summary

Each process is rated 1 (Negligible) to 5 (Severe) in six categories (Financial, Operational, Reputational, Legal/Regulatory, Customer, Health & Safety) at each time bucket (default 1h, 4h, 24h, 72h, 1w, 2w, 30d).

| Item | Rule |
|---|---|
| Complete | Every cell is rated 1 to 5. Otherwise the process is Incomplete and is not ranked or charted. |
| Peak | `peak[b]` = highest rating across categories at bucket `b` |
| MTPD | First bucket where `peak[b] >= T` (T defaults to 4). If none, `> 30d` (beyond the assessment horizon). |
| Suggested RTO | The bucket before the MTPD; 50% of the first bucket if the MTPD is the first bucket; the last bucket if beyond the horizon. Suggested RTO is the previous time step; refine it with the process owner. |
| Effective RTO | The override if set (it must be below the MTPD), otherwise the suggestion. Tagged O or S. |
| Tier | T1 Critical ≤ 4h · T2 High ≤ 24h · T3 Medium ≤ 1 week · T4 Low > 1 week (defaults; editable in Settings) |
| Ranking | MTPD (shortest first) → peak at the MTPD bucket → number of categories ≥ T at the MTPD bucket → cumulative score → name |
| Recovery order conflict | A process depends on another process whose effective RTO is longer than its own (warning). |
| Required data recovery point | Per IT system: the lowest RPO among the processes that use it. |
| SPOF candidate | A resource with no alternative or workaround that supports at least one Tier 1 or Tier 2 process; a resource supporting two or more is a *shared critical dependency* |

The full explanation is on the in-app **Methodology/About** page.

## Screenshots

Dashboard with the fictional sample company: key findings, tiers, heat map and impact chart.

![Dashboard](docs/screenshots/dashboard.png)

Process editor: live MTPD, RTO and tier, "Why this tier?" and the ratings grid.

![Process editor](docs/screenshots/editor.png)

Arabic interface (right-to-left).

![Arabic dashboard](docs/screenshots/dashboard-ar.png)

Prioritized processes as cards on a phone, and the PDF report (cover with the approval record, and the executive summary).

<p>
  <img src="docs/screenshots/processes-mobile.png" alt="Processes on a phone" width="260">
  <img src="docs/screenshots/report.png" alt="PDF report: cover and executive summary" width="520">
</p>

## Run locally

ES modules do not load from `file://`, so serve the folder over HTTP:

```bash
python3 -m http.server 8000
```

or

```bash
npx serve
```

Then open <http://localhost:8000>.

## Run the tests

The unit tests use Node's built-in test runner (Node 18+) and import the pure modules from `js/` directly.

```bash
npm test
```

A browser smoke test (Playwright) loads the sample, opens a process, exports the PDF (must be under 2 MB), runs Quick add with every template, the tour in both languages, *Start your own BIA* and the Arabic print report, checks 360/390 px layouts and runs a basic offline accessibility check (axe-core). Install the exact locked dependencies with `npm ci` first; `npm run test:e2e` needs them:

```bash
npm ci
```

```bash
npx playwright install chromium
```

```bash
npm run test:e2e
```

GitHub Actions runs `npm test` and the smoke test on every pull request (`.github/workflows/test.yml`).

## Releasing (cache busting)

GitHub Pages caches files, so `index.html` gives every asset a version (`?v=…`) and an import map applies the same version to every ES module. This happens automatically: on every push to `main`, `.github/workflows/stamp.yml` stamps the commit SHA and commits `index.html`. After adding a new module, run it locally too so the tests pass:

```bash
npm run stamp
```

`tests/version.test.js` fails if a module is missing from the import map or the CSP hash of the import map is out of date.

GitHub Pages ignores the `?v=` query when it serves a file, so for a few minutes after a deploy a browser can still mix old and new modules. Two safeguards handle this:

- `js/boot.js` (a classic script that runs first) compares the page's version with `version.json`, fetched with `cache: 'no-store'`. If they differ, it shows *A new version is available — reloading…* and reloads once.
- Every lazily loaded feature (PDF, print report, CSV) goes through `loadFeature()` in `js/safe-import.js`. It checks the version first. If a module still fails to load, it refreshes the cached files and reloads once. After that it shows a friendly message, never the raw error.

`tests/versioning.test.js` fails if any import bypasses the import map, if any file is unversioned, or if a dynamic `import()` skips `loadFeature()`.

`npm install` is only needed to refresh the vendored libraries:

```bash
npm install
```

```bash
npm run vendor
```

That copies the UMD builds from `node_modules` into `lib/` and updates `lib/VERSIONS.md`. The site itself never needs npm.

## Deploy on GitHub Pages

1. Push the code to the `main` branch.
2. In the repository, go to **Settings → Pages → Build and deployment**.
3. Under **Source**, choose **Deploy from a branch**. Under **Branch**, choose **main** and **/ (root)**, then **Save**.
4. Open `https://<username>.github.io/bia-tool/`.

All paths are relative and routing is hash-based (`#/dashboard`, `#/processes/{id}`, …), so deep links work under `/bia-tool/`. The empty `.nojekyll` file makes Pages serve the files as they are.

## Tech stack

- Vanilla JavaScript ES modules, HTML and CSS, with no framework and no build step
- [Chart.js](https://www.chartjs.org/) 4, [jsPDF](https://github.com/parallax/jsPDF) 4 and [jsPDF-AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable) 5, vendored in `lib/` (MIT, see `lib/VERSIONS.md`) and loaded only when needed (Chart.js on pages with charts, jsPDF on PDF export)
- [IBM Plex Sans Arabic](https://github.com/IBM/plex) font for the Arabic interface, vendored in `fonts/` (SIL Open Font License 1.1)
- Node's built-in `node:test` for unit tests

The project is laid out as follows:

```
index.html            app entry (CSP, import map, js/app.js)
css/styles.css        styles
js/engine.js          pure calculations, ranking, validation, dependency summary
js/constants.js       categories, buckets, descriptors, tiers, colours, disclaimer
js/demo.js            demo datasets (fictional logistics company and retail bank, English and Arabic)
js/store.js           state, subscribe/notify, debounced autosave
js/storage.js         localStorage, JSON import/export, schema handling, backup of unreadable data
js/migrate.js         versioned schema migrations (pure, tested)
js/csv.js             Excel-compatible CSV export (pure, tested)
js/lib-loader.js      loads lib/*.js on demand
js/boot.js            version guard and recovery from stale or mixed files (classic script, runs first)
js/safe-import.js     loadFeature(): guarded dynamic imports with a friendly message
js/pdf.js             English PDF report (jsPDF is loaded only on export)
js/report-html.js     print-ready HTML report (used for Arabic)
js/print.js           prints the HTML report from a hidden frame
js/wizard.js          Quick add templates and rules (pure, tested)
js/findings.js        key findings and "Why this tier?" (pure, tested)
js/router.js          hash routing
js/i18n/en.js         English UI strings
js/i18n/ar.js         Arabic UI strings (same keys; checked by tests/i18n.test.js)
js/i18n/index.js      language switch, t(), RTL handling
js/ui/*.js            views, components and the guided tour
fonts/                Arabic UI font (woff2, OFL)
tests/*.test.js       unit tests
```

## How this was built

> Built with AI coding assistance (Claude Code). Methodology, business rules, review rounds and acceptance testing were defined and directed by Ali Alhejji.
>
> <span dir="rtl" lang="ar">بُنيت بمساعدة أدوات البرمجة بالذكاء الاصطناعي (Claude Code). المنهجية وقواعد العمل وجولات المراجعة واختبارات القبول من تصميم وإشراف علي آل حجي.</span>

1. **Problem**: SMEs and students need a quick, transparent way to see which activities to recover first after a disruption, and how fast.
2. **Specification**: the calculation rules (MTPD, RTO, tiers, single points of failure), the bilingual interface and the report were written up as requirements first.
3. **Independent review rounds**: a risk manager, a BCM practitioner, QA, a UX specialist and HR each reviewed the tool and listed issues.
4. **Corrections**: each round became a set of fixes with automated tests, accepted by testing the result. For example, the single point of failure rule was corrected from "shared by two or more critical processes" to "no alternative and supports a Tier 1/2 process".

## Privacy

- There is no server: the app is static files.
- Data is stored only in your browser's localStorage (key `bia-tool-v1`).
- There are no analytics, cookies, CDNs or other external requests. The only web font is bundled with the site.
- A Content Security Policy (`<meta>` in `index.html`) only allows the site's own files; the one inline script, the generated import map, is allowed by its exact hash. The print report runs in a sandboxed frame.
- Contact links (author section, footer, tour) only open when you click them.
- Export a JSON file to back up your data or move it to another browser.

## Disclaimer

This tool is an educational and portfolio project. It supports, but does not replace, a professional Business Impact Analysis. Results depend entirely on user-entered ratings and organisation-defined criteria and must be validated by process owners and approved by top management. The methodology is informed by, but not certified against, ISO 22301, ISO/TS 22317 and the BCI Good Practice Guidelines; no standard text is reproduced. The demo organisation and its data are fictional. All data stays in your browser and is never sent to a server.

## Licence

[MIT](LICENSE) © 2026 Ali Alhejji

## Author

<a href="https://ali-alhejji.netlify.app/" target="_blank" rel="noopener noreferrer"><strong>Ali Alhejji</strong></a> | علي آل حجي

Risk Management & Business Continuity student, Imam Abdulrahman Bin Faisal University (IAU). Open to internships and entry-level roles in risk, GRC and business continuity.

- Portfolio: <a href="https://ali-alhejji.netlify.app/" target="_blank" rel="noopener noreferrer">ali-alhejji.netlify.app</a>
- LinkedIn: <a href="https://www.linkedin.com/in/ali-al-hejji-45073037a" target="_blank" rel="noopener noreferrer">ali-al-hejji</a>
- Email: <a href="mailto:alhejjialitawfeeq@gmail.com">alhejjialitawfeeq@gmail.com</a>
- WhatsApp: <a href="https://wa.me/966567787184" target="_blank" rel="noopener noreferrer">wa.me/966567787184</a>
- Telegram channel (RM | ALI TAWFEEQ): <a href="https://t.me/+LrCfQXjUvYdlNDk0" target="_blank" rel="noopener noreferrer">t.me/+LrCfQXjUvYdlNDk0</a>
