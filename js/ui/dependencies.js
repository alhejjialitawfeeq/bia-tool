// Dependency summary: one table per dependency type.

import { dependencySummary } from '../engine.js';
import { t, fmtHours } from '../i18n/index.js';
import { h, tierBadge, incompleteBadge } from './components.js';

export function dependencySummaryView(state) {
  const summary = dependencySummary(state.processes, state.settings);
  const wrap = h('div', { class: 'dep-summary' });
  for (const type of summary) {
    const headingId = `dep-h-${type.key}`;
    const label = t(`dep.${type.key}`);
    const section = h('section', { class: 'dep-type', 'aria-labelledby': headingId }, h('h3', { id: headingId }, label));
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
