// User-level data actions shared by several views.

import { getState, replaceState, flushSave, isSaveBlocked, unblockSave } from './store.js';
import { buildDemoData, unchangedDemo, DEMO_ORG_NAMES, DEMO_IDS } from './demo.js';
import { exportJSON, parseImportText, readFileText, todayISO, downloadBlob, exportFileName, readBackupText, cleanState, createInitialState } from './storage.js';
import { h, confirmDialog, messageDialog, toast, menuButton, hideBanner, showBanner } from './ui/components.js';
import { t, tIssue, getLang, translator } from './i18n/index.js';
import { loadFeature } from './safe-import.js';
import { navigate } from './router.js';
import { clearDraft } from './drafts.js';
import { SAMPLE_KEY, EXPORTED_KEY, sampleFlag, setSampleFlag, exportedFlag, setExportedFlag } from './flags.js';
import { toastUndo } from './ui/undo.js';

export function hasData(state) {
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

export { navigate };

// ---------------------------------------------------------------------------
// Replacing all data: one previous-work slot, an undo step and a return banner
// ---------------------------------------------------------------------------

export const PREVIOUS_KEY = 'bia-tool-previous';
export const RETURN_KEY = 'bia-tool-return';
/** The return banner goes away after this many further changes. */
export const RETURN_MAX_CHANGES = 5;

const REASON_LABEL = { start: 'undo.l.start', demo: 'undo.l.demo', resetSample: 'undo.l.resetSample', import: 'undo.l.import', reset: 'undo.l.reset' };

/** The previous-work slot: { state, wasSample, orgName, count, savedAt }, or null. */
export function readPrevious() {
  try {
    const raw = JSON.parse(window.localStorage.getItem(PREVIOUS_KEY) || 'null');
    if (!raw || typeof raw !== 'object') return null;
    const parsed = parseImportText(JSON.stringify(raw.state));
    if (!parsed.ok) return null;
    return {
      state: parsed.state,
      wasSample: raw.wasSample === true,
      orgName: parsed.state.organization.name,
      count: parsed.state.processes.length,
      savedAt: typeof raw.savedAt === 'string' ? raw.savedAt : ''
    };
  } catch (e) {
    return null;
  }
}

function writePrevious(state) {
  if (isSaveBlocked()) return false; // never write while unreadable data waits to be downloaded
  const slot = { state: cleanState(state), wasSample: isDemoData(state), orgName: state.organization.name, count: state.processes.length, savedAt: new Date().toISOString() };
  try {
    window.localStorage.setItem(PREVIOUS_KEY, JSON.stringify(slot));
    return true;
  } catch (e) {
    return false;
  }
}

function readReturn() {
  try {
    const r = JSON.parse(window.localStorage.getItem(RETURN_KEY) || 'null');
    return r && typeof r.reason === 'string' ? { reason: r.reason, dismissed: r.dismissed === true, changes: Number(r.changes) || 0 } : null;
  } catch (e) {
    return null;
  }
}

function writeReturn(r) {
  try {
    if (r) window.localStorage.setItem(RETURN_KEY, JSON.stringify(r));
    else window.localStorage.removeItem(RETURN_KEY);
  } catch (e) {
    /* ignore */
  }
}

/** Which return banner a replacement shows (null: none, e.g. one sample over another). */
function returnReason(reason, wasSample, nowSample) {
  if (reason === 'start') return wasSample ? 'startSample' : 'startOwn';
  if (reason === 'demo') return wasSample ? null : 'sampleOverOwn';
  if (reason === 'import') return 'import';
  if (reason === 'reset') return 'reset';
  return null; // reset sample: the toast's Undo is enough
}

/**
 * Every wholesale replacement goes through here (start new, load sample,
 * reset sample, open a backup file, erase all data): the current data, when
 * not empty, is kept in the previous-work slot; the change is one undo step;
 * the flags are set; a return banner offers the way back.
 */
export function replaceData(newState, { reason, sample = false }) {
  const cur = getState();
  const had = hasData(cur);
  const wasSample = isDemoData(cur);
  // Reset sample keeps the slot (it may hold the user's own work); its Undo covers the edited sample
  if (reason === 'resetSample') {
    clearDraft('org'); // an unfinished Organization draft belongs to the data being replaced
  window.dispatchEvent(new CustomEvent('bia:data-replaced'));
    replaceState(newState, { label: { key: REASON_LABEL[reason] }, flags: { sample, exported: false } });
    flushSave();
    return;
  }
  const kept = had && writePrevious(cur);
  clearDraft('org'); // an unfinished Organization draft belongs to the data being replaced
  window.dispatchEvent(new CustomEvent('bia:data-replaced'));
  // flags are set after the undo snapshot and before the re-render (the sample banner shows)
  replaceState(newState, { label: { key: REASON_LABEL[reason] || 'undo.l.change' }, flags: { sample, exported: false } });
  flushSave();
  const r = kept ? returnReason(reason, wasSample, sample) : null;
  writeReturn(r ? { reason: r, dismissed: false, changes: 0 } : null);
  showReturnBanner();
}

/** Swap the current data and the previous-work slot (pressing it twice goes back and forth). Undoable. */
export function restorePrevious() {
  const prev = readPrevious();
  if (!prev) return false;
  const cur = getState();
  writePrevious(cur);
  clearDraft('org'); // an unfinished Organization draft belongs to the data being replaced
  window.dispatchEvent(new CustomEvent('bia:data-replaced'));
  replaceState(prev.state, { label: { key: 'undo.l.restore' }, flags: { sample: prev.wasSample, exported: false } });
  flushSave();
  dismissReturn();
  toastUndo(t('restore.done'));
  return true;
}

/** After undo/redo: a banner that would only swap back to the same data goes away. */
export function checkReturnAfterRestore() {
  const prev = readPrevious();
  if (!prev || JSON.stringify(prev.state) === JSON.stringify(cleanState(getState()))) dismissReturn();
}

export function dismissReturn() {
  const r = readReturn();
  if (r) writeReturn({ ...r, dismissed: true });
  hideBanner('return');
}

/** A recorded change by the user: after 5 the return banner goes away. */
export function countReturnChange() {
  const r = readReturn();
  if (!r || r.dismissed) return;
  const changes = r.changes + 1;
  if (changes >= RETURN_MAX_CHANGES) dismissReturn();
  else writeReturn({ ...r, changes });
}

const RETURN_ARROW = { startSample: true, sampleOverOwn: true };

/** "You started a new, empty BIA. … [← Back to the sample] [Dismiss]" (persists across pages and reloads). */
export function showReturnBanner() {
  const r = readReturn();
  const prev = r && !r.dismissed ? readPrevious() : null;
  if (!prev) {
    hideBanner('return');
    return;
  }
  const org = prev.orgName || t('ret.unnamed');
  showBanner('return', {
    kind: 'info',
    text: t(`ret.${r.reason}`, { org, n: prev.count }),
    actions: [
      { id: 'return-restore', label: t(`ret.${r.reason}Btn`), short: t('home.prevRestore'), primary: true, arrow: RETURN_ARROW[r.reason] ? 'start' : null, onClick: restorePrevious },
      { id: 'return-dismiss', label: t('common.dismiss'), short: '×', onClick: dismissReturn }
    ]
  });
}

/** Which demo the loaded sample is (by its organization name; edited or not). */
export function sampleDemoId(state = getState()) {
  const found = unchangedDemo(state);
  if (found) return found.demo;
  const name = state.organization.name;
  return DEMO_IDS.find((id) => ['en', 'ar'].some((lang) => buildDemoData(todayISO(), { demo: id, lang }).organization.name === name)) || 'logistics';
}

/** Try mode "Reset sample": the original sample again (same demo, UI language). Undoable. */
export function resetSample() {
  replaceData(buildDemoData(todayISO(), { demo: sampleDemoId(), lang: getLang() }), { reason: 'resetSample', sample: true });
  toastUndo(t('sample.resetDone'));
}

/** Load one of the fictional demos (logistics or retail bank) in the UI language. No question: Undo and the return banner bring the earlier data back. */
export function loadDemo(demo = 'logistics') {
  if (typeof demo !== 'string') demo = 'logistics';
  const data = buildDemoData(todayISO(), { demo, lang: getLang() });
  replaceData(data, { reason: 'demo', sample: true });
  toastUndo(t('demo.loaded', { org: data.organization.name }));
  navigate('#/dashboard');
}

/**
 * Language switch: an unedited demo follows the UI language (it is stored in
 * both); anything the user typed or changed stays exactly as entered.
 */
export function translateDemoIfUnchanged(toLang) {
  const found = unchangedDemo(getState());
  if (!found || found.lang === toLang) return false;
  // not a user change: no undo step
  replaceState(buildDemoData(getState().organization.assessmentDate, { demo: found.demo, lang: toLang }), { noHistory: true });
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
    // a valid file opens straight away: Undo and the return banner bring the earlier data back
    replaceData(result.state, { reason: 'import', sample: false });
    toastUndo(t('act.imported'));
    navigate('#/dashboard');
  });
  document.body.append(input);
  input.click();
}

// "4 Export the report" counts as done once a report was exported for the
// current data (cleared when the data is replaced or reset).
export { EXPORTED_KEY };

export function wasExported() {
  return exportedFlag();
}

export function markExported(on = true) {
  setExportedFlag(on);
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
  if (isDemoData(getState()) && getState().processes.length) navigate('#/dashboard');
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

/** "Erase all data": the one confirmation left in the app (one step). Undoable; the data goes to the previous-work slot. */
export async function resetAll() {
  const ok = await confirmDialog(t('act.reset1Title'), t('act.reset1Text'), {
    confirmLabel: t('act.reset2Btn'),
    danger: true
  });
  if (!ok) return;
  replaceData(createInitialState(todayISO()), { reason: 'reset', sample: false });
  toastUndo(t('act.resetDone'));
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

export { SAMPLE_KEY };

export function sampleActive() {
  return sampleFlag();
}

export function setSample(on) {
  setSampleFlag(on);
  if (!on) hideBanner('sample');
}

// ---------------------------------------------------------------------------
// "Start your own BIA": clears everything (demo included) without typing RESET
// ---------------------------------------------------------------------------

/**
 * Start a new, empty BIA. No question, in every case: the earlier data (the
 * sample or the user's own work) is kept in the previous-work slot, the
 * return banner offers the way back, and Undo works too.
 */
export function startOwnBia() {
  replaceData(createInitialState(todayISO()), { reason: 'start', sample: false });
  toastUndo(t('start.done'));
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
