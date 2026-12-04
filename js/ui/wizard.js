// Quick add wizard (default for "Add process"). Four steps: basics (with an
// optional template), impact in plain questions, dependencies, result.
// The full editor stays available as "the detailed form" (#/processes/new).

import { getState, update, flushSave } from '../store.js';
import { CATEGORY_KEYS, DEPENDENCY_TYPES, SCALE } from '../constants.js';
import { computeMetrics, validateProcess, compareNames, knownTags, normalizeTag } from '../engine.js';
import { t, fmtHours, tMtpd, tIssue, translator, getLang } from '../i18n/index.js';
import { tierExplanation } from '../findings.js';
import { h, clear, icon, tierBadge, nextId, infoTip, toast } from './components.js';
import { readDraft, writeDraft, clearDraft } from '../drafts.js';
import { goBack } from '../router.js';
import { blankProcess } from './editor.js';
import { navigate } from '../actions.js';
import { toastUndo } from './undo.js';
import {
  TEMPLATES,
  RPO_CHOICES,
  switchTemplate,
  minAllowed,
  answerOverall,
  overallComplete,
  buildRatings,
  templateProfile,
  durationParts,
  pluralForm
} from '../wizard.js';

const STEPS = ['basics', 'impact', 'deps', 'result'];

// Wizard answers survive a re-render, leaving the page and a reload: every
// change is kept in localStorage (bia-tool-draft-quick) until the process is
// saved or the draft is discarded. Leaving never asks.
let pending = null;
const QUICK = 'quick';
// Replacing the data (start own, reset sample, open a backup…) drops the unfinished answers too
window.addEventListener('bia:data-replaced', () => {
  pending = null;
});

/** The unfinished Quick add answers, if any (touched and matching the time periods). */
export function quickDraft() {
  if (pending && pending.touched) return pending;
  const d = readDraft(QUICK);
  if (!d || !d.touched || !Array.isArray(d.overall) || d.overall.length !== getState().settings.buckets.length) return null;
  return { ...freshState(), ...d };
}

function persist(s) {
  if (s.touched) writeDraft(QUICK, s);
}

/** Discard the unfinished process at once; the toast's Undo brings it back. */
export function discardQuickDraft(after = () => {}) {
  const d = quickDraft();
  pending = null;
  clearDraft(QUICK);
  after();
  if (!d) return;
  toast(t('draft.discarded'), 'info', {
    action: {
      label: t('undo.button'),
      onClick: () => {
        writeDraft(QUICK, d);
        pending = null;
        after();
      }
    }
  });
}

/** "You have an unfinished process: "…". [Continue] [Discard]" (Processes page and Quick add). */
export function quickDraftNotice({ onContinue, onDiscard }) {
  const d = quickDraft();
  if (!d) return null;
  return h(
    'div',
    { class: 'card draft-card', id: 'quick-draft', role: 'status' },
    h('p', {}, icon('info'), ' ', t('draft.quick', { name: d.name.trim() || t('ret.unnamed') })),
    h(
      'div',
      { class: 'button-row' },
      h('button', { type: 'button', class: 'btn btn-small btn-primary', id: 'quick-draft-continue', onclick: onContinue }, t('draft.continue')),
      h('button', { type: 'button', class: 'btn btn-small', id: 'quick-draft-discard', onclick: onDiscard }, t('draft.discard'))
    )
  );
}

/** Shown text of a Quick add dependency: template keys are translated at render time (E1). */
function depLabel(d) {
  return d.key ? t(`tpl.dep.${d.key}`) : d.label;
}

function freshState() {
  return {
    step: 0,
    name: '',
    department: '',
    owner: '',
    template: '',
    overall: new Array(getState().settings.buckets.length).fill(0),
    areas: [],
    deps: [], // { type, label, on }
    dependsOn: [], // ids of existing processes this one depends on
    rpo: undefined,
    impactEdited: false, // answers or areas changed by hand (switching template then asks)
    touched: false
  };
}

/** "4 hours" / "٤ ساعات"-style duration in words for the questions. */
export function durationWords(hours) {
  const { unit, n } = durationParts(hours);
  return t(`dur.${unit}.${pluralForm(n)}`, { n: String(Math.round(n * 10000) / 10000) });
}

export function renderWizard(container) {
  const settings = () => getState().settings;
  const fromStorage = !(pending && pending.overall.length === settings().buckets.length) && quickDraft();
  let s = fromStorage || (pending && pending.overall.length === settings().buckets.length ? pending : freshState());
  pending = s;

  const progressText = h('p', { class: 'wiz-progress', 'aria-live': 'polite', tabindex: '-1' });
  const stepList = h('ol', { class: 'wiz-steps', 'aria-hidden': 'true' });
  const card = h('section', { class: 'card wiz-card', 'aria-labelledby': 'wiz-step-title' });

  const leave = () => goBack('#/processes', { any: true });
  const notice = fromStorage
    ? quickDraftNotice({
        onContinue: () => {
          notice.remove();
          card.querySelector('h2')?.focus();
        },
        onDiscard: () =>
          discardQuickDraft(() => {
            if (document.getElementById('wiz-step-title')) navigate(location.hash);
          })
      })
    : null;
  // One way out: "Back" on question 1 (the answers stay as a draft). The detailed form is offered on the Summary.
  const advancedLine = h('p', { class: 'muted wiz-advanced-line', hidden: true });
  container.append(
    h('div', { class: 'page-header' }, h('h1', { tabindex: '-1', id: 'page-title' }, t('wiz.title'))),
    notice || '',
    h('p', { class: 'muted wiz-intro' }, t('wiz.intro')),
    progressText,
    stepList,
    card,
    advancedLine
  );

  function touch() {
    s.touched = true;
    persist(s);
  }

  // -------------------------------------------------------------------------
  // Process built from the answers
  // -------------------------------------------------------------------------

  function buildProcess() {
    const p = blankProcess(getState());
    p.id = s.id || p.id;
    s.id = p.id;
    p.name = s.name.trim();
    p.department = s.department.trim();
    p.owner = s.owner.trim();
    if (overallComplete(s.overall)) p.ratings = buildRatings(s.overall, s.areas, templateProfile(s.template));
    for (const d of s.deps) {
      const label = depLabel(d);
      if (d.on && !p.dependencies[d.type].some((x) => normalizeTag(x) === normalizeTag(label))) p.dependencies[d.type].push(label);
    }
    // a kept draft may name processes that are gone since
    const ids = new Set(getState().processes.map((x) => x.id));
    const deps = s.dependsOn.filter((id) => ids.has(id));
    if (deps.length) p.dependsOn = deps;
    p.rpoHours = s.rpo === undefined ? null : s.rpo;
    // "Not sure" (also the default) is a deliberate answer: an info note, not an "RPO is not set" warning
    if (p.rpoHours === null) p.rpoUnsure = true;
    if (overallComplete(s.overall)) {
      const b = settings().buckets;
      p.rationale = t('wiz.rationale', {
        curve: s.overall.map((v, i) => `${fmtHours(b[i])}=${v}`).join(', '),
        areas: s.areas.map((k) => t(`cat.${k}`)).join(', ')
      });
    }
    return p;
  }

  function validation(p) {
    const st = getState();
    return validateProcess(p, { settings: st.settings, processes: [...st.processes.filter((x) => x.id !== p.id), p] });
  }

  // -------------------------------------------------------------------------
  // Shell: progress, title, body, navigation
  // -------------------------------------------------------------------------

  const errorBox = h('div', { class: 'wiz-errors', role: 'alert' });

  function showErrors(msgs) {
    clear(errorBox);
    for (const m of msgs) errorBox.append(h('p', { class: 'field-error' }, icon('error'), m));
  }

  function go(step) {
    s.step = step;
    persist(s);
    render(true);
  }

  function render(focusTitle = false) {
    const n = s.step + 1;
    progressText.textContent = t('wiz.progress', { n, total: STEPS.length, name: t(`wiz.step.${STEPS[s.step]}`) });
    clear(stepList);
    STEPS.forEach((id, i) => stepList.append(h('li', { class: i === s.step ? 'current' : i < s.step ? 'done' : null }, h('span', { class: 'wiz-dot' }, String(i + 1)), h('span', { class: 'wiz-step-name' }, t(`wiz.step.${id}`)))));
    clear(card);
    clear(errorBox);
    // Basics and Summary need no card heading: the step bar already names them
    const titled = s.step === 1 || s.step === 2;
    const title = titled ? h('h2', { id: 'wiz-step-title', tabindex: '-1' }, t(`wiz.${STEPS[s.step]}.title`)) : progressText;
    if (titled) card.append(title);
    const body = [renderBasics, renderImpact, renderDeps, renderResult][s.step]();
    card.append(body, errorBox, navRow());
    // "Open the detailed form" only on the Summary: it saves the answers and opens the full editor
    clear(advancedLine);
    advancedLine.hidden = s.step !== 3;
    if (s.step === 3) {
      advancedLine.append(
        h('button', { type: 'button', class: 'link-btn', id: 'wiz-advanced', onclick: () => save('advanced') }, t('wiz.advancedLink'))
      );
    }
    if (focusTitle) {
      title.focus();
      card.scrollIntoView({ block: 'start' });
    }
  }

  function navRow() {
    const row = h('div', { class: 'button-row wiz-nav' });
    // Back on step 1 leaves Quick add (the answers stay as a draft)
    row.append(h('button', { type: 'button', class: 'btn', id: 'wiz-back', onclick: () => (s.step > 0 ? go(s.step - 1) : leave()) }, t('wiz.back')));
    if (s.step === 2) row.append(h('button', { type: 'button', class: 'btn', id: 'wiz-skip', onclick: () => go(3) }, t('wiz.skip')));
    if (s.step < 3) row.append(h('button', { type: 'button', class: 'btn btn-primary', id: 'wiz-next', onclick: next }, t('wiz.next')));
    else {
      // exactly three buttons: Back, Save & add another, Save
      row.append(
        h('button', { type: 'button', class: 'btn', id: 'wiz-save-another', onclick: () => save('another') }, t('wiz.saveAnother')),
        h('button', { type: 'button', class: 'btn btn-primary', id: 'wiz-save', onclick: () => save('list') }, t('wiz.save'))
      );
    }
    return row;
  }

  function next() {
    if (s.step === 0) {
      const v = validation(buildProcess());
      const errs = v.errors.filter((e) => ['name', 'department', 'owner'].includes(e.field));
      for (const f of ['name', 'department', 'owner']) {
        const input = card.querySelector(`#wiz-${f}`);
        if (!input) continue;
        if (errs.some((e) => e.field === f)) input.setAttribute('aria-invalid', 'true');
        else input.removeAttribute('aria-invalid');
      }
      if (errs.length) {
        showErrors(errs.map((e) => tIssue(e)));
        card.querySelector(`#wiz-${errs[0].field}`)?.focus();
        return;
      }
    }
    if (s.step === 1) {
      const msgs = [];
      const firstGap = s.overall.findIndex((v) => !v);
      if (firstGap !== -1) msgs.push(t('wiz.err.answerAll'));
      if (!s.areas.length) msgs.push(t('wiz.err.areas'));
      if (msgs.length) {
        showErrors(msgs);
        const target = firstGap !== -1 ? card.querySelector(`input[name="wiz-q-${firstGap}"]:not(:disabled)`) : card.querySelector('input[name="wiz-area"]');
        target?.focus();
        return;
      }
    }
    go(s.step + 1);
  }

  // -------------------------------------------------------------------------
  // Step 1: basics and template
  // -------------------------------------------------------------------------

  // Switching template never asks: answers the user changed are replaced, and an
  // inline note offers Undo (it puts the earlier answers back).
  let tplNote = null;
  function applyTemplate(id) {
    const replacing = Boolean(id && s.impactEdited);
    const before = replacing ? JSON.parse(JSON.stringify({ template: s.template, overall: s.overall, areas: s.areas, deps: s.deps, impactEdited: s.impactEdited })) : null;
    Object.assign(s, switchTemplate(s, id, settings().buckets));
    if (id) s.impactEdited = false;
    touch();
    if (tplNote) tplNote.remove();
    tplNote = null;
    if (!before) return;
    tplNote = h(
      'p',
      { class: 'field-info tpl-note', id: 'wiz-tpl-note', role: 'status' },
      icon('info'),
      ' ',
      t('wiz.tplReplaced', { name: t(`tpl.${id}`) }),
      ' ',
      h(
        'button',
        {
          type: 'button',
          class: 'link-btn',
          id: 'wiz-tpl-undo',
          onclick: () => {
            Object.assign(s, before);
            touch();
            render(false);
            card.querySelector(`input[name="wiz-template"][value="${before.template}"]`)?.focus();
          }
        },
        t('undo.button')
      )
    );
    card.querySelector('.wiz-templates')?.after(tplNote);
  }

  function renderBasics() {
    const deptList = nextId('wiz-dept');
    const departments = [...new Set(getState().processes.map((p) => p.department.trim()).filter(Boolean))].sort(compareNames);
    const field = (key, extra = {}) =>
      h(
        'div',
        { class: 'field' },
        h('label', { for: `wiz-${key}` }, t(`f.${key}`), h('span', { class: 'req', 'aria-hidden': 'true' }, ' *')),
        h('input', {
          id: `wiz-${key}`,
          type: 'text',
          dir: 'auto',
          autocomplete: 'off',
          required: true,
          'aria-required': 'true',
          value: s[key],
          oninput: (e) => {
            s[key] = e.target.value;
            touch();
          },
          ...extra
        }),
        key === 'owner' ? h('p', { class: 'hint' }, t('f.ownerHint')) : null
      );
    const tplGroup = h(
      'fieldset',
      { class: 'wiz-templates' },
      h('legend', {}, t('wiz.template')),
      h('p', { class: 'hint' }, t('wiz.templateHint')),
      h(
        'div',
        { class: 'chip-row' },
        ['', ...TEMPLATES.map((x) => x.id)].map((id) =>
          h(
            'label',
            { class: 'chip' },
            h('input', { type: 'radio', name: 'wiz-template', value: id, checked: s.template === id, onchange: () => applyTemplate(id) }),
            h('span', {}, id ? t(`tpl.${id}`) : t('wiz.noTemplate'))
          )
        )
      )
    );
    return h(
      'div',
      { class: 'wiz-body' },
      tplGroup,
      h('p', { class: 'muted' }, t('ed.requiredNote')),
      h('div', { class: 'form-grid' }, field('name'), field('department', { list: deptList }), h('datalist', { id: deptList }, departments.map((d) => h('option', { value: d }))), field('owner'))
    );
  }

  // -------------------------------------------------------------------------
  // Step 2: one question per time bucket + areas hit hardest
  // -------------------------------------------------------------------------

  function renderImpact() {
    const buckets = settings().buckets;
    const questions = [];
    const live = h('p', { class: 'visually-hidden', 'aria-live': 'polite' });

    function sync() {
      questions.forEach(({ inputs, note, chosen }, b) => {
        const min = minAllowed(s.overall, b);
        chosen.textContent = s.overall[b] ? `${s.overall[b]} · ${t(`scale.${s.overall[b]}`)}` : '';
        inputs.forEach((input, i) => {
          const v = i + 1;
          input.checked = s.overall[b] === v;
          input.disabled = v < min;
        });
        note.hidden = min <= 1;
        note.textContent = min > 1 ? t('wiz.minNote', { prev: durationWords(buckets[b - 1]), v: min, label: t(`scale.${min}`) }) : '';
      });
    }

    const list = h(
      'div',
      { class: 'wiz-questions' },
      buckets.map((hours, b) => {
        const noteId = `wiz-q-${b}-note`;
        const inputs = [];
        const note = h('p', { class: 'hint wiz-min-note', id: noteId, hidden: true });
        // phones: the options shrink to 1–5 buttons, so the chosen level is shown beside the question
        const chosen = h('span', { class: 'wiz-q-chosen', 'aria-hidden': 'true' });
        const fs = h(
          'fieldset',
          { class: 'wiz-q', 'aria-describedby': noteId },
          h('legend', {}, h('span', { class: 'wiz-q-long' }, t('wiz.question', { dur: durationWords(hours) })), h('span', { class: 'wiz-q-short', 'aria-hidden': 'true' }, t('wiz.questionShort', { dur: durationWords(hours) })), ' ', chosen),
          h(
            'div',
            { class: 'wiz-scale' },
            SCALE.map((sc) => {
              const input = h('input', {
                type: 'radio',
                name: `wiz-q-${b}`,
                value: String(sc.value),
                onchange: () => {
                  const before = s.overall.slice(b + 1).join();
                  s.overall = answerOverall(s.overall, b, sc.value);
                  s.impactEdited = true;
                  touch();
                  sync();
                  if (s.overall.slice(b + 1).join() !== before) live.textContent = t('wiz.raised');
                }
              });
              inputs.push(input);
              return h('label', { class: `wiz-opt wiz-opt-${sc.value}` }, input, h('span', { class: 'wiz-opt-num' }, String(sc.value)), h('span', { class: 'wiz-opt-label' }, t(`scale.${sc.value}`)), h('span', { class: 'wiz-opt-desc' }, t(`wiz.desc.${sc.value}`)));
            })
          ),
          note
        );
        questions.push({ inputs, note, chosen });
        return fs;
      })
    );

    const areas = h(
      'fieldset',
      { class: 'wiz-areas' },
      h('legend', {}, t('wiz.areasQ')),
      h('p', { class: 'hint' }, t('wiz.areasHint')),
      h(
        'div',
        { class: 'chip-row' },
        CATEGORY_KEYS.map((k) =>
          h(
            'label',
            { class: 'chip' },
            h('input', {
              type: 'checkbox',
              name: 'wiz-area',
              value: k,
              checked: s.areas.includes(k),
              onchange: (e) => {
                s.areas = CATEGORY_KEYS.filter((c) => (c === k ? e.target.checked : s.areas.includes(c)));
                s.impactEdited = true;
                touch();
              }
            }),
            h('span', {}, t(`cat.${k}`))
          )
        )
      )
    );

    const key = h('p', { class: 'wiz-scale-key', 'aria-hidden': 'true' }, SCALE.map((sc) => h('span', {}, h('b', {}, String(sc.value)), ` ${t(`scale.${sc.value}`)}`)));
    const body = h('div', { class: 'wiz-body' }, h('p', { class: 'muted' }, t('wiz.impactIntro')), key, list, areas, live);
    sync();
    return body;
  }

  // -------------------------------------------------------------------------
  // Step 3: dependencies (optional)
  // -------------------------------------------------------------------------

  function renderDeps() {
    const groups = h('div', { class: 'wiz-dep-groups' });
    function drawGroups() {
      clear(groups);
      if (!s.deps.length) groups.append(h('p', { class: 'muted' }, t('wiz.depsNone')));
      for (const dt of DEPENDENCY_TYPES) {
        const items = s.deps.filter((d) => d.type === dt.key);
        if (!items.length) continue;
        groups.append(
          h(
            'div',
            { class: 'wiz-dep-group', role: 'group', 'aria-label': t(`dep.${dt.key}`) },
            h('p', { class: 'wiz-dep-type' }, t(`dep.${dt.key}`)),
            h(
              'div',
              { class: 'chip-row' },
              items.map((d) =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'chip chip-toggle',
                    'aria-pressed': String(d.on),
                    dir: 'auto',
                    onclick: (e) => {
                      d.on = !d.on;
                      touch();
                      e.currentTarget.setAttribute('aria-pressed', String(d.on));
                    }
                  },
                  h('span', { class: 'chip-check', 'aria-hidden': 'true' }, '✓'),
                  depLabel(d)
                )
              )
            )
          )
        );
      }
    }
    const typeId = nextId('wiz-dep-type');
    const nameId = nextId('wiz-dep-name');
    const listId = nextId('wiz-dep-list');
    const typeSel = h('select', { id: typeId }, DEPENDENCY_TYPES.map((dt) => h('option', { value: dt.key }, t(`dep.${dt.key}`))));
    const nameInput = h('input', { id: nameId, type: 'text', dir: 'auto', autocomplete: 'off', list: listId });
    const datalist = h('datalist', { id: listId });
    const live = h('p', { class: 'visually-hidden', 'aria-live': 'polite' });
    const fillList = () => {
      clear(datalist);
      for (const tag of knownTags(getState().processes, typeSel.value)) datalist.append(h('option', { value: tag }));
    };
    typeSel.addEventListener('change', fillList);
    fillList();
    const add = () => {
      const label = nameInput.value.trim();
      if (!label) return;
      const type = typeSel.value;
      const existing = s.deps.find((d) => d.type === type && normalizeTag(depLabel(d)) === normalizeTag(label));
      if (existing) existing.on = true;
      else s.deps.push({ type, label, on: true, extra: true });
      touch();
      nameInput.value = '';
      live.textContent = t('tag.added', { tag: label });
      drawGroups();
      nameInput.focus();
    };
    nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        add();
      }
    });
    drawGroups();
    return h(
      'div',
      { class: 'wiz-body' },
      h('p', { class: 'muted' }, t(s.template ? 'wiz.depsIntroTpl' : 'wiz.depsIntro')),
      groups,
      h(
        'div',
        { class: 'wiz-dep-add' },
        h('div', { class: 'field' }, h('label', { for: typeId }, t('wiz.depType')), typeSel),
        h('div', { class: 'field' }, h('label', { for: nameId }, t('wiz.depName')), nameInput),
        h('button', { type: 'button', class: 'btn', id: 'wiz-dep-add', onclick: add }, t('common.add')),
        datalist
      ),
      dependsOnGroup(),
      live
    );
  }

  /** Step 3: "Depends on process(es)", picked from the processes already saved (C1). */
  function dependsOnGroup() {
    const others = getState().processes.filter((p) => p.id !== s.id).sort((a, b) => compareNames(a.name, b.name));
    if (!others.length) return null;
    return h(
      'fieldset',
      { class: 'wiz-depends-on' },
      h('legend', {}, t('f.dependsOn')),
      h('p', { class: 'hint' }, t('f.dependsOnHint')),
      h(
        'div',
        { class: 'chip-row' },
        others.map((o) =>
          h(
            'label',
            { class: 'chip' },
            h('input', {
              type: 'checkbox',
              name: 'wiz-depends-on',
              value: o.id,
              checked: s.dependsOn.includes(o.id) || null,
              onchange: (e) => {
                s.dependsOn = e.target.checked ? [...s.dependsOn, o.id] : s.dependsOn.filter((id) => id !== o.id);
                touch();
              }
            }),
            h('span', { dir: 'auto' }, o.name)
          )
        )
      )
    );
  }

  // -------------------------------------------------------------------------
  // Step 4: result and RPO
  // -------------------------------------------------------------------------

  function renderResult() {
    const p = buildProcess();
    const st = settings();
    const m = computeMetrics(p, st);
    const item = (label, value, tip) => h('div', { class: 'summary-item' }, h('span', { class: 'summary-label' }, label, infoTip(tip)), h('span', { class: 'summary-value' }, value));
    const why = tierExplanation(p, st, translator(getLang()));
    // gentle notes (not warnings): RPO "Not sure" and, for Tier 1/2, the MBCO to add later
    const infoNote = (id, key) => h('p', { class: 'field-info', id }, icon('info'), t(key));
    const rpoNote = infoNote('wiz-rpo-note', 'v.rpoUnsure');
    rpoNote.hidden = s.rpo != null;
    const mbcoNote = m.complete && m.tier <= 2 ? infoNote('wiz-mbco-note', 'v.mbcoMissing') : null;
    const rpoGroup = h(
      'fieldset',
      { class: 'wiz-rpo' },
      h('legend', {}, t('wiz.rpoQ')),
      h('p', { class: 'hint' }, t('f.rpoHint')),
      h(
        'div',
        { class: 'chip-row' },
        RPO_CHOICES.map((v) =>
          h(
            'label',
            { class: 'chip' },
            h('input', {
              type: 'radio',
              name: 'wiz-rpo',
              value: v === null ? 'unsure' : String(v),
              checked: s.rpo === v || (v === null && s.rpo === undefined),
              onchange: () => {
                s.rpo = v;
                rpoNote.hidden = v !== null;
                touch();
              }
            }),
            h('span', {}, v === null ? t('wiz.rpoUnsure') : fmtHours(v))
          )
        )
      )
    );
    return h(
      'div',
      { class: 'wiz-body' },
      h('p', { class: 'muted' }, t('wiz.resultIntro', { name: p.name })),
      h(
        'div',
        { class: 'editor-summary wiz-summary', id: 'wiz-summary' },
        item(t('lbl.mtpd'), tMtpd(m, st.buckets), 'mtpd'),
        item(t('wiz.suggestedRto'), m.complete ? fmtHours(m.suggestedRto) : t('common.incomplete'), 'rto'),
        item(t('lbl.tier'), m.complete ? tierBadge(m.tier) : t('common.incomplete'), 'tier')
      ),
      why ? h('p', { class: 'why-tier' }, h('strong', {}, t('why.title')), ' ', h('span', { dir: 'auto' }, why)) : null,
      rpoGroup,
      rpoNote,
      mbcoNote
    );
  }

  // -------------------------------------------------------------------------
  // Save
  // -------------------------------------------------------------------------

  function save(then) {
    const p = buildProcess();
    const v = validation(p);
    if (v.errors.length) {
      showErrors(v.errors.map((e) => tIssue(e)));
      return;
    }
    update((st) => ({ ...st, processes: [...st.processes.filter((x) => x.id !== p.id), p] }), { source: 'wizard', label: { key: 'undo.l.add', params: { name: p.name } } });
    flushSave();
    const m = computeMetrics(p, settings());
    toastUndo(m.complete ? t('wiz.savedTier', { tier: m.tier, rtoHours: m.effectiveRto }) : t('wiz.savedIncomplete'), 'success');
    pending = null;
    clearDraft(QUICK);
    if (then === 'another') {
      s = freshState();
      pending = s;
      render(false);
      card.querySelector('#wiz-name')?.focus();
      card.scrollIntoView({ block: 'start' });
    } else if (then === 'advanced') {
      navigate(`#/processes/${encodeURIComponent(p.id)}`);
    } else {
      navigate('#/processes');
    }
  }

  render(false);

  return {
    // the answers are kept in storage: nothing is lost by leaving or reloading
    isDirty: () => false
  };
}
