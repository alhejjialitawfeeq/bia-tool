// Home: the landing page. Explains what a BIA is, what the tool does and
// where to start (a numbered stepper driven by the data), with two big CTAs.

import { getState } from '../store.js';
import { CONTACTS } from '../constants.js';
import { t, getLang } from '../i18n/index.js';
import { h, icon } from './components.js';
import { workflowStatus, stepNumber } from '../workflow.js';
import { startOwnBia, showSample, wasExported, navigate, ownData, readPrevious, restorePrevious, hasData } from '../actions.js';
import { todayISO } from '../storage.js';
import { startTour } from './tour.js';

function featureCard(iconName, titleKey, textKey) {
  return h('li', { class: 'home-feature' }, h('span', { class: 'home-feature-icon' }, icon(iconName)), h('h3', {}, t(titleKey)), h('p', {}, t(textKey)));
}

/** "Previous work: …, saved …. [Restore]" while the previous-work slot holds data. */
function previousCard() {
  const prev = readPrevious();
  if (!prev || !hasData(prev.state)) return null;
  const date = prev.savedAt ? todayISO(new Date(prev.savedAt)) : '';
  return h(
    'section',
    { class: 'card home-prev', id: 'home-prev', 'aria-label': t('home.prevRestore') },
    h('p', {}, t('home.prevWork', { org: prev.orgName || t('ret.unnamed'), n: prev.count, date })),
    h('button', { type: 'button', class: 'btn', id: 'home-prev-restore', onclick: restorePrevious }, t('home.prevRestore'))
  );
}

export function renderHome(container) {
  const state = getState();
  const lang = getLang();
  const status = workflowStatus(state, { exported: wasExported() });

  const stepAction = {
    organization: () => navigate('#/organization'),
    processes: () => navigate(state.processes.length ? '#/processes' : '#/processes/quick'),
    results: () => navigate('#/dashboard'),
    report: () => navigate('#/report')
  };
  const own = ownData();
  // Continue: the first step not done yet (Report when everything is done)
  const cont = () => {
    const i = status.next === null ? status.steps.length - 1 : status.next;
    stepAction[status.steps[i].id]();
  };

  container.append(
    h(
      'section',
      { class: 'home-hero', 'aria-labelledby': 'page-title' },
      h('h1', { id: 'page-title', tabindex: '-1' }, t('home.title')),
      h('p', { class: 'home-subtitle' }, t('home.subtitle')),
      h('p', { class: 'home-by' }, h('a', { href: CONTACTS.portfolio, target: '_blank', rel: 'noopener' }, t('home.by'))),
      h(
        'div',
        { class: 'home-ctas' },
        // one primary action: the example on a first visit, "Continue my BIA" once there is own data
        own
          ? h('button', { type: 'button', class: 'btn btn-primary btn-big', id: 'home-continue', onclick: cont }, t('home.ctaContinue'))
          : h('button', { type: 'button', class: 'btn btn-primary btn-big', id: 'home-sample', onclick: showSample }, t('home.ctaSample')),
        own ? null : h('button', { type: 'button', class: 'btn btn-big', id: 'home-start', onclick: startOwnBia }, t('home.ctaStart'))
      ),
      h(
        'p',
        { class: 'home-links' },
        own ? h('button', { type: 'button', class: 'link-btn', id: 'home-sample', onclick: showSample }, t('home.ctaSample')) : null,
        own ? h('span', { 'aria-hidden': 'true' }, ' · ') : null,
        h('button', { type: 'button', class: 'link-btn', id: 'home-tour', onclick: () => startTour() }, t('home.tourLink')),
        h('span', { 'aria-hidden': 'true' }, ' · '),
        h('a', { href: '#/about' }, t('home.methodLink'))
      )
    ),

    previousCard() || '',
    h(
      'section',
      { class: 'card home-what', 'aria-labelledby': 'home-what-title' },
      h('h2', { id: 'home-what-title' }, t('home.whatTitle')),
      h('p', {}, t('home.what1')),
      h('p', {}, t('home.what2')),
      h('p', { class: 'home-example' }, t('home.what3'))
    ),

    h(
      'section',
      { 'aria-labelledby': 'home-does-title' },
      h('h2', { id: 'home-does-title' }, t('home.doesTitle')),
      h(
        'ul',
        { class: 'home-features' },
        featureCard('clock', 'home.f1Title', 'home.f1Text'),
        featureCard('tiers', 'home.f2Title', 'home.f2Text'),
        featureCard('report', 'home.f3Title', 'home.f3Text')
      )
    ),

    h(
      'section',
      { class: 'card home-steps', 'aria-labelledby': 'home-steps-title' },
      h('h2', { id: 'home-steps-title' }, t('home.stepsTitle')),
      h(
        'ol',
        { class: 'stepper' },
        status.steps.map((s, i) => {
          const isNext = status.next === i;
          return h(
            'li',
            { class: `step${s.done ? ' done' : ''}${isNext ? ' next' : ''}`, 'aria-current': isNext ? 'step' : null, 'data-step': s.id },
            h('span', { class: 'step-num', 'aria-hidden': 'true' }, s.done ? icon('check') : stepNumber(s.n, lang)),
            h(
              'div',
              { class: 'step-body' },
              h('h3', {}, h('span', { class: 'visually-hidden' }, `${s.n}. `), t(`home.step.${s.id}`), s.done ? h('span', { class: 'visually-hidden' }, ` (${t('home.done')})`) : null),
              h('p', { class: 'muted' }, t(`home.step.${s.id}Text`))
            ),
            h('button', { type: 'button', class: `btn ${isNext ? 'btn-primary' : ''}`, onclick: stepAction[s.id] }, t(`home.step.${s.id}Btn`))
          );
        })
      )
    )
  );
  return {};
}
