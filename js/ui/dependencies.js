// Dependency summary: one table per dependency type.

import { dependencySummary, formatHours } from '../engine.js';
import { SPOF_LABEL } from '../constants.js';
import { h, tierBadge, incompleteBadge } from './components.js';

export function dependencySummaryView(state) {
  const summary = dependencySummary(state.processes, state.settings);
  const wrap = h('div', { class: 'dep-summary' });
  for (const type of summary) {
    const headingId = `dep-h-${type.key}`;
    const section = h('section', { class: 'dep-type', 'aria-labelledby': headingId }, h('h3', { id: headingId }, type.label));
    if (!type.rows.length) {
      section.append(h('p', { class: 'muted' }, `No ${type.label.toLowerCase()} recorded.`));
    } else {
      section.append(
        h(
          'div',
          { class: 'table-wrap' },
          h(
            'table',
            { class: 'data-table responsive-table dep-table' },
            h('caption', { class: 'visually-hidden' }, `${type.label} dependencies`),
            h(
              'thead',
              {},
              h('tr', {}, ['Dependency', 'Dependent processes', 'Highest tier supported', 'Required resource recovery time', 'Processes'].map((t) => h('th', { scope: 'col' }, t)))
            ),
            h(
              'tbody',
              {},
              type.rows.map((r) =>
                h(
                  'tr',
                  {},
                  h('td', { 'data-label': 'Dependency', class: 'card-title' }, h('div', { class: 'dep-name' }, h('strong', {}, r.name), r.spof ? h('span', { class: 'badge badge-spof' }, SPOF_LABEL) : null)),
                  h('td', { 'data-label': 'Dependent processes', class: 'num' }, String(r.count)),
                  h('td', { 'data-label': 'Highest tier supported' }, r.highestTier ? tierBadge(r.highestTier) : '–'),
                  h('td', { 'data-label': 'Required resource recovery time' }, r.minRto === null ? '–' : formatHours(r.minRto)),
                  h(
                    'td',
                    { 'data-label': 'Processes' },
                    h(
                      'ul',
                      { class: 'dep-list' },
                      r.processes.map((p) => h('li', {}, h('a', { href: `#/processes/${encodeURIComponent(p.id)}` }, p.name), p.complete ? null : [' ', incompleteBadge()]))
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
