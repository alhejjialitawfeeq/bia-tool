// The four steps (Organization -> Processes -> Results -> Report):
// a persistent stepper under the header, the "Step n of 4" page header and
// the Back / Next step footer. The data says which steps are done (js/workflow.js).

import { getState } from '../store.js';
import { t } from '../i18n/index.js';
import { h, icon, nextId } from './components.js';
import { WORKFLOW, workflowStatus, stepForRoute } from '../workflow.js';
import { exportedFlag as wasExported } from '../flags.js';
import { goBack, navigate } from '../router.js';

const stepName = (i) => t(`step.${i + 1}`);

/** The open mobile step list's close function (one stepper is open at a time). */
let dropOutside = null;

/**
 * Desktop: ① Organization — ② Processes — ③ Results — ④ Report (links; the only step navigation).
 * Phone: "Step 2 of 4 · Processes" and a 4-part progress bar; tapping it
 * opens the list of steps (Escape or a tap outside closes it).
 */
export function stepper(routeKey) {
  const cur = stepForRoute(routeKey);
  if (cur === null) return null;
  const status = workflowStatus(getState(), { exported: wasExported() });
  // Results is something to look at, never "done" just because data exists (Report is done once downloaded)
  status.steps = status.steps.map((s) => (s.id === 'results' ? { ...s, done: false } : s));
  const listId = nextId('steps');
  const list = h(
    'ol',
    { class: 'stepper-list', id: listId },
    status.steps.map((s, i) =>
      h(
        'li',
        { class: `stepper-item${s.done ? ' done' : ''}${i === cur ? ' current' : ''}${i === cur + 1 ? ' upcoming' : ''}` },
        h(
          'a',
          { href: s.hash, class: 'stepper-link', 'aria-current': i === cur ? 'step' : null, 'data-step': s.id },
          h('span', { class: 'stepper-num', 'aria-hidden': 'true' }, s.done ? icon('check') : String(i + 1)),
          h('span', { class: 'visually-hidden' }, `${i + 1}. `),
          h('span', { class: 'stepper-name' }, stepName(i)),
          s.done ? h('span', { class: 'visually-hidden' }, ` (${t('step.doneMark')})`) : null
        )
      )
    )
  );
  const toggle = h(
    'button',
    { type: 'button', class: 'stepper-toggle', 'aria-expanded': 'false', 'aria-controls': listId },
    h('span', { class: 'stepper-toggle-text' }, `${t('step.of', { n: cur + 1 })} · ${stepName(cur)}`),
    h('span', { class: 'caret', 'aria-hidden': 'true' }, ' ▾'),
    h(
      'span',
      { class: 'stepper-bar', 'aria-hidden': 'true' },
      status.steps.map((s, i) => h('span', { class: `stepper-seg${s.done ? ' done' : ''}${i === cur ? ' current' : ''}` }))
    )
  );
  const nav = h('nav', { class: 'stepper-nav', 'aria-label': t('step.label') }, toggle, list);
  // a re-render while the list is open: drop the old stepper's document listener
  if (dropOutside) dropOutside();
  const close = (focus) => {
    if (!nav.classList.contains('open')) return;
    nav.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', outside, true);
    dropOutside = null;
    if (focus) toggle.focus();
  };
  const outside = (e) => {
    if (!nav.isConnected || !nav.contains(e.target)) close(false);
  };
  toggle.addEventListener('click', () => {
    if (nav.classList.contains('open')) return close(true);
    nav.classList.add('open');
    toggle.setAttribute('aria-expanded', String(true));
    document.addEventListener('click', outside, true);
    dropOutside = () => close(false);
  });
  nav.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && nav.classList.contains('open')) {
      e.stopPropagation();
      close(true);
    }
  });
  list.addEventListener('click', (e) => {
    if (e.target.closest('a')) close(false);
  });
  return nav;
}

/** H1 and one instruction sentence (and optional actions). The stepper above already says "Step n of 4". */
export function stepHeader(stepIndex, title, intro, ...actions) {
  return h(
    'div',
    { class: 'page-header step-header' },
    h(
      'div',
      { class: 'step-heading' },
      h('h1', { tabindex: '-1', id: 'page-title' }, title),
      h('p', { class: 'step-intro' }, intro)
    ),
    actions.filter(Boolean).length ? h('div', { class: 'button-row' }, actions) : null
  );
}

/** [‹ Back: Organization]  [Next: Results ›] at the end of a step page (sticky on phones). Next is never blocked. */
export function stepFooter(routeKey) {
  const cur = stepForRoute(routeKey);
  if (cur === null || routeKey === 'wizard' || routeKey === 'editor') return null;
  const prev = WORKFLOW[cur - 1];
  const next = WORKFLOW[cur + 1];
  const back = prev
    ? h(
        'a',
        {
          href: prev.hash,
          class: 'btn step-back',
          onclick: (e) => {
            e.preventDefault();
            goBack(prev.hash);
          }
        },
        h('span', { class: 'chev-start', 'aria-hidden': 'true' }),
        ' ',
        t('step.back', { step: stepName(cur - 1) })
      )
    : // step 1 (Organization): back to Home
      h(
        'a',
        { href: '#/home', class: 'btn step-back', id: 'step-home' },
        h('span', { class: 'chev-start', 'aria-hidden': 'true' }),
        ' ',
        t('nav.home')
      );
  const fwd = next
    ? h('a', { href: next.hash, class: 'btn btn-primary step-next', id: 'step-next' }, t('step.next', { step: stepName(cur + 1) }), ' ', h('span', { class: 'chev-end', 'aria-hidden': 'true' }))
    : h(
        'a',
        {
          href: '#/home',
          class: 'btn step-finish',
          id: 'step-finish',
          onclick: (e) => {
            e.preventDefault();
            navigate('#/home');
          }
        },
        t('step.finish')
      );
  return h(
    'nav',
    { class: 'step-footer', id: 'step-footer', 'aria-label': t('step.label') },
    h('div', { class: 'step-footer-row' }, back, fwd)
  );
}
