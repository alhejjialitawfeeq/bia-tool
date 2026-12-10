// Print-optimised HTML report (A4), in any UI language. Used for Arabic,
// where jsPDF's standard fonts cannot render Arabic script: the browser lays
// the text out with real Arabic shaping and "Save as PDF" in the print dialog
// produces the file. Same sections as the English PDF (pdf.js): cover with
// approval block, executive summary, scope, methodology, results, appendices.
//
// buildReportHtml() is pure apart from the optional chart images, which the
// caller renders (charts need a DOM canvas) and passes in.

import { CATEGORIES, SCALE, TIERS, HEAT_COLORS, DEPENDENCY_TYPES, CITATIONS, CURRENCY } from './constants.js';
import { rankProcesses, computeMetrics, validateProcess, validateOrganization, dependencySummary, contrastText, tierInfo, tierParams, upstreamIds, ownerValidated } from './engine.js';
import { tMtpd, tIssue, descriptorText } from './i18n/index.js';
import { keyFindings, findingText, depFlags } from './findings.js';

const esc = (v) =>
  String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** User-entered text: shown exactly as typed, direction from its own content. */
const user = (v, fallback = '-') => (v === null || v === undefined || String(v).trim() === '' ? esc(fallback) : `<bdi dir="auto">${esc(v)}</bdi>`);
/** Dates and other Latin-only values stay left-to-right inside Arabic text. */
const ltr = (v) => (v ? `<span dir="ltr">${esc(v)}</span>` : '-');

function kv(rows) {
  return `<table class="kv"><tbody>${rows.map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${v}</td></tr>`).join('')}</tbody></table>`;
}

function table(head, rows, cls = '') {
  return `<table class="grid ${cls}"><thead><tr>${head.map((x) => `<th scope="col">${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${r.join('')}</tr>`)
    .join('')}</tbody></table>`;
}

const td = (html, attrs = '') => `<td${attrs ? ` ${attrs}` : ''}>${html}</td>`;

function tierCell(tr, tier) {
  const t = tierInfo(tier);
  return t ? td(esc(tr(`tier.${tier}`)), `class="tier" style="background:${t.bg};color:${t.fg}"`) : td('-');
}

function ratingCell(v, outlined = false) {
  const bg = HEAT_COLORS[v] || HEAT_COLORS[0];
  return td(v ? String(v) : '-', `class="rate${outlined ? ' mtpd' : ''}" style="background:${bg};color:${contrastText(bg)}"`);
}

function rtoText(tr, m) {
  return m.rtoSource === 'O' ? `${tr.hours(m.effectiveRto)} <span class="tag">${esc(tr('rto.manual'))}</span>` : tr.hours(m.effectiveRto);
}

/**
 * Full HTML document for the report.
 * @param {object} state  app state
 * @param {Function} tr   translator(lang)
 * @param {object} opts   { today: 'yyyy-mm-dd', fontBase: URL for fonts/, charts: { doughnut, impact: { [processId]: dataUrl } },
 *                         printButton: label of a "Print" button on screen (the report in its own tab, on phones) }
 */
export function buildReportHtml(state, tr, { today, fontBase = 'fonts/', charts = {}, printButton = '' } = {}) {
  const s = state.settings;
  const org = state.organization;
  const buckets = s.buckets;
  const rtl = tr.rtl;
  const sep = rtl ? '، ' : ', ';
  const { ranked, incomplete } = rankProcesses(state.processes, s);
  const ap = org.approval || {};
  const overdue = validateOrganization(org, today).warnings.some((w) => w.code === 'REVIEW_OVERDUE');
  const title = tr('rep.title');
  const parts = [];

  // ------------------------------------------------------------ Cover
  parts.push(`<section class="cover">
  <p class="cover-org">${user(org.name, tr('rep.noOrg'))}</p>
  <h1>${esc(title)}</h1>
  <div class="cover-rule"></div>
  ${kv([
    [tr('org.name'), user(org.name)],
    [tr('org.assessor'), user(org.assessor)],
    [tr('org.date'), ltr(org.assessmentDate)]
  ])}
  <h2>${esc(tr('ap.title'))}</h2>
  ${kv([
    [tr('ap.version'), user(ap.version)],
    [tr('ap.status'), esc(ap.status === 'draft' && ap.changedSince ? tr('ap.status.changed', { v: ap.changedSince }) : tr(`ap.status.${ap.status || 'draft'}`))],
    [tr('ap.preparedBy'), user(ap.preparedBy)],
    [tr('ap.approvedBy'), user(ap.approvedBy)],
    [tr('ap.approverRole'), user(ap.approverRole)],
    [tr('ap.approvalDate'), ltr(ap.approvalDate)],
    [tr('ap.nextReview'), ap.nextReviewDate ? `${ltr(ap.nextReviewDate)}${overdue ? ` <strong class="warn">${esc(tr('rep.overdue'))}</strong>` : ''}` : '-']
  ])}
</section>`);

  // ------------------------------------------------------------ Executive summary
  const findings = keyFindings(state, today).map((f) => findingText(f, tr));
  parts.push(`<section class="page">
  <h2 class="h1">${esc(tr('rep.exec'))}</h2>
  <p class="muted">${esc(tr('rep.execIntro'))}</p>
  ${findings.length ? `<ul class="findings">${findings.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p>${esc(tr('rep.noProcesses'))}</p>`}
  ${
    ranked.length
      ? `<h3>${esc(tr('dash.priority'))}</h3>${table(
          [tr('col.rank'), tr('col.process'), tr('col.mtpd'), tr('col.rto'), tr('col.tier')],
          ranked.map((e) => [td(String(e.rank), 'class="num"'), td(user(e.process.name)), td(esc(tMtpd(e.metrics, buckets, tr)), 'class="num"'), td(rtoText(tr, e.metrics), 'class="num"'), tierCell(tr, e.metrics.tier)])
        )}`
      : ''
  }
  <p class="small muted">${esc(tr('rep.legend'))} ${esc(tr('term.tier', tierParams(s)))}</p>
</section>`);

  // ------------------------------------------------------------ 1. Scope
  parts.push(`<section class="page">
  <h2 class="h1">1. ${esc(tr('rep.scope'))}</h2>
  ${kv([
    [tr('org.name'), user(org.name)],
    [tr('org.sector'), org.sector ? esc(tr(`sector.${org.sector}`)) : '-'],
    [tr('org.location'), user(org.location)],
    [tr('org.assessor'), user(org.assessor)],
    [tr('org.date'), ltr(org.assessmentDate)],
    [tr('org.currency'), esc(CURRENCY)],
    [tr('rep.assessed'), esc(tr('rep.assessedValue', { n: state.processes.length, c: ranked.length, i: incomplete.length }))]
  ])}
  <h3>${esc(tr('org.scope'))}</h3>
  <p>${user(org.scope, tr('rep.noScope'))}</p>

  <h2 class="h1">2. ${esc(tr('rep.method'))}</h2>
  <p>${esc(tr('about.methodIntro', { n: CATEGORIES.length, cats: CATEGORIES.map((c) => tr(`cat.${c.key}`)).join(sep), buckets: buckets.map((b) => tr.hours(b)).join(sep) }))}</p>
  ${kv([
    [tr('rep.threshold'), esc(`${s.threshold} (${tr(`scale.${s.threshold}`)})`)],
    [tr('rep.scale'), esc(SCALE.map((x) => `${x.value} ${tr(`scale.${x.value}`)}`).join(sep))]
  ])}
  <h3>${esc(tr('rep.descriptors'))}</h3>
  ${table(
    [tr('col.category'), ...SCALE.map((x) => `${x.value} ${tr(`scale.${x.value}`)}`)],
    CATEGORIES.map((c) => [td(esc(tr(c.key === 'financial' ? 'cat.financialSar' : `cat.${c.key}`)), 'class="rowhead"'), ...SCALE.map((x) => td(user(descriptorText(s.descriptors, c.key, x.value - 1, tr))))]),
    'small'
  )}
  <h3>${esc(tr('rep.rules'))}</h3>
  <ol class="rules">
    <li><strong>${esc(tr('about.mtpd'))}</strong> ${esc(tr('about.mtpdRule', { t: s.threshold, beyond: tr('mtpd.beyond', { lastHours: buckets[buckets.length - 1] }) }))}</li>
    <li><strong>${esc(tr('about.rto'))}</strong> ${esc(tr('about.rtoRule'))}<br><em>${esc(tr('about.rtoGranularity'))}</em></li>
    <li><strong>${esc(tr('about.tier'))}</strong> ${esc(tr('about.tierRule', tierParams(s)))}</li>
    <li><strong>${esc(tr('about.ranking'))}</strong> ${esc(tr('about.rankingRule'))}</li>
    <li><strong>${esc(tr('about.deps'))}</strong> ${esc(tr('about.depsRule'))}</li>
  </ol>
  <h3>${esc(tr('lim.title'))}</h3>
  <ul>${['lim.step', 'lim.rto', 'lim.subjective'].map((k) => `<li>${esc(tr(k))}</li>`).join('')}</ul>
  <p class="small muted"><strong>${esc(tr('lim.regionalTitle'))}</strong> ${esc(tr('lim.regional'))}</p>
  <p class="small muted">${esc(tr('about.refIntro'))} <span dir="ltr" lang="en">${esc(CITATIONS.join('; '))}</span></p>
</section>`);

  // ------------------------------------------------------------ 3. Results
  const res = [`<section class="page"><h2 class="h1">3. ${esc(tr('dash.results'))}</h2>`];
  if (!ranked.length) res.push(`<p>${esc(tr('dash.resultsEmptyText'))}</p>`);
  else {
    res.push(
      `<h3>${esc(tr('rep.prioritized'))}</h3>`,
      table(
        [tr('col.rank'), tr('col.process'), tr('col.department'), tr('col.owner'), tr('col.mtpd'), tr('col.rto'), tr('col.rpo'), tr('col.tier')],
        ranked.map((e) => [
          td(String(e.rank), 'class="num"'),
          td(user(e.process.name)),
          td(user(e.process.department)),
          td(user(e.process.owner)),
          td(esc(tMtpd(e.metrics, buckets, tr)), 'class="num"'),
          td(rtoText(tr, e.metrics), 'class="num"'),
          td(e.process.rpoHours === null ? '-' : esc(tr.hours(e.process.rpoHours)), 'class="num"'),
          tierCell(tr, e.metrics.tier)
        ]),
        'small'
      )
    );
  }
  if (incomplete.length) {
    res.push(`<h3>${esc(tr('rep.incomplete'))}</h3>`, table([tr('col.process'), tr('col.department'), tr('col.owner')], incomplete.map((e) => [td(user(e.process.name)), td(user(e.process.department)), td(user(e.process.owner))])));
  }
  if (ranked.length) {
    res.push(
      `<div class="keep"><h3>${esc(tr('dash.heat'))}</h3>`,
      table(
        ['#', tr('col.process'), ...buckets.map((b) => tr.axis(b))],
        ranked.map((e) => [td(String(e.rank), 'class="num"'), td(user(e.process.name)), ...e.metrics.peaks.map((v, i) => ratingCell(v, e.metrics.mtpdIndex === i))]),
        'heat'
      ),
      `<p class="small muted">${esc(tr('dash.heatHint'))}</p></div>`
    );
    const counts = [0, 0, 0, 0];
    for (const e of ranked) counts[e.metrics.tier - 1] += 1;
    res.push(
      `<div class="keep"><h3>${esc(tr('rep.byTier'))}</h3>`,
      charts.doughnut ? `<img class="chart chart-doughnut" src="${charts.doughnut}" alt="${esc(tr('rep.byTier'))}">` : '',
      `<p>${TIERS.map((t, i) => `${esc(tr(`tier.${t.id}`))}: ${counts[i]}`).join(' &nbsp;|&nbsp; ')}</p></div>`
    );
  }
  res.push(`<h3>${esc(tr('rep.deps'))}</h3>`);
  for (const type of dependencySummary(state.processes, s, state.resources)) {
    const typeLabel = tr(`dep.${type.key}`);
    res.push(`<h4>${esc(typeLabel)}</h4>`);
    if (!type.rows.length) {
      res.push(`<p class="small muted">${esc(tr('deps.none', { type: typeLabel }))}</p>`);
      continue;
    }
    res.push(
      table(
        [tr('deps.col.dependency'), tr('rep.depNo'), tr('deps.col.tier'), tr('deps.col.rto'), ...(type.key === 'itSystems' ? [tr('deps.col.rpo')] : []), tr('deps.col.alt'), tr('deps.col.cap'), tr('deps.col.gap'), tr('deps.col.processes')],
        type.rows.map((r) => {
          const flags = depFlags(r, tr);
          return [
            td(`<strong>${user(r.name)}</strong>${flags.map((f) => `<br><span class="flag${r.spof || r.possibleSpof ? ' warn' : ''}">${esc(f)}</span>`).join('')}`),
            td(String(r.count), 'class="num"'),
            r.highestTier ? tierCell(tr, r.highestTier) : td('-'),
            td(r.minRto === null ? '-' : esc(tr.hours(r.minRto)), 'class="num"'),
            ...(type.key === 'itSystems' ? [td(r.minRpo === null ? '-' : esc(tr.hours(r.minRpo)), 'class="num"')] : []),
            td(esc(tr(`alt.${r.alternative}`))),
            td(r.capabilityHours === null ? '-' : esc(tr.hours(r.capabilityHours)), 'class="num"'),
            td(r.gap ? `<strong class="warn">${esc(tr('deps.gapYes', { h: tr.hours(r.gapHours) }))}</strong>` : r.capabilityHours === null || r.minRto === null ? '-' : esc(tr('deps.gapNo'))),
            td(r.processes.map((p) => `${user(p.name)}${p.complete ? '' : ` (${esc(tr('common.incomplete'))})`}`).join('<br>'))
          ];
        }),
        'small'
      )
    );
  }
  res.push('</section>');
  parts.push(res.join('\n'));

  // ------------------------------------------------------------ Appendix A
  const ordered = [...ranked.map((e) => e.process), ...incomplete.map((e) => e.process)];
  ordered.forEach((p, i) => {
    const m = computeMetrics(p, s);
    const rank = ranked.find((e) => e.process.id === p.id);
    const rto = !m.complete
      ? esc(tr('common.incomplete'))
      : m.rtoSource === 'O'
        ? `${esc(tr.hours(m.effectiveRto))} (${esc(tr('rto.override'))}; ${esc(tr('rto.suggested'))} ${esc(tr.hours(m.suggestedRto))})`
        : `${esc(tr.hours(m.effectiveRto))} (${esc(tr('rto.suggested'))})`;
    parts.push(`<section class="page process">
  ${i === 0 ? `<h2 class="h1">${esc(tr('rep.appA'))}</h2>` : ''}
  <h3 class="proc-title">${rank ? `${rank.rank}. ` : ''}${user(p.name)}</h3>
  ${kv([
    [tr('f.department'), user(p.department)],
    [tr('f.owner'), user(p.owner)],
    [tr('f.description'), user(p.description)],
    [tr('col.status'), esc(tr(m.complete ? 'common.complete' : 'common.incomplete'))],
    [tr('col.mtpd'), esc(tMtpd(m, buckets, tr))],
    [tr('col.rto'), rto],
    ...(m.complete && m.rtoSource === 'O' ? [[tr('f.rtoReason'), user(p.rtoReason)]] : []),
    [tr('col.tier'), m.complete ? esc(tr(`tier.${m.tier}`)) : esc(tr('common.incomplete'))],
    [tr('col.rpo'), p.rpoHours === null ? esc(tr('common.notSet')) : esc(tr.hours(p.rpoHours))],
    [tr('term.mbcoShort'), user(p.mbco)],
    [tr('f.dependsOn'), upstreamIds(p, state.processes).map((id) => user(state.processes.find((x) => x.id === id).name)).join(sep) || '-'],
    [tr('rep.validated'), ownerValidated(p) ? esc(tr('rep.validatedYes', { by: p.ownerValidation.by, date: p.ownerValidation.date })) : esc(tr('rep.validatedNo'))],
    [tr('col.cumulative'), String(m.cumulative)],
    [tr('f.rationale'), user(p.rationale)],
    [tr('f.notes'), user(p.notes)]
  ])}
  <h4>${esc(tr('tab.ratings'))}</h4>
  ${table(
    [tr('col.category'), ...buckets.map((b) => tr.axis(b))],
    CATEGORIES.map((c) => [
      td(esc(tr(`cat.${c.key}`)), 'class="rowhead"'),
      ...p.ratings[c.key].map((v, b) => ratingCell(v, m.complete && m.mtpdIndex === b && v >= s.threshold))
    ]),
    'heat'
  )}
  ${charts.impact && charts.impact[p.id] ? `<h4>${esc(tr('dash.impact'))}</h4><img class="chart chart-impact" src="${charts.impact[p.id]}" alt="${esc(tr('dash.impact'))}">` : ''}
  <h4>${esc(tr('tab.dependencies'))}</h4>
  ${kv(DEPENDENCY_TYPES.map((d) => [tr(`dep.${d.key}`), p.dependencies[d.key].length ? p.dependencies[d.key].map((x) => user(x)).join(sep) : '-']))}
</section>`);
  });

  // ------------------------------------------------------------ Appendix B + disclaimer
  const warn = [];
  for (const p of ordered) {
    const v = validateProcess(p, state);
    if (!v.errors.length && !v.warnings.length) continue;
    warn.push(
      `<h4>${user(p.name)}</h4>`,
      table(
        [tr('rep.type'), tr('rep.message')],
        [...v.errors.map((e) => [td(`<strong class="err">${esc(tr('rep.error'))}</strong>`), td(esc(tIssue(e, tr)))]), ...v.warnings.map((w) => [td(`<strong class="warn">${esc(tr('rep.warning'))}</strong>`), td(esc(tIssue(w, tr)))])],
        'small'
      )
    );
  }
  parts.push(`<section class="page">
  <h2 class="h1">${esc(tr('rep.appB'))}</h2>
  ${warn.length ? warn.join('\n') : `<p>${esc(tr('find.noWarnings'))}</p>`}
  <h2 class="h1">${esc(tr('about.disclaimerTitle'))}</h2>
  <p>${esc(tr('disclaimer'))}</p>
</section>`);

  const fontFace = [400, 600, 700]
    .map((w) => `@font-face{font-family:'IBM Plex Sans Arabic';font-weight:${w};src:url('${fontBase}ibm-plex-sans-arabic-arabic-${w}-normal.woff2') format('woff2');unicode-range:U+0600-06FF,U+0750-077F,U+08A0-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200F;}`)
    .join('\n');
  const footerLeft = tr('rep.footer', { date: today });
  return `<!DOCTYPE html>
<html lang="${tr.lang}" dir="${rtl ? 'rtl' : 'ltr'}">
<head>
<meta charset="utf-8">
${printButton ? '<meta name="viewport" content="width=device-width, initial-scale=1">\n' : ''}<title>${esc(`${title} - ${org.name || ''}`)}</title>
<style>
${fontFace}
@page {
  size: A4; margin: 16mm 14mm 18mm;
  @top-center { content: "${cssString(`${title} · ${org.name || ''}`)}"; font: 8pt 'IBM Plex Sans Arabic', system-ui, sans-serif; color: #5b6472; }
  @bottom-left { content: "${cssString(rtl ? '' : footerLeft)}"; font: 8pt 'IBM Plex Sans Arabic', system-ui, sans-serif; color: #5b6472; }
  @bottom-right { content: "${cssString(rtl ? footerLeft : '')}"; font: 8pt 'IBM Plex Sans Arabic', system-ui, sans-serif; color: #5b6472; }
  @bottom-center { content: "\\2066" counter(page) " / " counter(pages) "\\2069"; font: 8pt system-ui, sans-serif; color: #5b6472; }
}
@page :first { @top-center { content: none; } }
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 10pt/1.55 'IBM Plex Sans Arabic', system-ui, 'Segoe UI', Roboto, Arial, sans-serif; color: #1f2937; }
h1, h2, h3, h4 { color: #1f3a5f; line-height: 1.3; break-after: avoid; page-break-after: avoid; }
h1 { font-size: 24pt; margin: 0 0 4mm; }
.h1 { font-size: 15pt; border-bottom: 1.2pt solid #1f3a5f; padding-bottom: 1.5mm; margin: 0 0 4mm; }
h3 { font-size: 12pt; margin: 6mm 0 2mm; }
h4 { font-size: 10.5pt; margin: 4mm 0 1.5mm; }
.page { break-before: page; page-break-before: always; }
.cover { padding-top: 45mm; }
.cover-org { font-size: 13pt; color: #5b6472; margin: 0 0 6mm; }
.cover-rule { width: 60mm; border-top: 2pt solid #1f3a5f; margin: 0 0 10mm; }
.cover h2 { margin-top: 12mm; font-size: 12.5pt; }
table { border-collapse: collapse; width: 100%; margin: 1mm 0 3mm; }
.kv th { text-align: start; color: #5b6472; font-weight: 600; width: 45mm; padding: 1mm 0; vertical-align: top; padding-inline-end: 4mm; }
.kv td { padding: 1mm 0; vertical-align: top; }
.grid th { background: #1f3a5f; color: #fff; font-weight: 600; text-align: start; }
.grid th, .grid td { border: 0.5pt solid #d9dde3; padding: 1.2mm 1.6mm; vertical-align: top; }
.grid tbody tr:nth-child(even) td:not(.rate):not(.tier) { background: #f7f8fa; }
.grid tr { break-inside: avoid; page-break-inside: avoid; }
.small, .grid.small { font-size: 8.5pt; }
.num, .rate { text-align: center; white-space: nowrap; }
.rate { font-weight: 700; }
.rate.mtpd { outline: 1.6pt solid #111827; outline-offset: -2pt; }
.heat th:not(:nth-child(-n+2)) { text-align: center; }
.tier { font-weight: 700; white-space: nowrap; }
.rowhead { font-weight: 600; }
.tag { border: 0.5pt solid #5b6472; border-radius: 2pt; padding: 0 1mm; font-size: 7.5pt; }
.muted { color: #5b6472; }
.warn { color: #8a3b00; }
.err { color: #b3261e; }
.flag { font-size: 7.5pt; }
.findings li { margin-bottom: 1.5mm; }
.rules li { margin-bottom: 1.5mm; }
code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 9pt; }
.chart { display: block; max-width: 100%; margin: 2mm auto; }
.chart-doughnut { width: 110mm; }
.chart-impact { width: 100mm; }
.process .kv th, .process .kv td { padding: 0.5mm 0; }
.process .heat td, .process .heat th { padding: 0.8mm 1.4mm; }
.process h4 { margin: 2.5mm 0 1mm; }
.keep { break-inside: avoid; page-break-inside: avoid; }
.process { font-size: 8.5pt; }
.process .kv th { width: 50mm; }
@media screen { body { max-width: 190mm; margin: 0 auto; padding: 10mm; } }
${printButton ? `.print-bar { position: sticky; top: 0; z-index: 1; display: flex; justify-content: center; padding: 3mm 0; background: #fff; border-bottom: 0.5pt solid #d9dde3; margin-bottom: 4mm; }
.print-btn { font: 600 13pt 'IBM Plex Sans Arabic', system-ui, sans-serif; color: #fff; background: #1f3a5f; border: 0; border-radius: 6px; padding: 10px 22px; min-height: 44px; cursor: pointer; }
@media screen { body { max-width: none; padding: 0 4mm 10mm; } table.grid { display: block; overflow-x: auto; } }
@media print { .print-bar { display: none !important; } }` : ''}
</style>
</head>
<body>
${printButton ? `<div class="print-bar"><button type="button" class="print-btn" id="bia-print-btn">${esc(printButton)}</button></div>\n` : ''}${parts.join('\n')}
</body>
</html>`;
}

function cssString(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ');
}
