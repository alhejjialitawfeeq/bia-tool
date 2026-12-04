// Boot guard: a classic script that runs before any ES module (index.html).
//
// GitHub Pages caches files for up to ~10 minutes and ignores the ?v= query,
// so during a deploy a browser can get an OLD module under a NEW url (or the
// reverse, when a tab opened before a deploy lazily imports a module). Mixing
// versions breaks imports ("does not provide an export named …"). This file:
//  1. compares the loaded build (<html data-version>) with version.json,
//     fetched with cache: 'no-store'; if they differ, it shows "A new version
//     is available — reloading…" and reloads once;
//  2. catches module load/link failures, refreshes the cached module files and
//     reloads once (sessionStorage stops loops);
//  3. if that does not help, shows a friendly bilingual message, never the raw
//     error. js/safe-import.js uses the same functions for dynamic imports.
// Not an ES module on purpose: it must work even when the module graph fails.
(function () {
  'use strict';

  var html = document.documentElement;
  var VERSION = html.getAttribute('data-version') || '';
  var GUARD_KEY = 'bia-tool-reload';
  var started = false;

  var TEXT = {
    en: {
      newVersion: 'A new version is available — reloading…',
      failed: "Couldn't load this feature. Please refresh the page (Ctrl+Shift+R).",
      refresh: 'Refresh'
    },
    ar: {
      newVersion: 'يتوفر إصدار جديد — جارٍ إعادة التحميل…',
      failed: 'تعذّر تحميل هذه الميزة. يُرجى تحديث الصفحة (\u2066Ctrl+Shift+R\u2069).',
      refresh: 'تحديث'
    }
  };

  function lang() {
    var l = null;
    try {
      l = window.localStorage.getItem('bia-tool-lang');
    } catch (e) {
      /* ignore */
    }
    if (l !== 'ar' && l !== 'en') l = html.getAttribute('lang') === 'ar' || /^ar\b/i.test(navigator.language || '') ? 'ar' : 'en';
    return l;
  }

  function text(key) {
    return TEXT[lang()][key];
  }

  /** True for errors that mean a module file could not be loaded or linked (stale or mixed versions). */
  function isModuleLoadError(err) {
    var msg = typeof err === 'string' ? err : err && err.message ? String(err.message) : String(err || '');
    return /does not provide an export named|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unexpected token|Cannot use import statement|is not a valid JavaScript MIME type|Failed to load module script|doesn't provide an export named|import not found/i.test(msg);
  }

  function readGuard() {
    try {
      return JSON.parse(window.sessionStorage.getItem(GUARD_KEY) || '{}') || {};
    } catch (e) {
      return {};
    }
  }

  /** Records one reload for `reason`; false when this tab already reloaded for it (no loops). */
  function claimReload(reason) {
    var g = readGuard();
    var key = VERSION + '|' + reason;
    if (g[key]) return false;
    g[key] = Date.now();
    try {
      window.sessionStorage.setItem(GUARD_KEY, JSON.stringify(g));
    } catch (e) {
      return false; // without sessionStorage we cannot guard against loops: never auto-reload
    }
    return true;
  }

  /** Every versioned file the page uses: the import map, the stylesheet and this script. */
  function versionedUrls() {
    var urls = [];
    var map = document.querySelector('script[type="importmap"]');
    if (map) {
      try {
        var imports = JSON.parse(map.textContent).imports || {};
        for (var k in imports) if (Object.prototype.hasOwnProperty.call(imports, k)) urls.push(imports[k]);
      } catch (e) {
        /* ignore */
      }
    }
    var links = document.querySelectorAll('link[rel="stylesheet"][href], script[src]');
    for (var i = 0; i < links.length; i++) urls.push(links[i].getAttribute('href') || links[i].getAttribute('src'));
    return urls;
  }

  /** Re-downloads every versioned file so the browser cache holds the current copies. */
  function refreshCaches() {
    if (!window.fetch) return Promise.resolve();
    var all = Promise.all(
      versionedUrls().map(function (u) {
        return fetch(u, { cache: 'reload', credentials: 'same-origin' }).catch(function () {});
      })
    );
    return Promise.race([all, new Promise(function (r) { setTimeout(r, 5000); })]);
  }

  function showBanner(message, withButton) {
    var el = document.getElementById('bia-boot-banner');
    if (!el) {
      el = document.createElement('div');
      el.id = 'bia-boot-banner';
      el.className = 'boot-banner';
      el.setAttribute('role', 'status');
      el.setAttribute('dir', lang() === 'ar' ? 'rtl' : 'ltr');
      (document.body || html).appendChild(el);
    }
    el.textContent = '';
    var p = document.createElement('span');
    p.textContent = message;
    el.appendChild(p);
    if (withButton) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'btn btn-primary';
      b.textContent = text('refresh');
      b.addEventListener('click', function () {
        refreshCaches().then(function () {
          window.location.reload();
        });
      });
      el.appendChild(b);
    }
    return el;
  }

  function reloadNow() {
    return refreshCaches().then(function () {
      window.location.reload();
      return new Promise(function () {}); // the page is going away
    });
  }

  /**
   * A module failed to load: reload once with fresh files. Resolves true when
   * a reload has started, false when this tab already tried (show the message).
   */
  function recover(reason) {
    if (!claimReload(reason || 'module')) return Promise.resolve(false);
    showBanner(text('newVersion'), false);
    reloadNow();
    return Promise.resolve(true);
  }

  /** The friendly message, in the page language, with a Refresh button. */
  function showFailure() {
    var el = showBanner(text('failed'), true);
    el.className = 'boot-banner boot-banner-error';
    el.setAttribute('role', 'alert');
    return el;
  }

  /** { current, server, stale }. Network errors or file:// count as "not stale". */
  function checkVersion() {
    if (!window.fetch || !VERSION || location.protocol === 'file:') return Promise.resolve({ current: VERSION, server: null, stale: false });
    return fetch('version.json?t=' + Date.now(), { cache: 'no-store', credentials: 'same-origin' })
      .then(function (r) {
        return r.ok ? r.json() : null;
      })
      .then(function (j) {
        var server = j && typeof j.version === 'string' ? j.version : null;
        return { current: VERSION, server: server, stale: Boolean(server) && server !== VERSION };
      })
      .catch(function () {
        return { current: VERSION, server: null, stale: false };
      });
  }

  /** A newer build is on the server: say so and reload once for that build. */
  function reloadForNewVersion(server) {
    if (!claimReload('version:' + server)) return false;
    showBanner(text('newVersion'), false);
    reloadNow();
    return true;
  }

  // The first (static) module graph failed to load or link: nothing else can help.
  function onBootFailure(err) {
    if (started) return;
    recover('boot').then(function (reloading) {
      if (!reloading) showFailure();
    });
    void err;
  }

  window.addEventListener(
    'error',
    function (e) {
      var t = e && e.target;
      // a module file that could not be fetched (fires on the <script>, seen in the capture phase)
      if (t && t.tagName === 'SCRIPT' && t.type === 'module') return onBootFailure(new Error('Failed to load module script'));
      // a module that loaded but could not be linked (e.g. a missing export)
      if (e && isModuleLoadError(e.message || e.error)) {
        if (!started) {
          e.preventDefault && e.preventDefault();
          onBootFailure(e.error || e.message);
        }
      }
    },
    true
  );

  window.BIA_BOOT = {
    version: VERSION,
    isModuleLoadError: isModuleLoadError,
    checkVersion: checkVersion,
    reloadForNewVersion: reloadForNewVersion,
    recover: recover,
    showFailure: showFailure,
    showBanner: showBanner,
    text: text,
    /** Called by app.js once the first screen has rendered. */
    markStarted: function () {
      started = true;
    }
  };

  // On every start: is this page older than the deployed site?
  checkVersion().then(function (v) {
    if (v.stale) reloadForNewVersion(v.server);
  });
})();
