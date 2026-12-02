// Dashboard: KPI tiles, tier doughnut, heat map, per-process impact chart
// and dependency summary.

import { getState } from '../store.js';
import { TIERS, HEAT_COLORS } from '../constants.js';
import { rankProcesses, contrastText } from '../engine.js';
import { t, fmtHours } from '../i18n/index.js';
import { h, clear, emptyState, pageHeader, tierBadge, nextId } from './components.js';
import { doughnutChart, tierCounts, impactChart } from './charts.js';
import { dependencySummaryView, watchOutsView } from './dependencies.js';
import { dataActions, addProcess, loadDemo, pdfNote } from '../actions.js';

let selectedProcessId = null;

function kpi(label, value, extraClass = '') {
  return h('div', { class: `kpi ${extraClass}` }, h('p', { class: 'kpi-label' }, label), h('p', { class: 'kpi-value' }, String(value)));
}

export function heatMap(ranked, buckets) {
  const wrap = h(
    'div',
    { class: 'table-wrap scroll-region heat-scroll', role: 'region', tabindex: '0', 'aria-label': t('dash.heatRegion') },
    h(
      'table',
      { class: 'heatmap' },
      h('caption', { class: 'visually-hidden' }, t('dash.heatCaption')),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col', class: 'sticky-col' }, t('col.process')), buckets.map((b) => h('th', { scope: 'col' }, fmtHours(b))))),
      h(
        'tbody',
        {},
        ranked.map((e) =>
          h(
            'tr',
            {},
            h('th', { scope: 'row', class: 'hm-name sticky-col' }, h('span', { class: 'hm-rank' }, `${e.rank}.`), h('a', { href: `#/processes/${encodeURIComponent(e.process.id)}`, dir: 'auto' }, e.process.name)),
            e.metrics.peaks.map((v, b) => {
              const isMtpd = e.metrics.mtpdIndex === b;
              const bg = HEAT_COLORS[v];
              return h(
                'td',
                {
                  class: isMtpd ? 'mtpd-cell' : null,
                  style: { backgroundColor: bg, color: contrastText(bg) },
                  title: `${t('dash.heatCell', { name: e.process.name, bucketHours: buckets[b], v })}${isMtpd ? ` ${t('dash.mtpdMark')}` : ''}`
                },
                v ? String(v) : '–',
                isMtpd ? h('span', { class: 'visually-hidden' }, ` ${t('dash.mtpdMark')}`) : null
              );
            })
          )
        )
      )
    )
  );
  return [h('p', { class: 'scroll-hint', 'aria-hidden': 'true' }, t('dash.scrollHint')), wrap];
}

export function renderDashboard(container) {
  const state = getState();
  const handles = [];
  const org = state.organization;
  container.append(pageHeader(t('title.dashboard'), ...dataActions()));
  const note = pdfNote();
  if (note) container.append(note);

  if (org.name) {
    container.append(
      h(
        'p',
        { class: 'muted org-line' },
        h('strong', { dir: 'auto' }, org.name),
        org.sector ? ` · ${t(`sector.${org.sector}`)}` : '',
        org.location ? [' · ', h('bdi', {}, org.location)] : '',
        org.assessmentDate ? ` · ${t('dash.assessmentDate', { date: org.assessmentDate })}` : '',
        ` · ${t('dash.threshold', { t: state.settings.threshold })}`
      )
    );
  }

  if (!state.processes.length) {
    container.append(
      h(
        'section',
        { class: 'card' },
        emptyState({
          title: t('proc.emptyTitle'),
          text: t('dash.emptyText'),
          actions: [
            h('button', { type: 'button', class: 'btn btn-primary', onclick: addProcess }, t('act.addProcess')),
            h('button', { type: 'button', class: 'btn', onclick: loadDemo }, t('act.loadDemo'))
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
      { 'aria-label': t('dash.kpis') },
      h(
        'div',
        { class: 'kpis' },
        kpi(t('kpi.total'), state.processes.length),
        kpi(t('kpi.complete'), ranked.length),
        kpi(t('kpi.incomplete'), incomplete.length),
        TIERS.map((tier, i) => kpi(t(`tier.${tier.id}`), counts[i], `kpi-tier kpi-t${tier.id}`))
      )
    )
  );

  if (!ranked.length) {
    const empty = () => emptyState({ title: t('proc.rateToSee'), text: t('dash.resultsEmptyText'), actions: [h('a', { class: 'btn btn-primary', href: '#/processes' }, t('dash.goProcesses'))] });
    container.append(h('section', { class: 'card', 'aria-labelledby': 'd-res' }, h('h2', { id: 'd-res' }, t('dash.results')), empty()));
  } else {
    const doughnut = doughnutChart(counts);
    handles.push(doughnut);
    container.append(
      h(
        'div',
        { class: 'grid-2' },
        h('section', { class: 'card', 'aria-labelledby': 'd-tier' }, h('h2', { id: 'd-tier' }, t('dash.byTier')), doughnut.el, h('p', { class: 'hint' }, t('dash.completeOnly'))),
        h(
          'section',
          { class: 'card', 'aria-labelledby': 'd-heat' },
          h('h2', { id: 'd-heat' }, t('dash.heat')),
          h('p', { class: 'hint' }, t('dash.heatHint')),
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
        h('h2', { id: 'd-impact' }, t('dash.impact')),
        h(
          'div',
          { class: 'field chart-select' },
          h('label', { for: selId }, t('col.process')),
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
        h('p', { class: 'hint' }, t('dash.chartHint'))
      )
    );
    drawChart();

    // Compact prioritized overview
    container.append(
      h(
        'section',
        { class: 'card', 'aria-labelledby': 'd-prio' },
        h('h2', { id: 'd-prio' }, t('dash.priority')),
        h(
          'ol',
          { class: 'priority-list' },
          ranked.map((e) => h('li', {}, h('a', { href: `#/processes/${encodeURIComponent(e.process.id)}`, dir: 'auto' }, e.process.name), ' ', tierBadge(e.metrics.tier)))
        ),
        h('p', {}, h('a', { href: '#/processes' }, t('dash.fullTable')))
      )
    );
  }

  container.append(watchOutsView(state));
  container.append(
    h(
      'section',
      { class: 'card', 'aria-labelledby': 'd-deps' },
      h('h2', { id: 'd-deps' }, t('dash.deps')),
      h('p', { class: 'hint' }, t('dash.depsHint')),
      dependencySummaryView(state)
    )
  );

  return {
    destroy() {
      for (const hd of handles) hd.destroy();
    }
  };
}
