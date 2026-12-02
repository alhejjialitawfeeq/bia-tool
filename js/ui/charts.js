// Chart.js wrappers: per-process impact-over-time line chart (with T line and
// MTPD marker drawn by a small inline plugin) and the tier doughnut.
// Uses the global window.Chart loaded from /lib.

import { CATEGORIES, CATEGORY_STYLES, TIERS } from '../constants.js';
import { formatHours, computeMetrics } from '../engine.js';
import { h } from './components.js';

function ChartLib() {
  if (!window.Chart) throw new Error('Chart.js failed to load.');
  return window.Chart;
}

export function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** Inline plugin: dashed horizontal line at T and vertical marker at the MTPD bucket. */
const markersPlugin = {
  id: 'biaMarkers',
  afterDatasetsDraw(chart, _args, opts) {
    const { ctx, chartArea, scales } = chart;
    const x = scales.x;
    const y = scales.y;
    if (!x || !y) return;
    ctx.save();
    ctx.font = `600 11px ${FONT}`;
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
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`Threshold T = ${opts.threshold}`, chartArea.right - 4, yy - 3);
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
      ctx.textAlign = xx > chartArea.right - 60 ? 'right' : 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`MTPD ${opts.mtpdLabel || ''}`.trim(), xx + (ctx.textAlign === 'left' ? 4 : -4), chartArea.top + 2);
    }
    ctx.restore();
  }
};

export function impactChartConfig(process, settings, { animate = true, responsive = true, legend = true } = {}) {
  const m = computeMetrics(process, settings);
  const labels = settings.buckets.map(formatHours);
  return {
    type: 'line',
    data: {
      labels,
      datasets: CATEGORIES.map((c) => ({
        label: c.label,
        data: process.ratings[c.key].map((v) => (v > 0 ? v : null)),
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
      layout: { padding: { top: 18, right: 12, left: 4, bottom: 4 } },
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { title: { display: true, text: 'Time since disruption' }, grid: { color: '#EEF0F3' } },
        y: {
          min: 1,
          max: 5,
          ticks: { stepSize: 1, precision: 0 },
          title: { display: true, text: 'Impact rating (1–5)' },
          grid: { color: '#EEF0F3' }
        }
      },
      plugins: {
        legend: { display: legend, position: 'bottom', labels: { usePointStyle: true, boxWidth: 10, font: { family: FONT } } },
        tooltip: { enabled: responsive },
        biaMarkers: {
          threshold: settings.threshold,
          mtpdIndex: m.complete && !m.beyondHorizon ? m.mtpdIndex : null,
          mtpdLabel: m.complete && !m.beyondHorizon ? formatHours(m.mtpdHours) : ''
        }
      }
    },
    plugins: [markersPlugin]
  };
}

/** Text summary used as the chart's accessible name. */
export function impactChartSummary(process, settings) {
  const m = computeMetrics(process, settings);
  const mtpd = m.beyondHorizon ? `beyond ${formatHours(settings.buckets[settings.buckets.length - 1])}` : formatHours(m.mtpdHours);
  return `Impact over time for ${process.name}. Threshold T = ${settings.threshold}. MTPD ${mtpd}. Data table follows.`;
}

function ratingsTable(process, settings) {
  return h(
    'div',
    { class: 'visually-hidden' },
    h(
    'table',
    {},
    h('caption', {}, `Impact ratings for ${process.name}`),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Category'), settings.buckets.map((b) => h('th', { scope: 'col' }, formatHours(b))))),
    h('tbody', {}, CATEGORIES.map((c) => h('tr', {}, h('th', { scope: 'row' }, c.label), process.ratings[c.key].map((v) => h('td', {}, v ? String(v) : '–')))))
    )
  );
}

/** Renders the chart into a new figure. Returns { el, destroy }. */
export function impactChart(process, settings) {
  const canvas = h('canvas', { role: 'img', 'aria-label': impactChartSummary(process, settings) });
  const el = h('figure', { class: 'chart-figure' }, h('div', { class: 'chart-box chart-line' }, canvas), ratingsTable(process, settings));
  let chart = null;
  // Create after insertion so the responsive size is known.
  requestAnimationFrame(() => {
    if (!canvas.isConnected) return;
    chart = new (ChartLib())(canvas, impactChartConfig(process, settings));
  });
  return {
    el,
    destroy() {
      if (chart) chart.destroy();
    }
  };
}

export function tierCounts(ranked) {
  const counts = TIERS.map(() => 0);
  for (const e of ranked) counts[e.metrics.tier - 1] += 1;
  return counts;
}

export function doughnutConfig(counts, { animate = true, responsive = true } = {}) {
  return {
    type: 'doughnut',
    data: {
      labels: TIERS.map((t) => t.label),
      datasets: [{ data: counts, backgroundColor: TIERS.map((t) => t.bg), borderColor: '#FFFFFF', borderWidth: 2 }]
    },
    options: {
      animation: animate && !prefersReducedMotion() ? { duration: 400 } : false,
      responsive,
      maintainAspectRatio: false,
      cutout: '58%',
      plugins: {
        legend: { position: 'bottom', labels: { boxWidth: 12, font: { family: FONT } } },
        tooltip: { enabled: responsive }
      }
    }
  };
}

export function doughnutChart(counts) {
  const total = counts.reduce((a, b) => a + b, 0);
  const label = `Complete processes by tier: ${TIERS.map((t, i) => `${t.label} ${counts[i]}`).join(', ')}. Total ${total}.`;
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
      h('caption', {}, 'Processes by tier'),
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Tier'), h('th', { scope: 'col' }, 'Processes'))),
      h('tbody', {}, TIERS.map((t, i) => h('tr', {}, h('th', { scope: 'row' }, t.label), h('td', {}, String(counts[i])))))
      )
    )
  );
  let chart = null;
  requestAnimationFrame(() => {
    if (!canvas.isConnected) return;
    chart = new (ChartLib())(canvas, doughnutConfig(counts));
  });
  return { el, destroy: () => chart && chart.destroy() };
}

/** Offscreen render to a PNG data URL (for the PDF). */
export function renderOffscreen(config, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  const holder = document.createElement('div');
  holder.style.cssText = `position:fixed;left:-10000px;top:0;width:${width}px;height:${height}px;`;
  holder.append(canvas);
  document.body.append(holder);
  config.options = { ...config.options, animation: false, responsive: false, devicePixelRatio: 2 };
  const chart = new (ChartLib())(canvas, config);
  // White background so the PNG is not transparent.
  const out = document.createElement('canvas');
  out.width = canvas.width;
  out.height = canvas.height;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(canvas, 0, 0);
  const url = out.toDataURL('image/png');
  chart.destroy();
  holder.remove();
  return url;
}
