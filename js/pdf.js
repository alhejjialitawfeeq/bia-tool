// PDF report (jsPDF + AutoTable, A4 portrait). Uses window.jspdf.jsPDF.

import { CATEGORIES, SCALE, TIERS, HEAT_COLORS, DEPENDENCY_TYPES, DISCLAIMER, CITATIONS, CURRENCY } from './constants.js';
import { depFlags } from './findings.js';
import { rankProcesses, computeMetrics, validateProcess, validateOrganization, dependencySummary, formatHours, formatMtpd, contrastText, tierInfo, slugify, tierParams, upstreamIds, ownerValidated } from './engine.js';
import { impactChartConfig, doughnutConfig, renderOffscreen, tierCounts } from './ui/charts.js';
import { downloadBlob, todayISO } from './storage.js';
import { translator } from './i18n/index.js';
import { keyFindings, findingText } from './findings.js';

// The report is always English: standard jsPDF fonts cannot render Arabic script.
const EN = translator('en');

const ARABIC_RUN = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:[\s\u060C\u061B\u061F\u0640.,:;()\-\d]*[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+)*/g;

const PAGE_W = 210;
const PAGE_H = 297;
const M = 15; // margin
const CONTENT_W = PAGE_W - 2 * M;
const BOTTOM = PAGE_H - 18;
const PRIMARY = [31, 58, 95];
const TEXT = [31, 41, 55];
const MUTED = [91, 100, 114];

/**
 * Standard jsPDF fonts only cover WinAnsi. Replace common symbols with ASCII
 * equivalents and drop anything outside Latin-1 so nothing renders as garbage.
 */
export function pdfText(value) {
  return String(value === null || value === undefined ? '' : value)
    .replace(ARABIC_RUN, '[Arabic text]')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/→/g, '->')
    .replace(/[–—−]/g, '-')
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/…/g, '...')
    .replace(/•/g, '-')
    .replace(/∞/g, 'infinity')
    .replace(/ /g, ' ')
    .replace(/[^\x09\x0a\x0d\x20-\x7e\xa0-\xff]/g, '?');
}

function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const loaded = new Map();

/** Injects a classic <script> once and resolves when it has loaded. */
function loadScript(src) {
  if (!loaded.has(src)) {
    loaded.set(
      src,
      new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = src;
        el.async = false;
        el.onload = () => resolve();
        el.onerror = () => {
          loaded.delete(src);
          reject(new Error(`Could not load ${src}`));
        };
        document.head.append(el);
      })
    );
  }
  return loaded.get(src);
}

/** jsPDF and AutoTable are only downloaded when a report is exported. */
export async function loadPdfLibraries() {
  const v = document.documentElement.dataset.version;
  const q = v ? `?v=${v}` : '';
  if (!(window.jspdf && window.jspdf.jsPDF)) await loadScript(`lib/jspdf.umd.min.js${q}`);
  await loadScript(`lib/jspdf.plugin.autotable.min.js${q}`);
}

export async function generatePdf(state) {
  await loadPdfLibraries();
  if (!window.jspdf || !window.jspdf.jsPDF) throw new Error('jsPDF failed to load.');
  const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait', compress: true });
  if (typeof doc.autoTable !== 'function') throw new Error('jsPDF-AutoTable failed to load.');

  const s = state.settings;
  const org = state.organization;
  const buckets = s.buckets;
  const { ranked, incomplete } = rankProcesses(state.processes, s);
  const generated = todayISO();
  let y = M;

  // ------------------------------------------------------------ helpers
  const setText = (size, style = 'normal', color = TEXT) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };

  const ensure = (h) => {
    if (y + h > BOTTOM) {
      doc.addPage();
      y = M;
    }
  };

  const heading = (text, level = 1) => {
    const size = level === 1 ? 16 : level === 2 ? 12.5 : 11;
    ensure(size * 0.6 + 8);
    if (level === 1) y += 2;
    setText(size, 'bold', PRIMARY);
    doc.text(pdfText(text), M, y + size * 0.35);
    y += size * 0.45 + (level === 1 ? 5 : 3.5);
    if (level === 1) {
      doc.setDrawColor(...PRIMARY);
      doc.setLineWidth(0.4);
      doc.line(M, y - 3, PAGE_W - M, y - 3);
    }
  };

  const para = (text, { size = 10, style = 'normal', color = TEXT, gap = 2.5 } = {}) => {
    setText(size, style, color);
    const lines = doc.splitTextToSize(pdfText(text), CONTENT_W);
    const lh = size * 0.42;
    for (const line of lines) {
      ensure(lh);
      doc.text(line, M, y + lh * 0.8);
      y += lh;
    }
    y += gap;
  };

  const bullets = (items, size = 10) => {
    setText(size);
    const lh = size * 0.42;
    for (const item of items) {
      const lines = doc.splitTextToSize(pdfText(item), CONTENT_W - 5);
      lines.forEach((line, i) => {
        ensure(lh);
        if (i === 0) doc.text('-', M + 1, y + lh * 0.8);
        doc.text(line, M + 5, y + lh * 0.8);
        y += lh;
      });
      y += 0.8;
    }
    y += 1.5;
  };

  const baseTable = {
    margin: { left: M, right: M, bottom: 20, top: M },
    styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 1.8, textColor: TEXT, lineColor: [217, 221, 227], lineWidth: 0.2, overflow: 'linebreak' },
    headStyles: { fillColor: PRIMARY, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [247, 248, 250] },
    theme: 'grid',
    rowPageBreak: 'avoid'
  };

  const table = (opts) => {
    ensure(18);
    const clean = (rows) => rows.map((r) => r.map((c) => (c && typeof c === 'object' ? { ...c, content: pdfText(c.content) } : pdfText(c))));
    doc.autoTable({
      ...baseTable,
      ...opts,
      styles: { ...baseTable.styles, ...(opts.styles || {}) },
      head: opts.head ? clean(opts.head) : undefined,
      body: clean(opts.body),
      startY: y
    });
    y = doc.lastAutoTable.finalY + 5;
  };

  const kvTable = (rows, compact = false) =>
    table({
      body: rows,
      theme: 'plain',
      styles: { fontSize: compact ? 8.5 : 9.5, cellPadding: compact ? 0.9 : 1.6 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 48, textColor: MUTED } },
      alternateRowStyles: {}
    });

  const tierCellStyle = (data, tierId) => {
    const t = tierInfo(tierId);
    if (!t) return;
    data.cell.styles.fillColor = hexToRgb(t.bg);
    data.cell.styles.textColor = hexToRgb(t.fg);
    data.cell.styles.fontStyle = 'bold';
  };

  const ratingCellStyle = (data, v) => {
    const bg = HEAT_COLORS[v] || HEAT_COLORS[0];
    data.cell.styles.fillColor = hexToRgb(bg);
    data.cell.styles.textColor = hexToRgb(contrastText(bg));
    data.cell.styles.halign = 'center';
    data.cell.styles.fontStyle = 'bold';
  };

  const image = (dataUrl, w, h) => {
    ensure(h + 4);
    doc.addImage(dataUrl, 'JPEG', M + (CONTENT_W - w) / 2, y, w, h, undefined, 'FAST');
    y += h + 4;
  };

  // ------------------------------------------------------------ Cover
  doc.setFillColor(...PRIMARY);
  doc.rect(0, 0, PAGE_W, 8, 'F');
  y = 80;
  setText(12, 'normal', MUTED);
  doc.text(pdfText(org.name || 'Organisation name not set'), M, y);
  y += 14;
  setText(26, 'bold', PRIMARY);
  doc.text('Business Impact Analysis Report', M, y);
  y += 16;
  doc.setDrawColor(...PRIMARY);
  doc.setLineWidth(0.8);
  doc.line(M, y, M + 60, y);
  y += 14;
  setText(12, 'normal', TEXT);
  const coverRows = [
    ['Organisation', org.name || '-'],
    ['Assessor', org.assessor || '-'],
    ['Assessment date', org.assessmentDate || '-']
  ];
  for (const [k, v] of coverRows) {
    setText(10, 'bold', MUTED);
    doc.text(pdfText(k), M, y);
    setText(12, 'normal', TEXT);
    doc.text(pdfText(v), M + 45, y);
    y += 9;
  }

  // Approval and version record
  const ap = org.approval || {};
  const STATUS = { draft: 'Draft', review: 'Under review', approved: 'Approved' };
  const overdue = validateOrganization(org, generated).warnings.some((w) => w.code === 'REVIEW_OVERDUE');
  y += 10;
  heading('Approval and version record', 2);
  kvTable([
    ['BIA version', ap.version || '-'],
    ['Status', ap.status === 'draft' && ap.changedSince ? EN('ap.status.changed', { v: ap.changedSince }) : STATUS[ap.status] || 'Draft'],
    ['Prepared by', ap.preparedBy || '-'],
    ['Approved by', [ap.approvedBy, ap.approverRole].filter(Boolean).join(', ') || '-'],
    ['Approval date', ap.approvalDate || '-'],
    ['Next review date', ap.nextReviewDate ? `${ap.nextReviewDate}${overdue ? ' (OVERDUE: review and re-approve)' : ''}` : '-']
  ]);

  // ------------------------------------------------------------ Executive summary
  doc.addPage();
  y = M;
  heading('Executive summary');
  para('Key findings, generated from the ratings and dependencies in this assessment:', { color: MUTED });
  const findings = keyFindings(state, generated).map((f) => findingText(f, EN));
  if (findings.length) bullets(findings, 10.5);
  else para('No processes have been assessed yet.');
  if (ranked.length) {
    heading('Recovery priorities', 2);
    table({
      head: [['Rank', 'Process', 'MTPD', 'Target RTO', 'Tier']],
      body: ranked.map((e) => [String(e.rank), e.process.name, formatMtpd(e.metrics, buckets), `${formatHours(e.metrics.effectiveRto)} ${e.metrics.rtoSource}`, tierInfo(e.metrics.tier).label]),
      columnStyles: { 0: { halign: 'center', cellWidth: 12 }, 2: { cellWidth: 20, halign: 'center' }, 3: { cellWidth: 24, halign: 'center' }, 4: { cellWidth: 26 } },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 4) tierCellStyle(data, ranked[data.row.index].metrics.tier);
      }
    });
  }
  para(`${EN('rep.legend')} ${EN('term.tier', tierParams(s))}`, { size: 8.5, color: MUTED });

  // ------------------------------------------------------------ Scope & Context
  doc.addPage();
  y = M;
  heading('1. Scope & Context');
  kvTable([
    ['Organisation', org.name || '-'],
    ['Sector', org.sector || '-'],
    ['Location', org.location || '-'],
    ['Assessor', org.assessor || '-'],
    ['Assessment date', org.assessmentDate || '-'],
    ['Currency', CURRENCY],
    ['Processes assessed', `${state.processes.length} (${ranked.length} complete, ${incomplete.length} incomplete)`]
  ]);
  heading('Scope', 2);
  para(org.scope || 'No scope recorded.');

  // ------------------------------------------------------------ Methodology
  heading('2. Methodology');
  para(
    `Each process is rated in ${CATEGORIES.length} impact categories at ${buckets.length} time buckets on a 1 to 5 scale. Non-applicable categories are rated 1. A process is Complete only when all ${CATEGORIES.length * buckets.length} cells are rated; incomplete processes are not ranked or charted.`
  );
  kvTable([
    ['Impact categories', CATEGORIES.map((c) => c.label).join(', ')],
    ['Time buckets', buckets.map((b) => `${formatHours(b)} (${b}h)`).join(', ')],
    ['Rating scale', SCALE.map((x) => `${x.value} ${x.label}`).join(', ')],
    ['Threshold T', `${s.threshold} (${SCALE[s.threshold - 1].label})`]
  ]);
  heading('Rating scale (organisation-defined descriptors)', 2);
  table({
    head: [['Category', ...SCALE.map((x) => `${x.value} ${x.label}`)]],
    body: CATEGORIES.map((c) => [c.key === 'financial' ? `${c.label} (${CURRENCY} loss)` : c.label, ...s.descriptors[c.key].map((d) => (String(d).trim() ? d : '-'))]),
    styles: { fontSize: 8 },
    columnStyles: { 0: { fontStyle: 'bold', cellWidth: 30 } }
  });
  heading('Rules', 2);
  bullets([
    'peak[b] = the highest rating across all categories at time bucket b.',
    `MTPD = the first time bucket where peak[b] >= T. If no bucket reaches T, the MTPD is "> ${formatHours(buckets[buckets.length - 1])}" (beyond the assessment horizon).`,
    'Suggested RTO = the bucket before the MTPD; 50% of the first bucket if the MTPD is the first bucket; the last bucket if beyond the horizon. An RTO override must be below the MTPD. Effective RTO = override (O) if set, otherwise suggestion (S).',
    `Tier from MTPD: ${EN('about.tierRule', tierParams(s))}`,
    'Ranking (Complete processes only): MTPD shortest first; then peak at the MTPD bucket (highest first); then number of categories >= T at the MTPD bucket (highest first); then cumulative score (highest first); then name (A-Z). Ranks are sequential from 1.',
    `Dependencies: ${EN('about.depsRule')}`
  ]);
  heading('Limitations', 2);
  bullets([
    'MTPD has step resolution: it can only take the values of the configured time buckets.',
    'The suggested RTO is the previous step and needs expert judgement; a manual override with a reason may be more realistic.',
    'RPO greater than RTO is a sanity check, not a rule.',
    'Ratings are subjective and must be validated by process owners and approved by top management.'
  ], 9.5);
  para(`Regional context: ${EN('lim.regional')}`, { size: 9, color: MUTED });
  para(`References (titles only): ${CITATIONS.join('; ')}.`, { size: 8.5, color: MUTED });

  // ------------------------------------------------------------ Results
  // Results start on a new page only when the remaining space is small (avoids a near-blank page).
  ensure(120);
  heading('3. Results');
  heading('Prioritized processes', 2);
  if (!ranked.length) {
    para('Rate at least one process to see results.');
  } else {
    table({
      head: [['Rank', 'Process', 'Department', 'Owner', 'MTPD', 'RTO', 'RPO', 'Tier', 'Peak', 'Cum.']],
      body: ranked.map((e) => [
        String(e.rank),
        e.process.name,
        e.process.department,
        e.process.owner,
        formatMtpd(e.metrics, buckets),
        `${formatHours(e.metrics.effectiveRto)} ${e.metrics.rtoSource}`,
        e.process.rpoHours === null ? '-' : formatHours(e.process.rpoHours),
        tierInfo(e.metrics.tier).label,
        String(e.metrics.peakAtMtpd),
        String(e.metrics.cumulative)
      ]),
      styles: { fontSize: 8 },
      columnStyles: {
        0: { halign: 'center', cellWidth: 11 },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 24 },
        3: { cellWidth: 24 },
        4: { cellWidth: 12, halign: 'center' },
        5: { cellWidth: 15, halign: 'center' },
        6: { cellWidth: 11, halign: 'center' },
        7: { cellWidth: 20 },
        8: { cellWidth: 11, halign: 'center' },
        9: { cellWidth: 11, halign: 'center' }
      },
      headStyles: { ...baseTable.headStyles, overflow: 'visible', fontSize: 7.5 },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 7) tierCellStyle(data, ranked[data.row.index].metrics.tier);
      }
    });
    para('RTO tag: S = suggested, O = override. Peak = highest rating at the MTPD bucket. Cum. = cumulative score (sum of all ratings).', { size: 8, color: MUTED });
  }
  if (incomplete.length) {
    heading('Incomplete processes (not ranked)', 2);
    table({
      head: [['Process', 'Department', 'Owner', 'Status']],
      body: incomplete.map((e) => [e.process.name, e.process.department, e.process.owner, 'Incomplete'])
    });
  }

  if (ranked.length) {
    heading('Heat map: peak impact over time', 2);
    table({
      head: [['#', 'Process', ...buckets.map(formatHours)]],
      body: ranked.map((e) => [String(e.rank), e.process.name, ...e.metrics.peaks.map((v) => (v ? String(v) : '-'))]),
      columnStyles: { 0: { halign: 'center', cellWidth: 8 }, 1: { cellWidth: 55 } },
      alternateRowStyles: {},
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index >= 2) ratingCellStyle(data, ranked[data.row.index].metrics.peaks[data.column.index - 2]);
        if (data.section === 'head' && data.column.index >= 2) data.cell.styles.halign = 'center';
      },
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index >= 2 && ranked[data.row.index].metrics.mtpdIndex === data.column.index - 2) {
          doc.setDrawColor(17, 24, 39);
          doc.setLineWidth(0.8);
          doc.rect(data.cell.x + 0.4, data.cell.y + 0.4, data.cell.width - 0.8, data.cell.height - 0.8);
        }
      }
    });
    para('Each cell is the highest rating across categories at that time. The outlined cell is the MTPD.', { size: 8, color: MUTED });

    ensure(84); // keep the heading with its chart
    heading('Processes by tier', 2);
    const counts = tierCounts(ranked);
    const dImg = renderOffscreen(doughnutConfig(counts, { animate: false, responsive: false, tr: EN }), 600, 360);
    image(dImg, 110, 66);
    para(TIERS.map((t, i) => `${t.label}: ${counts[i]}`).join('   |   '), { size: 9 });
  }

  heading('Dependency summary', 2);
  const deps = dependencySummary(state.processes, s, state.resources);
  for (const type of deps) {
    heading(type.label, 3);
    if (!type.rows.length) {
      para(`No ${type.label.toLowerCase()} recorded.`, { size: 9, color: MUTED });
      continue;
    }
    const isIt = type.key === 'itSystems';
    const off = isIt ? 1 : 0;
    table({
      head: [['Dependency', 'Count', 'Highest tier', 'Required recovery time', ...(isIt ? ['Required data recovery point'] : []), 'Alternative?', 'Current capability', 'Gap', 'Dependent processes']],
      body: type.rows.map((r) => [
        [r.name, ...depFlags(r, EN).map((f) => `[${f}]`)].join('\n'),
        String(r.count),
        r.highestTier ? tierInfo(r.highestTier).label : '-',
        r.minRto === null ? '-' : formatHours(r.minRto),
        ...(isIt ? [r.minRpo === null ? '-' : formatHours(r.minRpo)] : []),
        { yes: 'Yes', no: 'No', unknown: 'Unknown' }[r.alternative],
        r.capabilityHours === null ? '-' : formatHours(r.capabilityHours),
        r.gap ? `Gap: ${formatHours(r.gapHours)}` : r.capabilityHours === null || r.minRto === null ? '-' : 'No gap',
        r.processes.map((p) => (p.complete ? p.name : `${p.name} (Incomplete)`)).join('\n')
      ]),
      styles: { fontSize: 7.5 },
      headStyles: { ...baseTable.headStyles, fontSize: 7 },
      columnStyles: isIt
        ? {
            0: { cellWidth: 32, fontStyle: 'bold' },
            1: { cellWidth: 10, halign: 'center' },
            2: { cellWidth: 17 },
            3: { cellWidth: 15, halign: 'center' },
            4: { cellWidth: 15, halign: 'center' },
            5: { cellWidth: 16, halign: 'center' },
            6: { cellWidth: 16, halign: 'center' },
            7: { cellWidth: 14, halign: 'center' }
          }
        : {
            0: { cellWidth: 38, fontStyle: 'bold' },
            1: { cellWidth: 11, halign: 'center' },
            2: { cellWidth: 19 },
            3: { cellWidth: 17, halign: 'center' },
            4: { cellWidth: 18, halign: 'center' },
            5: { cellWidth: 18, halign: 'center' },
            6: { cellWidth: 15, halign: 'center' }
          },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 2) tierCellStyle(data, type.rows[data.row.index].highestTier);
        if (data.section === 'body' && data.column.index === 6 + off && type.rows[data.row.index].gap) {
          data.cell.styles.textColor = [180, 83, 9];
          data.cell.styles.fontStyle = 'bold';
        }
        if (data.section === 'body' && data.column.index === 0 && (type.rows[data.row.index].spof || type.rows[data.row.index].possibleSpof)) data.cell.styles.textColor = [138, 59, 0];
      }
    });
  }

  // ------------------------------------------------------------ Appendix A
  const ordered = [...ranked.map((e) => e.process), ...incomplete.map((e) => e.process)];
  ordered.forEach((p, i) => {
    doc.addPage();
    y = M;
    if (i === 0) heading('Appendix A: Process sheets');
    const m = computeMetrics(p, s);
    const rank = ranked.find((e) => e.process.id === p.id);
    heading(`${rank ? `${rank.rank}. ` : ''}${p.name}`, 2);
    kvTable([
      ['Department', p.department],
      ['Owner', p.owner],
      ['Description', p.description || '-'],
      ['Status', m.complete ? 'Complete' : 'Incomplete'],
      ['MTPD', formatMtpd(m, buckets) + (m.complete && m.beyondHorizon ? ' (beyond assessment horizon)' : '')],
      ['Effective RTO', !m.complete ? 'Incomplete' : m.rtoSource === 'O' ? `${formatHours(m.effectiveRto)} (override; suggested ${formatHours(m.suggestedRto)})` : `${formatHours(m.effectiveRto)} (suggested)`],
      ...(m.complete && m.rtoSource === 'O' ? [['RTO override reason', p.rtoReason || '-']] : []),
      ['Tier', m.complete ? tierInfo(m.tier).label : 'Incomplete'],
      ['RPO', p.rpoHours === null ? 'Not set' : formatHours(p.rpoHours)],
      ['MBCO', p.mbco || '-'],
      ['Depends on', upstreamIds(p, state.processes).map((id) => state.processes.find((x) => x.id === id).name).join(', ') || '-'],
      ['Validated by process owner', ownerValidated(p) ? `Yes - ${p.ownerValidation.by}, ${p.ownerValidation.date}` : 'Not yet'],
      ['Cumulative score', String(m.cumulative)],
      ['Rating rationale / assumptions', p.rationale || '-'],
      ['Notes', p.notes || '-']
    ], true);
    heading('Impact ratings', 3);
    table({
      head: [['Category', ...buckets.map(formatHours)]],
      body: CATEGORIES.map((c) => [c.label, ...p.ratings[c.key].map((v) => (v ? String(v) : '-'))]),
      styles: { fontSize: 8, cellPadding: 1.1 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 34 } },
      alternateRowStyles: {},
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index >= 1) ratingCellStyle(data, p.ratings[CATEGORIES[data.row.index].key][data.column.index - 1]);
        if (data.section === 'head' && data.column.index >= 1) data.cell.styles.halign = 'center';
      },
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index >= 1 && m.complete && m.mtpdIndex === data.column.index - 1 && p.ratings[CATEGORIES[data.row.index].key][m.mtpdIndex] >= s.threshold) {
          doc.setDrawColor(17, 24, 39);
          doc.setLineWidth(0.6);
          doc.rect(data.cell.x + 0.3, data.cell.y + 0.3, data.cell.width - 0.6, data.cell.height - 0.6);
        }
      }
    });
    heading('Impact over time', 3);
    if (m.complete) {
      const img = renderOffscreen(impactChartConfig(p, s, { animate: false, responsive: false, tr: EN }), 900, 380);
      image(img, 160, (160 * 380) / 900);
    } else {
      para('Complete all ratings to see the chart.', { size: 9, color: MUTED });
    }
    heading('Dependencies', 3);
    table({
      body: DEPENDENCY_TYPES.map((t) => [t.label, p.dependencies[t.key].length ? p.dependencies[t.key].join(', ') : '-']),
      theme: 'plain',
      styles: { fontSize: 8.5, cellPadding: 0.9 },
      columnStyles: { 0: { fontStyle: 'bold', cellWidth: 34, textColor: MUTED } },
      alternateRowStyles: {}
    });
  });

  // ------------------------------------------------------------ Appendix B
  doc.addPage();
  y = M;
  heading('Appendix B: Validation warnings');
  let any = false;
  for (const p of ordered) {
    const v = validateProcess(p, state);
    if (!v.errors.length && !v.warnings.length) continue;
    any = true;
    heading(p.name, 3);
    table({
      head: [['Type', 'Field', 'Message']],
      body: [...v.errors.map((e) => ['ERROR', e.field, e.message]), ...v.warnings.map((w) => ['Warning', w.field, w.message])],
      styles: { fontSize: 8.5 },
      columnStyles: { 0: { cellWidth: 18, fontStyle: 'bold' }, 1: { cellWidth: 38 } },
      didParseCell: (data) => {
        if (data.section === 'body' && data.column.index === 0) data.cell.styles.textColor = data.cell.raw === 'ERROR' ? [179, 38, 30] : [180, 83, 9];
      }
    });
  }
  if (!any) para('No validation warnings.');

  // ------------------------------------------------------------ Disclaimer
  heading('Disclaimer');
  para(DISCLAIMER);

  // ------------------------------------------------------------ Footers
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(217, 221, 227);
    doc.setLineWidth(0.2);
    doc.line(M, PAGE_H - 12, PAGE_W - M, PAGE_H - 12);
    setText(8, 'normal', MUTED);
    doc.text('Generated by BIA Tool', M, PAGE_H - 7.5);
    doc.text(`Generated ${generated}`, PAGE_W / 2, PAGE_H - 7.5, { align: 'center' });
    doc.text(`Page ${i} of ${total}`, PAGE_W - M, PAGE_H - 7.5, { align: 'right' });
  }

  doc.setProperties({ title: pdfText(`Business Impact Analysis Report - ${org.name}`), creator: 'BIA Tool' });
  const blob = doc.output('blob');
  downloadBlob(blob, `bia-report-${slugify(org.name)}-${generated}.pdf`);
  return blob;
}
