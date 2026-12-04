// User-level data actions shared by several views.

import { getState, replaceState, resetState, flushSave, isSaveBlocked, unblockSave } from './store.js';
import { buildDemoData, unchangedDemo, DEMO_ORG_NAMES } from './demo.js';
import { exportJSON, parseImportText, readFileText, todayISO, clearStorage, downloadBlob, exportFileName, readBackupText } from './storage.js';
import { h, confirmDialog, messageDialog, openDialog, toast, menuButton, hideBanner } from './ui/components.js';
import { t, tIssue, getLang, translator } from './i18n/index.js';
import { loadFeature } from './safe-import.js';

function hasData(state) {
  const o = state.organization;
  return state.processes.length > 0 || Boolean(o.name || o.assessor || o.scope || o.location);
}

/** The loaded data is one of the demos (edited or not): its organisation keeps a demo name. */
export function isDemoData(state = getState()) {
  return Boolean(unchangedDemo(state)) || DEMO_ORG_NAMES.includes(state.organization.name);
}

/** The user is working on their own data (not empty, not a demo): sample-only actions are hidden. */
export function ownData(state = getState()) {
  return hasData(state) && !isDemoData(state);
}

export function navigate(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

/** Load one of the fictional demos (logistics or retail bank) in the UI language. */
export async function loadDemo(demo = 'logistics') {
  if (typeof demo !== 'string') demo = 'logistics';
  if (hasData(getState())) {
    const ok = await confirmDialog(t('act.demoTitle'), t('act.demoText'), {
      confirmLabel: t('act.demoBtn'),
      danger: true
    });
    if (!ok) return;
  }
  window.dispatchEvent(new CustomEvent('bia:data-replaced'));
  setSample(true); // before the re-render, so the sample banner shows
  replaceState(buildDemoData(todayISO(), { demo, lang: getLang() }));
  flushSave();
  toast(t('act.demoLoaded'));
  navigate('#/dashboard');
}

/**
 * Language switch: an unedited demo follows the UI language (it is stored in
 * both); anything the user typed or changed stays exactly as entered.
 */
export function translateDemoIfUnchanged(toLang) {
  const found = unchangedDemo(getState());
  if (!found || found.lang === toLang) return false;
  replaceState(buildDemoData(getState().organization.assessmentDate, { demo: found.demo, lang: toLang }));
  flushSave();
  return true;
}

export function exportJson() {
  exportJSON(getState());
  toast(t('act.jsonDone'));
}

export function importJson() {
  const input = h('input', { type: 'file', accept: 'application/json,.json', class: 'visually-hidden' });
  input.addEventListener('change', async () => {
    const file = input.files && input.files[0];
    input.remove();
    if (!file) return;
    let text;
    try {
      text = await readFileText(file);
    } catch (e) {
      await messageDialog(t('act.readFailTitle'), t('act.readFailText'));
      return;
    }
    const result = parseImportText(text);
    if (!result.ok) {
      const all = result.issues.map((i) => tIssue(i));
      const shown = all.slice(0, 12);
      await messageDialog(
        t('act.rejectedTitle'),
        h(
          'div',
          {},
          h('p', {}, t('act.rejectedText')),
          h('ul', { class: 'error-list' }, shown.map((e) => h('li', { dir: 'auto' }, e))),
          all.length > shown.length ? h('p', { class: 'muted' }, t('act.rejectedMore', { n: all.length - shown.length })) : null
        )
      );
      return;
    }
    const ok = await confirmDialog(
      t('act.importTitle'),
      t('act.importText', { file: file.name, n: result.state.processes.length }),
      { confirmLabel: t('act.importBtn'), danger: true }
    );
    if (!ok) return;
    window.dispatchEvent(new CustomEvent('bia:data-replaced'));
    replaceState(result.state);
    flushSave();
    toast(t('act.imported'));
    navigate('#/dashboard');
  });
  document.body.append(input);
  input.click();
}

// "4 Export the report" counts as done once a report was exported for the
// current data (cleared when the data is replaced or reset).
export const EXPORTED_KEY = 'bia-tool-exported';

export function wasExported() {
  try {
    return window.localStorage.getItem(EXPORTED_KEY) === '1';
  } catch (e) {
    return false;
  }
}

export function markExported(on = true) {
  try {
    if (on) window.localStorage.setItem(EXPORTED_KEY, '1');
    else window.localStorage.removeItem(EXPORTED_KEY);
  } catch (e) {
    /* ignore */
  }
}

/** The report for the current UI language (Arabic: print report; English: PDF). */
export function exportReport() {
  return getLang() === 'ar' ? printArabic() : exportPdf();
}

/** "Print / Save as PDF": the HTML report in Arabic, through the browser's print dialog. */
export async function printArabic() {
  try {
    const { printReport } = await loadFeature(() => import('./print.js'));
    await printReport(getState(), 'ar');
    markExported();
  } catch (e) {
    if (e && e.shown) return; // the friendly message was already shown
    console.error(e);
    await messageDialog(t('act.printFailTitle'), t('act.exportFailText'));
  }
}

/** "See a sample analysis": shows the demo, loading it first if needed. */
export function showSample() {
  if (sampleActive() && getState().processes.length) navigate('#/dashboard');
  else loadDemo();
}

/** Data ▾ → "Download sample PDF report": the English PDF of the logistics demo (your data is untouched). */
export async function downloadSamplePdf() {
  try {
    const { generatePdf } = await loadFeature(() => import('./pdf.js'));
    await generatePdf(buildDemoData(todayISO(), { demo: 'logistics', lang: 'en' }));
    toast(t('act.pdfDone'));
  } catch (e) {
    if (e && e.shown) return; // the friendly message was already shown
    console.error(e);
    await messageDialog(t('act.pdfFailTitle'), t('act.exportFailText'));
  }
}

export async function exportPdf() {
  try {
    const { generatePdf } = await loadFeature(() => import('./pdf.js'));
    await generatePdf(getState());
    markExported();
    toast(t('act.pdfDone'));
  } catch (e) {
    if (e && e.shown) return; // the friendly message was already shown
    console.error(e);
    await messageDialog(t('act.pdfFailTitle'), t('act.exportFailText'));
  }
}

/** "Saved data could not be loaded — download backup": the raw saved text, as it was. */
export function downloadBackup() {
  const text = readBackupText();
  if (!text) {
    toast(t('act.backupMissing'));
    return;
  }
  downloadBlob(new Blob([text], { type: 'application/json' }), `bia-backup-unreadable-${todayISO()}.json`);
  if (isSaveBlocked()) unblockSave();
  toast(t('act.backupDone'));
}

/** Data ▾ → "Export to Excel (CSV)": UTF-8 with BOM, in the UI language. */
export async function exportCsv() {
  try {
    const { buildCsv } = await loadFeature(() => import('./csv.js'));
    const state = getState();
    downloadBlob(new Blob([buildCsv(state, translator(getLang()))], { type: 'text/csv;charset=utf-8' }), exportFileName(state, 'bia', 'csv'));
    toast(t('act.csvDone'));
  } catch (e) {
    if (e && e.shown) return; // the friendly message was already shown
    console.error(e);
    await messageDialog(t('act.csvFailTitle'), t('act.exportFailText'));
  }
}

export async function resetAll() {
  const first = await confirmDialog(t('act.reset1Title'), t('act.reset1Text'), {
    confirmLabel: t('common.continue'),
    danger: true
  });
  if (!first) return;
  const second = await confirmDialog(t('act.reset2Title'), t('act.reset2Text'), {
    confirmLabel: t('act.reset2Btn'),
    danger: true,
    requireText: 'RESET'
  });
  if (!second) return;
  window.dispatchEvent(new CustomEvent('bia:data-replaced'));
  clearStorage();
  resetState();
  flushSave();
  toast(t('act.resetDone'));
  navigate('#/dashboard');
}

/** "Add process" opens the Quick add wizard; #/processes/new is Advanced mode. */
export function addProcess() {
  navigate('#/processes/quick');
}

/** Toolbar: "Data ▾" menu (demo, JSON import/export) and the primary Export PDF button. */
export function dataActions({ includeDemo = true } = {}) {
  return [
    menuButton(t('menu.data'), [
      includeDemo ? { label: t('act.loadDemoLogistics'), onClick: () => loadDemo('logistics') } : null,
      includeDemo ? { label: t('act.loadDemoBank'), onClick: () => loadDemo('bank') } : null,
      { label: t('act.newAnalysis'), onClick: startOwnBia },
      { label: t('act.importJson'), onClick: importJson },
      { label: t('act.exportJson'), onClick: exportJson },
      { label: t('act.exportCsv'), onClick: exportCsv },
      { label: t('act.exportPdfEn'), onClick: exportPdf },
      { label: t('act.samplePdf'), onClick: downloadSamplePdf },
      { label: t('act.printAr'), onClick: printArabic }
    ]),
    h('span', { class: 'export-wrap' },
      h('button', { type: 'button', class: 'btn btn-primary', id: 'export-report', onclick: exportReport, 'aria-describedby': getLang() === 'ar' ? 'pdf-note' : null }, t(getLang() === 'ar' ? 'act.printReport' : 'act.exportPdf')),
      pdfNote()
    )
  ];
}

// ---------------------------------------------------------------------------
// Sample company shown on the very first visit
// ---------------------------------------------------------------------------

export const SAMPLE_KEY = 'bia-tool-sample';

export function sampleActive() {
  try {
    return window.localStorage.getItem(SAMPLE_KEY) === '1';
  } catch (e) {
    return false;
  }
}

export function setSample(on) {
  try {
    window.localStorage.setItem(SAMPLE_KEY, on ? '1' : '0');
  } catch (e) {
    /* ignore */
  }
  if (!on) hideBanner('sample');
}

// ---------------------------------------------------------------------------
// "Start your own BIA": clears everything (demo included) without typing RESET
// ---------------------------------------------------------------------------

let startHintPending = false;

/** True once after "Clear and start": the Organization page shows its Step 1 hint. */
export function consumeStartHint() {
  const v = startHintPending;
  startHintPending = false;
  return v;
}

/**
 * Clear everything and start a new BIA. An untouched demo (or nothing at all)
 * is cleared straight away; edited demo data or the user's own data first gets
 * a confirmation with "Export backup first" (stays open), "Clear and start" and "Cancel".
 */
export async function startOwnBia() {
  const state = getState();
  const needsWarning = hasData(state) && !unchangedDemo(state);
  if (needsWarning) {
    const choice = await openDialog({
      title: t('start.title'),
      body: t('start.text'),
      actions: [
        { id: 'start-export', label: t('start.export'), keepOpen: true, onClick: exportJson },
        { id: 'start-clear', label: t('start.clear'), value: true, kind: 'danger' },
        { id: 'start-cancel', label: t('common.cancel'), value: null }
      ]
    });
    if (choice !== true) return;
  }
  window.dispatchEvent(new CustomEvent('bia:data-replaced'));
  clearStorage();
  resetState();
  flushSave();
  setSample(false);
  startHintPending = true;
  toast(t(needsWarning ? 'start.done' : 'start.doneDemo'));
  navigate('#/organization');
}

/** Dashboard toolbar button, always visible (not only in the first-visit banner). */
export function startOwnButton() {
  return h('button', { type: 'button', class: 'btn btn-start', id: 'start-own-bia', onclick: startOwnBia }, t('start.button'));
}

/** Arabic UI: a short note next to the export button (print dialog; English PDF in Data ▾). */
export function pdfNote() {
  if (getLang() !== 'ar') return null;
  return h('span', { class: 'pdf-note', id: 'pdf-note' }, t('pdf.note'));
}
