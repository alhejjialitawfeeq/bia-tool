// Dependency summary: one table per dependency type.

import { dependencySummary } from '../engine.js';
import { t, fmtHours } from '../i18n/index.js';
import { h, tierBadge, incompleteBadge } from './components.js';

const isMobile = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(max-width: 767px)').matches;

/** Watch-outs: shared critical dependencies, listed above the detailed tables. */
export function watchOutsView(state) {
  const summary = dependencySummary(state.processes, state.settings);
  const items = summary.flatMap((type) => type.rows.filter((r) => r.spof).map((r) => ({ type, r })));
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
          ` (${t(`dep.${type.key}`)}): `,
          t('watch.item', { n: r.tier12Count, rto: fmtHours(r.minRto) })
        )
      )
    )
  );
  return card;
}

/** One collapsible section per dependency type (collapsed by default on small screens). */
export function dependencySummaryView(state) {
  const summary = dependencySummary(state.processes, state.settings);
  const wrap = h('div', { class: 'dep-summary' });
  const open = !isMobile();
  for (const type of summary) {
    const label = t(`dep.${type.key}`);
    const flagged = type.rows.filter((r) => r.spof).length;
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
              h('tr', {}, ['deps.col.dependency', 'deps.col.count', 'deps.col.tier', 'deps.col.rto', 'deps.col.processes'].map((k) => h('th', { scope: 'col' }, t(k))))
            ),
            h(
              'tbody',
              {},
              type.rows.map((r) =>
                h(
                  'tr',
                  {},
                  h('td', { 'data-label': t('deps.col.dependency'), class: 'card-title' }, h('div', { class: 'dep-name' }, h('strong', { dir: 'auto' }, r.name), r.spof ? h('span', { class: 'badge badge-spof' }, t('spof')) : null)),
                  h('td', { 'data-label': t('deps.col.count'), class: 'num' }, String(r.count)),
                  h('td', { 'data-label': t('deps.col.tier') }, r.highestTier ? tierBadge(r.highestTier) : '–'),
                  h('td', { 'data-label': t('deps.col.rto') }, r.minRto === null ? '–' : fmtHours(r.minRto)),
                  h(
                    'td',
                    { 'data-label': t('deps.col.processes') },
                    h(
                      'ul',
                      { class: 'dep-list' },
                      r.processes.map((p) => h('li', {}, h('a', { href: `#/processes/${encodeURIComponent(p.id)}`, dir: 'auto' }, p.name), p.complete ? null : [' ', incompleteBadge()]))
                    )
                  )
                )
              )
            )
          )
        )
      );
    }
    wrap.append(section);
  }
  return wrap;
}
