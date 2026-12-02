// Process editor: works on a draft. The draft is committed to state on every
// valid change; while it has errors nothing is committed and the status reads
// "Not saved: fix N error(s)".

import { getState, update, setDraftStatus } from '../store.js';
import { CATEGORIES, DEPENDENCY_TYPES, HEAT_COLORS, SCALE, RTO_OVERRIDE_LABEL } from '../constants.js';
import {
  computeMetrics,
  validateProcess,
  formatHours,
  formatMtpd,
  emptyRatings,
  emptyDependencies,
  fillForward,
  describeRating,
  contrastText,
  knownTags,
  compareNames,
  MESSAGES
} from '../engine.js';
import { h, clear, tabs, tagInput, tierBadge, incompleteBadge, issueCounts, confirmDialog, icon, visuallyHidden, toast, nextId } from './components.js';
import { impactChart } from './charts.js';
import { newId, duplicateProcess, deleteProcess } from './processes.js';
import { replaceHash } from '../router.js';
import { navigate } from '../actions.js';

const clone = (o) => JSON.parse(JSON.stringify(o));

const FIELD_TAB = {
  name: 'details',
  department: 'details',
  owner: 'details',
  dependencies: 'dependencies',
  ratings: 'ratings',
  rtoOverride: 'objectives',
  rpoHours: 'objectives',
  mbco: 'objectives'
};

function fieldTab(field) {
  return FIELD_TAB[field.split('.')[0]] || 'details';
}

function blankProcess(state) {
  const now = new Date().toISOString();
  return {
    id: newId(),
    name: '',
    department: '',
    owner: '',
    description: '',
    ratings: emptyRatings(state.settings.buckets.length),
    rtoOverride: null,
    rpoHours: null,
    mbco: '',
    notes: '',
    createdAt: now,
    updatedAt: now,
    dependencies: emptyDependencies()
  };
}

function parseHoursInput(text) {
  const t = String(text).trim();
  if (t === '') return null;
  return Number(t);
}

function gridMode() {
  return window.matchMedia('(pointer: coarse), (max-width: 767px)').matches ? 'tap' : 'select';
}

export function renderEditor(container, route) {
  const state0 = getState();
  const isNew = route.id === 'new';
  const original = isNew ? null : state0.processes.find((p) => p.id === route.id);

  if (!isNew && !original) {
    container.append(
      h('div', { class: 'page-header' }, h('h1', { tabindex: '-1', id: 'page-title' }, 'Process not found')),
      h('p', {}, 'This process does not exist (it may have been deleted). ', h('a', { href: '#/processes' }, 'Back to processes'))
    );
    return {};
  }

  let draft = isNew ? blankProcess(state0) : clone(original);
  let committed = !isNew;
  let dirty = false;
  let chartHandle = null;
  const cleanups = [];
  const fieldMsgs = {}; // field -> element for inline messages
  const inputs = {}; // field -> focusable element

  setDraftStatus(null);

  function ctxState() {
    const s = getState();
    const processes = committed ? s.processes.map((p) => (p.id === draft.id ? draft : p)) : [...s.processes, draft];
    return { settings: s.settings, processes };
  }

  function settings() {
    return getState().settings;
  }

  // -------------------------------------------------------------------------
  // Commit cycle
  // -------------------------------------------------------------------------

  function changed() {
    const v = validateProcess(draft, ctxState());
    if (v.errors.length === 0) {
      draft.updatedAt = new Date().toISOString();
      const saved = clone(draft);
      const wasCommitted = committed;
      committed = true;
      dirty = false;
      setDraftStatus(null);
      update(
        (s) => ({
          ...s,
          processes: wasCommitted ? s.processes.map((p) => (p.id === saved.id ? saved : p)) : [...s.processes, saved]
        }),
        { source: 'editor' }
      );
      if (!wasCommitted) {
        replaceHash(`#/processes/${encodeURIComponent(saved.id)}`);
        renderHeaderActions();
      }
    } else {
      dirty = true;
      setDraftStatus(`Not saved: fix ${v.errors.length} error(s)`);
    }
    refresh(v);
  }

  // -------------------------------------------------------------------------
  // Layout
  // -------------------------------------------------------------------------

  const titleEl = h('h1', { tabindex: '-1', id: 'page-title' });
  const headerActions = h('div', { class: 'button-row' });
  const header = h('div', { class: 'page-header' }, titleEl, headerActions);

  function renderTitle() {
    titleEl.textContent = draft.name.trim() ? draft.name.trim() : isNew && !committed ? 'New process' : 'Untitled process';
  }

  function renderHeaderActions() {
    clear(headerActions);
    headerActions.append(h('a', { class: 'btn', href: '#/processes' }, 'Back to processes'));
    if (committed) {
      headerActions.append(
        h('button', { type: 'button', class: 'btn', onclick: () => duplicateProcess(draft.id) }, 'Duplicate'),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-danger-outline',
            onclick: async () => {
              if (await deleteProcess(draft.id)) {
                dirty = false;
                navigate('#/processes');
              }
            }
          },
          'Delete'
        )
      );
    }
  }

  const summary = h('section', { class: 'editor-summary', 'aria-label': 'Live results' });
  const validationBox = h('section', { class: 'validation-summary', 'aria-live': 'polite', 'aria-label': 'Validation summary' });

  // -------------------------------------------------------------------------
  // Field helpers
  // -------------------------------------------------------------------------

  function msgEl(field) {
    const el = h('div', { class: 'field-msgs', id: `msg-${field}` });
    fieldMsgs[field] = el;
    return el;
  }

  function textField({ field, label, required = false, multiline = false, list = null, hint = null, inputmode = null, onInput }) {
    const id = `f-${field}`;
    const hintId = hint ? `${id}-hint` : null;
    const value = draft[field] === null || draft[field] === undefined ? '' : String(draft[field]);
    const attrs = {
      id,
      name: field,
      value,
      'aria-describedby': [hintId, `msg-${field}`].filter(Boolean).join(' '),
      required: required || null,
      'aria-required': required ? 'true' : null,
      list,
      inputmode,
      autocomplete: 'off'
    };
    const input = multiline ? h('textarea', { ...attrs, rows: 3 }) : h('input', { ...attrs, type: 'text' });
    if (multiline) input.value = value;
    input.addEventListener('input', () => {
      onInput ? onInput(input.value) : (draft[field] = input.value);
      if (field === 'name') renderTitle();
      changed();
    });
    inputs[field] = input;
    return h(
      'div',
      { class: 'field' },
      h('label', { for: id }, label, required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null),
      input,
      hint ? h('p', { class: 'hint', id: hintId }, hint) : null,
      msgEl(field)
    );
  }

  // -------------------------------------------------------------------------
  // Tab: Details
  // -------------------------------------------------------------------------

  const deptListId = nextId('dept-list');
  const departments = [...new Set(getState().processes.map((p) => p.department.trim()).filter(Boolean))].sort(compareNames);
  const detailsPanel = h(
    'div',
    { class: 'form-grid' },
    h('p', { class: 'muted span-2' }, 'Fields marked * are required.'),
    textField({ field: 'name', label: 'Process name', required: true }),
    textField({ field: 'department', label: 'Department', required: true, list: deptListId }),
    h('datalist', { id: deptListId }, departments.map((d) => h('option', { value: d }))),
    textField({ field: 'owner', label: 'Process owner', required: true, hint: 'A role title is fine, e.g. "Operations Manager".' }),
    h('div', { class: 'span-2' }, textField({ field: 'description', label: 'Description', multiline: true })),
    h('div', { class: 'span-2' }, textField({ field: 'notes', label: 'Notes', multiline: true }))
  );

  // -------------------------------------------------------------------------
  // Tab: Dependencies
  // -------------------------------------------------------------------------

  const depsPanel = h(
    'div',
    {},
    h('p', { class: 'muted' }, 'Record the resources this activity needs. The same tag in several processes is treated as one shared dependency (matching ignores case and surrounding spaces).'),
    h(
      'div',
      { class: 'form-grid' },
      DEPENDENCY_TYPES.map((t) =>
        tagInput({
          id: `dep-${t.key}`,
          label: t.label,
          values: draft.dependencies[t.key],
          suggestions: () => knownTags(getState().processes, t.key),
          hint: t.key === 'people' ? 'Example: "Dispatchers (6)". Press Enter to add.' : null,
          onChange: (vals) => {
            draft.dependencies[t.key] = vals;
            changed();
          }
        })
      )
    ),
    msgEl('dependencies')
  );
  inputs.dependencies = depsPanel.querySelector('input');

  // -------------------------------------------------------------------------
  // Tab: Impact ratings
  // -------------------------------------------------------------------------

  const gridHost = h('div', { class: 'grid-host' });
  const chartHost = h('div', { class: 'chart-host' });
  const gridLive = h('p', { class: 'visually-hidden', 'aria-live': 'polite' });
  let cells = {}; // cat -> [el]
  let mode = gridMode();

  function decreaseAt(cat, b) {
    const row = draft.ratings[cat];
    return b > 0 && row[b] > 0 && row[b - 1] > 0 && row[b] < row[b - 1];
  }

  function styleCell(cat, b) {
    const el = cells[cat][b];
    const v = draft.ratings[cat][b];
    const s = settings();
    const catLabel = CATEGORIES.find((c) => c.key === cat).label;
    const warn = decreaseAt(cat, b);
    const desc = `${catLabel} at ${formatHours(s.buckets[b])}: ${describeRating(cat, v, s.descriptors)}${warn ? `. Warning: ${MESSAGES.ratingDecrease}` : ''}`;
    el.style.backgroundColor = HEAT_COLORS[v];
    el.style.color = contrastText(HEAT_COLORS[v]);
    el.title = desc;
    el.setAttribute('aria-label', desc);
    el.parentElement.classList.toggle('cell-warning', warn);
    if (mode === 'select') el.value = String(v);
    else el.querySelector('.cell-val').textContent = v ? String(v) : '–';
  }

  function setCell(cat, b, v) {
    draft.ratings[cat][b] = v;
    styleCell(cat, b);
    if (b + 1 < settings().buckets.length) styleCell(cat, b + 1);
    changed();
  }

  function focusCell(ci, b) {
    const cat = CATEGORIES[ci];
    if (!cat) return;
    const el = cells[cat.key] && cells[cat.key][b];
    if (el) el.focus();
  }

  function buildGrid() {
    clear(gridHost);
    cells = {};
    mode = gridMode();
    const s = settings();
    const table = h(
      'table',
      { class: `ratings-grid mode-${mode}` },
      h(
        'caption',
        {},
        mode === 'tap'
          ? 'Impact ratings. Tap a cell to cycle 0 (unrated) to 5. With a keyboard: Enter or Space cycles, number keys 0 to 5 set a value, arrow keys move.'
          : 'Impact ratings. Choose a rating from 1 (Negligible) to 5 (Severe) for each category and time bucket.'
      ),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'sticky-col' }, 'Category'), s.buckets.map((b) => h('th', { scope: 'col' }, formatHours(b))))),
      h(
        'tbody',
        {},
        CATEGORIES.map((c, ci) => {
          cells[c.key] = [];
          return h(
            'tr',
            {},
            h('th', { scope: 'row', class: 'sticky-col' }, c.label),
            s.buckets.map((_, b) => {
              let control;
              if (mode === 'select') {
                control = h(
                  'select',
                  { class: 'rating-select', onchange: (e) => setCell(c.key, b, Number(e.target.value)) },
                  h('option', { value: '0' }, '–'),
                  SCALE.map((sc) => h('option', { value: String(sc.value) }, `${sc.value} ${sc.label}`))
                );
              } else {
                control = h('button', { type: 'button', class: 'rating-btn' }, h('span', { class: 'cell-val' }));
                control.addEventListener('click', () => {
                  const v = (draft.ratings[c.key][b] + 1) % 6;
                  setCell(c.key, b, v);
                });
                control.addEventListener('keydown', (e) => {
                  if (/^[0-5]$/.test(e.key)) {
                    e.preventDefault();
                    setCell(c.key, b, Number(e.key));
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    focusCell(ci, b + 1);
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    focusCell(ci, b - 1);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    focusCell(ci + 1, b);
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    focusCell(ci - 1, b);
                  }
                });
              }
              cells[c.key].push(control);
              return h('td', { class: 'rating-cell' }, control, h('span', { class: 'cell-warn-icon', 'aria-hidden': 'true' }, icon('warning')));
            })
          );
        })
      )
    );
    gridHost.append(h('div', { class: 'grid-scroll', tabindex: '-1' }, table));
    for (const c of CATEGORIES) for (let b = 0; b < s.buckets.length; b += 1) styleCell(c.key, b);
  }

  function descriptorTable() {
    const s = settings();
    return h(
      'details',
      { class: 'criteria' },
      h('summary', {}, 'Rating criteria (descriptors)'),
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'data-table criteria-table' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Category'), SCALE.map((sc) => h('th', { scope: 'col' }, `${sc.value} ${sc.label}`)))),
          h('tbody', {}, CATEGORIES.map((c) => h('tr', {}, h('th', { scope: 'row' }, c.key === 'financial' ? `${c.label} (SAR loss)` : c.label), s.descriptors[c.key].map((d) => h('td', {}, d)))))
        )
      )
    );
  }

  const ratingsPanel = h(
    'div',
    {},
    h('p', { class: 'muted' }, 'Rate how severe the impact would be if the activity were disrupted for each period. Rate non-applicable categories 1. Impacts normally stay level or grow over time.'),
    descriptorTable(),
    h(
      'div',
      { class: 'legend', 'aria-label': 'Heat colour legend' },
      [0, 1, 2, 3, 4, 5].map((v) =>
        h('span', { class: 'legend-item' }, h('span', { class: 'swatch', style: { backgroundColor: HEAT_COLORS[v] } }), v ? `${v} ${SCALE[v - 1].label}` : '– Not rated')
      )
    ),
    gridHost,
    h(
      'div',
      { class: 'button-row' },
      h(
        'button',
        {
          type: 'button',
          class: 'btn',
          onclick: () => {
            const before = JSON.stringify(draft.ratings);
            draft.ratings = fillForward(draft.ratings);
            for (const c of CATEGORIES) for (let b = 0; b < settings().buckets.length; b += 1) styleCell(c.key, b);
            const same = before === JSON.stringify(draft.ratings);
            gridLive.textContent = same ? 'Nothing to fill.' : 'Empty cells filled from the previous rating in each category.';
            if (!same) changed();
          }
        },
        'Fill forward'
      ),
      h('p', { class: 'hint' }, 'Fill forward copies each rating into the later empty cells of the same category. Rated cells never change.')
    ),
    msgEl('ratings'),
    gridLive,
    h('h3', {}, 'Impact over time'),
    chartHost
  );
  inputs.ratings = null;

  function renderChart() {
    if (chartHandle) chartHandle.destroy();
    chartHandle = null;
    clear(chartHost);
    const m = computeMetrics(draft, settings());
    if (!m.complete) {
      chartHost.append(h('p', { class: 'empty-inline' }, 'Complete all ratings to see the chart'));
      return;
    }
    chartHandle = impactChart(draft, settings());
    chartHost.append(chartHandle.el);
  }

  const mq = window.matchMedia('(pointer: coarse), (max-width: 767px)');
  const onMq = () => {
    if (gridMode() !== mode) buildGrid();
  };
  mq.addEventListener('change', onMq);
  cleanups.push(() => mq.removeEventListener('change', onMq));

  // -------------------------------------------------------------------------
  // Tab: Objectives
  // -------------------------------------------------------------------------

  const rtoInfo = h('p', { class: 'info-line' });
  const objectivesPanel = h(
    'div',
    { class: 'form-grid' },
    h('div', { class: 'span-2' }, rtoInfo),
    textField({
      field: 'rtoOverride',
      label: RTO_OVERRIDE_LABEL,
      inputmode: 'decimal',
      hint: 'RTO override in hours (decimals allowed). Leave blank to use the suggested RTO.',
      onInput: (v) => (draft.rtoOverride = parseHoursInput(v))
    }),
    textField({
      field: 'rpoHours',
      label: 'RPO (hours)',
      inputmode: 'decimal',
      hint: 'Recovery Point Objective: the maximum acceptable data loss, in hours (0 or more).',
      onInput: (v) => (draft.rpoHours = parseHoursInput(v))
    }),
    h(
      'div',
      { class: 'span-2' },
      textField({
        field: 'mbco',
        label: 'MBCO (minimum business continuity objective)',
        multiline: true,
        hint: 'The minimum acceptable level of service during disruption, e.g. "Dispatch 40% of daily loads using manual route sheets".'
      })
    )
  );

  // -------------------------------------------------------------------------
  // Refresh (summary, validation, inline messages, chart)
  // -------------------------------------------------------------------------

  let tabsApi;

  function goToIssue(item) {
    const tab = fieldTab(item.field);
    tabsApi.select(tab);
    const [root, cat, b] = item.field.split('.');
    let target = inputs[root];
    if (root === 'ratings' && cat && cells[cat]) target = cells[cat][Number(b)];
    if (root === 'ratings' && !cat) target = gridHost.querySelector('select, button');
    if (target) target.focus();
  }

  function refresh(v = validateProcess(draft, ctxState())) {
    const s = settings();
    const m = computeMetrics(draft, s);

    // Sticky summary
    clear(summary);
    const item = (label, value) => h('div', { class: 'summary-item' }, h('span', { class: 'summary-label' }, label), h('span', { class: 'summary-value' }, value));
    summary.append(
      item('Status', m.complete ? 'Complete' : incompleteBadge()),
      item('MTPD', m.complete ? formatMtpd(m, s.buckets) : 'Incomplete'),
      item(
        'RTO',
        m.complete
          ? h('span', {}, formatHours(m.effectiveRto), ' ', h('span', { class: `rto-tag rto-${m.rtoSource}` }, m.rtoSource), visuallyHidden(m.rtoSource === 'O' ? ' (override)' : ' (suggested)'))
          : 'Incomplete'
      ),
      item('Tier', m.complete ? tierBadge(m.tier) : 'Incomplete'),
      item('Checks', issueCounts(v.errors.length, v.warnings.length))
    );
    if (m.complete && m.beyondHorizon) summary.append(h('p', { class: 'summary-note' }, icon('warning'), 'Beyond assessment horizon'));

    // Validation summary
    clear(validationBox);
    if (v.errors.length || v.warnings.length) {
      const list = (items, kind) =>
        h(
          'ul',
          { class: `issue-list issue-list-${kind}` },
          items.map((it) =>
            h(
              'li',
              {},
              icon(kind),
              h('button', { type: 'button', class: 'link-btn', onclick: () => goToIssue(it) }, it.message)
            )
          )
        );
      if (v.errors.length) {
        validationBox.append(h('h2', { class: 'issue-heading issue-heading-error' }, `Errors (${v.errors.length}): changes are not saved until these are fixed`), list(v.errors, 'error'));
      }
      if (v.warnings.length) {
        validationBox.append(h('h2', { class: 'issue-heading issue-heading-warning' }, `Warnings (${v.warnings.length}): saving is allowed`), list(v.warnings, 'warning'));
      }
    }

    // Inline field messages
    for (const [field, el] of Object.entries(fieldMsgs)) {
      clear(el);
      const errs = v.errors.filter((e) => e.field === field);
      const warns = v.warnings.filter((w) => w.field === field || (field === 'ratings' && w.field.startsWith('ratings')));
      for (const e of errs) el.append(h('p', { class: 'field-error' }, icon('error'), e.message));
      for (const w of warns) el.append(h('p', { class: 'field-warning' }, icon('warning'), w.message));
      const input = inputs[field];
      if (input && input.setAttribute) {
        if (errs.length) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      }
    }

    // Tab badges
    for (const btn of tabsApi.buttons) {
      const tabId = btn.id.replace('tab-', '');
      const e = v.errors.filter((x) => fieldTab(x.field) === tabId).length;
      const w = v.warnings.filter((x) => fieldTab(x.field) === tabId).length;
      let badge = btn.querySelector('.tab-count');
      if (badge) badge.remove();
      if (e || w) {
        badge = h('span', { class: `tab-count ${e ? 'tab-count-error' : 'tab-count-warning'}` }, icon(e ? 'error' : 'warning'), String(e || w), visuallyHidden(e ? ` error${e > 1 ? 's' : ''}` : ` warning${w > 1 ? 's' : ''}`));
        btn.append(badge);
      }
    }

    // RTO info
    rtoInfo.textContent = m.complete
      ? `MTPD: ${formatMtpd(m, s.buckets)}. Suggested RTO: ${formatHours(m.suggestedRto)}. Effective RTO: ${formatHours(m.effectiveRto)} (${m.rtoSource === 'O' ? 'override' : 'suggested'}).`
      : 'MTPD and the suggested RTO appear once all impact ratings are filled in.';

    renderChart();
  }

  // -------------------------------------------------------------------------
  // Assemble
  // -------------------------------------------------------------------------

  tabsApi = tabs(
    [
      { id: 'details', label: 'Details', panel: detailsPanel },
      { id: 'dependencies', label: 'Dependencies', panel: depsPanel },
      { id: 'ratings', label: 'Impact Ratings', panel: ratingsPanel },
      { id: 'objectives', label: 'Objectives', panel: objectivesPanel }
    ],
    { label: 'Process editor sections' }
  );

  renderTitle();
  renderHeaderActions();
  buildGrid();
  container.append(header, summary, validationBox, tabsApi.root);
  refresh();

  const onReplaced = () => {
    dirty = false;
  };
  window.addEventListener('bia:data-replaced', onReplaced);
  cleanups.push(() => window.removeEventListener('bia:data-replaced', onReplaced));

  return {
    isDirty: () => dirty,
    async canLeave() {
      if (!dirty) return true;
      const ok = await confirmDialog(
        'Discard unsaved changes?',
        'This process has errors, so your latest changes have not been saved. Leave and discard them?',
        { confirmLabel: 'Discard changes', danger: true }
      );
      if (ok) {
        dirty = false;
        setDraftStatus(null);
      }
      return ok;
    },
    onExternal() {},
    destroy() {
      if (chartHandle) chartHandle.destroy();
      for (const fn of cleanups) fn();
      setDraftStatus(null);
    }
  };
}
