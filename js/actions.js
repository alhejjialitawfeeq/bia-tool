// User-level data actions shared by several views.

import { getState, replaceState, resetState, flushSave } from './store.js';
import { buildDemoData } from './demo.js';
import { exportJSON, parseImportText, readFileText, todayISO, clearStorage } from './storage.js';
import { h, confirmDialog, messageDialog, toast } from './ui/components.js';

function hasData(state) {
  const o = state.organization;
  return state.processes.length > 0 || Boolean(o.name || o.assessor || o.scope || o.location);
}

export function navigate(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}

export async function loadDemo() {
  if (hasData(getState())) {
    const ok = await confirmDialog('Load demo data?', 'Loading the demo replaces all current data in this browser. Export a JSON backup first if you need it.', {
      confirmLabel: 'Replace with demo',
      danger: true
    });
    if (!ok) return;
  }
  window.dispatchEvent(new CustomEvent('bia:data-replaced'));
  replaceState(buildDemoData(todayISO()));
  flushSave();
  toast('Demo data loaded: Najd Horizon Logistics Co. (fictional).');
  navigate('#/dashboard');
}

export function exportJson() {
  exportJSON(getState());
  toast('JSON export downloaded.');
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
      await messageDialog('Import failed', 'The file could not be read. Nothing was imported.');
      return;
    }
    const result = parseImportText(text);
    if (!result.ok) {
      const shown = result.errors.slice(0, 12);
      await messageDialog(
        'Import rejected',
        h(
          'div',
          {},
          h('p', {}, 'The file is not a valid BIA Tool export (schemaVersion 1). Nothing was imported and your current data is unchanged.'),
          h('ul', { class: 'error-list' }, shown.map((e) => h('li', {}, e))),
          result.errors.length > shown.length ? h('p', { class: 'muted' }, `…and ${result.errors.length - shown.length} more problem(s).`) : null
        )
      );
      return;
    }
    const ok = await confirmDialog(
      'Replace all data?',
      `Importing "${file.name}" replaces all current data (${result.state.processes.length} process(es) in the file).`,
      { confirmLabel: 'Import and replace', danger: true }
    );
    if (!ok) return;
    window.dispatchEvent(new CustomEvent('bia:data-replaced'));
    replaceState(result.state);
    flushSave();
    toast('Data imported.');
    navigate('#/dashboard');
  });
  document.body.append(input);
  input.click();
}

export async function exportPdf() {
  try {
    const { generatePdf } = await import('./pdf.js');
    await generatePdf(getState());
    toast('PDF report downloaded.');
  } catch (e) {
    console.error(e);
    await messageDialog('PDF export failed', `The report could not be generated: ${e && e.message ? e.message : e}`);
  }
}

export async function resetAll() {
  const first = await confirmDialog('Reset all data?', 'This deletes the organisation, all processes and settings stored in this browser. This cannot be undone.', {
    confirmLabel: 'Continue',
    danger: true
  });
  if (!first) return;
  const second = await confirmDialog('Confirm reset', 'Last check: all BIA data in this browser will be erased.', {
    confirmLabel: 'Erase everything',
    danger: true,
    requireText: 'RESET'
  });
  if (!second) return;
  window.dispatchEvent(new CustomEvent('bia:data-replaced'));
  clearStorage();
  resetState();
  flushSave();
  toast('All data has been reset.');
  navigate('#/dashboard');
}

export function addProcess() {
  navigate('#/processes/new');
}

/** Toolbar of data actions (used on Dashboard and Settings). */
export function dataActions({ includeDemo = true } = {}) {
  return [
    includeDemo ? h('button', { type: 'button', class: 'btn', onclick: loadDemo }, 'Load demo') : null,
    h('button', { type: 'button', class: 'btn', onclick: importJson }, 'Import JSON'),
    h('button', { type: 'button', class: 'btn', onclick: exportJson }, 'Export JSON'),
    h('button', { type: 'button', class: 'btn btn-primary', onclick: exportPdf }, 'Export PDF')
  ];
}
