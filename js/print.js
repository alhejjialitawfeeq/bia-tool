// "Print / Save as PDF": renders the HTML report (report-html.js) into a
// hidden iframe and opens the browser's print dialog. Used for the Arabic
// report, where the browser's own text layout gives correct Arabic shaping.
// Phones and tablets cannot print from an iframe: there the report is
// written into a tab the caller opened during the tap (printReportInTab).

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

async function reportHtml(state, lang, extra = {}) {
  await loadChartJs();
  const tr = translator(lang);
  return { tr, html: buildReportHtml(state, tr, { today: todayISO(), fontBase: new URL('fonts/', document.baseURI).href, charts: chartImages(state, tr), ...extra }) };
}

/** Builds the report document in a hidden iframe; resolves with the iframe once fonts are ready. */
export async function renderPrintFrame(state, lang) {
  const { tr, html } = await reportHtml(state, lang);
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

/**
 * Phones and tablets: writes the report into `tab` (opened by the caller with
 * window.open() inside the tap, so it is not blocked as a pop-up), waits for
 * its fonts and opens the print dialog there. A "Print / Save as PDF" button
 * at the top (hidden when printed) covers browsers that ignore print().
 * No script runs in the report: the button is wired from this page.
 */
export async function printReportInTab(state, lang, tab) {
  const { tr, html } = await reportHtml(state, lang, { printButton: translator(lang)('rep.printBtn') });
  if (tab.closed) return tab; // the user closed it while the report was being made
  const doc = tab.document;
  const loaded = new Promise((resolve) => {
    tab.addEventListener('load', resolve, { once: true });
    setTimeout(resolve, 3000); // never wait forever for the load event
  });
  doc.open();
  doc.write(html);
  doc.close();
  if (doc.readyState !== 'complete') await loaded;
  if (doc.fonts && doc.fonts.ready) await doc.fonts.ready;
  doc.title = doc.title || tr('rep.title');
  doc.getElementById('bia-print-btn')?.addEventListener('click', () => tab.print());
  tab.focus();
  try {
    tab.print();
  } catch (e) {
    /* the button stays for a manual print */
  }
  return tab;
}
