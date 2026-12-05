// Organization page. Works on a draft that is committed when it has no errors.

import { getState, update, setDraftStatus } from '../store.js';
import { SECTORS, CURRENCY } from '../constants.js';
import { validateOrganization, APPROVAL_STATUSES } from '../engine.js';
import { todayISO, defaultApproval } from '../storage.js';
import { h, clear, icon, toast } from './components.js';
import { readDraft, writeDraft, clearDraft } from '../drafts.js';
import { navigate } from '../router.js';
import { unchangedDemo } from '../demo.js';
import { t, tIssue } from '../i18n/index.js';
import { stepHeader } from './stepper.js';

/** Required once the status is "Approved". */
const APPROVER_FIELDS = ['approvedBy', 'approverRole', 'approvalDate'];

export function renderOrganization(container) {
  const org0 = getState().organization;
  // An unfinished (invalid) draft from an earlier visit reopens with its errors shown.
  const stored = readDraft('org');
  const storedOk = stored && typeof stored.name === 'string' && stored.approval && typeof stored.approval === 'object';
  if (stored && !storedOk) clearDraft('org');
  const base = storedOk ? stored : org0;
  const draft = { ...base, approval: { ...defaultApproval(base.assessmentDate), ...(base.approval || {}) } };
  let dirty = Boolean(storedOk);
  const msgs = {};
  const inputs = {};
  // errors show for a field only once it was touched (edited or left), or for all
  // fields once a save was blocked; nothing is flagged red on first load
  const touched = new Set();
  let showAll = false;
  let apDetails = null;
  setDraftStatus(null);

  function changed(fieldKey = 'details') {
    const v = validateOrganization(draft, todayISO());
    if (!v.errors.length) {
      dirty = false;
      clearDraft('org');
      setDraftStatus(null);
      update((s) => ({ ...s, organization: { ...draft, approval: { ...draft.approval }, currency: CURRENCY } }), {
        source: 'organization',
        label: { key: 'undo.l.org' },
        coalesceKey: `org:${fieldKey}`
      });
      // An approved BIA whose content changed is now a draft: show that here too.
      const ap = getState().organization.approval;
      if (ap && ap.status !== draft.approval.status) {
        draft.approval = { ...ap };
        syncStatus();
      }
    } else {
      dirty = true;
      writeDraft('org', draft);
      setDraftStatus(v.errors.length);
    }
    refresh(v);
  }

  /** Status select: "Draft (changed since approval vX)" when an approved BIA was changed. */
  function statusLabel(o) {
    return o === 'draft' && draft.approval.changedSince ? t('ap.status.changed', { v: draft.approval.changedSince }) : t(`ap.status.${o}`);
  }
  function syncStatus() {
    const sel = inputs['approval.status'];
    if (!sel) return;
    for (const opt of sel.options) opt.textContent = statusLabel(opt.value);
    sel.value = draft.approval.status;
    changedNote.hidden = !(draft.approval.status === 'draft' && draft.approval.changedSince && !unchangedDemo(getState()));
  }

  function refresh(v = validateOrganization(draft, todayISO())) {
    clear(reviewMsg);
    for (const w of v.warnings) if (w.field === 'approval.nextReviewDate') reviewMsg.append(h('p', { class: 'field-warning' }, icon('warning'), tIssue(w)));
    for (const [field, el] of Object.entries(msgs)) {
      clear(el);
      const errs = touched.has(field) || showAll ? v.errors.filter((e) => e.field === field) : [];
      for (const e of errs) el.append(h('p', { class: 'field-error' }, icon('error'), tIssue(e)));
      if (field !== 'approval.nextReviewDate') for (const w of v.warnings.filter((x) => x.field === field)) el.append(h('p', { class: 'field-warning' }, icon('warning'), tIssue(w)));
      if (errs.length && field.startsWith('approval.') && draft.approval.status !== 'draft' && apDetails) apDetails.open = true;
      if (errs.length) inputs[field].setAttribute('aria-invalid', 'true');
      else inputs[field].removeAttribute('aria-invalid');
    }
    clear(summary);
    if (v.errors.length && dirty) {
      summary.append(
        h('p', { class: 'field-error' }, icon('error'), dirty ? t('org.notSaved', { n: v.errors.length }) : t('org.pleaseComplete'), ' ', v.errors.map((e) => tIssue(e)).join(' '))
      );
    }
  }

  function field(key, label, { required = false, type = 'text', multiline = false, options = null, hint = null } = {}) {
    const id = `org-${key}`;
    const msg = h('div', { class: 'field-msgs', id: `${id}-msg` });
    msgs[key] = msg;
    const describedBy = [hint ? `${id}-hint` : null, `${id}-msg`].filter(Boolean).join(' ');
    let input;
    if (options) {
      input = h(
        'select',
        { id, 'aria-describedby': describedBy },
        h('option', { value: '' }, t('org.selectSector')),
        options.map((o) => h('option', { value: o, selected: draft[key] === o }, t(`sector.${o}`)))
      );
      input.addEventListener('change', () => {
        draft[key] = input.value;
        touched.add(key);
        changed(key);
      });
    } else {
      input = multiline
        ? h('textarea', { id, rows: 4, dir: 'auto', 'aria-describedby': describedBy })
        : h('input', { id, type, dir: type === 'date' ? null : 'auto', autocomplete: 'off', 'aria-describedby': describedBy, required: required || null, 'aria-required': required ? 'true' : null });
      input.value = draft[key] || '';
      input.addEventListener('input', () => {
        draft[key] = input.value;
        touched.add(key);
        changed(key);
      });
    }
    input.addEventListener('blur', () => {
      if (touched.has(key)) return;
      touched.add(key);
      refresh();
    });
    inputs[key] = input;
    return h(
      'div',
      { class: `field${multiline ? ' span-2' : ''}` },
      h('label', { for: id }, label, required ? h('span', { class: 'req', 'aria-hidden': 'true' }, ' *') : null),
      input,
      hint ? h('p', { class: 'hint', id: `${id}-hint` }, hint) : null,
      msg
    );
  }

  const summary = h('div', { class: 'org-summary', 'aria-live': 'polite' });
  const changedNote = h('p', { class: 'field-warning', id: 'ap-changed', hidden: true }, icon('warning'), t('ap.changedNote'));
  const reviewMsg = h('div', { class: 'field-msgs', id: 'ap-review-msg', 'aria-live': 'polite' });

  /** Approval and version record fields (draft.approval.*). */
  function apField(key, label, { type = 'text', options = null, hint = null, describedBy = null, extra = null } = {}) {
    const id = `ap-${key}`;
    const msg = h('div', { class: 'field-msgs', id: `${id}-msg` });
    msgs[`approval.${key}`] = msg;
    const desc = [hint ? `${id}-hint` : null, `${id}-msg`, describedBy].filter(Boolean).join(' ') || null;
    let input;
    if (options) {
      input = h('select', { id, 'aria-describedby': desc }, options.map((o) => h('option', { value: o, selected: draft.approval[key] === o }, statusLabel(o))));
      input.addEventListener('change', () => {
        draft.approval[key] = input.value;
        // choosing a status again ends "changed since approval"
        delete draft.approval.changedSince;
        touched.add(`approval.${key}`);
        // "Approved" needs these at once: flag them right away
        if (draft.approval.status === 'approved') for (const f of APPROVER_FIELDS) touched.add(`approval.${f}`);
        syncStatus();
        changed(`approval.${key}`);
      });
    } else {
      input = h('input', { id, type, dir: type === 'date' ? null : 'auto', autocomplete: 'off', 'aria-describedby': desc });
      input.value = draft.approval[key] || '';
      input.addEventListener('input', () => {
        draft.approval[key] = input.value;
        touched.add(`approval.${key}`);
        changed(`approval.${key}`);
      });
    }
    input.addEventListener('blur', () => {
      if (touched.has(`approval.${key}`)) return;
      touched.add(`approval.${key}`);
      refresh();
    });
    inputs[`approval.${key}`] = input;
    return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint ? h('p', { class: 'hint', id: `${id}-hint` }, hint) : null, msg, extra);
  }

  container.append(
    stepHeader(0, t('title.organization'), t('step.org.intro')),
    h(
      'section',
      { class: 'card' },
      summary,
      h(
        'form',
        { class: 'form-grid', onsubmit: (e) => e.preventDefault(), novalidate: true },
        field('name', t('org.name'), { required: true }),
        field('sector', t('org.sector'), { options: SECTORS }),
        field('location', t('org.location')),
        field('assessor', t('org.assessor'), { required: true }),
        field('assessmentDate', t('org.date'), { type: 'date' }),
        h('div', { class: 'field' }, h('span', { class: 'label', id: 'org-currency-label' }, t('org.currency')), h('p', { class: 'static-value', 'aria-labelledby': 'org-currency-label' }, t('org.currencyValue', { c: CURRENCY }))),
        field('scope', t('org.scope'), { multiline: true, hint: t('org.scopeHint') })
      )
    ),
    (apDetails = h(
      'details',
      { class: 'card ap-details', id: 'ap-details' },
      h('summary', {}, h('h2', { id: 'ap-h' }, t('ap.summary'))),
      h('p', { class: 'muted' }, t('ap.intro')),
      h(
        'form',
        { class: 'form-grid', onsubmit: (e) => e.preventDefault(), novalidate: true },
        apField('version', t('ap.version')),
        apField('status', t('ap.status'), { options: APPROVAL_STATUSES, hint: t('ap.statusHint'), extra: changedNote }),
        apField('preparedBy', t('ap.preparedBy')),
        apField('approvedBy', t('ap.approvedBy')),
        apField('approverRole', t('ap.approverRole')),
        apField('approvalDate', t('ap.approvalDate'), { type: 'date' }),
        apField('nextReviewDate', t('ap.nextReview'), { type: 'date', hint: t('ap.nextReviewHint'), describedBy: 'ap-review-msg', extra: reviewMsg })
      )
    ))
  );
  syncStatus();
  refresh();

  if (dirty) {
    showAll = true;
    const v = validateOrganization(draft, todayISO());
    setDraftStatus(v.errors.length);
    refresh(v);
    container.querySelector('.step-header')?.after(
      h(
        'p',
        { class: 'field-info draft-note', id: 'org-draft-note' },
        icon('info'),
        ' ',
        t('draft.restored'),
        ' ',
        h(
          'button',
          {
            type: 'button',
            class: 'link-btn',
            id: 'org-discard-draft',
            onclick: () => {
              clearDraft('org');
              dirty = false;
              setDraftStatus(null);
              navigate(location.hash);
            }
          },
          t('draft.discardDraft')
        )
      )
    );
  }

  // Undo/redo is about saved data: an unfinished draft of this form goes away with it.
  const onRestore = (e) => {
    if (!dirty) return;
    dirty = false;
    if (e.cancelable) e.preventDefault(); // Undo stops after discarding the draft
    clearDraft('org');
    setDraftStatus(null);
  };
  window.addEventListener('bia:before-restore', onRestore);

  return {
    isDirty: () => dirty,
    destroy({ leaving = false } = {}) {
      window.removeEventListener('bia:before-restore', onRestore);
      if (leaving && dirty) toast(t('draft.kept', { name: draft.name.trim() || t('undo.l.org') }));
      setDraftStatus(null);
    }
  };
}
