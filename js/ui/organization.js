// Organization page. Works on a draft that is committed when it has no errors.

import { getState, update, setDraftStatus } from '../store.js';
import { SECTORS, CURRENCY } from '../constants.js';
import { validateOrganization } from '../engine.js';
import { h, clear, icon, pageHeader, confirmDialog } from './components.js';

export function renderOrganization(container) {
  const draft = { ...getState().organization };
  let dirty = false;
  const msgs = {};
  const inputs = {};
  setDraftStatus(null);

  function changed() {
    const v = validateOrganization(draft);
    if (!v.errors.length) {
      dirty = false;
      setDraftStatus(null);
      update((s) => ({ ...s, organization: { ...draft, currency: CURRENCY } }), { source: 'organization' });
    } else {
      dirty = true;
      setDraftStatus(`Not saved: fix ${v.errors.length} error(s)`);
    }
    refresh(v);
  }

  function refresh(v = validateOrganization(draft)) {
    for (const [field, el] of Object.entries(msgs)) {
      clear(el);
      const errs = v.errors.filter((e) => e.field === field);
      for (const e of errs) el.append(h('p', { class: 'field-error' }, icon('error'), e.message));
      if (errs.length) inputs[field].setAttribute('aria-invalid', 'true');
      else inputs[field].removeAttribute('aria-invalid');
    }
    clear(summary);
    if (v.errors.length) {
      summary.append(
        h('p', { class: 'field-error' }, icon('error'), dirty ? `Not saved: fix ${v.errors.length} error(s). ` : 'Please complete the required fields. ', v.errors.map((e) => e.message).join(' '))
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
        h('option', { value: '' }, 'Select a sector'),
        options.map((o) => h('option', { value: o, selected: draft[key] === o }, o))
      );
      input.addEventListener('change', () => {
        draft[key] = input.value;
        changed();
      });
    } else {
      input = multiline
        ? h('textarea', { id, rows: 4, 'aria-describedby': describedBy })
        : h('input', { id, type, autocomplete: 'off', 'aria-describedby': describedBy, required: required || null, 'aria-required': required ? 'true' : null });
      input.value = draft[key] || '';
      input.addEventListener('input', () => {
        draft[key] = input.value;
        changed();
      });
    }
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

  container.append(
    pageHeader('Organization'),
    h(
      'section',
      { class: 'card' },
      h('p', { class: 'muted' }, 'Describe the organisation and scope of this BIA. Fields marked * are required. Changes save automatically.'),
      summary,
      h(
        'form',
        { class: 'form-grid', onsubmit: (e) => e.preventDefault(), novalidate: true },
        field('name', 'Organisation name', { required: true }),
        field('sector', 'Sector', { options: SECTORS }),
        field('location', 'Location'),
        field('assessor', 'Assessor', { required: true }),
        field('assessmentDate', 'Assessment date', { type: 'date' }),
        h('div', { class: 'field' }, h('span', { class: 'label', id: 'org-currency-label' }, 'Currency'), h('p', { class: 'static-value', 'aria-labelledby': 'org-currency-label' }, `${CURRENCY} (fixed)`)),
        field('scope', 'Scope', { multiline: true, hint: 'Which sites, products, services and activities this BIA covers.' })
      )
    )
  );
  refresh();

  return {
    isDirty: () => dirty,
    async canLeave() {
      if (!dirty) return true;
      const ok = await confirmDialog('Discard unsaved changes?', 'Required organisation fields are empty, so your latest changes have not been saved. Leave and discard them?', {
        confirmLabel: 'Discard changes',
        danger: true
      });
      if (ok) {
        dirty = false;
        setDraftStatus(null);
      }
      return ok;
    },
    destroy() {
      setDraftStatus(null);
    }
  };
}
