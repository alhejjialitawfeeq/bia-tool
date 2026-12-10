// User-level data actions shared by several views.

import { getState, replaceState, flushSave, isSaveBlocked, unblockSave, clearHistory } from './store.js';
import { buildDemoData, unchangedDemo, DEMO_ORG_NAMES, DEMO_IDS } from './demo.js';
import { exportJSON, parseImportText, readFileText, todayISO, downloadBlob, exportFileName, readBackupText, cleanState, createInitialState, isMobileBrowser, openDownloadTab } from './storage.js';
import { h, openDialog, confirmDialog, messageDialog, toast, menuButton, hideBanner, showBanner } from './ui/components.js';
import { t, tIssue, getLang, translator } from './i18n/index.js';
import { loadFeature } from './safe-import.js';
import { navigate } from './router.js';
import { clearAllDrafts } from './drafts.js';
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

/** The previous-work slot holds exactly what is open now (nothing to offer). */
export function sameAsCurrent(prev, cur = getState()) {
  if (!prev) return false;
  if (unchangedDemo(prev.state) && unchangedDemo(cur)) return true;
  return JSON.stringify(prev.state) === JSON.stringify(cleanState(cur));
}

/** The user's own (non-sample) work waits in the previous-work slot: "Start my own BIA" becomes "Back to my BIA". */
export function previousOwn() {
  const prev = readPrevious();
  return prev && !prev.wasSample && hasData(prev.state) && !sameAsCurrent(prev) ? prev : null;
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
function returnReason(reason, wasSample) {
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
  const resetting = reason === 'resetSample';
  const kept = !resetting && had && writePrevious(cur);
  clearAllDrafts(); // unfinished input belongs to the data being replaced
  window.dispatchEvent(new CustomEvent('bia:data-replaced'));
  // flags are set after the undo snapshot and before the re-render (the sample banner shows)
  replaceState(newState, { label: { key: REASON_LABEL[reason] || 'undo.l.change' }, flags: { sample, exported: false } });
  flushSave();
  if (resetting) return;
  const r = kept ? returnReason(reason, wasSample) : null;
  writeReturn(r ? { reason: r, dismissed: false, changes: 0 } : null);
  showReturnBanner();
}

/** Swap the current data and the previous-work slot (pressing it twice goes back and forth). Undoable. */
export function restorePrevious() {
  const prev = readPrevious();
  if (!prev) return false;
  const cur = getState();
  writePrevious(cur);
  clearAllDrafts(); // unfinished input belongs to the data being replaced
  window.dispatchEvent(new CustomEvent('bia:data-replaced'));
  replaceState(prev.state, { label: { key: 'undo.l.restore' }, flags: { sample: prev.wasSample, exported: false } });
  flushSave();
  dismissReturn();
  // an unedited sample comes back in the current UI language
  translateDemoIfUnchanged(getLang());
  toastUndo(t(prev.wasSample ? 'restore.sample' : 'restore.done'));
  return true;
}

/** After undo/redo: a banner that would only swap back to the same data goes away. */
export function checkReturnAfterRestore() {
  const prev = readPrevious();
  if (!prev || sameAsCurrent(prev)) dismissReturn();
}

/**
 * The return banner goes away. `final` (the user closed it, or it expired):
 * after "Erase all data" the erased data then really goes, the previous-work
 * slot and the undo history included.
 */
export function dismissReturn({ final = false } = {}) {
  const r = readReturn();
  if (r) writeReturn({ ...r, dismissed: true });
  if (final && r && !r.dismissed && r.reason === 'reset') {
    try {
      window.localStorage.removeItem(PREVIOUS_KEY);
    } catch (e) {
      /* ignore */
    }
    clearHistory();
  }
  hideBanner('return');
  // Home re-renders: its "Start my own BIA" may now read "Back to my BIA"
  if (r && !r.dismissed && (location.hash === '#/home' || location.hash === '' || location.hash === '#/')) window.dispatchEvent(new CustomEvent('bia:rerender'));
}

/** Whether the return banner is showing (Home then hides its "previous work" card: one offer at a time). */
export function returnBannerShown() {
  const r = readReturn();
  const prev = r && !r.dismissed ? readPrevious() : null;
  return Boolean(prev && !sameAsCurrent(prev));
}

/** A recorded change by the user: after 5 the return banner goes away. */
export function countReturnChange() {
  const r = readReturn();
  if (!r || r.dismissed) return;
  const changes = r.changes + 1;
  if (changes >= RETURN_MAX_CHANGES) dismissReturn({ final: true });
  else writeReturn({ ...r, changes });
}

const RETURN_ARROW = { startSample: true, sampleOverOwn: true };

/** "You started a new, empty BIA. … [← Back to the sample] [Dismiss]" (persists across pages and reloads). */
export function showReturnBanner() {
  const r = readReturn();
  const prev = r && !r.dismissed ? readPrevious() : null;
  if (!prev || sameAsCurrent(prev)) {
    hideBanner('return');
    return;
  }
  const org = prev.orgName || t('ret.unnamed');
  // once the new BIA has content (or Undo brought it back), it is no longer "new, empty"
  const text = r.reason === 'startSample' && hasData(getState()) ? t('ret.ownBia') : t(`ret.${r.reason}`, { org, n: prev.count });
  const short = { startSample: t('ret.sampleShort'), sampleOverOwn: t('own.backShort') }[r.reason] || t('home.prevRestore');
  // called after every change: rebuild only when the text changes
  const el = document.getElementById('banner-return');
  if (el && el.dataset.text === text) return;
  showBanner('return', {
    kind: 'info',
    text,
    actions: [
      { id: 'return-restore', label: t(`ret.${r.reason}Btn`), short, primary: true, arrow: RETURN_ARROW[r.reason] ? 'start' : null, onClick: restorePrevious },
      { id: 'return-dismiss', label: t('common.dismiss'), short: '×', onClick: () => dismissReturn({ final: true }) }
    ]
  });
  const shown = document.getElementById('banner-return');
  if (shown) shown.dataset.text = text;
}

/** A data-replacing action's toast: plain while the return banner offers the way back, otherwise with Undo. */
function toastReplaced(message) {
  if (returnBannerShown()) toast(message);
  else toastUndo(message);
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
  toastReplaced(t('demo.loaded', { org: data.organization.name }));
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
    toastReplaced(t('act.imported'));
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
  // step 4 shows as done at once (the Report page and the step bar read the flag)
  window.dispatchEvent(new CustomEvent('bia:rerender'));
}

/** The report for the current UI language (Arabic: print report; English: PDF). */
export function exportReport() {
  return getLang() === 'ar' ? printArabic() : exportPdf();
}

/** "Print / Save as PDF": the HTML report in Arabic, through the browser's print dialog. */
export function printArabic() {
  // Phones and tablets cannot print from an iframe: the report opens in a new
  // tab. It must be opened here, in the tap itself, before any await, or the
  // browser blocks it as a pop-up.
  if (!isMobileBrowser()) return printArabicHere();
  let tab = null;
  try {
    tab = window.open('', '_blank');
  } catch (e) {
    tab = null;
  }
  if (!tab) return popupBlocked();
  return printArabicInTab(tab);
}

async function printArabicHere() {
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

async function printArabicInTab(tab) {
  try {
    const { printReportInTab } = await loadFeature(() => import('./print.js'));
    await printReportInTab(getState(), 'ar', tab);
    markExported();
  } catch (e) {
    closeTab(tab);
    if (e && e.shown) return; // the friendly message was already shown
    console.error(e);
    await messageDialog(t('act.printFailTitle'), t('act.exportFailText'));
  }
}

function closeTab(tab) {
  try {
    if (tab && !tab.closed) tab.close();
  } catch (e) {
    /* ignore */
  }
}

/** The new tab was blocked: say so in Arabic and English, and offer the English PDF. */
async function popupBlocked() {
  const ar = translator('ar');
  const en = translator('en');
  const body = h(
    'div',
    { class: 'popup-blocked' },
    h('p', { lang: 'ar', dir: 'rtl' }, ar('act.popupBlockedText')),
    h('p', { lang: 'en', dir: 'ltr' }, en('act.popupBlockedText'))
  );
  const downloadEnglish = (close) => {
    exportPdf(); // still inside the tap, so on iOS its tab may open
    close();
  };
  return openDialog({
    title: `${ar('act.popupBlockedTitle')} / ${en('act.popupBlockedTitle')}`,
    body,
    actions: [
      { label: t('common.close'), value: false },
      { id: 'popup-pdf-en', label: `${ar('act.popupBlockedPdf')} / ${en('act.popupBlockedPdf')}`, value: true, kind: 'primary', keepOpen: true, onClick: downloadEnglish }
    ]
  });
}
/** "See a sample analysis": shows the demo, loading it first if needed. */
export function showSample() {
  if (isDemoData(getState()) && getState().processes.length) navigate('#/dashboard');
  else loadDemo();
}

/** Data ▾ → "Download sample PDF report": the English PDF of the logistics demo (your data is untouched). */
export async function downloadSamplePdf() {
  const tab = openDownloadTab(); // iOS only: the PDF opens in this tab (opened before any await)
  try {
    const { generatePdf } = await loadFeature(() => import('./pdf.js'));
    await generatePdf(buildDemoData(todayISO(), { demo: 'logistics', lang: 'en' }), { tab });
    toast(t('act.pdfDone'));
  } catch (e) {
    closeTab(tab);
    if (e && e.shown) return; // the friendly message was already shown
    console.error(e);
    await messageDialog(t('act.pdfFailTitle'), t('act.exportFailText'));
  }
}

export async function exportPdf() {
  const tab = openDownloadTab(); // iOS only: the PDF opens in this tab (opened before any await)
  try {
    const { generatePdf } = await loadFeature(() => import('./pdf.js'));
    await generatePdf(getState(), { tab });
    markExported();
    toast(t('act.pdfDone'));
  } catch (e) {
    closeTab(tab);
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
  toastReplaced(t('act.resetDone'));
  navigate('#/dashboard');
}

/** "Add process" opens the Quick add wizard; #/processes/new is Advanced mode. */
export function addProcess() {
  navigate('#/processes/quick');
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
  // the return banner already says what happened and offers the way back: no toast
  replaceData(createInitialState(todayISO()), { reason: 'start', sample: false });
  navigate('#/organization');
}

/**
 * "Start my own BIA" (sample banner, Home): when the user's own work waits in
 * the previous-work slot it becomes "Back to my BIA", so a second start can
 * never push that work out. Another empty BIA: Advanced settings → Your data → Erase all data.
 */
export function startOrResumeOwn() {
  if (!previousOwn()) return startOwnBia();
  restorePrevious();
  navigate(getState().processes.length ? '#/dashboard' : '#/organization');
}

/** The label for startOrResumeOwn(): [long, short]. */
export function startOwnLabels() {
  return previousOwn() ? [t('own.back'), t('own.backShort')] : [t('sample.startOwn'), t('sample.startShort')];
}

/** Arabic UI: a short note next to the export button (print dialog; English PDF in Data ▾). */
export function pdfNote() {
  if (getLang() !== 'ar') return null;
  return h('span', { class: 'pdf-note', id: 'pdf-note' }, t('pdf.note'));
}
