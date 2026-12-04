// Bootstrap: app shell, hash router, navigation, language switch, save status,
// banners and the guided tour.

import { normalizeDigits } from './i18n/format.js';
import { setUnsavedCheck } from './safe-import.js';
import { initStore, subscribe, onStatus, isStorageOk, getLoadError, currentStatus, isSaveBlocked } from './store.js';
import { h, clear, icon, showBanner, hideBanner, contactLinks } from './ui/components.js';
import { exportJson, downloadBackup, sampleActive, setSample, startOwnBia, resetSample, navigate, translateDemoIfUnchanged, showReturnBanner, countReturnChange, checkReturnAfterRestore } from './actions.js';
import { renderHome } from './ui/home.js';
import { nextStepBar } from './ui/nextstep.js';
import { stepNumber } from './workflow.js';
import { CONTACTS } from './constants.js';
import { buildDemoData, DEMO_ORG_NAMES, unchangedDemo } from './demo.js';
import { todayISO } from './storage.js';
import { replaceState, flushSave, getState } from './store.js';
import { HERO_KEY } from './ui/dashboard.js';
import { routerState, parseRoute, currentRoute } from './router.js';
import { t, getLang, setLang, loadLang, applyDocumentLang, isRtl } from './i18n/index.js';
import { renderDashboard } from './ui/dashboard.js';
import { renderProcesses } from './ui/processes.js';
import { renderEditor } from './ui/editor.js';
import { renderWizard } from './ui/wizard.js';
import { renderOrganization } from './ui/organization.js';
import { renderSettings } from './ui/settings.js';
import { renderAbout } from './ui/about.js';
import { startTour, maybeAutoStartTour, refreshTourChip } from './ui/tour.js';
import { undoButton, onUndoKey } from './ui/undo.js';

// Home first, then the workflow in order (numbered), then the reference pages.
const NAV = [
  { hash: '#/home', key: 'home' },
  { hash: '#/organization', key: 'organization', step: 1 },
  { hash: '#/processes', key: 'processes', step: 2 },
  { hash: '#/dashboard', key: 'dashboard', step: 3 },
  { sep: true },
  { hash: '#/settings', key: 'settings' },
  { hash: '#/about', key: 'about' }
];
const DEFAULT_HASH = '#/home';
// Pages that end with a "Next step" bar, and their workflow step id.
const NEXT_STEP_PAGES = { organization: 'organization', processes: 'processes', dashboard: 'results' };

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
}

function renderStatus(st) {
  if (!statusEl) return;
  const text =
    st.kind === 'saving' ? t('status.saving') : st.kind === 'draft' ? t('status.notSaved', { n: st.n }) : st.kind === 'storage' ? t('status.storage') : t('status.saved');
  statusEl.textContent = text;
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

function buildShell() {
  navToggle = h('button', { type: 'button', class: 'nav-toggle', 'aria-expanded': 'false', 'aria-controls': 'nav-list' }, icon('menu'), h('span', {}, t('nav.menu')));
  navList = h(
    'ul',
    { id: 'nav-list', class: 'nav-list' },
    NAV.map((n) =>
      n.sep
        ? h('li', { class: 'nav-sep', 'aria-hidden': 'true' })
        : h('li', {}, h('a', { href: n.hash, 'data-key': n.key }, n.step ? h('span', { class: 'nav-num', 'aria-hidden': 'true' }, stepNumber(n.step, getLang())) : null, n.step ? h('span', { class: 'visually-hidden' }, `${n.step}. `) : null, t(`nav.${n.key}`)))
    ),
    h(
      'li',
      { class: 'nav-tour' },
      h('button', { type: 'button', class: 'nav-tour-btn', title: t('tour.open'), onclick: () => { closeNav(); startTour(); } }, t('tour.button'))
    )
  );
  navToggle.addEventListener('click', () => {
    const open = navToggle.getAttribute('aria-expanded') !== 'true';
    navToggle.setAttribute('aria-expanded', String(open));
    navList.classList.toggle('open', open);
  });
  navList.addEventListener('click', (e) => {
    if (e.target.closest('a')) closeNav();
  });

  statusEl = h('p', { id: 'save-status', class: 'save-status', role: 'status', 'aria-live': 'polite' });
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
        h(
          'button',
          {
            type: 'button',
            class: 'help-btn',
            'aria-label': t('hero.show'),
            title: t('hero.show'),
            onclick: () => {
              try {
                window.localStorage.removeItem(HERO_KEY);
              } catch (e) {
                /* ignore */
              }
              // The introduction lives on Home.
              if (current.key === 'home') document.getElementById('page-title')?.focus();
              else navigate('#/home');
            }
          },
          '?'
        ),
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
  const key = `${getLang()}:${changed}`;
  if (key === sampleBannerKey && document.getElementById('banner-sample')) return;
  sampleBannerKey = key;
  showBanner('sample', {
    kind: 'info',
    text: [h('strong', {}, t('sample.try')), h('span', { class: 'banner-more' }, ' ', t('sample.tryMore'))],
    actions: [
      { id: 'sample-start', label: t('sample.startOwn'), short: t('sample.startShort'), onClick: startOwnBia, primary: true },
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
  if (ap.status !== 'draft' || !ap.changedSince || approvalBannerDismissed === ap.changedSince) {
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

function storageBanner() {
  showBanner('storage', {
    kind: 'error',
    text: t('banner.storage'),
    actions: [{ label: t('act.exportJson'), onClick: exportJson }]
  });
}

function setActiveNav(key) {
  const navKey = key === 'editor' || key === 'wizard' ? 'processes' : key;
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
  notfound: (container) => {
    container.append(h('div', { class: 'page-header' }, h('h1', { tabindex: '-1', id: 'page-title' }, t('title.notfound'))), h('p', {}, h('a', { href: '#/home' }, t('notfound.link'))));
    return {};
  }
};

function renderRoute(route, { focus = true } = {}) {
  if (current.view && current.view.destroy) current.view.destroy();
  clear(main);
  const container = h('div', { class: 'view' });
  main.append(container);
  current.key = route.key;
  current.route = route;
  current.view = VIEWS[route.key](container, route) || {};
  if (NEXT_STEP_PAGES[route.key]) {
    const bar = nextStepBar(NEXT_STEP_PAGES[route.key]);
    if (bar) container.append(bar);
  }
  setActiveNav(route.key);
  document.title = `${t(`title.${route.key}`)} – ${t('app.name')}`;
  if (focus) {
    const title = main.querySelector('#page-title');
    (title || main).focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

async function onHashChange() {
  const hash = location.hash || DEFAULT_HASH;
  if (current.view && current.view.canLeave && hash !== routerState.hash) {
    const ok = await current.view.canLeave();
    if (!ok) {
      history.replaceState(null, '', routerState.hash);
      return;
    }
  }
  routerState.hash = location.hash || DEFAULT_HASH;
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
  // An editor draft with errors cannot survive a re-render: ask first.
  if (current.view && current.view.canLeave && !current.view.keepsStateOnRerender && current.view.isDirty && current.view.isDirty()) {
    const ok = await current.view.canLeave();
    if (!ok) return;
  }
  setLang(code);
  translateDemoIfUnchanged(code);
  await ensureFont();
  applyChartDefaults();
  if (current.view && current.view.destroy) current.view.destroy();
  current.view = null;
  buildShell();
  refreshTourChip();
  renderRoute(currentRoute(), { focus: false });
  sampleBanner();
  showReturnBanner();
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
  document.addEventListener('keydown', onUndoKey);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && navList && navList.classList.contains('open')) {
      closeNav();
      navToggle.focus();
    }
  });

  const err = getLoadError();
  if (!isStorageOk() || err === 'unavailable') storageBanner();
  if (err === 'corrupt') {
    showBanner('corrupt', {
      kind: 'warning',
      text: t(isSaveBlocked() ? 'banner.corruptBlocked' : 'banner.corrupt'),
      actions: [
        { label: t('banner.downloadBackup'), primary: true, onClick: downloadBackup },
        { label: t('common.dismiss'), onClick: () => hideBanner('corrupt') }
      ]
    });
  }

  subscribe((state, meta) => {
    approvalBanner();
    if (meta.recorded && !meta.replaced) countReturnChange();
    if (meta.source === 'history') checkReturnAfterRestore();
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
  window.addEventListener('beforeunload', (e) => {
    if (current.view && current.view.isDirty && current.view.isDirty()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });


  routerState.hash = location.hash || DEFAULT_HASH;
  renderRoute(parseRoute(routerState.hash), { focus: false });
  sampleBanner();
  showReturnBanner();
  approvalBanner();
  maybeAutoStartTour();
  setUnsavedCheck(() => Boolean(current.view && current.view.isDirty && current.view.isDirty()));
  if (window.BIA_BOOT) window.BIA_BOOT.markStarted();
}

start();
