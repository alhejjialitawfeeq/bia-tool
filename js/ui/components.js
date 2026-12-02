// Shared UI building blocks: element helper, dialogs, banners, toasts,
// badges, validation icons and the tag input with autocomplete.

import { tierInfo, normalizeTag } from '../engine.js';

let uid = 0;
export function nextId(prefix = 'id') {
  uid += 1;
  return `${prefix}-${uid}`;
}

const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'hidden', 'indeterminate', 'open']);

/** Tiny hyperscript helper. Text is always set as text, never as HTML. */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

// Static, trusted SVG markup only.
const ICONS = {
  warning:
    '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10 1.5 19 18H1L10 1.5Zm0 4.2L4.3 16h11.4L10 5.7ZM9.1 8h1.8v4.2H9.1V8Zm0 5.4h1.8v1.8H9.1v-1.8Z"/></svg>',
  error:
    '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10 1a9 9 0 1 1 0 18 9 9 0 0 1 0-18Zm0 1.8a7.2 7.2 0 1 0 0 14.4 7.2 7.2 0 0 0 0-14.4ZM9.1 5h1.8v6.2H9.1V5Zm0 7.6h1.8v1.8H9.1v-1.8Z"/></svg>',
  check:
    '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="m8 13.6-3.6-3.6-1.3 1.3L8 16.2l9-9-1.3-1.3z"/></svg>',
  menu:
    '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M2 4h16v2H2zm0 5h16v2H2zm0 5h16v2H2z"/></svg>'
};

export function icon(name, cls = '') {
  const span = document.createElement('span');
  span.className = `icon ${cls}`.trim();
  span.innerHTML = ICONS[name] || '';
  return span;
}

export function visuallyHidden(text) {
  return h('span', { class: 'visually-hidden' }, text);
}

export function tierBadge(tierId) {
  const t = tierInfo(tierId);
  if (!t) return h('span', { class: 'badge badge-muted' }, '–');
  return h('span', { class: `badge tier-badge tier-${t.id}` }, t.label);
}

export function incompleteBadge() {
  return h('span', { class: 'badge badge-incomplete' }, 'Incomplete');
}

/** Red error icon + count and amber warning icon + count, always with text. */
export function issueCounts(errors, warnings, compact = false) {
  const wrap = h('span', { class: 'issue-counts' });
  if (errors > 0) {
    wrap.append(
      h('span', { class: 'issue issue-error', title: `${errors} error(s)` }, icon('error'), h('span', {}, compact ? String(errors) : `${errors} error${errors === 1 ? '' : 's'}`), compact ? visuallyHidden(` error${errors === 1 ? '' : 's'}`) : null)
    );
  }
  if (warnings > 0) {
    wrap.append(
      h('span', { class: 'issue issue-warning', title: `${warnings} warning(s)` }, icon('warning'), h('span', {}, compact ? String(warnings) : `${warnings} warning${warnings === 1 ? '' : 's'}`), compact ? visuallyHidden(` warning${warnings === 1 ? '' : 's'}`) : null)
    );
  }
  if (!errors && !warnings) {
    wrap.append(h('span', { class: 'issue issue-ok' }, icon('check'), h('span', {}, compact ? '' : 'No issues'), compact ? visuallyHidden('No issues') : null));
  }
  return wrap;
}

// ---------------------------------------------------------------------------
// Toasts and banners
// ---------------------------------------------------------------------------

export function toast(message, kind = 'info') {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const t = h('div', { class: `toast toast-${kind}` }, message);
  region.append(t);
  setTimeout(() => t.remove(), 4500);
}

export function showBanner(id, { kind = 'error', text, actions = [] }) {
  const host = document.getElementById('banners');
  if (!host) return;
  let b = document.getElementById(`banner-${id}`);
  if (b) b.remove();
  b = h(
    'div',
    { class: `banner banner-${kind}`, id: `banner-${id}`, role: kind === 'error' ? 'alert' : 'status' },
    icon(kind === 'error' ? 'error' : 'warning'),
    h('p', {}, text),
    h('div', { class: 'banner-actions' }, actions.map((a) => h('button', { type: 'button', class: 'btn btn-small', onclick: a.onClick }, a.label)))
  );
  host.append(b);
}

export function hideBanner(id) {
  const b = document.getElementById(`banner-${id}`);
  if (b) b.remove();
}

// ---------------------------------------------------------------------------
// Dialogs (native <dialog> with showModal: inert background, Esc closes)
// ---------------------------------------------------------------------------

/**
 * Opens a modal dialog. Resolves with the chosen action value, or null on
 * cancel/Esc. Focus returns to the element that was focused before.
 */
export function openDialog({ title, body, actions = [], requireText = null, wide = false }) {
  return new Promise((resolve) => {
    const trigger = document.activeElement;
    const titleId = nextId('dlg-title');
    const dlg = h('dialog', { class: `dialog${wide ? ' dialog-wide' : ''}`, 'aria-labelledby': titleId });
    const bodyEl = h('div', { class: 'dialog-body' });
    if (typeof body === 'string') bodyEl.append(h('p', {}, body));
    else if (body) bodyEl.append(body);

    let typed = null;
    const buttons = [];
    if (requireText) {
      const inputId = nextId('dlg-input');
      typed = h('input', { id: inputId, type: 'text', autocomplete: 'off', spellcheck: 'false' });
      bodyEl.append(h('div', { class: 'field' }, h('label', { for: inputId }, `Type ${requireText} to confirm`), typed));
      typed.addEventListener('input', () => {
        for (const b of buttons) if (b.dataset.needsText) b.disabled = typed.value !== requireText;
      });
    }

    let result = null;
    const footer = h('div', { class: 'dialog-actions' });
    for (const a of actions) {
      const btn = h(
        'button',
        {
          type: 'button',
          class: `btn ${a.kind === 'danger' ? 'btn-danger' : a.kind === 'primary' ? 'btn-primary' : ''}`,
          onclick: () => {
            result = a.value;
            dlg.close();
          }
        },
        a.label
      );
      if (requireText && a.value !== null && a.value !== false) {
        btn.dataset.needsText = '1';
        btn.disabled = true;
      }
      buttons.push(btn);
      footer.append(btn);
    }

    dlg.append(h('h2', { id: titleId, class: 'dialog-title' }, title), bodyEl, footer);
    dlg.addEventListener('close', () => {
      dlg.remove();
      if (trigger && typeof trigger.focus === 'function' && document.contains(trigger)) trigger.focus();
      resolve(result);
    });
    document.body.append(dlg);
    dlg.showModal();
    const focusTarget = typed || buttons.find((b) => b.classList.contains('btn-primary') || b.classList.contains('btn-danger')) || buttons[0];
    // Cancel is the safer default focus for destructive confirmations.
    const cancelBtn = buttons.find((b, i) => actions[i].value === null || actions[i].value === false);
    (typed || cancelBtn || focusTarget)?.focus();
  });
}

export async function confirmDialog(title, message, { confirmLabel = 'Confirm', danger = false, requireText = null } = {}) {
  const r = await openDialog({
    title,
    body: message,
    requireText,
    actions: [
      { label: 'Cancel', value: false },
      { label: confirmLabel, value: true, kind: danger ? 'danger' : 'primary' }
    ]
  });
  return r === true;
}

export function messageDialog(title, body) {
  return openDialog({ title, body, actions: [{ label: 'Close', value: true, kind: 'primary' }] });
}

// ---------------------------------------------------------------------------
// Tag input with autocomplete (<datalist>)
// ---------------------------------------------------------------------------

/**
 * Tag input. values: string[]; suggestions(): string[] of tags used anywhere
 * in the dataset; onChange(newValues). Matching is case-insensitive after
 * trimming, and an existing spelling from the dataset is reused.
 */
export function tagInput({ id, label, values, suggestions, onChange, hint }) {
  let tags = [...values];
  const listId = `${id}-list`;
  const hintId = `${id}-hint`;
  const wrap = h('div', { class: 'field tag-field' });
  const tagList = h('ul', { class: 'tag-list', 'aria-label': `${label}: current tags` });
  const input = h('input', {
    id,
    type: 'text',
    list: listId,
    autocomplete: 'off',
    'aria-describedby': hintId,
    placeholder: 'Type and press Enter'
  });
  const datalist = h('datalist', { id: listId });
  const live = h('span', { class: 'visually-hidden', 'aria-live': 'polite' });

  function refreshDatalist() {
    clear(datalist);
    const used = new Set(tags.map(normalizeTag));
    for (const s of suggestions()) if (!used.has(normalizeTag(s))) datalist.append(h('option', { value: s }));
  }

  function renderTags() {
    clear(tagList);
    if (!tags.length) tagList.append(h('li', { class: 'tag-empty' }, 'None yet'));
    tags.forEach((t, i) => {
      tagList.append(
        h(
          'li',
          { class: 'tag' },
          h('span', {}, t),
          h(
            'button',
            {
              type: 'button',
              class: 'tag-remove',
              'aria-label': `Remove ${t}`,
              onclick: () => {
                tags.splice(i, 1);
                live.textContent = `Removed ${t}`;
                commit();
                const next = tagList.querySelectorAll('.tag-remove')[Math.min(i, tags.length - 1)];
                (next || input).focus();
              }
            },
            '×'
          )
        )
      );
    });
  }

  function commit() {
    renderTags();
    refreshDatalist();
    onChange([...tags]);
  }

  function add(raw) {
    const text = String(raw || '').trim();
    if (!text) return;
    const key = normalizeTag(text);
    if (tags.some((t) => normalizeTag(t) === key)) {
      live.textContent = `${text} is already listed`;
      input.value = '';
      return;
    }
    const existing = suggestions().find((s) => normalizeTag(s) === key);
    const value = existing || text;
    tags.push(value);
    live.textContent = `Added ${value}`;
    input.value = '';
    commit();
  }

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add(input.value);
    } else if (e.key === 'Backspace' && !input.value && tags.length) {
      const removed = tags.pop();
      live.textContent = `Removed ${removed}`;
      commit();
    }
  });

  renderTags();
  refreshDatalist();
  wrap.append(
    h('label', { for: id }, label),
    tagList,
    h('div', { class: 'tag-add' }, input, h('button', { type: 'button', class: 'btn', onclick: () => { add(input.value); input.focus(); } }, 'Add', visuallyHidden(` ${label}`))),
    datalist,
    h('p', { class: 'hint', id: hintId }, hint || 'Press Enter to add. Suggestions come from tags used in other processes.'),
    live
  );
  return wrap;
}

// ---------------------------------------------------------------------------
// Roving-tabindex tabs (WAI-ARIA tabs pattern)
// ---------------------------------------------------------------------------

/** tabs: [{ id, label, panel: Node }]. Returns { root, select(id) }. */
export function tabs(tabsDef, { initial, onSelect, label = 'Sections' } = {}) {
  const tablist = h('div', { role: 'tablist', 'aria-label': label, class: 'tablist' });
  const panels = h('div', { class: 'tab-panels' });
  const btns = [];
  tabsDef.forEach((t) => {
    const btn = h('button', {
      type: 'button',
      role: 'tab',
      id: `tab-${t.id}`,
      'aria-controls': `panel-${t.id}`,
      class: 'tab',
      onclick: () => select(t.id, true)
    }, t.label, t.badge || null);
    btns.push(btn);
    tablist.append(btn);
    panels.append(h('div', { role: 'tabpanel', id: `panel-${t.id}`, 'aria-labelledby': `tab-${t.id}`, tabindex: '0', class: 'tab-panel' }, t.panel));
  });

  tablist.addEventListener('keydown', (e) => {
    const i = btns.indexOf(document.activeElement);
    if (i === -1) return;
    let n = null;
    if (e.key === 'ArrowRight') n = (i + 1) % btns.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + btns.length) % btns.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = btns.length - 1;
    if (n !== null) {
      e.preventDefault();
      select(tabsDef[n].id, true);
    }
  });

  function select(id, focus = false) {
    tabsDef.forEach((t, i) => {
      const on = t.id === id;
      btns[i].setAttribute('aria-selected', on ? 'true' : 'false');
      btns[i].tabIndex = on ? 0 : -1;
      panels.querySelector(`#panel-${t.id}`).hidden = !on;
      if (on && focus) btns[i].focus();
    });
    if (onSelect) onSelect(id);
  }

  select(initial || tabsDef[0].id);
  return { root: h('div', { class: 'tabs' }, tablist, panels), select, buttons: btns };
}

export function emptyState({ title, text, actions = [] }) {
  return h(
    'div',
    { class: 'empty-state' },
    h('p', { class: 'empty-title' }, title),
    text ? h('p', { class: 'muted' }, text) : null,
    actions.length ? h('div', { class: 'button-row' }, actions) : null
  );
}

export function pageHeader(title, ...actions) {
  return h('div', { class: 'page-header' }, h('h1', { tabindex: '-1', id: 'page-title' }, title), actions.length ? h('div', { class: 'button-row' }, actions) : null);
}
