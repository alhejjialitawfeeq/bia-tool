// Settings: threshold T, time buckets, rating descriptors and data actions.

import { getState, update } from '../store.js';
import { CATEGORIES, SCALE, THRESHOLD_OPTIONS, DEFAULT_BUCKETS, DEFAULT_DESCRIPTORS, MIN_BUCKETS, MAX_BUCKETS, DEFAULT_THRESHOLD } from '../constants.js';
import { validateSettings, formatHours, emptyRatings } from '../engine.js';
import { h, clear, icon, pageHeader, confirmDialog, toast } from './components.js';
import { dataActions, resetAll } from '../actions.js';

function anyRatings(state) {
  return state.processes.some((p) => Object.values(p.ratings).some((row) => row.some((v) => v > 0)));
}

export function renderSettings(container) {
  const state = getState();

  // ---------------- Threshold ----------------
  const tNote = h('p', { class: 'hint', id: 't-hint' }, 'MTPD is the first time bucket where any category reaches T. Changing T is never blocked: if a stored RTO override is no longer below the new MTPD, that process shows an error until it is fixed.');
  const tFieldset = h(
    'fieldset',
    { class: 'radio-group', 'aria-describedby': 't-hint' },
    h('legend', {}, 'Threshold T (intolerable impact level)'),
    THRESHOLD_OPTIONS.map((t) => {
      const id = `t-${t}`;
      const input = h('input', { type: 'radio', name: 'threshold', id, value: String(t), checked: state.settings.threshold === t });
      input.addEventListener('change', () => {
        update((s) => ({ ...s, settings: { ...s.settings, threshold: t } }), { source: 'settings' });
        toast(`Threshold set to ${t} (${SCALE[t - 1].label}).`);
      });
      return h('label', { for: id, class: 'radio' }, input, ` ${t} – ${SCALE[t - 1].label}${t === DEFAULT_THRESHOLD ? ' (default)' : ''}`);
    })
  );

  // ---------------- Buckets ----------------
  let bucketDraft = state.settings.buckets.map(String);
  const bucketList = h('ol', { class: 'bucket-list' });
  const bucketMsgs = h('div', { class: 'field-msgs', 'aria-live': 'polite', id: 'bucket-msgs' });

  function parsedBuckets() {
    return bucketDraft.map((v) => (String(v).trim() === '' ? NaN : Number(v)));
  }

  function bucketErrors() {
    return validateSettings({ ...getState().settings, buckets: parsedBuckets() }).errors.filter((e) => e.field === 'buckets');
  }

  function renderBucketMsgs() {
    clear(bucketMsgs);
    for (const e of bucketErrors()) bucketMsgs.append(h('p', { class: 'field-error' }, icon('error'), e.message));
  }

  function renderBuckets(focusIndex = null) {
    clear(bucketList);
    bucketDraft.forEach((val, i) => {
      const id = `bucket-${i}`;
      const n = Number(val);
      const preview = h('span', { class: 'bucket-preview', 'aria-live': 'off' }, String(val).trim() !== '' && Number.isFinite(n) && n > 0 ? `= ${formatHours(n)}` : '');
      const input = h('input', { id, type: 'text', inputmode: 'decimal', value: val, 'aria-describedby': 'bucket-msgs', class: 'bucket-input' });
      input.addEventListener('input', () => {
        bucketDraft[i] = input.value;
        const x = Number(input.value);
        preview.textContent = input.value.trim() !== '' && Number.isFinite(x) && x > 0 ? `= ${formatHours(x)}` : '';
        renderBucketMsgs();
      });
      bucketList.append(
        h(
          'li',
          { class: 'bucket-row' },
          h('label', { for: id }, `Bucket ${i + 1} (hours)`),
          input,
          preview,
          h(
            'button',
            {
              type: 'button',
              class: 'btn btn-small',
              disabled: bucketDraft.length <= MIN_BUCKETS,
              'aria-label': `Remove bucket ${i + 1}`,
              onclick: () => {
                bucketDraft.splice(i, 1);
                renderBuckets(Math.max(0, i - 1));
              }
            },
            'Remove'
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
    'Add bucket'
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
      toast('Time buckets unchanged.');
      return;
    }
    if (anyRatings(cur)) {
      const ok = await confirmDialog(
        'Change time buckets and clear ratings?',
        'Ratings are tied to the time buckets. Changing the buckets clears ALL impact ratings in every process. Other process data is kept.',
        { confirmLabel: 'Change buckets and clear ratings', danger: true }
      );
      if (!ok) return;
    }
    update((s) => ({
      ...s,
      settings: { ...s.settings, buckets: next },
      processes: s.processes.map((p) => ({ ...p, ratings: emptyRatings(next.length), updatedAt: new Date().toISOString() }))
    }));
    toast(`Time buckets updated: ${next.map(formatHours).join(', ')}.`);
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
          h('legend', {}, c.key === 'financial' ? `${c.label} (SAR loss)` : c.label),
          SCALE.map((sc, i) => {
            const id = `desc-${c.key}-${i}`;
            const input = h('input', { id, type: 'text', value: d[c.key][i] });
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
                { source: 'settings' }
              );
            });
            return h('div', { class: 'field field-compact' }, h('label', { for: id }, `${sc.value} ${sc.label}`), input);
          })
        )
      );
    }
  }

  container.append(
    pageHeader('Settings'),
    h('section', { class: 'card', 'aria-labelledby': 's-t' }, h('h2', { id: 's-t' }, 'Threshold'), tFieldset, tNote),
    h(
      'section',
      { class: 'card', 'aria-labelledby': 's-b' },
      h('h2', { id: 's-b' }, 'Time buckets'),
      h('p', { class: 'muted' }, `Points in time after a disruption at which impacts are rated. Use ${MIN_BUCKETS} to ${MAX_BUCKETS} buckets, in hours, positive and strictly ascending (168 = 1w, 720 = 30d). Changing buckets after ratings exist clears all ratings.`),
      bucketList,
      bucketMsgs,
      h(
        'div',
        { class: 'button-row' },
        addBtn,
        h('button', { type: 'button', class: 'btn', onclick: () => { bucketDraft = DEFAULT_BUCKETS.map(String); renderBuckets(0); } }, 'Use default buckets'),
        h('button', { type: 'button', class: 'btn', onclick: () => { bucketDraft = getState().settings.buckets.map(String); renderBuckets(0); } }, 'Undo edits'),
        h('button', { type: 'button', class: 'btn btn-primary', onclick: applyBuckets }, 'Apply buckets')
      )
    ),
    h(
      'section',
      { class: 'card', 'aria-labelledby': 's-d' },
      h('h2', { id: 's-d' }, 'Rating descriptors'),
      h('p', { class: 'muted' }, 'Organisation-defined criteria for each rating (1 Negligible to 5 Severe). They appear in the ratings grid tooltips and in the PDF report. Changes save automatically.'),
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
              const ok = await confirmDialog('Restore defaults?', 'Replace all rating descriptors with the defaults and set T back to 4?', { confirmLabel: 'Restore defaults' });
              if (!ok) return;
              update((s) => ({ ...s, settings: { ...s.settings, threshold: DEFAULT_THRESHOLD, descriptors: JSON.parse(JSON.stringify(DEFAULT_DESCRIPTORS)) } }));
              toast('Default descriptors and threshold restored.');
            }
          },
          'Restore defaults'
        )
      )
    ),
    h(
      'section',
      { class: 'card', 'aria-labelledby': 's-data' },
      h('h2', { id: 's-data' }, 'Data'),
      h('p', { class: 'muted' }, 'All data is stored only in this browser (localStorage). Export a JSON file to back it up or move it to another browser.'),
      h('div', { class: 'button-row' }, dataActions(), h('button', { type: 'button', class: 'btn btn-danger', onclick: resetAll }, 'Reset all data'))
    )
  );
  renderBuckets();
  renderDescriptors();
  return {};
}
