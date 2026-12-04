// Dashboard: KPI tiles, tier doughnut, heat map, per-process impact chart
// and dependency summary.

import { getState } from '../store.js';
import { TIERS, HEAT_COLORS } from '../constants.js';
import { rankProcesses, contrastText } from '../engine.js';
import { t, fmtHours } from '../i18n/index.js';
import { h, clear, emptyState, pageHeader, tierBadge, nextId, infoTip, termNote } from './components.js';
import { keyFindings, findingText } from '../findings.js';
import { todayISO } from '../storage.js';
import { translator, getLang } from '../i18n/index.js';
import { startTour } from './tour.js';
import { doughnutChart, tierCounts, impactChart } from './charts.js';
import { dependencySummaryView, watchOutsView } from './dependencies.js';
import { addProcess, loadDemo, sampleActive } from '../actions.js';
import { stepHeader } from './stepper.js';

let selectedProcessId = null;

export const HERO_KEY = 'bia-tool-hero-hidden';

function heroHidden() {
  try {
    return window.localStorage.getItem(HERO_KEY) === '1';
  } catch (e) {
    return false;
  }
}

function markHeroSeen() {
  try {
    window.localStorage.setItem(HERO_KEY, '1');
  } catch (e) {
    /* ignore */
  }
}

/** The introduction collapsed to one line, with a link to Home. */
function introLine() {
  // The step intro above already says what the page is for: only the link stays.
  return h('p', { class: 'intro-line muted' }, h('a', { href: '#/home' }, t('hero.more')));
}

/** Introduction card, shown on the first visit only. */
function heroCard(onHide) {
  return h(
    'section',
    { class: 'card hero', 'aria-labelledby': 'hero-title' },
    h(
      'button',
      {
        type: 'button',
        class: 'hero-close',
        'aria-label': t('hero.hide'),
        title: t('hero.hide'),
        onclick: () => {
          markHeroSeen();
          onHide();
        }
      },
      '×'
    ),
    h('h2', { id: 'hero-title', tabindex: '-1' }, t('hero.title')),
    h('p', { class: 'hero-text' }, t('hero.text')),
    h('div', { class: 'hero-actions' }, h('button', { type: 'button', class: 'btn', onclick: () => startTour() }, t('hero.tour')), h('a', { href: '#/home' }, t('hero.more')))
  );
}

/** Plain-language findings generated from the data (update on every render). */
export function findingsCard(state) {
  const tr = translator(getLang());
  const items = keyFindings(state, todayISO()).map((f) => findingText(f, tr));
  if (!items.length) return null;
  return h(
    'section',
    { class: 'card findings', 'aria-labelledby': 'd-find' },
    h('h2', { id: 'd-find' }, t('find.title')),
    h('ul', { class: 'findings-list' }, items.map((x) => h('li', {}, x)))
  );
}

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
  return [scrollControls(wrap), wrap];
}

/**
 * Phones: hint plus "Earlier / Later periods" buttons. Swiping alone is easy to
 * miss, and right-to-left horizontal scrolling with a sticky column is
 * unreliable in some mobile browsers, so the buttons scroll by one column in
 * the reading direction (RTL: later periods are to the left).
 */
export function scrollControls(region) {
  const rtl = () => getComputedStyle(region).direction === 'rtl';
  const step = () => Math.max(60, Math.round(region.clientWidth * 0.6));
  // towards = +1 for later periods (inline end), -1 for earlier ones
  const by = (towards) => region.scrollBy({ left: towards * (rtl() ? -1 : 1) * step(), behavior: 'smooth' });
  const update = () => {
    const max = region.scrollWidth - region.clientWidth;
    const pos = Math.abs(region.scrollLeft);
    region.classList.toggle('more-end', max - pos > 2);
    region.classList.toggle('more-start', pos > 2);
  };
  region.addEventListener('scroll', update, { passive: true });
  requestAnimationFrame(() => {
    region.scrollLeft = 0; // the start of the table in both directions
    update();
  });
  return h(
    'div',
    { class: 'scroll-hint' },
    h('span', { 'aria-hidden': 'true' }, t('dash.scrollHint')),
    h(
      'span',
      { class: 'scroll-btns' },
      h('button', { type: 'button', class: 'btn btn-small scroll-earlier', onclick: () => by(-1) }, h('span', { class: 'arrow-start', 'aria-hidden': 'true' }), t('dash.earlier')),
      h('button', { type: 'button', class: 'btn btn-small scroll-later', onclick: () => by(1) }, t('dash.later'), h('span', { class: 'arrow-end', 'aria-hidden': 'true' }))
    )
  );
}

export function renderDashboard(container) {
  const state = getState();
  const handles = [];
  const org = state.organization;
  // While the sample banner is shown it carries "Start your own BIA": no second button here.
  // No toolbar: the step footer's "Next: Report" is the main action (downloads live on the Report page).
  container.append(stepHeader(2, t('title.dashboard'), t('step.res.intro')));
  // First visit: a short introduction card; afterwards one line (the full introduction is on Home).
  // On phones the one line is used straight away, so Key findings fit on the first screen.
  const phone = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches;
  // In Try mode (the sample) the Try mode banner already explains: no introduction card.
  if (!heroHidden() && !phone && !sampleActive()) {
    const hero = heroCard(() => {
      hero.replaceWith(introLine());
      document.getElementById('page-title')?.focus();
    });
    container.append(hero);
    markHeroSeen();
  } else {
    container.append(introLine());
  }

  if (org.name) {
    container.append(
      h(
        'p',
        { class: 'muted org-line' },
        h('strong', { dir: 'auto' }, org.name),
        org.sector ? ` · ${t(`sector.${org.sector}`)}` : '',
        org.location ? [' · ', h('bdi', {}, org.location)] : '',
        org.assessmentDate ? [' · ', t('dash.assessmentDateLabel'), ' ', h('span', { dir: 'ltr' }, org.assessmentDate)] : '',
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

  // Key findings first, then the figures, then the charts.
  const findings = findingsCard(state);
  if (findings) {
    findings.append(termNote(['mtpd', 'rto', 'rpo']));
    container.append(findings);
  }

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
        h('section', { class: 'card', 'aria-labelledby': 'd-tier' }, h('h2', { id: 'd-tier' }, t('dash.byTier'), ' ', infoTip('tier')), doughnut.el, h('p', { class: 'hint' }, t('dash.completeOnly'))),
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

  // Wide screens: a short "On this page" list to jump to the long sections.
  if (!phone) {
    const targets = [
      ['d-find', 'dash.jumpFind'],
      ['d-heat', 'dash.jumpHeat'],
      ['d-deps', 'dash.jumpDeps']
    ].filter(([id]) => container.querySelector(`#${id}`));
    if (targets.length > 1) {
      container.querySelector('.step-header')?.after(
        h(
          'nav',
          { class: 'jump-list', 'aria-label': t('dash.jump') },
          h('span', { class: 'jump-label', 'aria-hidden': 'true' }, t('dash.jump'), ':'),
          h(
            'ul',
            {},
            targets.map(([id, key]) =>
              h(
                'li',
                {},
                h('button', {
                  type: 'button',
                  class: 'link-btn',
                  'data-jump': id,
                  onclick: (e) => {
                    e.preventDefault();
                    const el = document.getElementById(id);
                    if (!el) return;
                    el.setAttribute('tabindex', '-1');
                    el.scrollIntoView({ block: 'start' });
                    el.focus({ preventScroll: true });
                  }
                }, t(key))
              )
            )
          )
        )
      );
    }
  }

  return {
    destroy() {
      for (const hd of handles) hd.destroy();
    }
  };
}
