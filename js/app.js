// Bootstrap: app shell, hash router, navigation, language switch, save status,
// banners and the guided tour.

import { normalizeDigits } from './i18n/format.js';
import { setUnsavedCheck } from './safe-import.js';
import { initStore, subscribe, onStatus, isStorageOk, getLoadError, currentStatus, isSaveBlocked } from './store.js';
import { h, clear, icon, showBanner, hideBanner, contactLinks, menuButton, clearToasts } from './ui/components.js';
import { exportJson, downloadBackup, sampleActive, setSample, startOrResumeOwn, startOwnLabels, resetSample, navigate, translateDemoIfUnchanged, showReturnBanner, countReturnChange, checkReturnAfterRestore } from './actions.js';
import { renderHome } from './ui/home.js';
import { stepper, stepFooter } from './ui/stepper.js';
import { renderReport } from './ui/report.js';
import { stepNumber } from './workflow.js';
import { CONTACTS } from './constants.js';
import { buildDemoData, DEMO_ORG_NAMES, unchangedDemo } from './demo.js';
import { todayISO } from './storage.js';
import { replaceState, flushSave, flushPendingSave, getState } from './store.js';
import { routerState, parseRoute, currentRoute, recordRoute } from './router.js';
import { t, getLang, setLang, loadLang, applyDocumentLang, isRtl } from './i18n/index.js';
import { renderDashboard } from './ui/dashboard.js';
import { renderProcesses } from './ui/processes.js';
import { renderEditor } from './ui/editor.js';
import { renderWizard } from './ui/wizard.js';
import { renderOrganization } from './ui/organization.js';
import { renderSettings } from './ui/settings.js';
import { renderAbout } from './ui/about.js';
import { startTour } from './ui/tour.js';
import { undoButton, onUndoKey } from './ui/undo.js';

// The header: three step links (the Report step is reached through the stepper
// and the step footer). Phones: the menu lists the four steps, then the Help items.
const NAV = [
  { hash: '#/organization', key: 'organization', step: 1 },
  { hash: '#/processes', key: 'processes', step: 2 },
  { hash: '#/dashboard', key: 'dashboard', step: 3 },
  { hash: '#/report', key: 'report', step: 4, phoneOnly: true }
];
const DEFAULT_HASH = '#/home';

const UI_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
const AR_FONT = `"IBM Plex Sans Arabic", ${UI_FONT}`;

let root;
let main;
let navList;
let navToggle;
let statusEl;
let current = { key: null, view: null, route: null };

function closeNav() {
  if (!navToggle) return;
  navToggle.setAttribute('aria-expanded', 'false');
  navList.classList.remove('open');
  document.removeEventListener('click', outsideNav, true);
}

/** A tap outside the open phone menu closes it. */
function outsideNav(e) {
  if (navList && !navList.contains(e.target) && !navToggle.contains(e.target)) closeNav();
}

function renderStatus(st) {
  if (!statusEl) return;
  const text =
    st.kind === 'saving' ? t('status.saving') : st.kind === 'draft' ? t('status.notSaved', { n: st.n }) : st.kind === 'storage' ? t('status.storage') : t('status.saved');
  // Phones show a coloured dot; the words stay for screen readers and as a tooltip.
  statusEl.replaceChildren(h('span', { class: 'save-text' }, text));
  statusEl.title = text;
  statusEl.className = `save-status status-${st.kind === 'draft' || st.kind === 'storage' ? 'error' : st.kind}`;
  if (st.kind === 'storage') storageBanner();
  else if (st.kind === 'saved') hideBanner('storage');
}

function langSwitch() {
  const btn = (code, label) =>
    h(
      'button',
      {
        type: 'button',
        class: 'lang-btn',
        lang: code,
        'aria-pressed': getLang() === code ? 'true' : 'false',
        onclick: () => switchLanguage(code)
      },
      label
    );
  return h(
    'div',
    { class: 'lang-switch', role: 'group', 'aria-label': t('lang.label') },
    btn('en', 'EN'),
    h('span', { class: 'lang-sep', 'aria-hidden': 'true' }, '|'),
    btn('ar', 'عربي')
  );
}

/** "Show introduction": the introduction lives on Home. */
function showIntro() {
  if (current.key === 'home') document.getElementById('page-title')?.focus();
  else navigate('#/home');
}

/** Help ▾: tour, methodology, advanced settings, introduction. */
function helpItems() {
  return [
    { label: t('help.tour'), action: 'help-tour', onClick: () => startTour() },
    { label: t('help.method'), action: 'help-method', onClick: () => navigate('#/about') },
    { label: t('help.settings'), action: 'help-settings', onClick: () => navigate('#/settings') },
    { label: t('hero.show'), action: 'help-intro', onClick: showIntro }
  ];
}

function buildShell() {
  navToggle = h('button', { type: 'button', class: 'nav-toggle', 'aria-expanded': 'false', 'aria-controls': 'nav-list', 'aria-label': t('nav.menu') }, icon('menu'), h('span', { 'aria-hidden': 'true' }, t('nav.menu')));
  navList = h(
    'ul',
    { id: 'nav-list', class: 'nav-list' },
    NAV.map((n) =>
      h('li', { class: n.phoneOnly ? 'nav-phone-only' : null }, h('a', { href: n.hash, 'data-key': n.key }, h('span', { class: 'nav-num', 'aria-hidden': 'true' }, stepNumber(n.step, getLang())), h('span', { class: 'visually-hidden' }, `${n.step}. `), t(`nav.${n.key}`)))
    ),
    h('li', { class: 'nav-sep nav-phone-only', 'aria-hidden': 'true' }),
    helpItems().map((it) =>
      h('li', { class: 'nav-phone-only' }, h('button', { type: 'button', class: 'nav-help-btn', 'data-action': it.action, onclick: () => { closeNav(); it.onClick(); } }, it.label))
    )
  );
  navToggle.addEventListener('click', () => {
    const open = navToggle.getAttribute('aria-expanded') !== 'true';
    navToggle.setAttribute('aria-expanded', String(open));
    navList.classList.toggle('open', open);
    if (open) setTimeout(() => document.addEventListener('click', outsideNav, true), 0);
  });
  navList.addEventListener('click', (e) => {
    if (e.target.closest('a')) closeNav();
  });

  statusEl = h('p', { id: 'save-status', class: 'save-status' });
  main = h('main', { id: 'main', class: 'main', tabindex: '-1' });

  clear(root);
  root.append(
    h('a', { href: '#main', class: 'skip-link', onclick: (e) => { e.preventDefault(); main.focus(); } }, t('app.skip')),
    h(
      'header',
      { class: 'site-header' },
      h(
        'div',
        { class: 'header-inner' },
        h(
          'div',
          { class: 'brand-wrap' },
          h('a', { href: '#/home', class: 'brand' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, 'BIA'), h('span', { class: 'brand-name' }, t('app.name'))),
          h('a', { href: CONTACTS.portfolio, class: 'brand-by', target: '_blank', rel: 'noopener', id: 'header-author' }, t('home.by'))
        ),
        statusEl,
        undoButton(),
        langSwitch(),
        menuButton(t('help.menu'), helpItems(), { cls: 'help-menu-btn', menuCls: 'menu-end' }),
        navToggle,
        h('nav', { 'aria-label': t('nav.label'), class: 'site-nav' }, navList)
      )
    ),
    h('div', { id: 'banners', class: 'banners' }),
    main,
    h(
      'footer',
      { class: 'site-footer' },
      h(
        'div',
        { class: 'footer-inner' },
        // One line; the full disclaimer is on the Methodology page.
        h(
          'p',
          { class: 'footer-line' },
          t('footer.short'),
          ' ',
          h(
            'a',
            {
              href: '#/about',
              id: 'footer-disclaimer',
              onclick: (e) => {
                e.preventDefault();
                navigate('#/about');
                const t0 = performance.now();
                const go = () => {
                  const el = document.getElementById('a-disc');
                  if (el) el.scrollIntoView({ block: 'start' });
                  else if (performance.now() - t0 < 2000) requestAnimationFrame(go);
                };
                requestAnimationFrame(go);
              }
            },
            t('footer.readDisclaimer')
          )
        ),
        // Recruiters on phones see the author without opening the tour or the menu.
        h(
          'div',
          { class: 'footer-author', role: 'group', 'aria-label': t('footer.authorLinks') },
          h('span', {}, t('home.by')),
          contactLinks(['linkedin', 'portfolio'], { cls: 'footer-links' })
        )
      )
    ),
    h('div', { id: 'toast-region', class: 'toast-region', role: 'status', 'aria-live': 'polite' })
  );
  renderStatus(currentStatus());
  // Sticky elements below the header (editor summary) use its real height.
  const header = root.querySelector('.site-header');
  const setH = () => document.documentElement.style.setProperty('--header-h', `${header.offsetHeight}px`);
  setH();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(setH).observe(header);
}

let sampleBannerKey = null;

/** Try mode: while the sample is loaded, a sandbox banner (Reset sample once it was changed). */
function sampleBanner() {
  const state = getState();
  if (!sampleActive() || !DEMO_ORG_NAMES.includes(state.organization.name)) {
    sampleBannerKey = null;
    hideBanner('sample');
    return;
  }
  const changed = !unchangedDemo(state);
  const key = `${getLang()}:${changed}:${startOwnLabels()[0]}`;
  if (key === sampleBannerKey && document.getElementById('banner-sample')) return;
  sampleBannerKey = key;
  showBanner('sample', {
    kind: 'info',
    // phones: "Sample company" only; wider screens keep "(fictional)" and the longer sentence
    text: [h('strong', {}, h('span', { class: 'label-long' }, t('sample.try')), h('span', { class: 'label-short' }, t('sample.tryShort'))), h('span', { class: 'banner-more' }, ' ', t('sample.tryMore'))],
    actions: [
      { id: 'sample-start', label: startOwnLabels()[0], short: startOwnLabels()[1], onClick: startOrResumeOwn, primary: true },
      changed ? { id: 'sample-reset', label: t('sample.reset'), short: t('sample.resetShort'), onClick: resetSample } : null,
      {
        id: 'sample-dismiss',
        label: t('common.dismiss'),
        short: '×',
        onClick: () => {
          setSample(false);
          sampleBannerKey = null;
          if (current.key === 'dashboard') renderRoute(currentRoute(), { focus: false });
        }
      }
    ].filter(Boolean)
  });
}

let approvalBannerDismissed = null;

/** "Changed since approval": shown while an approved BIA that was changed is a draft. */
function approvalBanner() {
  const ap = getState().organization.approval || {};
  if (ap.status !== 'draft' || !ap.changedSince || approvalBannerDismissed === ap.changedSince || sampleActive() || unchangedDemo(getState())) {
    // one banner at a time: while the sample is loaded the Try mode banner is the only one
    hideBanner('approval');
    return;
  }
  if (document.getElementById('banner-approval')) return;
  showBanner('approval', {
    kind: 'warning',
    text: t('banner.approvalChanged', { v: ap.changedSince }),
    actions: [
      { label: t('banner.approvalOpen'), onClick: () => navigate('#/organization'), primary: true },
      {
        label: t('common.dismiss'),
        onClick: () => {
          approvalBannerDismissed = ap.changedSince;
          hideBanner('approval');
        }
      }
    ]
  });
}

let corruptDismissed = false;

/** Unreadable saved data: "download backup" (also after a language switch, while saving stays blocked). */
function corruptBanner() {
  if (getLoadError() !== 'corrupt' || corruptDismissed) return;
  showBanner('corrupt', {
    kind: 'warning',
    text: t(isSaveBlocked() ? 'banner.corruptBlocked' : 'banner.corrupt'),
    actions: [
      { label: t('banner.downloadBackup'), primary: true, onClick: downloadBackup },
      {
        label: t('common.dismiss'),
        onClick: () => {
          corruptDismissed = true;
          hideBanner('corrupt');
        }
      }
    ]
  });
}

function storageBanner() {
  showBanner('storage', {
    kind: 'error',
    text: t('banner.storage'),
    actions: [{ label: t('act.exportJson'), onClick: exportJson }]
  });
}

function setActiveNav(key) {
  const navKey = key === 'editor' || key === 'wizard' ? 'processes' : key;
  // the header's Help ▾ shows which help page is open
  document.querySelector('.help-menu-btn')?.toggleAttribute('data-current', key === 'settings' || key === 'about');
  for (const a of navList.querySelectorAll('a')) {
    if (a.dataset.key === navKey) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

const VIEWS = {
  home: renderHome,
  dashboard: renderDashboard,
  processes: renderProcesses,
  editor: renderEditor,
  wizard: renderWizard,
  organization: renderOrganization,
  settings: renderSettings,
  about: renderAbout,
  report: renderReport,
  notfound: (container) => {
    container.append(h('div', { class: 'page-header' }, h('h1', { tabindex: '-1', id: 'page-title' }, t('title.notfound'))), h('p', {}, h('a', { href: '#/home' }, t('notfound.link'))));
    return {};
  }
};

function renderRoute(route, { focus = true } = {}) {
  const leaving = Boolean(current.hash && current.hash !== routerState.hash);
  if (current.view && current.view.destroy) current.view.destroy({ leaving });
  clear(main);
  const steps = stepper(route.key);
  if (steps) main.append(steps);
  const container = h('div', { class: 'view' });
  main.append(container);
  current.key = route.key;
  main.dataset.route = route.key;
  document.documentElement.dataset.route = route.key; // e.g. Home hides the banner's "My own BIA" (the hero has it)
  current.route = route;
  current.hash = routerState.hash;
  current.view = VIEWS[route.key](container, route) || {};
  const footer = stepFooter(route.key);
  main.classList.toggle('has-step-footer', Boolean(footer));
  if (footer) container.append(footer);
  watchStepFooter(footer);
  setActiveNav(route.key);
  document.title = `${t(`title.${route.key}`)} – ${t('app.name')}`;
  if (focus) {
    const title = main.querySelector('#page-title');
    (title || main).focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

/**
 * Toasts sit 12 px above the step footer whenever the footer is on screen
 * (it is sticky on phones), so the two never overlap.
 */
let footerObserver = null;
function placeToasts() {
  const region = document.getElementById('toast-region');
  if (!region) return;
  const f = document.getElementById('step-footer');
  let off = 0;
  if (f && f.getClientRects().length) {
    const r = f.getBoundingClientRect();
    if (r.top < window.innerHeight && r.bottom > 0) off = window.innerHeight - r.top;
  }
  region.style.bottom = off > 0 ? `${Math.ceil(off) + 12}px` : '';
}
function watchStepFooter(footer) {
  if (footerObserver) footerObserver.disconnect();
  footerObserver = null;
  if (footer && typeof ResizeObserver === 'function') {
    footerObserver = new ResizeObserver(placeToasts);
    footerObserver.observe(footer);
  }
  placeToasts();
}
window.addEventListener('scroll', placeToasts, { passive: true });
window.addEventListener('resize', placeToasts);
window.addEventListener('bia:toast', placeToasts);

/** Leaving a page never asks: forms keep their unfinished input as a draft. */
function onHashChange() {
  clearToasts();
  const hash = location.hash || DEFAULT_HASH;
  routerState.hash = hash;
  recordRoute(hash);
  renderRoute(parseRoute(hash));
}

function applyChartDefaults() {
  if (!window.Chart) return;
  window.Chart.defaults.font.family = isRtl() ? AR_FONT : UI_FONT;
}

/** Loads the bundled Arabic font before drawing (so charts use it too). */
async function ensureFont() {
  if (!isRtl() || !document.fonts || !document.fonts.load) return;
  try {
    await Promise.race([
      Promise.all([document.fonts.load('400 16px "IBM Plex Sans Arabic"', 'ع'), document.fonts.load('700 16px "IBM Plex Sans Arabic"', 'ع')]),
      new Promise((r) => setTimeout(r, 1500))
    ]);
  } catch (e) {
    /* fall back to system fonts */
  }
}

// The tour's language toggle asks the app to switch (the tour cannot import app.js).
window.addEventListener('bia:set-lang', (e) => {
  const { code, done } = e.detail || {};
  switchLanguage(code).then(() => done && done());
});

async function switchLanguage(code) {
  if (code === getLang()) return;
  setLang(code);
  translateDemoIfUnchanged(code);
  await ensureFont();
  applyChartDefaults();
  if (current.view && current.view.destroy) current.view.destroy();
  current.view = null;
  buildShell();
  renderRoute(currentRoute(), { focus: false });
  sampleBanner();
  showReturnBanner();
  corruptBanner();
  if (!isStorageOk()) storageBanner();
  hideBanner('approval');
  approvalBanner();
  const pressed = root.querySelector(`.lang-btn[lang="${code}"]`);
  if (pressed) pressed.focus();
}

async function start() {
  root = document.getElementById('app');
  loadLang();
  applyDocumentLang();
  const loaded = initStore();
  if (loaded.fresh) {
    // Very first visit (empty storage): show a finished sample BIA straight away.
    setSample(true);
    replaceState(buildDemoData(todayISO(), { lang: getLang() }), { noHistory: true });
    flushSave();
  }
  await ensureFont();
  applyChartDefaults();
  buildShell();

  onStatus(renderStatus);
  // a quick reload or closing the tab right after typing keeps the last keystrokes
  window.addEventListener('pagehide', flushPendingSave);
  // e.g. after a download: step 4 shows as done at once
  window.addEventListener('bia:rerender', () => renderRoute(currentRoute(), { focus: false }));
  document.addEventListener('keydown', onUndoKey);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && navList && navList.classList.contains('open')) {
      closeNav();
      navToggle.focus();
    }
  });

  const err = getLoadError();
  if (!isStorageOk() || err === 'unavailable') storageBanner();
  corruptBanner();

  subscribe((state, meta) => {
    approvalBanner();
    if (meta.recorded && !meta.replaced) countReturnChange();
    if (!meta.storageOnly) showReturnBanner(); // e.g. "You started a new, empty BIA" → "This is your own BIA"
    if (meta.source === 'history') {
      checkReturnAfterRestore();
      // an unedited sample that Undo brought back follows the current UI language
      if (translateDemoIfUnchanged(getLang())) return;
    }
    sampleBanner();
    if (meta.storageOnly) {
      if (current.view && current.view.onSaved) current.view.onSaved();
      return;
    }
    if (meta.source && meta.source === current.key) {
      if (current.view && current.view.onExternal) current.view.onExternal();
      return;
    }
    renderRoute(currentRoute(), { focus: false });
  });

  window.addEventListener('hashchange', onHashChange);
  // Numeric fields accept Arabic-Indic digits (٠١٢…٩): shown and stored as Western digits.
  document.addEventListener(
    'input',
    (e) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement) || el.inputMode !== 'decimal') return;
      const fixed = normalizeDigits(el.value);
      if (fixed !== el.value) {
        const pos = el.selectionStart === null ? null : el.selectionStart - (el.value.length - fixed.length);
        el.value = fixed;
        if (pos !== null) el.setSelectionRange(pos, pos);
      }
    },
    true
  );


  routerState.hash = location.hash || DEFAULT_HASH;
  recordRoute(routerState.hash);
  renderRoute(parseRoute(routerState.hash), { focus: false });
  sampleBanner();
  showReturnBanner();
  approvalBanner();
  setUnsavedCheck(() => Boolean(current.view && current.view.isDirty && current.view.isDirty()));
  if (window.BIA_BOOT) window.BIA_BOOT.markStarted();
}

start();
