// Slim "Next step →" bar at the bottom of Organization, Processes and Results.

import { t, getLang } from '../i18n/index.js';
import { h } from './components.js';
import { nextStepAfter, stepNumber } from '../workflow.js';
import { exportReport } from '../actions.js';

export function nextStepBar(pageId) {
  const next = nextStepAfter(pageId);
  if (!next) return null;
  const label = [h('span', { class: 'next-num', 'aria-hidden': 'true' }, stepNumber(next.n, getLang())), ' ', t(`home.step.${next.id}`), ' ', h('span', { class: 'arrow-end', 'aria-hidden': 'true' })];
  const target = next.hash
    ? h('a', { href: next.hash, class: 'btn btn-primary next-step-btn' }, ...label)
    : h('button', { type: 'button', class: 'btn btn-primary next-step-btn', onclick: () => exportReport() }, ...label);
  return h('nav', { class: 'next-step', 'aria-label': t('next.label') }, h('span', { class: 'next-step-text' }, t('next.label')), target);
}
