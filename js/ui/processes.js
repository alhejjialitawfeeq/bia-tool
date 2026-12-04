// Processes page: prioritized table (sortable, filterable, cards on mobile),
// incomplete processes list, and add / edit / duplicate / delete actions.

import { getState, update } from '../store.js';
import { rankProcesses, validateProcess, copyName, compareNames } from '../engine.js';
import { t, fmtHours, tMtpd } from '../i18n/index.js';
import { TIERS } from '../constants.js';
import { infoTip } from './components.js';
import { menuButton } from './components.js';
import { h, clear, tierBadge, incompleteBadge, issueCounts, emptyState, pageHeader, visuallyHidden, nextId } from './components.js';
import { toastUndo } from './undo.js';
import { stepHeader } from './stepper.js';
import { addProcess, loadDemo, navigate } from '../actions.js';
import { quickDraftNotice, discardQuickDraft } from './wizard.js';

export function newId() {
  if (globalThis.crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // RFC 4122 v4 fallback
  const b = new Uint8Array(16);
  if (globalThis.crypto && crypto.getRandomValues) crypto.getRandomValues(b);
  else for (let i = 0; i < 16; i += 1) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function duplicateProcess(id) {
  const state = getState();
  const src = state.processes.find((p) => p.id === id);
  if (!src) return;
  const now = new Date().toISOString();
  const copy = JSON.parse(JSON.stringify(src));
  copy.id = newId();
  copy.name = copyName(src.name, state.processes.map((p) => p.name));
  copy.createdAt = now;
  copy.updatedAt = now;
  delete copy.ownerValidation; // a copy has not been validated by its owner
  update((s) => ({ ...s, processes: [...s.processes, copy] }), { label: { key: 'undo.l.duplicate', params: { name: src.name } } });
  toastUndo(t('proc.duplicated', { name: copy.name }));
}

export async function deleteProcess(id) {
  const p = getState().processes.find((x) => x.id === id);
  if (!p) return false;
  // No confirmation: the toast's Undo (and the header Undo) bring it back.
  // other processes no longer depend on the deleted one
  update((s) => ({
    ...s,
    processes: s.processes
      .filter((x) => x.id !== id)
      .map((x) => (Array.isArray(x.dependsOn) && x.dependsOn.includes(id) ? { ...x, dependsOn: x.dependsOn.filter((d) => d !== id) } : x))
  }), { label: { key: 'undo.l.delete', params: { name: p.name } } });
  toastUndo(t('proc.deleted', { name: p.name }));
  return true;
}

/** Delete from the list, then move focus to the next row (or the list heading). */
async function deleteFromList(id) {
  const before = [...document.querySelectorAll('main .process-link')];
  const idx = before.findIndex((a) => a.getAttribute('href') === `#/processes/${encodeURIComponent(id)}`);
  if (!(await deleteProcess(id))) return;
  const after = [...document.querySelectorAll('main .process-link')];
  const target = after[Math.min(Math.max(idx, 0), after.length - 1)] || document.getElementById('prio-h') || document.getElementById('page-title');
  if (target) {
    if (!target.matches('a, button')) target.setAttribute('tabindex', '-1');
    target.focus();
  }
}

// Module-level UI state so sorting and filters survive re-renders.
const ui = { sortKey: 'rank', sortDir: 'ascending', dept: '', tier: '', filtersOpen: null };

// "Show all columns" (wide screens) is remembered in this browser.
export const COLS_KEY = 'bia-tool-cols';
function allColumns() {
  try {
    return localStorage.getItem(COLS_KEY) === 'all';
  } catch (e) {
    return false;
  }
}
function setAllColumns(on) {
  try {
    if (on) localStorage.setItem(COLS_KEY, 'all');
    else localStorage.removeItem(COLS_KEY);
  } catch (e) {
    /* storage unavailable: the choice lasts for this page only */
  }
}
const extraCls = (key) => (COLUMNS.find((c) => c.key === key)?.extra ? 'col-extra' : '');

const COLUMNS = [
  { key: 'rank', label: 'col.rank', value: (e) => e.rank },
  { key: 'name', label: 'col.process', value: (e) => e.process.name, text: true },
  { key: 'department', label: 'col.department', value: (e) => e.process.department, text: true, extra: true },
  { key: 'owner', label: 'col.owner', value: (e) => e.process.owner, text: true, extra: true },
  { key: 'tier', label: 'col.tier', value: (e) => e.metrics.tier },
  { key: 'mtpd', label: 'col.mtpd', title: 'col.mtpdTitle', value: (e) => e.metrics.mtpdHours },
  { key: 'rto', label: 'col.rto', title: 'col.rtoTitle', value: (e) => e.metrics.effectiveRto },
  { key: 'rpo', label: 'col.rpo', title: 'col.rpoTitle', value: (e) => (e.process.rpoHours === null ? null : e.process.rpoHours), extra: true },
  { key: 'peak', label: 'col.peak', title: 'col.peakTitle', value: (e) => e.metrics.peakAtMtpd, extra: true },
  { key: 'cumulative', label: 'col.cumulative', value: (e) => e.metrics.cumulative, extra: true }
];

function sortEntries(entries) {
  const col = COLUMNS.find((c) => c.key === ui.sortKey) || COLUMNS[0];
  const dir = ui.sortDir === 'ascending' ? 1 : -1;
  return [...entries].sort((a, b) => {
    const va = col.value(a);
    const vb = col.value(b);
    if (va === null || va === undefined) return vb === null || vb === undefined ? a.rank - b.rank : 1;
    if (vb === null || vb === undefined) return -1;
    let c;
    if (col.text) c = compareNames(va, vb);
    else c = va === vb ? 0 : va < vb ? -1 : 1;
    return c * dir || a.rank - b.rank;
  });
}

export function rtoCell(metrics) {
  if (!metrics.complete) return t('common.incomplete');
  const src = metrics.rtoSource;
  const word = t(src === 'O' ? 'rto.override' : 'rto.suggested');
  return h(
    'span',
    { class: 'rto' },
    fmtHours(metrics.effectiveRto),
    ' ',
    h('span', { class: `rto-tag rto-${src}`, title: word, 'aria-hidden': 'true' }, t(`rto.${src}`)),
    visuallyHidden(` (${word})`)
  );
}

function rowActions(p) {
  return h(
    'div',
    { class: 'row-actions' },
    h('a', { class: 'btn btn-small', href: `#/processes/${encodeURIComponent(p.id)}` }, t('common.edit'), visuallyHidden(` ${p.name}`)),
    // Duplicate and Delete live in a "⋯" menu (a bottom sheet on phones)
    menuButton(
      h('span', { 'aria-hidden': 'true' }, '⋯'),
      [
        { label: t('common.duplicate'), action: 'duplicate', onClick: () => duplicateProcess(p.id) },
        { label: t('common.delete'), action: 'delete', onClick: () => deleteFromList(p.id) }
      ],
      { cls: 'btn-small row-more', ariaLabel: t('proc.more', { name: p.name }), caret: false, sheet: true }
    )
  );
}

function nameCell(p, state) {
  const v = validateProcess(p, state);
  return h('div', { class: 'name-cell' }, h('a', { href: `#/processes/${encodeURIComponent(p.id)}`, class: 'process-link', dir: 'auto' }, p.name), issueCounts(v.errors.length, v.warnings.length, true));
}

function prioritizedTable(entries, state) {
  const buckets = state.settings.buckets;
  const thead = h(
    'thead',
    {},
    h(
      'tr',
      {},
      COLUMNS.map((c) => {
        const active = ui.sortKey === c.key;
        return h(
          'th',
          { scope: 'col', class: c.extra ? 'col-extra' : null, 'aria-sort': active ? ui.sortDir : 'none', title: c.title ? t(c.title) : null },
          h(
            'button',
            {
              type: 'button',
              class: 'sort-btn',
              onclick: () => {
                if (ui.sortKey === c.key) ui.sortDir = ui.sortDir === 'ascending' ? 'descending' : 'ascending';
                else {
                  ui.sortKey = c.key;
                  ui.sortDir = 'ascending';
                }
                rerender();
              }
            },
            t(c.label),
            h('span', { class: 'sort-ind', 'aria-hidden': 'true' }, active ? (ui.sortDir === 'ascending' ? '▲' : '▼') : '↕')
          ),
          ['mtpd', 'rto', 'rpo', 'tier'].includes(c.key) ? infoTip(c.key) : null
        );
      }),
      h('th', { scope: 'col' }, t('col.actions'))
    )
  );
  const tbody = h(
    'tbody',
    {},
    sortEntries(entries).map((e) => {
      const more = h(
        'button',
        {
          type: 'button',
          class: 'link-btn more-details cards-only',
          'aria-expanded': 'false',
          onclick: (ev) => {
            const btn = ev.currentTarget;
            const open = btn.closest('tr').classList.toggle('show-more');
            btn.setAttribute('aria-expanded', String(open));
            btn.textContent = t(open ? 'proc.lessDetails' : 'proc.moreDetails');
          }
        },
        t('proc.moreDetails')
      );
      return h(
        'tr',
        {},
        h('td', { 'data-label': t('col.rank'), class: 'num rank-cell card-extra' }, String(e.rank)),
        h('td', { 'data-label': t('col.process'), class: 'card-title' }, nameCell(e.process, state)),
        h('td', { 'data-label': t('col.department'), dir: 'auto', class: `${extraCls('department')} card-extra` }, e.process.department),
        h('td', { 'data-label': t('col.owner'), dir: 'auto', class: `${extraCls('owner')} card-extra` }, e.process.owner),
        h('td', { 'data-label': t('col.tier') }, tierBadge(e.metrics.tier)),
        h('td', { 'data-label': t('col.mtpd') }, tMtpd(e.metrics, buckets)),
        h('td', { 'data-label': t('col.rto') }, rtoCell(e.metrics)),
        h('td', { 'data-label': t('col.rpo'), class: `${extraCls('rpo')} card-extra` }, e.process.rpoHours === null ? '–' : fmtHours(e.process.rpoHours)),
        h('td', { 'data-label': t('col.peak'), class: `num ${extraCls('peak')} card-extra` }, String(e.metrics.peakAtMtpd)),
        h('td', { 'data-label': t('col.cumulative'), class: `num ${extraCls('cumulative')} card-extra` }, String(e.metrics.cumulative)),
        h('td', { 'data-label': t('col.actions'), class: 'actions-cell' }, h('div', { class: 'row-actions-wrap' }, more, rowActions(e.process)))
      );
    })
  );
  return h(
    'div',
    { class: 'table-wrap' },
    h('table', { class: `data-table responsive-table prioritized-table${allColumns() ? ' cols-all' : ''}` }, h('caption', { class: 'visually-hidden' }, t('proc.caption')), thead, tbody)
  );
}

function incompleteTable(entries, state) {
  const n = state.settings.buckets.length * 6;
  return h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'data-table responsive-table' },
      h('caption', { class: 'visually-hidden' }, t('proc.incCaption')),
      h('thead', {}, h('tr', {}, ['col.process', 'col.department', 'col.owner', 'col.status', 'col.ratedCells', 'col.actions'].map((k) => h('th', { scope: 'col' }, t(k))))),
      h(
        'tbody',
        {},
        entries.map((e) => {
          const rated = Object.values(e.process.ratings).flat().filter((v) => v > 0).length;
          return h(
            'tr',
            {},
            h('td', { 'data-label': t('col.process'), class: 'card-title' }, nameCell(e.process, state)),
            h('td', { 'data-label': t('col.department'), dir: 'auto' }, e.process.department),
            h('td', { 'data-label': t('col.owner'), dir: 'auto' }, e.process.owner),
            h('td', { 'data-label': t('col.status') }, incompleteBadge()),
            h('td', { 'data-label': t('col.ratedCells'), class: 'num' }, h('bdi', {}, `${rated} / ${n}`)),
            h('td', { 'data-label': t('col.actions') }, rowActions(e.process))
          );
        })
      )
    )
  );
}

let rerender = () => {};

export function renderProcesses(container) {
  rerender = () => {
    const active = document.activeElement;
    const activeLabel = active && active.classList.contains('sort-btn') ? active.textContent : null;
    draw();
    if (activeLabel) {
      const btn = [...container.querySelectorAll('.sort-btn')].find((b) => b.textContent === activeLabel);
      if (btn) btn.focus();
    }
  };

  function draw() {
    clear(container);
    const state = getState();
    container.append(
      stepHeader(1, t('title.processes'), t('step.proc.intro'), h('button', { type: 'button', class: 'btn btn-primary', id: 'add-process', onclick: addProcess }, t('act.addProcess')))
    );

    const draftNote = quickDraftNotice({ onContinue: () => navigate('#/processes/quick'), onDiscard: () => discardQuickDraft(draw) });
    if (draftNote) container.append(draftNote);

    if (!state.processes.length) {
      container.append(
        h('section', { class: 'card' }, emptyState({
          title: t('proc.emptyTitle'),
          text: t('proc.emptyText'),
          actions: [
            h('button', { type: 'button', class: 'btn btn-primary', onclick: addProcess }, t('act.addProcess')),
            h('button', { type: 'button', class: 'btn', onclick: loadDemo }, t('act.loadDemo'))
          ]
        }))
      );
      return;
    }

    const { ranked, incomplete } = rankProcesses(state.processes, state.settings);
    const departments = [...new Set(state.processes.map((p) => p.department.trim()).filter(Boolean))].sort(compareNames);
    if (ui.dept && !departments.includes(ui.dept)) ui.dept = '';

    const deptId = nextId('flt-dept');
    const tierId = nextId('flt-tier');
    const sortId = nextId('sort-by');
    const dirId = nextId('sort-dir');
    const sortControls = h(
      'div',
      { class: 'sort-controls cards-only' },
      h(
        'div',
        { class: 'field field-inline' },
        h('label', { for: sortId }, t('proc.sortBy')),
        h(
          'select',
          { id: sortId, onchange: (e) => { ui.sortKey = e.target.value; draw(); document.getElementById(sortId)?.focus(); } },
          COLUMNS.map((c) => h('option', { value: c.key, selected: ui.sortKey === c.key }, t(c.label)))
        )
      ),
      h(
        'div',
        { class: 'field field-inline' },
        h('label', { for: dirId }, t('proc.sortDir')),
        h(
          'select',
          { id: dirId, onchange: (e) => { ui.sortDir = e.target.value; draw(); document.getElementById(dirId)?.focus(); } },
          h('option', { value: 'ascending', selected: ui.sortDir === 'ascending' }, t('proc.asc')),
          h('option', { value: 'descending', selected: ui.sortDir === 'descending' }, t('proc.desc'))
        )
      )
    );
    const filters = h(
      'div',
      { class: 'filters' },
      h(
        'div',
        { class: 'field field-inline' },
        h('label', { for: deptId }, t('col.department')),
        h(
          'select',
          { id: deptId, onchange: (e) => { ui.dept = e.target.value; draw(); document.getElementById(deptId)?.focus(); } },
          h('option', { value: '' }, t('proc.allDepts')),
          departments.map((d) => h('option', { value: d, selected: ui.dept === d, dir: 'auto' }, d))
        )
      ),
      h(
        'div',
        { class: 'field field-inline' },
        h('label', { for: tierId }, t('col.tier')),
        h(
          'select',
          { id: tierId, onchange: (e) => { ui.tier = e.target.value; draw(); document.getElementById(tierId)?.focus(); } },
          h('option', { value: '' }, t('proc.allTiers')),
          TIERS.map((tier) => h('option', { value: String(tier.id), selected: ui.tier === String(tier.id) }, t(`tier.${tier.id}`)))
        )
      )
    );

    const byDept = (e) => !ui.dept || e.process.department.trim() === ui.dept;
    const shownRanked = ranked.filter(byDept).filter((e) => !ui.tier || String(e.metrics.tier) === ui.tier);
    const shownIncomplete = ui.tier ? [] : incomplete.filter(byDept);

    const rankedSection = h('section', { class: 'card', 'aria-labelledby': 'prio-h' }, h('h2', { id: 'prio-h' }, t('proc.prioritized')));
    if (!ranked.length) {
      rankedSection.append(emptyState({ title: t('proc.rateToSee'), text: t('proc.rateToSeeText') }));
    } else {
      rankedSection.append(
        h(
          'div',
          { class: 'table-tools' },
          h('p', { class: 'muted' }, t('proc.shown', { shown: shownRanked.length, total: ranked.length })),
          h(
            'label',
            { class: 'check-inline table-only' },
            h('input', {
              type: 'checkbox',
              id: 'toggle-cols',
              checked: allColumns() || null,
              onchange: (ev) => {
                setAllColumns(ev.currentTarget.checked);
                container.querySelector('.prioritized-table')?.classList.toggle('cols-all', ev.currentTarget.checked);
              }
            }),
            ' ',
            t('proc.allCols')
          )
        ),
        shownRanked.length ? prioritizedTable(shownRanked, state) : h('p', {}, t('proc.noMatch'))
      );
    }

    // Phones: filters and sorting fold into one "Filter and sort" line (open when a filter is active)
    const phone = window.matchMedia && window.matchMedia('(max-width: 599px)').matches;
    const active = Number(Boolean(ui.dept)) + Number(Boolean(ui.tier));
    const open = ui.filtersOpen !== null ? ui.filtersOpen : !phone || active > 0;
    const details = h(
      'details',
      { class: 'filter-details', open: open || null, ontoggle: (e) => { if (e.currentTarget.open !== open) ui.filtersOpen = e.currentTarget.open; } },
      h('summary', {}, t('proc.filterSort'), active ? h('span', { class: 'filter-count' }, ` (${active})`) : null),
      filters,
      ranked.length ? sortControls : null
    );
    container.append(h('section', { class: 'card filter-card', 'aria-label': t('proc.filters') }, details), rankedSection);

    if (incomplete.length) {
      container.append(
        h(
          'section',
          { class: 'card', 'aria-labelledby': 'inc-h' },
          h('h2', { id: 'inc-h' }, t('proc.incomplete')),
          h('p', { class: 'muted' }, t('proc.incompleteText')),
          shownIncomplete.length ? incompleteTable(shownIncomplete, state) : h('p', {}, t('proc.noIncompleteMatch'))
        )
      );
    }
  }

  draw();
  return {};
}

