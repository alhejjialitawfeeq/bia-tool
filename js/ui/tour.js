// One-minute spotlight tour. It starts on Home and follows the four steps:
// welcome (with the author) -> the step bar -> a process's "Why this tier?" ->
// Key findings -> Undo -> the Report page -> Start your own BIA.
// It never opens by itself: a small "New here? Take the 1-minute tour" chip
// is shown on every screen size until it is dismissed or the tour is seen
// (remembered in localStorage). The tour never changes data: when a target is missing
// (e.g. no processes yet) its card is shown centred instead.

import { h, clear, contactLinks } from './components.js';
import { t, getLang } from '../i18n/index.js';
import { getState } from '../store.js';
import { rankProcesses } from '../engine.js';
import { navigate } from '../actions.js';

export const TOUR_KEY = 'bia-tool-tour-seen';

const STEPS = [
  { id: 'welcome', route: () => '#/home', target: '.home-steps', author: true },
  { id: 'steps', route: () => '#/organization', target: '.stepper-nav' },
  {
    id: 'why',
    route: () => {
      const s = getState();
      const first = rankProcesses(s.processes, s.settings).ranked[0];
      return first ? `#/processes/${encodeURIComponent(first.process.id)}` : '#/processes';
    },
    target: '.why-tier:not([hidden])'
  },
  { id: 'findings', route: () => '#/dashboard', target: '.card.findings' },
  { id: 'undo', route: () => '#/dashboard', target: '#undo-btn' },
  { id: 'report', route: () => '#/report', target: '#export-report' },
  { id: 'start', route: () => '#/home', target: '.home-ctas' }
];

const isPhone = () => typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 767px)').matches;

function markSeen() {
  try {
    window.localStorage.setItem(TOUR_KEY, '1');
  } catch (e) {
    /* ignore */
  }
}

function wasSeen() {
  try {
    return window.localStorage.getItem(TOUR_KEY) === '1';
  } catch (e) {
    return true; // no storage: do not nag on every load
  }
}

function removeChip() {
  document.getElementById('tour-chip')?.remove();
}

/** Phones: a dismissible chip instead of opening the tour over the page. */
function showChip() {
  removeChip();
  const chip = h(
    'div',
    { id: 'tour-chip', class: 'tour-chip', role: 'region', 'aria-label': t('tour.chip') },
    h('button', { type: 'button', class: 'tour-chip-btn', onclick: () => { removeChip(); startTour(); } }, t('tour.chip')),
    h('button', { type: 'button', class: 'tour-chip-x', 'aria-label': t('tour.chipDismiss'), title: t('tour.chipDismiss'), onclick: () => { markSeen(); removeChip(); } }, '×')
  );
  // In the page flow below the content (never floating over Key findings)
  const footer = document.querySelector('.site-footer');
  if (footer) footer.before(chip);
  else document.body.append(chip);
}

export function maybeAutoStartTour() {
  if (!wasSeen()) showChip();
}

/** After the shell is rebuilt (language switch): show the chip again, in the new language. */
export function refreshTourChip() {
  if (!wasSeen()) showChip();
}

/** Wait (up to ~3 s) for a selector to appear after a route change. */
function waitFor(selector, isStale) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    const tick = () => {
      if (isStale()) return resolve(null);
      const el = document.querySelector(selector);
      if (el && el.getClientRects().length) return resolve(el);
      if (performance.now() - t0 > 3000) return resolve(null);
      requestAnimationFrame(tick);
    };
    tick();
  });
}

export function startTour(startAt = 0) {
  if (document.querySelector('dialog.tour[open]')) return;
  removeChip();
  const trigger = document.activeElement;
  let i = startAt;
  let token = 0;
  let targetEl = null;
  const titleId = 'tour-title';
  const textId = 'tour-text';
  const dlg = h('dialog', { class: 'tour tour-spot', 'aria-labelledby': titleId, 'aria-describedby': textId });
  const hole = h('div', { class: 'tour-hole', 'aria-hidden': 'true', hidden: true });
  const counter = h('p', { class: 'tour-step muted' });
  const title = h('h2', { id: titleId, class: 'dialog-title', tabindex: '-1' });
  const text = h('p', { id: textId });
  const extra = h('div', { class: 'tour-extra' });
  const dots = h('div', { class: 'tour-dots', 'aria-hidden': 'true' });
  const footer = h('div', { class: 'dialog-actions tour-actions' });
  const card = h('div', { class: 'tour-card' }, counter, title, text, extra, dots, footer);
  dlg.append(hole, card);

  function close() {
    markSeen();
    token += 1;
    window.removeEventListener('resize', place);
    dlg.close();
  }

  /** English | العربية inside the first step: the header toggle is behind the tour. */
  function langToggle() {
    return h(
      'div',
      { class: 'tour-lang', role: 'group', 'aria-label': t('lang.label') },
      [['en', 'English'], ['ar', 'العربية']].map(([code, label]) =>
        h(
          'button',
          {
            type: 'button',
            class: 'btn btn-small tour-lang-btn',
            lang: code,
            'aria-pressed': String(getLang() === code),
            onclick: () => {
              if (getLang() === code) return;
              window.dispatchEvent(
                new CustomEvent('bia:set-lang', {
                  detail: {
                    code,
                    done: () => {
                      show();
                      dlg.querySelector(`.tour-lang-btn[lang="${code}"]`)?.focus();
                    }
                  }
                })
              );
            }
          },
          label
        )
      )
    );
  }

  /** Put the highlight around the target and the card next to it. */
  function place() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 6;
    card.style.top = card.style.left = card.style.bottom = '';
    dlg.classList.toggle('no-target', !targetEl);
    if (!targetEl || !document.contains(targetEl)) {
      hole.hidden = true;
      dlg.classList.add('no-target');
      return;
    }
    const r = targetEl.getBoundingClientRect();
    const top = Math.max(r.top - pad, 4);
    const bottom = Math.min(r.bottom + pad, vh - 4);
    hole.hidden = false;
    hole.style.top = `${top}px`;
    hole.style.left = `${Math.max(r.left - pad, 4)}px`;
    hole.style.width = `${Math.min(r.right + pad, vw - 4) - Math.max(r.left - pad, 4)}px`;
    hole.style.height = `${Math.max(bottom - top, 0)}px`;
    if (vw < 600) return; // phones: the card is docked at the bottom by CSS
    const ch = card.offsetHeight;
    const cw = card.offsetWidth;
    let y;
    if (bottom + 12 + ch <= vh) y = bottom + 12;
    else if (top - 12 - ch >= 0) y = top - 12 - ch;
    else y = Math.max(vh - ch - 16, 8);
    const rtl = document.documentElement.dir === 'rtl';
    let x = rtl ? r.right - cw : r.left;
    x = Math.min(Math.max(x, 16), vw - cw - 16);
    card.style.top = `${y}px`;
    card.style.left = `${x}px`;
  }

  function renderCard() {
    const step = STEPS[i];
    counter.textContent = t('tour.step', { n: i + 1, total: STEPS.length });
    title.textContent = t(`tour.${step.id}Title`);
    text.textContent = t(`tour.${step.id}Text`);
    clear(extra);
    if (step.author) {
      extra.append(
        langToggle(),
        h('p', { class: 'tour-author' }, h('strong', {}, t('tour.authorTitle')), ' ', t('tour.authorText')),
        contactLinks(['linkedin', 'portfolio'], { cls: 'tour-contacts' })
      );
    }
    clear(dots);
    STEPS.forEach((_, j) => dots.append(h('span', { class: `tour-dot${j === i ? ' active' : ''}` })));
    clear(footer);
    const last = i === STEPS.length - 1;
    if (!last) footer.append(h('button', { type: 'button', class: 'btn tour-skip', onclick: close }, t('tour.skip')));
    if (i > 0) footer.append(h('button', { type: 'button', class: 'btn tour-back', onclick: () => go(i - 1) }, t('tour.back')));
    footer.append(
      h('button', { type: 'button', class: 'btn btn-primary tour-next', onclick: () => (last ? close() : go(i + 1)) }, last ? t('tour.finish') : t('tour.next'))
    );
  }

  /** Show step i: route there, wait for the target, highlight it. */
  async function show() {
    const my = ++token;
    const step = STEPS[i];
    renderCard();
    dlg.setAttribute('data-step', step.id);
    const hash = step.route();
    if (window.location.hash !== hash) navigate(hash);
    targetEl = await waitFor(step.target, () => my !== token);
    if (my !== token) return;
    if (targetEl) {
      // Phones dock the card at the bottom, so put the target near the top
      targetEl.scrollIntoView({ block: isPhone() ? 'start' : 'center', behavior: 'instant' });
      if (isPhone()) window.scrollBy(0, -72);
    }
    place();
  }

  function go(n) {
    i = n;
    show().then(() => title.focus());
  }

  dlg.addEventListener('cancel', () => {
    markSeen();
    token += 1;
  });
  dlg.addEventListener('close', () => {
    window.removeEventListener('resize', place);
    dlg.remove();
    if (trigger && typeof trigger.focus === 'function' && document.contains(trigger)) trigger.focus();
  });
  window.addEventListener('resize', place);
  document.body.append(dlg);
  dlg.showModal();
  renderCard();
  dlg.querySelector('.tour-next').focus();
  show();
}
