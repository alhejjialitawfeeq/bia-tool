// Chart.js wrappers: per-process impact-over-time line chart (with T line and
// MTPD marker drawn by a small inline plugin) and the tier doughnut.
// Uses the global window.Chart from /lib, loaded only when a page draws a chart (D4).

import { CATEGORIES, CATEGORY_STYLES, TIERS } from '../constants.js';
import { computeMetrics } from '../engine.js';
import { translator, getLang } from '../i18n/index.js';
import { h } from './components.js';
import { loadScript, libUrl } from '../lib-loader.js';

function ChartLib() {
  if (!window.Chart) throw new Error('Chart.js failed to load.');
  return window.Chart;
}

/** Downloads Chart.js the first time a chart is drawn; resolves with window.Chart. */
export async function loadChartJs() {
  if (!window.Chart) {
    await loadScript(libUrl('chart.umd.min.js'));
    ChartLib().defaults.font.family = getLang() === 'ar' ? AR_FONT : FONT;
  }
  return ChartLib();
}

/** Draws a chart once Chart.js is loaded and the canvas is on the page; shows a short note if loading fails. */
function drawWhenReady(canvas, makeConfig, onChart) {
  let cancelled = false;
  requestAnimationFrame(() => {
    loadChartJs().then(
      (Chart) => {
        if (cancelled || !canvas.isConnected) return;
        onChart(new Chart(canvas, makeConfig()));
      },
      () => {
        if (cancelled || !canvas.isConnected) return;
        canvas.replaceWith(h('p', { class: 'empty-inline' }, cur()('chart.loadFailed')));
      }
    );
  });
  return () => {
    cancelled = true;
  };
}

export function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const AR_FONT = `"IBM Plex Sans Arabic", ${FONT}`;
const cur = () => translator(getLang());

/** Inline plugin: dashed horizontal line at T and vertical marker at the MTPD bucket. */
const markersPlugin = {
  id: 'biaMarkers',
  afterDatasetsDraw(chart, _args, opts) {
    const { ctx, chartArea, scales } = chart;
    const x = scales.x;
    const y = scales.y;
    if (!x || !y) return;
    ctx.save();
    const rtl = Boolean(opts && opts.rtl);
    ctx.font = `600 11px ${rtl ? AR_FONT : FONT}`;
    ctx.direction = rtl ? 'rtl' : 'ltr';
    if (opts && opts.threshold) {
      const yy = y.getPixelForValue(opts.threshold);
      ctx.strokeStyle = '#1F2937';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(chartArea.left, yy);
      ctx.lineTo(chartArea.right, yy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#1F2937';
      ctx.textAlign = rtl ? 'left' : 'right';
      ctx.textBaseline = 'bottom';
      // In RTL the time axis is mirrored, so the label sits at the left (latest) end.
      ctx.fillText(opts.thresholdLabel || `T = ${opts.threshold}`, rtl ? chartArea.left + 4 : chartArea.right - 4, yy - 3);
    }
    if (opts && opts.mtpdIndex !== null && opts.mtpdIndex !== undefined) {
      const xx = x.getPixelForValue(opts.mtpdIndex);
      ctx.strokeStyle = '#B3261E';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(xx, chartArea.top);
      ctx.lineTo(xx, chartArea.bottom);
      ctx.stroke();
      ctx.fillStyle = '#B3261E';
      // Put the label on the side with room (towards the chart centre).
      const toRight = rtl ? xx < chartArea.left + 70 : xx < chartArea.right - 70;
      ctx.textAlign = toRight ? 'left' : 'right';
      ctx.textBaseline = 'top';
      ctx.fillText(opts.mtpdText || 'MTPD', xx + (toRight ? 4 : -4), chartArea.top + 2);
    }
    ctx.restore();
  }
};

const LINE_OFFSETS = [-0.12, -0.07, -0.025, 0.025, 0.07, 0.12];

/**
 * Legend click isolates a category (shows only that line); clicking the same
 * category again shows all lines.
 */
function isolateCategory(_e, item, legend) {
  const chart = legend.chart;
  const idx = item.datasetIndex;
  const visible = chart.data.datasets.map((_, i) => chart.isDatasetVisible(i));
  const onlyThis = visible.every((v, i) => (i === idx ? v : !v));
  chart.data.datasets.forEach((_, i) => chart.setDatasetVisibility(i, onlyThis || i === idx));
  chart.update();
}

export function impactChartConfig(process, settings, { animate = true, responsive = true, legend = true, tr = cur() } = {}) {
  const m = computeMetrics(process, settings);
  const labels = settings.buckets.map((b) => tr.hours(b));
  const rtl = tr.rtl;
  const font = { family: rtl ? AR_FONT : FONT };
  return {
    type: 'line',
    data: {
      labels,
      datasets: CATEGORIES.map((c, i) => ({
        label: tr(`cat.${c.key}`),
        // A small vertical offset per category keeps overlapping lines visible;
        // tooltips and the data table show the exact rating.
        data: process.ratings[c.key].map((v) => (v > 0 ? v + LINE_OFFSETS[i] : null)),
        ratings: process.ratings[c.key],
        borderColor: CATEGORY_STYLES[c.key].color,
        backgroundColor: CATEGORY_STYLES[c.key].color,
        pointStyle: CATEGORY_STYLES[c.key].point,
        pointRadius: 5,
        pointHoverRadius: 7,
        borderWidth: 2,
        tension: 0,
        clip: false,
        spanGaps: true
      }))
    },
    options: {
      animation: animate && !prefersReducedMotion() ? { duration: 400 } : false,
      responsive,
      maintainAspectRatio: false,
      locale: rtl ? 'ar' : 'en',
      layout: { padding: { top: 18, right: 12, left: 4, bottom: 4 } },
      interaction: { mode: 'index', intersect: false },
      scales: {
        // RTL: time runs right-to-left and the value axis sits on the right.
        x: { reverse: rtl, title: { display: true, text: tr('chart.x'), font }, ticks: { font }, grid: { color: '#EEF0F3' } },
        y: {
          min: 0.8,
          max: 5.2,
          position: rtl ? 'right' : 'left',
          afterBuildTicks: (axis) => {
            axis.ticks = [1, 2, 3, 4, 5].map((value) => ({ value }));
          },
          ticks: { font },
          title: { display: true, text: tr('chart.y'), font },
          grid: { color: '#EEF0F3' }
        }
      },
      plugins: {
        legend: { display: legend, position: 'bottom', rtl, textDirection: rtl ? 'rtl' : 'ltr', labels: { usePointStyle: true, boxWidth: 10, font }, onClick: isolateCategory },
        tooltip: {
          enabled: responsive,
          rtl,
          textDirection: rtl ? 'rtl' : 'ltr',
          titleFont: font,
          bodyFont: font,
          callbacks: { label: (ctx) => `${ctx.dataset.label}: ${ctx.dataset.ratings[ctx.dataIndex]}` }
        },
        biaMarkers: {
          rtl,
          threshold: settings.threshold,
          thresholdLabel: tr('chart.threshold', { t: settings.threshold }),
          mtpdIndex: m.complete && !m.beyondHorizon ? m.mtpdIndex : null,
          mtpdText: m.complete && !m.beyondHorizon ? tr('chart.mtpd', { mtpd: tr.hours(m.mtpdHours) }) : ''
        }
      }
    },
    plugins: [markersPlugin]
  };
}

/** Text summary used as the chart's accessible name. */
export function impactChartSummary(process, settings, tr = cur()) {
  const m = computeMetrics(process, settings);
  const mtpd = m.beyondHorizon ? tr('chart.beyond', { lastHours: settings.buckets[settings.buckets.length - 1] }) : tr.hours(m.mtpdHours);
  return tr('chart.summary', { name: process.name, t: settings.threshold, mtpd });
}

function ratingsTable(process, settings) {
  const tr = cur();
  return h(
    'div',
    { class: 'visually-hidden' },
    h(
    'table',
    {},
    h('caption', {}, tr('chart.ratingsCaption', { name: process.name })),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, tr('col.category')), settings.buckets.map((b) => h('th', { scope: 'col' }, tr.hours(b))))),
    h('tbody', {}, CATEGORIES.map((c) => h('tr', {}, h('th', { scope: 'row' }, tr(`cat.${c.key}`)), process.ratings[c.key].map((v) => h('td', {}, v ? String(v) : '–')))))
    )
  );
}

/** Renders the chart into a new figure. Returns { el, destroy }. */
export function impactChart(process, settings) {
  const canvas = h('canvas', { role: 'img', 'aria-label': impactChartSummary(process, settings) });
  const el = h('figure', { class: 'chart-figure' }, h('div', { class: 'chart-box chart-line' }, canvas), ratingsTable(process, settings));
  let chart = null;
  // Create after insertion so the responsive size is known.
  const cancel = drawWhenReady(canvas, () => impactChartConfig(process, settings), (c) => (chart = c));
  return {
    el,
    destroy() {
      cancel();
      if (chart) chart.destroy();
    }
  };
}

export function tierCounts(ranked) {
  const counts = TIERS.map(() => 0);
  for (const e of ranked) counts[e.metrics.tier - 1] += 1;
  return counts;
}

export function doughnutConfig(counts, { animate = true, responsive = true, tr = cur() } = {}) {
  const font = { family: tr.rtl ? AR_FONT : FONT };
  return {
    type: 'doughnut',
    data: {
      labels: TIERS.map((tier) => tr(`tier.${tier.id}`)),
      datasets: [{ data: counts, backgroundColor: TIERS.map((t) => t.bg), borderColor: '#FFFFFF', borderWidth: 2 }]
    },
    options: {
      animation: animate && !prefersReducedMotion() ? { duration: 400 } : false,
      responsive,
      maintainAspectRatio: false,
      cutout: '58%',
      plugins: {
        legend: { position: 'bottom', rtl: tr.rtl, textDirection: tr.rtl ? 'rtl' : 'ltr', labels: { boxWidth: 12, font } },
        tooltip: { enabled: responsive, rtl: tr.rtl, titleFont: font, bodyFont: font }
      }
    }
  };
}

export function doughnutChart(counts) {
  const tr = cur();
  const total = counts.reduce((a, b) => a + b, 0);
  const label = tr('chart.doughnut', { list: TIERS.map((tier, i) => `${tr(`tier.${tier.id}`)} ${counts[i]}`).join(tr.rtl ? '، ' : ', '), total });
  const canvas = h('canvas', { role: 'img', 'aria-label': label });
  const el = h(
    'figure',
    { class: 'chart-figure' },
    h('div', { class: 'chart-box chart-doughnut' }, canvas),
    h(
      'div',
      { class: 'visually-hidden' },
      h(
      'table',
      {},
      h('caption', {}, tr('chart.tierCaption')),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, tr('col.tier')), h('th', { scope: 'col' }, tr('deps.col.processes')))),
      h('tbody', {}, TIERS.map((tier, i) => h('tr', {}, h('th', { scope: 'row' }, tr(`tier.${tier.id}`)), h('td', {}, String(counts[i])))))
      )
    )
  );
  let chart = null;
  const cancel = drawWhenReady(canvas, () => doughnutConfig(counts), (c) => (chart = c));
  return {
    el,
    destroy() {
      cancel();
      if (chart) chart.destroy();
    }
  };
}

/**
 * Offscreen render to a compressed JPEG data URL (for the PDF). JPEG keeps each
 * chart around 100 KB; jsPDF stores PNGs as raw pixels, which made reports ~35 MB.
 */
export function renderOffscreen(config, width, height, { scale = 1.5, quality = 0.85 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const holder = document.createElement('div');
  holder.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;`;
  holder.append(canvas);
  document.body.append(holder);
  config.options = { ...config.options, animation: false, responsive: false, devicePixelRatio: scale };
  const chart = new (ChartLib())(canvas, config);
  // White background (JPEG has no transparency).
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, 0, 0);
  const url = out.toDataURL('image/jpeg', quality);
  chart.destroy();
  holder.remove();
  return url;
}
