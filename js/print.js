// "Print / Save as PDF": renders the HTML report (report-html.js) into a
// hidden iframe and opens the browser's print dialog. Used for the Arabic
// report, where the browser's own text layout gives correct Arabic shaping.

import { translator } from './i18n/index.js';
import { rankProcesses } from './engine.js';
import { doughnutConfig, impactChartConfig, renderOffscreen, tierCounts, loadChartJs } from './ui/charts.js';
import { todayISO } from './storage.js';
import { buildReportHtml } from './report-html.js';

export const PRINT_FRAME_ID = 'bia-print-frame';

/** Charts as images (a printed page cannot run Chart.js). */
function chartImages(state, tr) {
  const { ranked } = rankProcesses(state.processes, state.settings);
  if (!ranked.length) return {};
  const doughnut = renderOffscreen(doughnutConfig(tierCounts(ranked), { animate: false, responsive: false, tr }), 600, 360);
  const impact = {};
  for (const e of ranked) impact[e.process.id] = renderOffscreen(impactChartConfig(e.process, state.settings, { animate: false, responsive: false, tr }), 900, 380);
  return { doughnut, impact };
}

/** Builds the report document in a hidden iframe; resolves with the iframe once fonts are ready. */
export async function renderPrintFrame(state, lang) {
  await loadChartJs();
  const tr = translator(lang);
  const html = buildReportHtml(state, tr, { today: todayISO(), fontBase: new URL('fonts/', document.baseURI).href, charts: chartImages(state, tr) });
  document.getElementById(PRINT_FRAME_ID)?.remove();
  const frame = document.createElement('iframe');
  frame.id = PRINT_FRAME_ID;
  frame.title = tr('rep.title');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  // No scripts run in the report; same-origin lets us wait for its fonts, modals allow print().
  frame.setAttribute('sandbox', 'allow-same-origin allow-modals');
  frame.style.cssText = 'position:fixed;inset-inline-start:-10000px;top:0;width:800px;height:600px;border:0;visibility:hidden;';
  const loaded = new Promise((resolve) => frame.addEventListener('load', resolve, { once: true }));
  frame.srcdoc = html;
  document.body.append(frame);
  await loaded;
  const doc = frame.contentDocument;
  if (doc && doc.fonts && doc.fonts.ready) await doc.fonts.ready;
  return frame;
}

export async function printReport(state, lang) {
  const frame = await renderPrintFrame(state, lang);
  frame.contentWindow.focus();
  frame.contentWindow.print();
  return frame;
}
