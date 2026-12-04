// Dependency summary: one table per dependency type.

import { parseNumberInput } from '../i18n/format.js';
import { dependencySummary, ALTERNATIVES, isValidHours } from '../engine.js';
import { t, fmtHours } from '../i18n/index.js';
import { h, tierBadge, incompleteBadge, icon, emptyState } from './components.js';
import { update } from '../store.js';

/**
 * Badges for a resource: single point of failure (no alternative, supports a
 * Tier 1/2 process) and/or shared critical dependency (>= 2 Tier 1/2
 * processes; possible SPOF when the alternative is unknown). Can be both.
 */
export function flagBadge(r) {
  const out = [];
  if (r.spof) out.push(h('span', { class: 'badge badge-spof-hard' }, t('spof')));
  if (r.shared) {
    if (r.spof) out.push(h('span', { class: 'badge badge-shared' }, t('spof.sharedOnly')));
    else if (r.possibleSpof) out.push(h('span', { class: 'badge badge-spof' }, t('spof.possible')));
    else out.push(h('span', { class: 'badge badge-shared' }, t(r.alternative === 'yes' ? 'spof.shared' : 'spof.sharedOnly')));
  }
  return out.length ? out : null;
}

/** Save one resource attribute, then put focus back on the same control after the re-render. */
function saveResource(typeKey, tagKey, patch, focusId) {
  update((s) => {
    const resources = { ...(s.resources || {}) };
    const group = { ...(resources[typeKey] || {}) };
    const cur = { alternative: 'unknown', capabilityHours: null, ...(group[tagKey] || {}) };
    group[tagKey] = { ...cur, ...patch };
    resources[typeKey] = group;
    return { ...s, resources };
  }, { label: { key: 'undo.l.change' } });
  requestAnimationFrame(() => {
    const el = document.getElementById(focusId);
    if (el) {
      el.closest('details')?.setAttribute('open', '');
      el.focus();
    }
  });
}

const isMobile = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 767px)').matches;

/** Watch-outs: shared critical dependencies and recovery gaps, above the detailed tables. */
export function watchOutsView(state) {
  const summary = dependencySummary(state.processes, state.settings, state.resources);
  const items = summary.flatMap((type) => type.rows.filter((r) => r.shared || r.spof || r.gap).map((r) => ({ type, r })));
  items.sort((a, b) => Number(b.r.spof) - Number(a.r.spof) || Number(b.r.gap) - Number(a.r.gap) || b.r.tier12Count - a.r.tier12Count);
  const card = h('section', { class: 'card watch-outs', 'aria-labelledby': 'd-watch' }, h('h2', { id: 'd-watch' }, t('watch.title')));
  if (!items.length) {
    card.append(h('p', { class: 'muted' }, t('watch.none')));
    return card;
  }
  card.append(
    h(
      'ul',
      { class: 'watch-list' },
      items.map(({ type, r }) =>
        h(
          'li',
          {},
          h('strong', { dir: 'auto' }, r.name),
          ` (${t(`dep.${type.key}`)}) `,
          flagBadge(r),
          ' ',
          r.shared ? t('watch.item', { n: r.tier12Count, rto: fmtHours(r.minRto) }) : r.spof ? t('watch.spofItem', { rto: fmtHours(r.minRto) }) : '',
          r.gap ? [' ', h('span', { class: 'gap-text' }, icon('warning'), t('watch.gap', { cap: fmtHours(r.capabilityHours), need: fmtHours(r.minRto) }))] : ''
        )
      )
    ),
    h('p', { class: 'hint' }, t('watch.hint'))
  );
  return card;
}

/** One collapsible section per dependency type (collapsed by default on small screens). */
/** Table columns; IT systems also show the required data recovery point (strictest RPO). */
export function depColumns(typeKey) {
  const cols = ['deps.col.dependency', 'deps.col.count', 'deps.col.tier', 'deps.col.rto', 'deps.col.alt', 'deps.col.cap', 'deps.col.gap', 'deps.col.processes'];
  if (typeKey === 'itSystems') cols.splice(4, 0, 'deps.col.rpo');
  return cols;
}

export function dependencySummaryView(state) {
  const summary = dependencySummary(state.processes, state.settings, state.resources);
  if (summary.every((type) => !type.rows.length)) {
    return emptyState({
      title: t('deps.emptyTitle'),
      text: t('deps.emptyText'),
      actions: state.processes.length ? [h('a', { class: 'btn', href: '#/processes' }, t('dash.goProcesses'))] : []
    });
  }
  const wrap = h('div', { class: 'dep-summary' });
  const open = !isMobile();
  for (const type of summary) {
    const label = t(`dep.${type.key}`);
    const flagged = type.rows.filter((r) => r.shared || r.spof || r.gap).length;
    const section = h(
      'details',
      { class: 'dep-type', open },
      h(
        'summary',
        { class: 'dep-summary-head' },
        h('span', { class: 'dep-type-name' }, label),
        h('span', { class: 'dep-type-count' }, t('deps.count', { n: type.rows.length })),
        flagged ? h('span', { class: 'badge badge-spof' }, t('deps.flagged', { n: flagged })) : null
      )
    );
    if (!type.rows.length) {
      section.append(h('p', { class: 'muted' }, t('deps.none', { type: label })));
    } else {
      section.append(
        h(
          'div',
          { class: 'table-wrap' },
          h(
            'table',
            { class: 'data-table responsive-table dep-table' },
            h('caption', { class: 'visually-hidden' }, t('deps.caption', { type: label })),
            h(
              'thead',
              {},
              h('tr', {}, depColumns(type.key).map((k) => h('th', { scope: 'col' }, t(k))))
            ),
            h(
              'tbody',
              {},
              type.rows.map((r, ri) => {
                const altId = `dep-alt-${type.key}-${ri}`;
                const capId = `dep-cap-${type.key}-${ri}`;
                const capMsg = `${capId}-msg`;
                const alt = h(
                  'select',
                  {
                    id: altId,
                    class: 'dep-alt',
                    'aria-label': t('deps.altLabel', { name: r.name }),
                    onchange: (e) => saveResource(type.key, r.key, { alternative: e.target.value }, altId)
                  },
                  ALTERNATIVES.map((a) => h('option', { value: a, selected: r.alternative === a }, t(`alt.${a}`)))
                );
                const cap = h('input', {
                  id: capId,
                  type: 'text',
                  inputmode: 'decimal',
                  dir: 'ltr',
                  class: 'dep-cap',
                  value: r.capabilityHours === null ? '' : String(r.capabilityHours),
                  placeholder: t('deps.capPlaceholder'),
                  'aria-label': t('deps.capLabel', { name: r.name }),
                  'aria-describedby': capMsg
                });
                const msg = h('span', { class: 'field-msgs', id: capMsg, 'aria-live': 'polite' });
                // Commit on change (leaving the field), not on every keystroke.
                cap.addEventListener('change', () => {
                  const v = cap.value.trim();
                  const n = parseNumberInput(v);
                  if (n !== null && !isValidHours(n)) {
                    msg.textContent = t('deps.capInvalid');
                    cap.setAttribute('aria-invalid', 'true');
                    return;
                  }
                  saveResource(type.key, r.key, { capabilityHours: n }, capId);
                });
                return h(
                  'tr',
                  { class: r.gap ? 'row-gap' : null },
                  h('td', { 'data-label': t('deps.col.dependency'), class: 'card-title' }, h('div', { class: 'dep-name' }, h('strong', { dir: 'auto' }, r.name), flagBadge(r))),
                  h('td', { 'data-label': t('deps.col.count'), class: 'num' }, String(r.count)),
                  h('td', { 'data-label': t('deps.col.tier') }, r.highestTier ? tierBadge(r.highestTier) : '–'),
                  h('td', { 'data-label': t('deps.col.rto') }, r.minRto === null ? '–' : fmtHours(r.minRto)),
                  // IT systems: the strictest RPO of the processes that use it (C2)
                  type.key === 'itSystems' ? h('td', { 'data-label': t('deps.col.rpo') }, r.minRpo === null ? '–' : fmtHours(r.minRpo)) : null,
                  h('td', { 'data-label': t('deps.col.alt').replace('/', '/\u200b') }, alt),
                  h('td', { 'data-label': t('deps.col.cap') }, cap, msg),
                  h(
                    'td',
                    { 'data-label': t('deps.col.gap') },
                    r.gap ? h('span', { class: 'gap-text' }, icon('warning'), t('deps.gapYes', { h: fmtHours(r.gapHours) })) : r.capabilityHours === null || r.minRto === null ? '–' : t('deps.gapNo')
                  ),
                  h(
                    'td',
                    { 'data-label': t('deps.col.processes') },
                    h(
                      'ul',
                      { class: 'dep-list' },
                      r.processes.map((p) => h('li', {}, h('a', { href: `#/processes/${encodeURIComponent(p.id)}`, dir: 'auto' }, p.name), p.complete ? null : [' ', incompleteBadge()]))
                    )
                  )
                );
              })
            )
          )
        )
      );
    }
    wrap.append(section);
  }
  return wrap;
}
