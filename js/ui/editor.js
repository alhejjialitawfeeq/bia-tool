// Process editor: works on a draft. The draft is committed to state on every
// valid change; while it has errors nothing is committed and the status reads
// "Not saved: fix N error(s)".

import { getState, update, setDraftStatus } from '../store.js';
import { CATEGORIES, DEPENDENCY_TYPES, HEAT_COLORS, SCALE } from '../constants.js';
import { t, fmtHours, tMtpd, tRating, tIssue, tCount, descriptorText } from '../i18n/index.js';
import {
  computeMetrics,
  validateProcess,
  emptyRatings,
  emptyDependencies,
  fillForward,
  contrastText,
  knownTags,
  compareNames
} from '../engine.js';
import { infoTip, termNote } from './components.js';
import { normalizeDigits, parseNumberInput } from '../i18n/format.js';
import { tierExplanation } from '../findings.js';
import { translator, getLang } from '../i18n/index.js';
import { h, clear, tabs, tagInput, tierBadge, incompleteBadge, issueCounts, icon, visuallyHidden, toast, nextId } from './components.js';
import { impactChart } from './charts.js';
import { newId, duplicateProcess, deleteProcess } from './processes.js';
import { replaceHash, goBack } from '../router.js';
import { readDraft, writeDraft, clearDraft } from '../drafts.js';
import { navigate } from '../actions.js';

const clone = (o) => JSON.parse(JSON.stringify(o));

const FIELD_TAB = {
  name: 'details',
  department: 'details',
  owner: 'details',
  dependencies: 'dependencies',
  ratings: 'ratings',
  rtoOverride: 'objectives',
  rtoReason: 'objectives',
  rationale: 'ratings',
  rpoHours: 'objectives',
  mbco: 'objectives',
  dependsOn: 'dependencies',
  ownerValidation: 'details'
};

function fieldTab(field) {
  return FIELD_TAB[field.split('.')[0]] || 'details';
}

export function blankProcess(state) {
  const now = new Date().toISOString();
  return {
    id: newId(),
    name: '',
    department: '',
    owner: '',
    description: '',
    ratings: emptyRatings(state.settings.buckets.length),
    rtoOverride: null,
    rtoReason: '',
    rpoHours: null,
    mbco: '',
    rationale: '',
    notes: '',
    createdAt: now,
    updatedAt: now,
    dependencies: emptyDependencies()
  };
}

function parseHoursInput(text) {
  return parseNumberInput(text);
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
      h('div', { class: 'page-header' }, h('h1', { tabindex: '-1', id: 'page-title' }, t('ed.notFound'))),
      h('p', {}, t('ed.notFoundText'), ' ', h('a', { href: '#/processes' }, t('ed.back')))
    );
    return {};
  }

  // An unfinished (invalid) draft from an earlier visit reopens with its errors.
  let draftKey = `ed-${route.id}`;
  const stored = readDraft(draftKey);
  const storedOk =
    stored && typeof stored.name === 'string' && stored.ratings && CATEGORIES.every((c) => Array.isArray(stored.ratings[c.key]) && stored.ratings[c.key].length === state0.settings.buckets.length);
  if (stored && !storedOk) clearDraft(draftKey);
  let draft = storedOk ? stored : isNew ? blankProcess(state0) : clone(original);
  if (storedOk && !Array.isArray(draft.dependencies?.people)) draft.dependencies = { ...emptyDependencies(), ...(draft.dependencies || {}) };
  let committed = !isNew || (storedOk && state0.processes.some((p) => p.id === draft.id));
  let dirty = Boolean(storedOk);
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

  function changed(field = 'details') {
    const v = validateProcess(draft, ctxState());
    if (v.errors.length === 0) {
      draft.updatedAt = new Date().toISOString();
      const saved = clone(draft);
      const wasCommitted = committed;
      committed = true;
      dirty = false;
      clearDraft(draftKey);
      setDraftStatus(null);
      update(
        (s) => ({
          ...s,
          processes: wasCommitted ? s.processes.map((p) => (p.id === saved.id ? saved : p)) : [...s.processes, saved]
        }),
        {
          source: 'editor',
          label: { key: wasCommitted ? 'undo.l.edit' : 'undo.l.add', params: { name: saved.name } },
          coalesceKey: wasCommitted ? `ed:${saved.id}:${field}` : null
        }
      );
      if (!wasCommitted) {
        draftKey = `ed-${saved.id}`;
        replaceHash(`#/processes/${encodeURIComponent(saved.id)}`);
        renderHeaderActions();
      }
    } else {
      dirty = true;
      writeDraft(draftKey, draft);
      setDraftStatus(v.errors.length);
    }
    refresh(v);
  }

  /** "Discard draft": back to the saved process (or an empty form). */
  function discardDraft() {
    clearDraft(draftKey);
    dirty = false;
    setDraftStatus(null);
    navigate(location.hash);
  }

  // -------------------------------------------------------------------------
  // Layout
  // -------------------------------------------------------------------------

  const titleEl = h('h1', { tabindex: '-1', id: 'page-title' });
  const headerActions = h('div', { class: 'button-row' });
  const header = h('div', { class: 'page-header' }, titleEl, headerActions);

  function renderTitle() {
    titleEl.textContent = draft.name.trim() ? draft.name.trim() : isNew && !committed ? t('ed.newAdvanced') : t('ed.untitled');
  }

  function renderHeaderActions() {
    clear(headerActions);
    headerActions.append(
      h(
        'a',
        {
          class: 'btn',
          href: '#/processes',
          id: 'ed-back',
          onclick: (e) => {
            e.preventDefault();
            goBack('#/processes');
          }
        },
        h('span', { class: 'chev-start', 'aria-hidden': 'true' }),
        ' ',
        t('ed.back')
      )
    );
    if (isNew && !committed) headerActions.append(h('a', { class: 'btn', href: '#/processes/quick', id: 'ed-quick' }, t('wiz.quickAdd')));
    if (committed) {
      headerActions.append(
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            onclick: () => {
              // an unfinished draft stays a draft; the copy is made from the saved process
              duplicateProcess(draft.id);
            }
          },
          t('common.duplicate')
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-danger-outline',
            onclick: async () => {
              if (await deleteProcess(draft.id)) {
                dirty = false;
                clearDraft(draftKey);
                navigate('#/processes');
              }
            }
          },
          t('common.delete')
        )
      );
    }
  }

  const summary = h('section', { class: 'editor-summary', 'aria-label': t('ed.liveResults') });
  const validationBox = h('section', { class: 'validation-summary', 'aria-live': 'polite', 'aria-label': t('ed.validation') });
  const whyEl = h('p', { class: 'why-tier', hidden: true });

  // -------------------------------------------------------------------------
  // Field helpers
  // -------------------------------------------------------------------------

  function msgEl(field) {
    const el = h('div', { class: 'field-msgs', id: `msg-${field}` });
    fieldMsgs[field] = el;
    return el;
  }

  function textField({ field, label, required = false, multiline = false, list = null, hint = null, inputmode = null, onInput, tip = null }) {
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
      autocomplete: 'off',
      dir: inputmode ? 'ltr' : 'auto'
    };
    const input = multiline ? h('textarea', { ...attrs, rows: 3 }) : h('input', { ...attrs, type: 'text' });
    if (multiline) input.value = value;
    input.addEventListener('input', () => {
      onInput ? onInput(input.value) : (draft[field] = input.value);
      if (field === 'name') renderTitle();
      changed(field);
    });
    inputs[field] = input;
    return h(
      'div',
      { class: 'field' },
      tip
        ? h('div', { class: 'label-row' }, h('label', { for: id }, label, required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null), infoTip(tip))
        : h('label', { for: id }, label, required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null),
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
    h('p', { class: 'muted span-2' }, t('ed.requiredNote')),
    textField({ field: 'name', label: t('f.name'), required: true }),
    textField({ field: 'department', label: t('f.department'), required: true, list: deptListId }),
    h('datalist', { id: deptListId }, departments.map((d) => h('option', { value: d }))),
    textField({ field: 'owner', label: t('f.owner'), required: true, hint: t('f.ownerHint') }),
    h('div', { class: 'span-2' }, textField({ field: 'description', label: t('f.description'), multiline: true })),
    h('div', { class: 'span-2' }, textField({ field: 'notes', label: t('f.notes'), multiline: true })),
    ownerValidationFields()
  );

  /** "Validated by process owner": tick + name + date (C3). */
  function ownerValidationFields() {
    const ov = () => draft.ownerValidation || { validated: false, by: '', date: '' };
    const set = (patch) => {
      draft.ownerValidation = { ...ov(), ...patch };
      changed('ownerValidation');
    };
    const box = h('input', { type: 'checkbox', id: 'f-ownerValidated', checked: ov().validated || null, onchange: (e) => set({ validated: e.target.checked }) });
    const by = h('input', { type: 'text', id: 'f-validatedBy', dir: 'auto', autocomplete: 'off', value: ov().by, oninput: (e) => set({ by: e.target.value }) });
    const date = h('input', { type: 'date', id: 'f-validatedDate', value: ov().date, oninput: (e) => set({ date: e.target.value }) });
    inputs.ownerValidation = box;
    return h(
      'fieldset',
      { class: 'span-2 owner-validation', 'aria-describedby': 'f-ownerValidated-hint msg-ownerValidation' },
      h('legend', {}, t('f.ownerValidated')),
      h('label', { class: 'check-label' }, box, ' ', t('f.ownerValidated')),
      h('p', { class: 'hint', id: 'f-ownerValidated-hint' }, t('f.ownerValidatedHint')),
      h('div', { class: 'form-grid' }, h('div', { class: 'field' }, h('label', { for: 'f-validatedBy' }, t('f.validatedBy')), by), h('div', { class: 'field' }, h('label', { for: 'f-validatedDate' }, t('f.validatedDate')), date)),
      msgEl('ownerValidation')
    );
  }

  /** "Depends on process(es)": the other processes, as checkboxes (C1). */
  function dependsOnFields() {
    const others = getState().processes.filter((p) => p.id !== draft.id).sort((a, b) => compareNames(a.name, b.name));
    const chosen = () => new Set(Array.isArray(draft.dependsOn) ? draft.dependsOn : []);
    const list = others.length
      ? h(
          'div',
          { class: 'chip-row depends-on' },
          others.map((o) =>
            h(
              'label',
              { class: 'chip' },
              h('input', {
                type: 'checkbox',
                name: 'dependsOn',
                value: o.id,
                checked: chosen().has(o.id) || null,
                onchange: (e) => {
                  const c = chosen();
                  if (e.target.checked) c.add(o.id);
                  else c.delete(o.id);
                  draft.dependsOn = others.map((x) => x.id).filter((id) => c.has(id));
                  changed('dependsOn');
                }
              }),
              h('span', { dir: 'auto' }, o.name)
            )
          )
        )
      : h('p', { class: 'muted' }, t('f.dependsOnNone'));
    const fs = h('fieldset', { class: 'depends-on-set', 'aria-describedby': 'f-dependsOn-hint msg-dependsOn' }, h('legend', {}, t('f.dependsOn')), h('p', { class: 'hint', id: 'f-dependsOn-hint' }, t('f.dependsOnHint')), list, msgEl('dependsOn'));
    inputs.dependsOn = fs.querySelector('input') || fs;
    return fs;
  }

  // -------------------------------------------------------------------------
  // Tab: Dependencies
  // -------------------------------------------------------------------------

  const depsPanel = h(
    'div',
    {},
    h('p', { class: 'muted' }, t('ed.depsIntro')),
    h(
      'div',
      { class: 'form-grid' },
      DEPENDENCY_TYPES.map((dt) =>
        tagInput({
          id: `dep-${dt.key}`,
          label: t(`dep.${dt.key}`),
          values: draft.dependencies[dt.key],
          suggestions: () => knownTags(getState().processes, dt.key),
          hint: dt.key === 'people' ? t('ed.peopleHint') : null,
          onChange: (vals) => {
            draft.dependencies[dt.key] = vals;
            changed(`dep.${dt.key}`);
          }
        })
      )
    ),
    msgEl('dependencies'),
    dependsOnFields()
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
    const warn = decreaseAt(cat, b);
    const base = t('ed.cellLabel', { category: cat, bucketHours: s.buckets[b], desc: tRating(cat, v, s.descriptors) });
    const desc = warn ? t('ed.cellWarn', { label: base, msg: t('v.ratingDecreaseShort') }) : base;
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
    changed('ratings');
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
          ? t('ed.captionTap')
          : t('ed.captionSelect')
      ),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'sticky-col' }, t('col.category')), s.buckets.map((b) => h('th', { scope: 'col' }, fmtHours(b))))),
      h(
        'tbody',
        {},
        CATEGORIES.map((c, ci) => {
          cells[c.key] = [];
          return h(
            'tr',
            {},
            h('th', { scope: 'row', class: 'sticky-col' }, t(`cat.${c.key}`)),
            s.buckets.map((_, b) => {
              let control;
              if (mode === 'select') {
                control = h(
                  'select',
                  { class: 'rating-select', onchange: (e) => setCell(c.key, b, Number(e.target.value)) },
                  h('option', { value: '0' }, '–'),
                  SCALE.map((sc) => h('option', { value: String(sc.value) }, `${sc.value} ${t(`scale.${sc.value}`)}`))
                );
              } else {
                control = h('button', { type: 'button', class: 'rating-btn' }, h('span', { class: 'cell-val' }));
                control.addEventListener('click', () => {
                  const v = (draft.ratings[c.key][b] + 1) % 6;
                  setCell(c.key, b, v);
                });
                control.addEventListener('keydown', (e) => {
                  const key = normalizeDigits(e.key); // Arabic keyboards send ٠–٥
                  // Arrow keys follow the visual direction: in RTL, later buckets are to the left.
                  const rtlDir = document.documentElement.dir === 'rtl' ? -1 : 1;
                  if (/^[0-5]$/.test(key)) {
                    e.preventDefault();
                    setCell(c.key, b, Number(key));
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    focusCell(ci, b + rtlDir);
                  } else if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    focusCell(ci, b - rtlDir);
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
      h('summary', {}, t('ed.criteria')),
      h(
        'div',
        { class: 'table-wrap' },
        h(
          'table',
          { class: 'data-table criteria-table' },
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, t('col.category')), SCALE.map((sc) => h('th', { scope: 'col' }, `${sc.value} ${t(`scale.${sc.value}`)}`)))),
          h('tbody', {}, CATEGORIES.map((c) => h('tr', {}, h('th', { scope: 'row' }, c.key === 'financial' ? t('cat.financialSar') : t(`cat.${c.key}`)), [0, 1, 2, 3, 4].map((i) => h('td', { dir: 'auto' }, descriptorText(s.descriptors, c.key, i))))))
        )
      )
    );
  }

  const ratingsPanel = h(
    'div',
    {},
    h('p', { class: 'muted' }, t('ed.ratingsIntro')),
    textField({ field: 'rationale', label: t('f.rationale'), multiline: true, hint: t('f.rationaleHint') }),
    descriptorTable(),
    h(
      'div',
      { class: 'legend', role: 'group', 'aria-label': t('ed.legend') },
      [0, 1, 2, 3, 4, 5].map((v) =>
        h('span', { class: 'legend-item' }, h('span', { class: 'swatch', style: { backgroundColor: HEAT_COLORS[v] } }), v ? `${v} ${t(`scale.${v}`)}` : `– ${t('rating.notRated')}`)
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
            gridLive.textContent = same ? t('ed.nothingToFill') : t('ed.filled');
            if (!same) changed('ratings');
          }
        },
        t('ed.fillForward')
      ),
      h('p', { class: 'hint' }, t('ed.fillHint'))
    ),
    msgEl('ratings'),
    gridLive,
    h('h3', {}, t('ed.impactOverTime')),
    chartHost
  );
  inputs.ratings = null;

  // The chart only depends on the ratings, buckets and T: rebuild it only when those
  // change (debounced), not on every keystroke in text fields.
  let chartKey = null;
  let chartTimer = null;
  function scheduleChart() {
    const s0 = settings();
    const key = JSON.stringify([draft.ratings, s0.buckets, s0.threshold]);
    if (key === chartKey) return;
    const first = chartKey === null;
    chartKey = key;
    clearTimeout(chartTimer);
    if (first) renderChart();
    else chartTimer = setTimeout(renderChart, 250);
  }

  function renderChart() {
    if (chartHandle) chartHandle.destroy();
    chartHandle = null;
    clear(chartHost);
    const m = computeMetrics(draft, settings());
    if (!m.complete) {
      chartHost.append(h('p', { class: 'empty-inline' }, t('ed.completeForChart')));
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
      label: t('f.rtoOverride'),
      tip: 'rto',
      inputmode: 'decimal',
      hint: t('f.rtoHint'),
      onInput: (v) => (draft.rtoOverride = parseHoursInput(v))
    }),
    textField({ field: 'rtoReason', label: t('f.rtoReason'), hint: t('f.rtoReasonHint') }),
    textField({
      field: 'rpoHours',
      label: t('f.rpo'),
      tip: 'rpo',
      inputmode: 'decimal',
      hint: t('f.rpoHint'),
      onInput: (v) => {
        draft.rpoHours = parseHoursInput(v);
        // typing a value replaces a Quick add "Not sure"; clearing it again is a plain missing RPO
        delete draft.rpoUnsure;
      }
    }),
    h(
      'div',
      { class: 'span-2' },
      textField({
        field: 'mbco',
        label: t('f.mbco'),
        tip: 'mbco',
        multiline: true,
        hint: t('f.mbcoHint')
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
    const item = (label, value, tip = null) => h('div', { class: 'summary-item' }, h('span', { class: 'summary-label' }, label, tip ? infoTip(tip) : null), h('span', { class: 'summary-value' }, value));
    summary.append(
      item(t('ed.status'), m.complete ? t('common.complete') : incompleteBadge()),
      item(t('lbl.mtpd'), tMtpd(m, s.buckets), 'mtpd'),
      item(
        t('lbl.rto'),
        m.complete
          ? h('span', {}, fmtHours(m.effectiveRto), ' ', h('span', { class: `rto-tag rto-${m.rtoSource}`, 'aria-hidden': 'true' }, t(`rto.${m.rtoSource}`)), visuallyHidden(` (${t(m.rtoSource === 'O' ? 'rto.override' : 'rto.suggested')})`))
          : t('common.incomplete'),
        'rto'
      ),
      item(t('lbl.tier'), m.complete ? tierBadge(m.tier) : t('common.incomplete'), 'tier'),
      item(t('ed.checks'), issueCounts(v.errors.length, v.warnings.length))
    );
    if (m.complete && m.beyondHorizon) summary.append(h('p', { class: 'summary-note' }, icon('warning'), t('ed.beyond')));

    // "Why this tier?"
    const why = tierExplanation(draft, s, translator(getLang()));
    clear(whyEl);
    whyEl.hidden = !why;
    if (why) whyEl.append(h('strong', {}, t('why.title')), ' ', h('span', { dir: 'auto' }, why));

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
              h('button', { type: 'button', class: 'link-btn', onclick: () => goToIssue(it) }, tIssue(it))
            )
          )
        );
      if (v.errors.length) {
        validationBox.append(h('h2', { class: 'issue-heading issue-heading-error' }, t('ed.errorsHeading', { n: v.errors.length })), list(v.errors, 'error'));
      }
      if (v.warnings.length) {
        validationBox.append(h('h2', { class: 'issue-heading issue-heading-warning' }, t('ed.warningsHeading', { n: v.warnings.length })), list(v.warnings, 'warning'));
      }
    }

    // Inline field messages
    for (const [field, el] of Object.entries(fieldMsgs)) {
      clear(el);
      const errs = v.errors.filter((e) => e.field === field);
      const warns = v.warnings.filter((w) => w.field === field || (field === 'ratings' && w.field.startsWith('ratings')));
      for (const e of errs) el.append(h('p', { class: 'field-error' }, icon('error'), tIssue(e)));
      for (const w of warns) el.append(h('p', { class: 'field-warning' }, icon('warning'), tIssue(w)));
      for (const n of (v.infos || []).filter((x) => x.field === field)) el.append(h('p', { class: 'field-info' }, icon('info'), tIssue(n)));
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
        badge = h('span', { class: `tab-count ${e ? 'tab-count-error' : 'tab-count-warning'}` }, icon(e ? 'error' : 'warning'), String(e || w), visuallyHidden(` ${e ? tCount('issue.errors', e) : tCount('issue.warnings', w)}`));
        btn.append(badge);
      }
    }

    // RTO info
    rtoInfo.textContent = m.complete
      ? t('ed.rtoInfo', { mtpd: tMtpd(m, s.buckets), suggested: fmtHours(m.suggestedRto), effective: fmtHours(m.effectiveRto), source: t(m.rtoSource === 'O' ? 'rto.override' : 'rto.suggested') })
      : t('ed.rtoInfoIncomplete');

    scheduleChart();
  }

  // -------------------------------------------------------------------------
  // Assemble
  // -------------------------------------------------------------------------

  tabsApi = tabs(
    [
      { id: 'details', label: t('tab.details'), panel: detailsPanel },
      { id: 'dependencies', label: t('tab.dependencies'), panel: depsPanel },
      { id: 'ratings', label: t('tab.ratings'), panel: ratingsPanel },
      { id: 'objectives', label: t('tab.objectives'), panel: objectivesPanel }
    ],
    { label: t('ed.tabsLabel') }
  );

  renderTitle();
  renderHeaderActions();
  buildGrid();
  const draftNote = dirty
    ? h(
        'p',
        { class: 'field-info draft-note', id: 'ed-draft-note' },
        icon('info'),
        ' ',
        t('draft.restored'),
        ' ',
        h('button', { type: 'button', class: 'link-btn', id: 'ed-discard-draft', onclick: discardDraft }, t('draft.discardDraft'))
      )
    : null;
  container.append(header, draftNote || '', summary, termNote(['mtpd', 'rto']), whyEl, validationBox, tabsApi.root);
  // A stored process can have errors (e.g. after T changed): show it at once.
  const initial = validateProcess(draft, ctxState());
  if (initial.errors.length) setDraftStatus(initial.errors.length);
  refresh(initial);

  const onReplaced = () => {
    dirty = false;
  };
  // Undo/redo is about saved data: an unfinished draft of this form goes away with it.
  const onRestore = () => {
    if (!dirty) return;
    dirty = false;
    clearDraft(draftKey);
    setDraftStatus(null);
  };
  window.addEventListener('bia:data-replaced', onReplaced);
  window.addEventListener('bia:before-restore', onRestore);
  cleanups.push(() => window.removeEventListener('bia:data-replaced', onReplaced));
  cleanups.push(() => window.removeEventListener('bia:before-restore', onRestore));

  return {
    isDirty: () => dirty,
    onExternal() {},
    destroy({ leaving = false } = {}) {
      if (leaving && dirty) toast(t('draft.kept', { name: draft.name.trim() || t('ed.untitled') }));
      clearTimeout(chartTimer);
      if (chartHandle) chartHandle.destroy();
      for (const fn of cleanups) fn();
      setDraftStatus(null);
    }
  };
}
