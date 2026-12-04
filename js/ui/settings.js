// Settings: threshold T, time buckets, rating descriptors and data actions.

import { parseNumberInput } from '../i18n/format.js';
import { getState, update } from '../store.js';
import { CATEGORIES, SCALE, THRESHOLD_OPTIONS, DEFAULT_BUCKETS, DEFAULT_DESCRIPTORS, MIN_BUCKETS, MAX_BUCKETS, DEFAULT_THRESHOLD, DEFAULT_TIER_THRESHOLDS } from '../constants.js';
import { validateSettings, emptyRatings, tierThresholds, tierThresholdsValid } from '../engine.js';
import { t, fmtHours, tIssue, descriptorText, getLang } from '../i18n/index.js';
import { h, clear, icon, pageHeader, confirmDialog, toast } from './components.js';
import { dataActions, resetAll } from '../actions.js';
import { toastUndo } from './undo.js';

function anyRatings(state) {
  return state.processes.some((p) => Object.values(p.ratings).some((row) => row.some((v) => v > 0)));
}

export function renderSettings(container) {
  const state = getState();

  // ---------------- Threshold ----------------
  const tNote = h('p', { class: 'hint', id: 't-hint' }, t('set.tHint'));
  const tFieldset = h(
    'fieldset',
    { class: 'radio-group', 'aria-describedby': 't-hint' },
    h('legend', {}, t('set.tLegend')),
    THRESHOLD_OPTIONS.map((tv) => {
      const id = `t-${tv}`;
      const label = t(`scale.${tv}`);
      const input = h('input', { type: 'radio', name: 'threshold', id, value: String(tv), checked: state.settings.threshold === tv });
      input.addEventListener('change', () => {
        update((s) => ({ ...s, settings: { ...s.settings, threshold: tv } }), { source: 'settings', label: { key: 'undo.l.settings' } });
        toastUndo(t('set.tToast', { t: tv, label }));
      });
      return h('label', { for: id, class: 'radio' }, input, ` ${t('set.tOption', { t: tv, label })}${tv === DEFAULT_THRESHOLD ? ` ${t('set.tDefault')}` : ''}`);
    })
  );

  // ---------------- Tier thresholds ----------------
  // Saved as soon as the three values are valid (positive, ascending).
  const tierDraft = tierThresholds(state.settings).map(String);
  const tierMsgs = h('div', { class: 'field-msgs', 'aria-live': 'polite', id: 'tier-msgs' });
  const tierInputs = [];
  function tierCheck() {
    const nums = tierDraft.map((v) => parseNumberInput(v) ?? NaN);
    clear(tierMsgs);
    const ok = tierThresholdsValid(nums);
    if (!ok) tierMsgs.append(h('p', { class: 'field-error' }, icon('error'), t('s.tiersInvalid')));
    tierInputs.forEach((el) => (ok ? el.removeAttribute('aria-invalid') : el.setAttribute('aria-invalid', 'true')));
    return ok ? nums : null;
  }
  function tierCommit() {
    const nums = tierCheck();
    if (!nums || JSON.stringify(nums) === JSON.stringify(tierThresholds(getState().settings))) return;
    update((s) => ({ ...s, settings: { ...s.settings, tierThresholds: nums } }), { source: 'settings', label: { key: 'undo.l.settings' }, coalesceKey: 'set:tiers' });
    t4Note.textContent = t('set.tierT4', { hours: fmtHours(nums[2]) });
  }
  const t4Note = h('p', { class: 'hint', id: 'tier-t4' }, t('set.tierT4', { hours: fmtHours(tierThresholds(state.settings)[2]) }));
  const tierFields = h(
    'div',
    { class: 'tier-fields' },
    [0, 1, 2].map((i) => {
      const id = `tier-${i + 1}`;
      const input = h('input', { id, type: 'text', inputmode: 'decimal', dir: 'ltr', value: tierDraft[i], class: 'bucket-input', 'aria-describedby': 'tier-msgs tier-t4' });
      input.addEventListener('input', () => {
        tierDraft[i] = input.value;
        tierCommit();
      });
      tierInputs.push(input);
      return h('div', { class: 'field field-compact' }, h('label', { for: id }, t('set.tierLabel', { tier: t(`tier.${i + 1}`) })), input);
    })
  );

  // ---------------- Buckets ----------------
  let bucketDraft = state.settings.buckets.map(String);
  const bucketList = h('ol', { class: 'bucket-list' });
  const bucketMsgs = h('div', { class: 'field-msgs', 'aria-live': 'polite', id: 'bucket-msgs' });

  function parsedBuckets() {
    return bucketDraft.map((v) => {
      const n = parseNumberInput(v);
      return n === null ? NaN : n;
    });
  }

  function bucketErrors() {
    return validateSettings({ ...getState().settings, buckets: parsedBuckets() }).errors.filter((e) => e.field === 'buckets');
  }

  function renderBucketMsgs() {
    clear(bucketMsgs);
    for (const e of bucketErrors()) bucketMsgs.append(h('p', { class: 'field-error' }, icon('error'), tIssue(e)));
  }

  function renderBuckets(focusIndex = null) {
    clear(bucketList);
    bucketDraft.forEach((val, i) => {
      const id = `bucket-${i}`;
      const n = parseNumberInput(val) ?? NaN;
      const preview = h('span', { class: 'bucket-preview', 'aria-live': 'off' }, String(val).trim() !== '' && Number.isFinite(n) && n > 0 ? `= ${fmtHours(n)}` : '');
      const input = h('input', { id, type: 'text', inputmode: 'decimal', dir: 'ltr', value: val, 'aria-describedby': 'bucket-msgs', class: 'bucket-input' });
      input.addEventListener('input', () => {
        bucketDraft[i] = input.value;
        const x = parseNumberInput(input.value) ?? NaN;
        preview.textContent = input.value.trim() !== '' && Number.isFinite(x) && x > 0 ? `= ${fmtHours(x)}` : '';
        renderBucketMsgs();
      });
      bucketList.append(
        h(
          'li',
          { class: 'bucket-row' },
          h('label', { for: id }, t('set.bucketLabel', { n: i + 1 })),
          input,
          preview,
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-small',
              disabled: bucketDraft.length <= MIN_BUCKETS,
              'aria-label': t('set.removeBucket', { n: i + 1 }),
              onclick: () => {
                bucketDraft.splice(i, 1);
                renderBuckets(Math.max(0, i - 1));
              }
            },
            t('set.remove')
          )
        )
      );
    });
    addBtn.disabled = bucketDraft.length >= MAX_BUCKETS;
    renderBucketMsgs();
    if (focusIndex !== null) document.getElementById(`bucket-${focusIndex}`)?.focus();
  }

  const addBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn',
      onclick: () => {
        const nums = parsedBuckets().filter((x) => Number.isFinite(x));
        const last = nums.length ? Math.max(...nums) : 1;
        bucketDraft.push(String(last * 2));
        renderBuckets(bucketDraft.length - 1);
      }
    },
    t('set.addBucket')
  );

  async function applyBuckets() {
    const errors = bucketErrors();
    if (errors.length) {
      renderBucketMsgs();
      document.getElementById('bucket-0')?.focus();
      return;
    }
    const next = parsedBuckets();
    const cur = getState();
    if (JSON.stringify(next) === JSON.stringify(cur.settings.buckets)) {
      toast(t('set.unchanged'));
      return;
    }
    if (anyRatings(cur)) {
      const ok = await confirmDialog(
        t('set.bucketsTitle'),
        t('set.bucketsText'),
        { confirmLabel: t('set.bucketsBtn'), danger: true }
      );
      if (!ok) return;
    }
    update((s) => ({
      ...s,
      settings: { ...s.settings, buckets: next },
      processes: s.processes.map((p) => ({ ...p, ratings: emptyRatings(next.length), updatedAt: new Date().toISOString() }))
    }), { label: { key: 'undo.l.settings' } });
    toastUndo(t('set.bucketsUpdated', { list: next.map(fmtHours).join(getLang() === 'ar' ? '، ' : ', ') }));
  }

  // ---------------- Descriptors ----------------
  const descSection = h('div', { class: 'descriptor-grid' });
  function renderDescriptors() {
    clear(descSection);
    const d = getState().settings.descriptors;
    for (const c of CATEGORIES) {
      descSection.append(
        h(
          'fieldset',
          { class: 'descriptor-set' },
          h('legend', {}, c.key === 'financial' ? t('cat.financialSar') : t(`cat.${c.key}`)),
          // C4: the money bands depend on the organisation, unlike the other categories
          c.key === 'financial' ? h('p', { class: 'hint fin-scale-hint', id: 'fin-scale-hint' }, h('strong', {}, t('set.finScaleTitle')), ' ', t('set.finScaleText')) : null,
          SCALE.map((sc, i) => {
            const id = `desc-${c.key}-${i}`;
            const input = h('input', { id, type: 'text', dir: 'auto', value: descriptorText(d, c.key, i) });
            input.addEventListener('input', () => {
              const value = input.value;
              update(
                (s) => ({
                  ...s,
                  settings: {
                    ...s.settings,
                    descriptors: { ...s.settings.descriptors, [c.key]: s.settings.descriptors[c.key].map((x, j) => (j === i ? value : x)) }
                  }
                }),
                { source: 'settings', label: { key: 'undo.l.settings' }, coalesceKey: `set:desc:${c.key}:${i}` }
              );
            });
            const msg = h('div', { class: 'field-msgs', id: `${id}-msg`, 'aria-live': 'polite' });
            input.setAttribute('aria-describedby', `${id}-msg`);
            const check = () => {
              clear(msg);
              if (!input.value.trim()) msg.append(h('p', { class: 'field-warning' }, icon('warning'), t('s.descriptorEmpty', { category: c.key, value: sc.value })));
            };
            input.addEventListener('input', check);
            check();
            return h('div', { class: 'field field-compact' }, h('label', { for: id }, `${sc.value} ${t(`scale.${sc.value}`)}`), input, msg);
          })
        )
      );
    }
  }

  container.append(
    pageHeader(t('title.settings')),
    h('section', { class: 'card', 'aria-labelledby': 's-t' }, h('h2', { id: 's-t' }, t('set.threshold')), tFieldset, tNote),
    h(
      'section',
      { class: 'card', 'aria-labelledby': 's-tiers' },
      h('h2', { id: 's-tiers' }, t('set.tiers')),
      h('p', { class: 'muted' }, t('set.tiersIntro')),
      tierFields,
      t4Note,
      tierMsgs,
      h(
        'div',
        { class: 'button-row' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            id: 'tier-restore',
            onclick: () => {
              DEFAULT_TIER_THRESHOLDS.forEach((v, i) => {
                tierDraft[i] = String(v);
                tierInputs[i].value = String(v);
              });
              tierCommit();
              toastUndo(t('set.tiersRestored'));
            }
          },
          t('set.tiersRestore')
        )
      )
    ),
    h(
      'section',
      { class: 'card', 'aria-labelledby': 's-b' },
      h('h2', { id: 's-b' }, t('set.buckets')),
      h('p', { class: 'muted' }, t('set.bucketsIntro', { min: MIN_BUCKETS, max: MAX_BUCKETS })),
      bucketList,
      bucketMsgs,
      h(
        'div',
        { class: 'button-row' },
        addBtn,
        h('button', { type: 'button', class: 'btn', onclick: () => { bucketDraft = DEFAULT_BUCKETS.map(String); renderBuckets(0); } }, t('set.defaultBuckets')),
        h('button', { type: 'button', class: 'btn', onclick: () => { bucketDraft = getState().settings.buckets.map(String); renderBuckets(0); } }, t('set.undo')),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: applyBuckets }, t('set.apply'))
      )
    ),
    h(
      'section',
      { class: 'card', 'aria-labelledby': 's-d' },
      h('h2', { id: 's-d' }, t('set.descriptors')),
      h('p', { class: 'muted' }, t('set.descIntro')),
      descSection,
      h(
        'div',
        { class: 'button-row' },
        h(
          'button',
          {
            type: 'button',
            class: 'btn',
            onclick: async () => {
              const ok = await confirmDialog(t('set.restoreTitle'), t('set.restoreText'), { confirmLabel: t('set.restore') });
              if (!ok) return;
              update((s) => ({ ...s, settings: { ...s.settings, threshold: DEFAULT_THRESHOLD, descriptors: JSON.parse(JSON.stringify(DEFAULT_DESCRIPTORS)) } }), { label: { key: 'undo.l.settings' } });
              toastUndo(t('set.restored'));
            }
          },
          t('set.restore')
        )
      )
    ),
    h(
      'section',
      { class: 'card', 'aria-labelledby': 's-data' },
      h('h2', { id: 's-data' }, t('set.data')),
      h('p', { class: 'muted' }, t('set.dataIntro')),
      h('div', { class: 'button-row' }, dataActions(), h('button', { type: 'button', class: 'btn btn-danger', onclick: resetAll }, t('act.reset')))
    )
  );
  renderBuckets();
  renderDescriptors();
  return {};
}
