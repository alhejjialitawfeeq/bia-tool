// User-level data actions shared by several views.

import { getState, replaceState, resetState, flushSave } from './store.js';
import { buildDemoData } from './demo.js';
import { exportJSON, parseImportText, readFileText, todayISO, clearStorage } from './storage.js';
import { h, confirmDialog, messageDialog, toast, menuButton, hideBanner } from './ui/components.js';
import { t, tIssue, getLang } from './i18n/index.js';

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
    const ok = await confirmDialog(t('act.demoTitle'), t('act.demoText'), {
      confirmLabel: t('act.demoBtn'),
      danger: true
    });
    if (!ok) return;
  }
  window.dispatchEvent(new CustomEvent('bia:data-replaced'));
  replaceState(buildDemoData(todayISO()));
  flushSave();
  toast(t('act.demoLoaded'));
  navigate('#/dashboard');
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

export async function exportPdf() {
  try {
    const { generatePdf } = await import('./pdf.js');
    await generatePdf(getState());
    toast(t('act.pdfDone'));
  } catch (e) {
    console.error(e);
    await messageDialog(t('act.pdfFailTitle'), t('act.pdfFailText', { error: e && e.message ? e.message : String(e) }));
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

export function addProcess() {
  navigate('#/processes/new');
}

/** Toolbar: "Data ▾" menu (demo, JSON import/export) and the primary Export PDF button. */
export function dataActions({ includeDemo = true } = {}) {
  return [
    menuButton(t('menu.data'), [
      includeDemo ? { label: t('act.loadDemo'), onClick: loadDemo } : null,
      { label: t('act.importJson'), onClick: importJson },
      { label: t('act.exportJson'), onClick: exportJson }
    ]),
    h('button', { type: 'button', class: 'btn btn-primary', onclick: exportPdf, 'aria-describedby': getLang() === 'ar' ? 'pdf-note' : null }, t('act.exportPdf'))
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

/** "Clear it and start your own BIA": removes the sample after a confirmation. */
export async function clearSample() {
  const ok = await confirmDialog(t('sample.confirmTitle'), t('sample.confirmText'), { confirmLabel: t('sample.confirmBtn'), danger: true });
  if (!ok) return;
  window.dispatchEvent(new CustomEvent('bia:data-replaced'));
  clearStorage();
  resetState();
  flushSave();
  setSample(false);
  toast(t('sample.cleared'));
  navigate('#/organization');
}

/** Shown in the Arabic UI next to Export PDF: the report is always in English. */
export function pdfNote() {
  if (getLang() !== 'ar') return null;
  return h('p', { class: 'pdf-note', id: 'pdf-note' }, t('pdf.note'));
}
