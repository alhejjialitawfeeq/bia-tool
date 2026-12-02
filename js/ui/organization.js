// Organization page. Works on a draft that is committed when it has no errors.

import { getState, update, setDraftStatus } from '../store.js';
import { SECTORS, CURRENCY } from '../constants.js';
import { validateOrganization } from '../engine.js';
import { h, clear, icon, pageHeader, confirmDialog } from './components.js';
import { t, tIssue } from '../i18n/index.js';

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
      setDraftStatus(v.errors.length);
    }
    refresh(v);
  }

  function refresh(v = validateOrganization(draft)) {
    for (const [field, el] of Object.entries(msgs)) {
      clear(el);
      const errs = v.errors.filter((e) => e.field === field);
      for (const e of errs) el.append(h('p', { class: 'field-error' }, icon('error'), tIssue(e)));
      if (errs.length) inputs[field].setAttribute('aria-invalid', 'true');
      else inputs[field].removeAttribute('aria-invalid');
    }
    clear(summary);
    if (v.errors.length) {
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
        changed();
      });
    } else {
      input = multiline
        ? h('textarea', { id, rows: 4, dir: 'auto', 'aria-describedby': describedBy })
        : h('input', { id, type, dir: type === 'date' ? null : 'auto', autocomplete: 'off', 'aria-describedby': describedBy, required: required || null, 'aria-required': required ? 'true' : null });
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
    pageHeader(t('title.organization')),
    h(
      'section',
      { class: 'card' },
      h('p', { class: 'muted' }, t('org.intro')),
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
    )
  );
  refresh();

  return {
    isDirty: () => dirty,
    async canLeave() {
      if (!dirty) return true;
      const ok = await confirmDialog(t('ed.discardTitle'), t('org.discardText'), {
        confirmLabel: t('ed.discardBtn'),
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
