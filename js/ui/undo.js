// Undo / redo for the user: header button, keyboard, toasts with an Undo
// action. The history itself lives in the store (js/store.js, js/history.js).

import { undo, redo, peekUndo, onHistory, getState } from '../store.js';
import { t } from '../i18n/index.js';
import { h, toast } from './components.js';
import { currentRoute, navigate } from '../router.js';

/** "delete "Payroll"" etc. from a history label ({ key, params }). */
export function labelText(label) {
  return label ? t(label.key, label.params) : t('undo.l.change');
}

/** A toast for a data change, with an Undo button. */
export function toastUndo(message, kind = 'info') {
  return toast(message, kind, { action: { label: t('undo.button'), onClick: undoLast } });
}

/** After undo/redo: an editor whose process is gone goes back to the list. */
function afterRestore() {
  const r = currentRoute();
  if (r.key === 'editor' && r.id !== 'new' && !getState().processes.some((p) => p.id === r.id)) navigate('#/processes');
}

export function undoLast() {
  // A form with an unsaved draft (with errors): Undo first throws that draft away, and stops there
  const ev = new CustomEvent('bia:before-restore', { cancelable: true });
  window.dispatchEvent(ev);
  if (ev.defaultPrevented) {
    window.dispatchEvent(new CustomEvent('bia:rerender'));
    toast(t('undo.draftDone'));
    return true;
  }
  const label = undo();
  if (!label) {
    toast(t('undo.nothing'));
    return false;
  }
  afterRestore();
  toast(t('undo.done', { what: labelText(label) }), 'info', { action: { label: t('undo.redo'), onClick: redoLast } });
  return true;
}

export function redoLast() {
  window.dispatchEvent(new CustomEvent('bia:before-restore'));
  const label = redo();
  if (!label) return false;
  afterRestore();
  toast(t('undo.redone', { what: labelText(label) }), 'info', { action: { label: t('undo.button'), onClick: undoLast } });
  return true;
}

let headerBtn = null;

function syncButton() {
  if (!headerBtn) return;
  const l = peekUndo();
  headerBtn.disabled = !l;
  headerBtn.title = l ? t('undo.title', { what: labelText(l) }) : t('undo.nothing');
}

onHistory(syncButton);

/** Header "↶ Undo" (icon only on phones). Disabled when there is nothing to undo. */
export function undoButton() {
  headerBtn = h(
    'button',
    { type: 'button', class: 'undo-btn', id: 'undo-btn', 'aria-label': t('undo.button'), onclick: undoLast },
    h('span', { class: 'undo-icon', 'aria-hidden': 'true' }, '↶'),
    h('span', { class: 'undo-text', 'aria-hidden': 'true' }, t('undo.button'))
  );
  syncButton();
  return headerBtn;
}

/**
 * Ctrl/⌘+Z undo, Ctrl/⌘+Shift+Z and Ctrl+Y redo. Not inside text fields and
 * selects (the browser's own text undo works there) and not while a modal
 * dialog is open.
 */
export function onUndoKey(e) {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = String(e.key || '').toLowerCase();
  const isUndo = key === 'z' && !e.shiftKey;
  const isRedo = (key === 'z' && e.shiftKey) || (key === 'y' && e.ctrlKey && !e.shiftKey);
  if (!isUndo && !isRedo) return;
  const el = e.target;
  if (el && el.closest && (el.closest('input, textarea, select') || el.isContentEditable)) return;
  if (document.querySelector('dialog[open]')) return;
  e.preventDefault();
  if (isUndo) undoLast();
  else redoLast();
}
