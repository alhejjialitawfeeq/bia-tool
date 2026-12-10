// Shared UI building blocks: element helper, dialogs, banners, toasts,
// badges, validation icons and the tag input with autocomplete.

import { tierInfo, normalizeTag, tierParams } from '../engine.js';
import { getState } from '../store.js';
import { t, tCount } from '../i18n/index.js';
import { CONTACTS } from '../constants.js';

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
  info:
    '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10 1a9 9 0 1 1 0 18 9 9 0 0 1 0-18Zm0 1.8a7.2 7.2 0 1 0 0 14.4 7.2 7.2 0 0 0 0-14.4ZM9.1 8.6h1.8V15H9.1V8.6Zm0-3.6h1.8v1.8H9.1V5Z"/></svg>',
  error:
    '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10 1a9 9 0 1 1 0 18 9 9 0 0 1 0-18Zm0 1.8a7.2 7.2 0 1 0 0 14.4 7.2 7.2 0 0 0 0-14.4ZM9.1 5h1.8v6.2H9.1V5Zm0 7.6h1.8v1.8H9.1v-1.8Z"/></svg>',
  check:
    '<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path fill="currentColor" d="m8 13.6-3.6-3.6-1.3 1.3L8 16.2l9-9-1.3-1.3z"/></svg>',
  clock:
    '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20Zm0 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm1 3v4.6l3.4 2-1 1.7L11 12.7V7h2Z"/></svg>',
  tiers:
    '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 4h18v4H3V4Zm2 6h14v4H5v-4Zm3 6h8v4H8v-4Z"/></svg>',
  report:
    '<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" focusable="false"><path fill="currentColor" d="M6 2h9l5 5v15H6a2 2 0 0 1-2-2V4c0-1.1.9-2 2-2Zm8 1.5V8h4.5L14 3.5ZM8 12h8v2H8v-2Zm0 4h8v2H8v-2Zm0-8h4v2H8V8Z"/></svg>',
  home:
    '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M10 2 1.5 9.2l1.2 1.4L4 9.5V18h5v-5h2v5h5V9.5l1.3 1.1 1.2-1.4L10 2Zm4 14h-1v-5H7v5H6V7.8l4-3.4 4 3.4V16Z"/></svg>',
  menu:
    '<svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" focusable="false"><path fill="currentColor" d="M2 4h16v2H2zm0 5h16v2H2zm0 5h16v2H2z"/></svg>',
  portfolio:
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm6.9 6h-3a15.7 15.7 0 0 0-1.3-4 8.1 8.1 0 0 1 4.3 4ZM12 4c.8 1.1 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.9 1.9-4ZM4.3 14a8 8 0 0 1 0-4h3.4a16 16 0 0 0 0 4H4.3Zm.8 2h3a15.7 15.7 0 0 0 1.3 4 8.1 8.1 0 0 1-4.3-4Zm3-8h-3a8.1 8.1 0 0 1 4.3-4 15.7 15.7 0 0 0-1.3 4ZM12 20c-.8-1.1-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.9-1.9 4Zm2.3-6H9.7a14.6 14.6 0 0 1 0-4h4.6a14.6 14.6 0 0 1 0 4Zm.3 6c.6-1.2 1-2.6 1.3-4h3a8.1 8.1 0 0 1-4.3 4Zm1.7-6a16 16 0 0 0 0-4h3.4a8 8 0 0 1 0 4h-3.4Z"/></svg>',
  linkedin:
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.13 2.06 2.06 0 0 1 0 4.13ZM7.12 20.45H3.56V9h3.56v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0Z"/></svg>',
  email:
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Zm1 2.4V17h16V7.4l-8 5.3-8-5.3ZM5.6 7 12 11.2 18.4 7H5.6Z"/></svg>',
  whatsapp:
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 1.8a8.2 8.2 0 1 1-4.2 15.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 0 1 12 3.8Z"/><path fill="currentColor" d="M8.6 7.2c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.4 0 .6l-.5.7c-.1.2-.2.3 0 .6.6 1 1.4 1.8 2.5 2.4.3.2.4.1.6-.1l.6-.8c.2-.2.4-.2.6-.1l1.8.9c.3.1.4.2.4.4 0 .5-.2 1.4-1.1 1.9-.8.4-1.8.5-3.6-.3-2.1-.9-3.6-3-3.9-3.5-.3-.4-1-1.5-1-2.7 0-1.2.6-1.8 1-2.1.2-.2.4-.3.6-.3Z"/></svg>',
  telegram:
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M21.9 4.3 18.6 19.9c-.2 1-.9 1.3-1.7.8l-4.8-3.6-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.9 8.9-8c.4-.3-.1-.5-.6-.2L6.4 13.6l-4.7-1.5c-1-.3-1-1 .2-1.5L20.5 3.4c.9-.3 1.6.2 1.4.9Z"/></svg>'
};

/**
 * Author contact links: each opens in a new tab with rel="noopener".
 * keys: subset of CONTACTS. compact: icon-only buttons (label kept as accessible name).
 */
export function contactLinks(keys, { compact = false, cls = '' } = {}) {
  return h(
    'ul',
    { class: `contact-links ${compact ? 'contact-compact' : ''} ${cls}`.trim(), 'aria-label': t('author.links') },
    keys.map((k) => {
      const label = t(`contact.${k}`);
      return h(
        'li',
        {},
        h(
          'a',
          {
            href: CONTACTS[k],
            target: '_blank',
            rel: 'noopener noreferrer',
            class: `contact-link contact-${k}`,
            'aria-label': t('contact.newTab', { label }),
            title: label
          },
          icon(k),
          compact ? null : h('span', { dir: 'auto' }, label)
        )
      );
    })
  );
}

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
  const tier = tierInfo(tierId);
  if (!tier) return h('span', { class: 'badge badge-muted' }, '–');
  return h('span', { class: `badge tier-badge tier-${tier.id}` }, t(`tier.${tier.id}`));
}

export function incompleteBadge() {
  return h('span', { class: 'badge badge-incomplete' }, t('common.incomplete'));
}

/** Red error icon + count and amber warning icon + count, always with text. */
export function issueCounts(errors, warnings, compact = false) {
  const wrap = h('span', { class: 'issue-counts' });
  // Compact (lists): one plain "n things to check" item instead of bare "⚠ n" numbers
  if (compact && errors + warnings > 0) {
    const text = tCount('issue.check', errors + warnings);
    wrap.append(h('span', { class: `issue ${errors ? 'issue-error' : 'issue-warning'}`, title: text }, icon(errors ? 'error' : 'warning'), h('span', {}, text)));
    return wrap;
  }
  const errText = tCount('issue.errors', errors);
  const warnText = tCount('issue.warnings', warnings);
  if (errors > 0) {
    wrap.append(h('span', { class: 'issue issue-error', title: errText }, icon('error'), compact ? [h('span', { 'aria-hidden': 'true' }, String(errors)), visuallyHidden(errText)] : h('span', {}, errText)));
  }
  if (warnings > 0) {
    wrap.append(h('span', { class: 'issue issue-warning', title: warnText }, icon('warning'), compact ? [h('span', { 'aria-hidden': 'true' }, String(warnings)), visuallyHidden(warnText)] : h('span', {}, warnText)));
  }
  if (!errors && !warnings) {
    wrap.append(h('span', { class: 'issue issue-ok', title: t('issue.none') }, icon('check'), compact ? visuallyHidden(t('issue.none')) : h('span', {}, t('issue.none'))));
  }
  return wrap;
}

// ---------------------------------------------------------------------------
// Toasts and banners
// ---------------------------------------------------------------------------

/**
 * Short message in the #toast-region (role=status). With an action
 * ({ label, onClick }, e.g. Undo) it stays 8 s instead of 4.5 s, and does not
 * close while it has focus or the pointer is over it.
 */
export function toast(message, kind = 'info', { action = null, duration = null } = {}) {
  const region = document.getElementById('toast-region');
  if (!region) return null;
  const el = h('div', { class: `toast toast-${kind}${action ? ' toast-has-action' : ''}`, 'data-born': String(Date.now()) }, h('span', { class: 'toast-text' }, message));
  const ms = duration || (action ? 8000 : 4500);
  let timer = null;
  let held = 0;
  const remove = () => {
    clearTimeout(timer);
    el.remove();
  };
  const arm = () => {
    clearTimeout(timer);
    if (!held) timer = setTimeout(remove, ms);
  };
  if (action) {
    el.append(
      h(
        'button',
        {
          type: 'button',
          class: 'toast-action',
          onclick: () => {
            remove();
            action.onClick();
          }
        },
        action.label
      )
    );
    const hold = (d) => () => {
      held = Math.max(0, held + d);
      arm();
    };
    el.addEventListener('mouseenter', hold(1));
    el.addEventListener('mouseleave', hold(-1));
    el.addEventListener('focusin', hold(1));
    el.addEventListener('focusout', hold(-1));
  }
  // one toast at a time: the newest replaces the old one
  region.replaceChildren(el);
  window.dispatchEvent(new Event('bia:toast'));
  arm();
  return el;
}

/** On a route change: close the toast unless it offers Undo (an action). */
/**
 * Route change: toasts close, Undo toasts included (the header Undo still
 * covers them). A toast shown by the action that changed the route (under a
 * second old) stays.
 */
export function clearToasts() {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const now = Date.now();
  for (const el of region.querySelectorAll('.toast')) if (!(now - Number(el.dataset.born) < 1000)) el.remove();
}

export function showBanner(id, { kind = 'error', text, actions = [] }) {
  const host = document.getElementById('banners');
  if (!host) return;
  let b = document.getElementById(`banner-${id}`);
  if (b) b.remove();
  b = h(
    'div',
    { class: `banner banner-${kind}`, id: `banner-${id}`, role: kind === 'error' ? 'alert' : 'status' },
    kind === 'info' ? null : icon(kind === 'error' ? 'error' : 'warning'),
    h('p', { class: 'banner-text', title: typeof text === 'string' ? text : null }, text),
    h(
      'div',
      { class: 'banner-actions' },
      actions.map((a) =>
        h(
          'button',
          { type: 'button', class: `btn btn-small${a.primary ? ' btn-primary' : ''}${a.cls ? ` ${a.cls}` : ''}`, 'data-action': a.id || null, onclick: a.onClick },
          // arrows flip in RTL (.arrow-start / .arrow-end), never hard-coded
          a.arrow === 'start' ? h('span', { class: 'arrow-start', 'aria-hidden': 'true' }) : null,
          a.arrow === 'start' ? ' ' : null,
          a.short ? [h('span', { class: 'label-long' }, a.label), h('span', { class: 'label-short', 'aria-hidden': 'true' }, a.short)] : a.label,
          a.arrow === 'end' ? ' ' : null,
          a.arrow === 'end' ? h('span', { class: 'arrow-end', 'aria-hidden': 'true' }) : null
        )
      )
    )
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
      bodyEl.append(h('div', { class: 'field' }, h('label', { for: inputId }, t('dialog.typeToConfirm', { word: requireText })), typed));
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
            // keepOpen: run the action and leave the dialog open (e.g. "Export backup first")
            if (a.keepOpen) {
              a.onClick?.(() => {
                result = a.value;
                dlg.close();
              });
              return;
            }
            result = a.value;
            dlg.close();
          }
        },
        a.label
      );
      if (a.id) btn.dataset.action = a.id;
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
    // A tap on the backdrop (outside the dialog box) closes it like Esc / Cancel.
    let downOutside = false;
    const outsideBox = (e) => {
      if (e.target !== dlg) return false;
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    dlg.addEventListener('pointerdown', (e) => {
      downOutside = outsideBox(e);
    });
    dlg.addEventListener('click', (e) => {
      if (downOutside && outsideBox(e)) dlg.close();
      downOutside = false;
    });
    document.body.append(dlg);
    dlg.showModal();
    const focusTarget = typed || buttons.find((b) => b.classList.contains('btn-primary') || b.classList.contains('btn-danger')) || buttons[0];
    // Cancel is the safer default focus for destructive confirmations.
    const cancelBtn = buttons.find((b, i) => !actions[i].keepOpen && (actions[i].value === null || actions[i].value === false));
    (typed || cancelBtn || focusTarget)?.focus();
  });
}

export async function confirmDialog(title, message, { confirmLabel = t('common.confirm'), danger = false, requireText = null } = {}) {
  const r = await openDialog({
    title,
    body: message,
    requireText,
    actions: [
      { label: t('common.cancel'), value: false },
      { label: confirmLabel, value: true, kind: danger ? 'danger' : 'primary' }
    ]
  });
  return r === true;
}

export function messageDialog(title, body) {
  return openDialog({ title, body, actions: [{ label: t('common.close'), value: true, kind: 'primary' }] });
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
  const tagList = h('ul', { class: 'tag-list', 'aria-label': t('tag.current', { label }) });
  const input = h('input', {
    id,
    type: 'text',
    dir: 'auto',
    list: listId,
    autocomplete: 'off',
    'aria-describedby': hintId,
    placeholder: t('tag.placeholder')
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
    if (!tags.length) tagList.append(h('li', { class: 'tag-empty' }, t('tag.none')));
    tags.forEach((tag, i) => {
      tagList.append(
        h(
          'li',
          { class: 'tag' },
          h('span', { dir: 'auto' }, tag),
          h(
            'button',
            {
              type: 'button',
              class: 'tag-remove',
              'aria-label': t('tag.remove', { tag }),
              onclick: () => {
                tags.splice(i, 1);
                live.textContent = t('tag.removed', { tag });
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
      live.textContent = t('tag.exists', { tag: text });
      input.value = '';
      return;
    }
    const existing = suggestions().find((s) => normalizeTag(s) === key);
    const value = existing || text;
    tags.push(value);
    live.textContent = t('tag.added', { tag: value });
    input.value = '';
    commit();
  }

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      add(input.value);
    } else if (e.key === 'Backspace' && !input.value && tags.length) {
      const removed = tags.pop();
      live.textContent = t('tag.removed', { tag: removed });
      commit();
    }
  });

  renderTags();
  refreshDatalist();
  wrap.append(
    h('label', { for: id }, label),
    tagList,
    h('div', { class: 'tag-add' }, input, h('button', { type: 'button', class: 'btn', onclick: () => { add(input.value); input.focus(); } }, t('common.add'), visuallyHidden(` ${label}`))),
    datalist,
    h('p', { class: 'hint', id: hintId }, hint || t('tag.hint')),
    live
  );
  return wrap;
}

// ---------------------------------------------------------------------------
// Roving-tabindex tabs (WAI-ARIA tabs pattern)
// ---------------------------------------------------------------------------

/** tabs: [{ id, label, panel: Node }]. Returns { root, select(id) }. */
export function tabs(tabsDef, { initial, onSelect, label = t('tabs.label') } = {}) {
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
      if (on && btns[i].isConnected && btns[i].scrollIntoView) btns[i].scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
    updateFades();
    if (onSelect) onSelect(id);
  }

  // Fade edges show that the tab strip scrolls (small screens).
  function updateFades() {
    const max = tablist.scrollWidth - tablist.clientWidth;
    const pos = Math.abs(tablist.scrollLeft);
    tablist.classList.toggle('fade-start', max > 2 && pos > 2);
    tablist.classList.toggle('fade-end', max > 2 && pos < max - 2);
  }
  tablist.addEventListener('scroll', updateFades, { passive: true });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(updateFades).observe(tablist);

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


// ---------------------------------------------------------------------------
// Info toggletip: a small "i" button that shows a one-line plain definition.
// ---------------------------------------------------------------------------

const TERM_LABEL = { mtpd: 'col.mtpd', rto: 'col.rto', rpo: 'col.rpo', tier: 'lbl.tier', mbco: 'term.mbcoShort' };

/** Always-visible plain explanations of MTPD / RTO / RPO where they first appear. */
export function termNote(terms) {
  return h('ul', { class: 'term-note', 'aria-label': t('expl.label') }, terms.map((k) => h('li', {}, t(`expl.${k}`))));
}

export function infoTip(term) {
  const id = nextId('tip');
  const pop = h('span', { class: 'info-pop', id, role: 'status', hidden: true });
  const btn = h(
    'button',
    {
      type: 'button',
      class: 'info-tip',
      'aria-label': t('info.what', { term: t(TERM_LABEL[term]) }),
      'aria-expanded': 'false',
      'aria-controls': id,
      title: t(`term.${term}`, tierParams(getState().settings))
    },
    'i'
  );
  const close = () => {
    pop.hidden = true;
    pop.textContent = '';
    btn.setAttribute('aria-expanded', 'false');
  };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (!pop.hidden) return close();
    // Setting text after un-hiding makes screen readers announce it.
    pop.hidden = false;
    pop.textContent = t(`term.${term}`, tierParams(getState().settings));
    btn.setAttribute('aria-expanded', 'true');
  });
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !pop.hidden) {
      e.stopPropagation();
      close();
    }
  });
  btn.addEventListener('blur', () => setTimeout(close, 150));
  return h('span', { class: 'info-wrap' }, btn, pop);
}

// ---------------------------------------------------------------------------
// Menu button (e.g. "Data ▾"): arrow keys, Esc and outside click close it.
// ---------------------------------------------------------------------------

export function menuButton(label, items, { cls = '', ariaLabel = null, caret = true, sheet = false, menuCls = '' } = {}) {
  const menuId = nextId('menu');
  const btn = h('button', { type: 'button', class: `btn ${cls}`.trim(), 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': menuId, 'aria-label': ariaLabel, title: ariaLabel }, label, caret ? h('span', { 'aria-hidden': 'true', class: 'caret' }, ' ▾') : null);
  // sheet: shown as a bottom sheet on phones (CSS)
  const menu = h('ul', { class: `menu${sheet ? ' menu-sheet' : ''}${menuCls ? ` ${menuCls}` : ''}`, id: menuId, role: 'menu', hidden: true });
  const entries = items.filter(Boolean).map((it) =>
    h(
      'li',
      { role: 'none' },
      h(
        'button',
        {
          type: 'button',
          role: 'menuitem',
          tabindex: '-1',
          class: 'menu-item',
          'data-action': it.action || null,
          onclick: () => {
            close(false);
            it.onClick();
          }
        },
        it.label
      )
    )
  );
  menu.append(...entries);
  const buttons = () => [...menu.querySelectorAll('[role="menuitem"]')];
  function open(focusIndex = 0) {
    menu.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    const b = buttons();
    (b[(focusIndex + b.length) % b.length] || b[0]).focus();
    // clicks on the button itself are inside the wrap, so this can start at once
    document.addEventListener('click', outside);
  }
  function close(focusBtn = true) {
    if (menu.hidden) return;
    menu.hidden = true;
    btn.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', outside);
    if (focusBtn) btn.focus();
  }
  function outside(e) {
    // a tap outside closes the menu and gives focus back to its button
    if (!wrap.contains(e.target)) close(!(e.target.closest && e.target.closest('a, button, input, select, textarea, summary, [tabindex]')));
  }
  btn.addEventListener('click', () => (menu.hidden ? open(0) : close()));
  btn.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      open(0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      open(-1);
    }
  });
  menu.addEventListener('keydown', (e) => {
    const b = buttons();
    const i = b.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      b[(i + 1) % b.length].focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      b[(i - 1 + b.length) % b.length].focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      b[0].focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      b[b.length - 1].focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      close(false);
    }
  });
  const wrap = h('div', { class: 'menu-wrap' }, btn, menu);
  return wrap;
}
