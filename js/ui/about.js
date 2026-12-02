// Methodology / About page.

import { getState } from '../store.js';
import { DISCLAIMER, CITATIONS, PORTFOLIO_URL, AUTHOR, AUTHOR_ROLE, CATEGORIES } from '../constants.js';
import { formatHours } from '../engine.js';
import { h, pageHeader } from './components.js';

const f = (t) => h('code', { class: 'formula' }, t);

export function renderAbout(container) {
  const s = getState().settings;
  const labels = s.buckets.map(formatHours).join(', ');
  container.append(
    pageHeader('Methodology & About'),
    h(
      'section',
      { class: 'card prose', 'aria-labelledby': 'a-what' },
      h('h2', { id: 'a-what' }, 'What is a Business Impact Analysis?'),
      h('p', {}, 'A Business Impact Analysis (BIA) looks at each activity an organisation performs and asks: if this activity stopped, how bad would the consequences become, and how quickly? The answers tell you which activities to recover first, how fast, and which resources they need.'),
      h(
        'ul',
        {},
        h('li', {}, h('strong', {}, 'MTPD (Maximum Tolerable Period of Disruption): '), 'the time after which the impact of not resuming an activity becomes unacceptable.'),
        h('li', {}, h('strong', {}, 'RTO (Recovery Time Objective): '), 'the target time to resume the activity. It must be shorter than the MTPD, with enough margin to recover.'),
        h('li', {}, h('strong', {}, 'RPO (Recovery Point Objective): '), 'the maximum amount of data, measured in time, that can be lost (e.g. RPO 1h means at most the last hour of data).'),
        h('li', {}, h('strong', {}, 'MBCO (Minimum Business Continuity Objective): '), 'the minimum level of service that is acceptable while the activity is disrupted.')
      )
    ),
    h(
      'section',
      { class: 'card prose', 'aria-labelledby': 'a-method' },
      h('h2', { id: 'a-method' }, 'How this tool calculates results'),
      h('p', {}, `Each process is rated in ${CATEGORIES.length} impact categories (${CATEGORIES.map((c) => c.label).join(', ')}) at each time bucket (currently ${labels}), on a scale from 1 Negligible to 5 Severe. Non-applicable categories are rated 1. A process is Complete only when every cell is rated; incomplete processes are not ranked or charted.`),
      h(
        'ol',
        {},
        h('li', {}, h('strong', {}, 'Peak: '), f('peak[b] = max over categories of ratings[c][b]'), '.'),
        h('li', {}, h('strong', {}, 'MTPD: '), f('MTPD = bucket[b*]'), ', where b* is the first bucket with ', f('peak[b] ≥ T'), ` (threshold T, currently ${s.threshold}; it can be 3, 4 or 5). If no bucket reaches T, the MTPD is shown as "> ${formatHours(s.buckets[s.buckets.length - 1])}" and flagged "Beyond assessment horizon".`),
        h(
          'li',
          {},
          h('strong', {}, 'Suggested RTO: '),
          'the bucket before the MTPD (',
          f('bucket[b* − 1]'),
          '); if the MTPD is the first bucket, 50% of the first bucket; if beyond the horizon, the last bucket. An RTO override (hours, decimals allowed) replaces the suggestion and must be below the MTPD. The effective RTO is the override if set, otherwise the suggestion (tagged O or S).'
        ),
        h('li', {}, h('strong', {}, 'RPO checks: '), 'a warning appears when the RPO is missing, when it exceeds the effective RTO, or when a Tier 1 process has an RPO above 4h.'),
        h(
          'li',
          {},
          h('strong', {}, 'Tier (from MTPD): '),
          'T1 Critical ≤ 4h; T2 High ≤ 24h; T3 Medium ≤ 1 week (168h); T4 Low > 1 week, including beyond the horizon.'
        ),
        h(
          'li',
          {},
          h('strong', {}, 'Ranking (Complete processes only): '),
          'MTPD, shortest first; then peak rating at the MTPD bucket, highest first; then number of categories ≥ T at the MTPD bucket, highest first; then cumulative score (sum of all ratings), highest first; then name, alphabetically. Ranks are sequential from 1. For a process beyond the horizon, the second and third criteria use the last bucket.'
        ),
        h(
          'li',
          {},
          h('strong', {}, 'Dependencies: '),
          'tags that match (ignoring case and surrounding spaces) are one resource. For each resource the tool shows the number of dependent processes, the highest tier it supports, and the required resource recovery time (the shortest effective RTO among its Complete dependents). A resource supporting two or more Tier 1 or Tier 2 processes is flagged as a single point of failure candidate.'
        )
      )
    ),
    h(
      'section',
      { class: 'card prose', 'aria-labelledby': 'a-ref' },
      h('h2', { id: 'a-ref' }, 'References'),
      h('p', {}, 'The method is informed by the following documents (cited by title only; no standard text is reproduced):'),
      h('ul', {}, CITATIONS.map((c) => h('li', {}, c)))
    ),
    h(
      'section',
      { class: 'card prose', 'aria-labelledby': 'a-author' },
      h('h2', { id: 'a-author' }, 'About'),
      h('p', {}, 'Built by ', h('a', { href: PORTFOLIO_URL, rel: 'noopener' }, AUTHOR), `, ${AUTHOR_ROLE}.`),
      h('p', {}, 'BIA Tool is a static, browser-only application. Data is stored only in your browser (localStorage) and is never sent to a server. There are no analytics, cookies or external requests. Libraries: Chart.js, jsPDF and jsPDF-AutoTable (MIT), bundled with the site. Source code is released under the MIT licence.')
    ),
    h('section', { class: 'card prose', 'aria-labelledby': 'a-disc' }, h('h2', { id: 'a-disc' }, 'Disclaimer'), h('p', {}, DISCLAIMER))
  );
  return {};
}
