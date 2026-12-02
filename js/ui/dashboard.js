// Dashboard: KPI tiles, tier doughnut, heat map, per-process impact chart
// and dependency summary.

import { getState } from '../store.js';
import { TIERS, HEAT_COLORS } from '../constants.js';
import { rankProcesses, formatHours, contrastText } from '../engine.js';
import { h, clear, emptyState, pageHeader, tierBadge, nextId } from './components.js';
import { doughnutChart, tierCounts, impactChart } from './charts.js';
import { dependencySummaryView } from './dependencies.js';
import { dataActions, addProcess, loadDemo } from '../actions.js';

let selectedProcessId = null;

function kpi(label, value, extraClass = '') {
  return h('div', { class: `kpi ${extraClass}` }, h('p', { class: 'kpi-label' }, label), h('p', { class: 'kpi-value' }, String(value)));
}

export function heatMap(ranked, buckets) {
  return h(
    'div',
    { class: 'table-wrap' },
    h(
      'table',
      { class: 'heatmap' },
      h('caption', { class: 'visually-hidden' }, 'Heat map of peak impact per time bucket for ranked processes. The MTPD cell of each process is outlined.'),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Process'), buckets.map((b) => h('th', { scope: 'col' }, formatHours(b))))),
      h(
        'tbody',
        {},
        ranked.map((e) =>
          h(
            'tr',
            {},
            h('th', { scope: 'row', class: 'hm-name' }, h('span', { class: 'hm-rank' }, `${e.rank}.`), h('a', { href: `#/processes/${encodeURIComponent(e.process.id)}` }, e.process.name)),
            e.metrics.peaks.map((v, b) => {
              const isMtpd = e.metrics.mtpdIndex === b;
              const bg = HEAT_COLORS[v];
              return h(
                'td',
                {
                  class: isMtpd ? 'mtpd-cell' : null,
                  style: { backgroundColor: bg, color: contrastText(bg) },
                  title: `${e.process.name} at ${formatHours(buckets[b])}: peak ${v}${isMtpd ? ' (MTPD)' : ''}`
                },
                v ? String(v) : '–',
                isMtpd ? h('span', { class: 'visually-hidden' }, ' (MTPD)') : null
              );
            })
          )
        )
      )
    )
  );
}

export function renderDashboard(container) {
  const state = getState();
  const handles = [];
  const org = state.organization;
  container.append(pageHeader('Dashboard', ...dataActions()));

  if (org.name) {
    container.append(
      h(
        'p',
        { class: 'muted org-line' },
        h('strong', {}, org.name),
        org.sector ? ` · ${org.sector}` : '',
        org.location ? ` · ${org.location}` : '',
        org.assessmentDate ? ` · Assessment date ${org.assessmentDate}` : '',
        ` · Threshold T = ${state.settings.threshold}`
      )
    );
  }

  if (!state.processes.length) {
    container.append(
      h(
        'section',
        { class: 'card' },
        emptyState({
          title: 'No processes yet',
          text: 'Start a Business Impact Analysis by adding the activities in scope, or load the fictional demo organisation to see a finished BIA in seconds.',
          actions: [
            h('button', { type: 'button', class: 'btn btn-primary', onclick: addProcess }, 'Add process'),
            h('button', { type: 'button', class: 'btn', onclick: loadDemo }, 'Load demo')
          ]
        })
      )
    );
    return {};
  }

  const { ranked, incomplete } = rankProcesses(state.processes, state.settings);
  const counts = tierCounts(ranked);

  container.append(
    h(
      'section',
      { 'aria-label': 'Key figures' },
      h(
        'div',
        { class: 'kpis' },
        kpi('Total processes', state.processes.length),
        kpi('Complete', ranked.length),
        kpi('Incomplete', incomplete.length),
        TIERS.map((t, i) => kpi(t.label, counts[i], `kpi-tier kpi-t${t.id}`))
      )
    )
  );

  if (!ranked.length) {
    const empty = () => emptyState({ title: 'Rate at least one process to see results', text: 'Charts, the heat map and the prioritized table appear once a process has all of its impact ratings.', actions: [h('a', { class: 'btn btn-primary', href: '#/processes' }, 'Go to processes')] });
    container.append(h('section', { class: 'card', 'aria-labelledby': 'd-res' }, h('h2', { id: 'd-res' }, 'Results'), empty()));
  } else {
    const doughnut = doughnutChart(counts);
    handles.push(doughnut);
    container.append(
      h(
        'div',
        { class: 'grid-2' },
        h('section', { class: 'card', 'aria-labelledby': 'd-tier' }, h('h2', { id: 'd-tier' }, 'Processes by tier'), doughnut.el, h('p', { class: 'hint' }, 'Complete processes only.')),
        h(
          'section',
          { class: 'card', 'aria-labelledby': 'd-heat' },
          h('h2', { id: 'd-heat' }, 'Heat map: peak impact over time'),
          h('p', { class: 'hint' }, 'Rows are ranked processes; each cell is the highest rating across categories at that time. The outlined cell is the MTPD.'),
          heatMap(ranked, state.settings.buckets)
        )
      )
    );

    // Per-process impact chart
    if (!ranked.some((e) => e.process.id === selectedProcessId)) selectedProcessId = ranked[0].process.id;
    const selId = nextId('chart-sel');
    const chartHost = h('div', {});
    let chartHandle = null;
    const drawChart = () => {
      if (chartHandle) chartHandle.destroy();
      clear(chartHost);
      const p = ranked.find((e) => e.process.id === selectedProcessId).process;
      chartHandle = impactChart(p, state.settings);
      chartHost.append(chartHandle.el);
    };
    handles.push({ destroy: () => chartHandle && chartHandle.destroy() });
    container.append(
      h(
        'section',
        { class: 'card', 'aria-labelledby': 'd-impact' },
        h('h2', { id: 'd-impact' }, 'Impact over time'),
        h(
          'div',
          { class: 'field chart-select' },
          h('label', { for: selId }, 'Process'),
          h(
            'select',
            {
              id: selId,
              onchange: (e) => {
                selectedProcessId = e.target.value;
                drawChart();
              }
            },
            ranked.map((e) => h('option', { value: e.process.id, selected: e.process.id === selectedProcessId }, `${e.rank}. ${e.process.name}`))
          )
        ),
        chartHost,
        h('p', { class: 'hint' }, 'Dashed line: threshold T. Red vertical line: MTPD bucket.')
      )
    );
    drawChart();

    // Compact prioritized overview
    container.append(
      h(
        'section',
        { class: 'card', 'aria-labelledby': 'd-prio' },
        h('h2', { id: 'd-prio' }, 'Priority order'),
        h(
          'ol',
          { class: 'priority-list' },
          ranked.map((e) => h('li', {}, h('a', { href: `#/processes/${encodeURIComponent(e.process.id)}` }, e.process.name), ' ', tierBadge(e.metrics.tier)))
        ),
        h('p', {}, h('a', { href: '#/processes' }, 'Open the full prioritized table'))
      )
    );
  }

  container.append(
    h(
      'section',
      { class: 'card', 'aria-labelledby': 'd-deps' },
      h('h2', { id: 'd-deps' }, 'Dependency summary'),
      h('p', { class: 'hint' }, 'Resources needed by the processes. Required resource recovery time is the shortest effective RTO among Complete dependents. A resource supporting two or more Tier 1 or Tier 2 processes is a single point of failure candidate.'),
      dependencySummaryView(state)
    )
  );

  return {
    destroy() {
      for (const hd of handles) hd.destroy();
    }
  };
}
