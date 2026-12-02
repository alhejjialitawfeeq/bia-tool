// Bootstrap: app shell, hash router, navigation, save status and banners.

import { initStore, subscribe, onStatus, isStorageOk, getLoadError } from './store.js';
import { DISCLAIMER } from './constants.js';
import { h, clear, icon, showBanner, hideBanner } from './ui/components.js';
import { exportJson } from './actions.js';
import { routerState } from './router.js';
import { renderDashboard } from './ui/dashboard.js';
import { renderProcesses } from './ui/processes.js';
import { renderEditor } from './ui/editor.js';
import { renderOrganization } from './ui/organization.js';
import { renderSettings } from './ui/settings.js';
import { renderAbout } from './ui/about.js';

const NAV = [
  { hash: '#/dashboard', label: 'Dashboard', key: 'dashboard' },
  { hash: '#/processes', label: 'Processes', key: 'processes' },
  { hash: '#/organization', label: 'Organization', key: 'organization' },
  { hash: '#/settings', label: 'Settings', key: 'settings' },
  { hash: '#/about', label: 'Methodology/About', key: 'about' }
];

const TITLES = {
  dashboard: 'Dashboard',
  processes: 'Processes',
  editor: 'Process editor',
  organization: 'Organization',
  settings: 'Settings',
  about: 'Methodology & About'
};

let main;
let navList;
let navToggle;
let current = { key: null, view: null, route: null };

function parseRoute(hash) {
  const parts = (hash || '').replace(/^#\/?/, '').split('/').filter(Boolean);
  const [first, second] = parts;
  if (!first || first === 'dashboard') return { key: 'dashboard' };
  if (first === 'processes' && second) return { key: 'editor', id: decodeURIComponent(second) };
  if (['processes', 'organization', 'settings', 'about'].includes(first)) return { key: first };
  return { key: 'notfound' };
}

function buildShell(root) {
  navToggle = h(
    'button',
    { type: 'button', class: 'nav-toggle', 'aria-expanded': 'false', 'aria-controls': 'nav-list' },
    icon('menu'),
    h('span', {}, 'Menu')
  );
  navList = h(
    'ul',
    { id: 'nav-list', class: 'nav-list' },
    NAV.map((n) => h('li', {}, h('a', { href: n.hash, 'data-key': n.key }, n.label)))
  );
  navToggle.addEventListener('click', () => {
    const open = navToggle.getAttribute('aria-expanded') !== 'true';
    navToggle.setAttribute('aria-expanded', String(open));
    navList.classList.toggle('open', open);
  });
  navList.addEventListener('click', (e) => {
    if (e.target.closest('a')) {
      navToggle.setAttribute('aria-expanded', 'false');
      navList.classList.remove('open');
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && navList.classList.contains('open')) {
      navToggle.setAttribute('aria-expanded', 'false');
      navList.classList.remove('open');
      navToggle.focus();
    }
  });

  const status = h('p', { id: 'save-status', class: 'save-status', role: 'status', 'aria-live': 'polite' }, 'Saved');

  main = h('main', { id: 'main', class: 'main', tabindex: '-1' });
  clear(root);
  root.append(
    h('a', { href: '#main', class: 'skip-link', onclick: (e) => { e.preventDefault(); main.focus(); } }, 'Skip to main content'),
    h(
      'header',
      { class: 'site-header' },
      h(
        'div',
        { class: 'header-inner' },
        h('a', { href: '#/dashboard', class: 'brand' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true' }, 'BIA'), h('span', { class: 'brand-name' }, 'BIA Tool')),
        status,
        navToggle,
        h('nav', { 'aria-label': 'Main', class: 'site-nav' }, navList)
      )
    ),
    h('div', { id: 'banners', class: 'banners' }),
    main,
    h(
      'footer',
      { class: 'site-footer' },
      h('div', { class: 'footer-inner' }, h('p', { class: 'disclaimer' }, h('strong', {}, 'Disclaimer. '), DISCLAIMER), h('p', { class: 'muted' }, 'BIA Tool · MIT licence · No data leaves your browser.'))
    ),
    h('div', { id: 'toast-region', class: 'toast-region', role: 'status', 'aria-live': 'polite' })
  );

  onStatus(({ kind, text }) => {
    status.textContent = text;
    status.className = `save-status status-${kind}`;
    if (kind === 'error' && text.includes('storage')) storageBanner();
    else if (kind === 'saved') hideBanner('storage');
  });
}

function storageBanner() {
  showBanner('storage', {
    kind: 'error',
    text: 'Your browser storage is full or unavailable, so changes are not being saved. Export a JSON backup to keep your work.',
    actions: [{ label: 'Export JSON', onClick: exportJson }]
  });
}

function setActiveNav(key) {
  const navKey = key === 'editor' ? 'processes' : key;
  for (const a of navList.querySelectorAll('a')) {
    if (a.dataset.key === navKey) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

const VIEWS = {
  dashboard: renderDashboard,
  processes: renderProcesses,
  editor: renderEditor,
  organization: renderOrganization,
  settings: renderSettings,
  about: renderAbout,
  notfound: (container) => {
    container.append(h('div', { class: 'page-header' }, h('h1', { tabindex: '-1', id: 'page-title' }, 'Page not found')), h('p', {}, h('a', { href: '#/dashboard' }, 'Go to the dashboard')));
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
  setActiveNav(route.key);
  document.title = `${TITLES[route.key] || 'Not found'} – BIA Tool`;
  if (focus) {
    const title = main.querySelector('#page-title');
    (title || main).focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

async function onHashChange() {
  const hash = location.hash || '#/dashboard';
  if (current.view && current.view.canLeave && hash !== routerState.hash) {
    const ok = await current.view.canLeave();
    if (!ok) {
      history.replaceState(null, '', routerState.hash);
      return;
    }
  }
  routerState.hash = location.hash || '#/dashboard';
  renderRoute(parseRoute(hash));
}

function start() {
  const root = document.getElementById('app');
  initStore();
  buildShell(root);

  const err = getLoadError();
  if (!isStorageOk() || err === 'unavailable') storageBanner();
  if (err === 'corrupt') {
    showBanner('corrupt', {
      kind: 'warning',
      text: 'Saved data in this browser could not be read and was ignored. The tool started with empty data.',
      actions: [{ label: 'Dismiss', onClick: () => hideBanner('corrupt') }]
    });
  }

  subscribe((state, meta) => {
    if (meta.storageOnly) {
      if (current.view && current.view.onSaved) current.view.onSaved();
      return;
    }
    if (meta.source && meta.source === current.key) {
      if (current.view && current.view.onExternal) current.view.onExternal();
      return;
    }
    renderRoute(current.route, { focus: false });
  });

  window.addEventListener('hashchange', onHashChange);
  window.addEventListener('beforeunload', (e) => {
    if (current.view && current.view.isDirty && current.view.isDirty()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  routerState.hash = location.hash || '#/dashboard';
  renderRoute(parseRoute(routerState.hash), { focus: false });
}

start();
