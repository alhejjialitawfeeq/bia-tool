// Browser smoke test (Playwright + node:test). Run: npm run test:e2e
// Needs a Chromium for Playwright 1.63 (CI: npx playwright install --with-deps chromium).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, devices } from 'playwright';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json' };

let server;
let base;
let browser;

before(async () => {
  server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = join(root, path === '/' ? 'index.html' : path);
    try {
      if (!file.startsWith(root) || !(await stat(file)).isFile()) throw new Error('not found');
      res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' });
      res.end(await readFile(file));
    } catch (e) {
      res.writeHead(404);
      res.end('not found');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  server?.close();
});

async function freshPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, reducedMotion: 'reduce', ...opts });
  const page = await ctx.newPage();
  const problems = [];
  const requests = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('request', (r) => requests.push(r.url()));
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`);
  });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-init')) {
      sessionStorage.setItem('e2e-init', '1');
      localStorage.clear();
      localStorage.setItem('bia-tool-tour-seen', '1');
    }
  });
  return { ctx, page, problems, requests };
}

test('first visit loads the sample BIA; process, PDF and language switch work', async () => {
  const { ctx, page, problems, requests } = await freshPage();
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('.findings-list li');

  // Sample company on the first visit
  assert.match(await page.locator('#banner-sample').innerText(), /Sample company \(illustrative\)\. Try anything/);
  // One compact sample banner carries "Start your own BIA" (no second button in the page header)
  assert.equal(await page.locator('#banner-sample button.btn-primary').innerText(), 'Start my own BIA');
  assert.equal(await page.locator('#banner-sample [data-action="sample-reset"]').count(), 0, 'Reset sample only once the sample was changed');
  assert.equal(await page.locator('.page-header #start-own-bia').count(), 0);
  // Round 6: no KPI tiles; Key findings lead the page
  assert.equal(await page.locator('.kpi').count(), 0);
  assert.match(await page.locator('.findings-list li').first().innerText(), /^Recover Shipment Dispatch & Fleet Routing first/);

  // Versioned ES modules, no external requests, jsPDF not loaded yet
  assert.ok(requests.some((u) => /\/js\/engine\.js\?v=/.test(u)), 'modules are loaded with ?v=');
  assert.ok(requests.every((u) => u.startsWith(base)), 'no external requests');
  assert.ok(!requests.some((u) => u.includes('jspdf')), 'jsPDF is lazy-loaded');

  // Open a process
  await page.click('.heatmap a >> nth=0');
  await page.waitForSelector('.why-tier');
  assert.match(await page.locator('.why-tier').innerText(), /Priority T1: Operational impact becomes Major at 4h, so recover within 1h\./);

  // Export PDF (< 2 MB) from the Report page (Round 5)
  await page.goto(`${base}#/report`);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#export-report')]);
  const path = await download.path();
  const size = (await stat(path)).size;
  assert.ok(size < 2 * 1024 * 1024, `PDF is ${size} bytes`);
  assert.match(download.suggestedFilename(), /^bia-report-najd-horizon-logistics-co-\d{4}-\d{2}-\d{2}\.pdf$/);

  // Switch language (persists after reload)
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => document.documentElement.dir === 'rtl');
  await page.reload();
  await page.waitForSelector('#export-report');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'ar');
  assert.match(await page.locator('#page-title').innerText(), /التقرير/);

  assert.deepEqual(problems, []);
  await ctx.close();
});

test('a new process keeps its id after the first save (Duplicate does not reopen an empty form)', async () => {
  const { ctx, page, problems } = await freshPage();
  await page.goto(`${base}#/processes/new`);
  await page.fill('#f-name', 'E2E process');
  await page.fill('#f-department', 'QA');
  await page.fill('#f-owner', 'Tester');
  await page.waitForFunction(() => !location.hash.endsWith('/new'));
  await page.click('main button:has-text("Duplicate")');
  await page.waitForTimeout(300);
  assert.equal(await page.inputValue('#f-name'), 'E2E process');
  const names = await page.evaluate(() => JSON.parse(localStorage.getItem('bia-tool-v1')).processes.map((p) => p.name));
  assert.ok(names.includes('E2E process') && names.includes('E2E process (copy)'));
  assert.equal(names.filter((n) => n.startsWith('E2E')).length, 2);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Quick add: Add process opens the wizard; answers fill the matrix and save', async () => {
  const { ctx, page, problems } = await freshPage();
  await page.goto(`${base}#/processes`);
  await page.waitForSelector('.page-header');
  await page.click('main .page-header #add-process');
  await page.waitForFunction(() => location.hash === '#/processes/quick');
  assert.match(await page.locator('.wiz-progress').innerText(), /Step 1 of 4/);

  // Step 1: required fields are checked before moving on
  await page.click('#wiz-next');
  assert.match(await page.locator('.wiz-errors').innerText(), /required/i);
  await page.fill('#wiz-name', 'Online orders');
  await page.fill('#wiz-department', 'Sales');
  await page.fill('#wiz-owner', 'Sales Manager');
  await page.click('label.chip:has-text("Sales & payments")');
  await page.click('#wiz-next');

  // Step 2: template answers are pre-filled; questions use plain durations
  assert.match(await page.locator('.wiz-progress').innerText(), /Step 2 of 4/);
  assert.match(await page.locator('.wiz-q legend').nth(1).innerText(), /If this process stopped for 4 hours, how bad would it be overall\?/);
  assert.equal(await page.locator('input[name="wiz-q-1"]:checked').inputValue(), '4');
  // Raise the first answer to 5: later answers follow, lower choices are disabled
  await page.check('input[name="wiz-q-0"][value="5"]');
  assert.equal(await page.locator('input[name="wiz-q-1"]:checked').inputValue(), '5');
  assert.ok(await page.locator('input[name="wiz-q-1"][value="4"]').isDisabled());
  // Lower it again to 3 (keyboard: arrow keys move within the radio group)
  await page.check('input[name="wiz-q-0"][value="3"]');
  await page.check('input[name="wiz-q-1"][value="4"]');
  // Areas: keep only Financial and Customer
  await page.uncheck('input[name="wiz-area"][value="reputational"]');
  await page.click('#wiz-next');

  // Step 3: template dependencies are selected; remove one, add one
  assert.match(await page.locator('.wiz-progress').innerText(), /Step 3 of 4/);
  await page.click('.chip-toggle:has-text("Point of sale (POS)")');
  await page.selectOption('.wiz-dep-add select', 'facilities');
  await page.fill('.wiz-dep-add input', 'Head office');
  await page.keyboard.press('Enter');
  await page.click('#wiz-next');

  // Step 4: result and RPO
  assert.match(await page.locator('.wiz-progress').innerText(), /Step 4 of 4: Summary/);
  assert.deepEqual(await page.locator('#wiz-summary .summary-value').allInnerTexts(), ['4h', '1h', 'T1 Critical']);
  assert.equal(
    await page.locator('.wiz-card .why-tier').innerText(),
    'Why this priority? Priority T1: Financial impact becomes Major and Customer impact becomes Major at 4h, so recover within 1h.'
  );
  await page.check('input[name="wiz-rpo"][value="1"]');
  await page.click('#wiz-save');
  await page.waitForFunction(() => location.hash === '#/processes');

  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bia-tool-v1')).processes.find((p) => p.name === 'Online orders'));
  assert.deepEqual(saved.ratings.financial, [3, 4, 5, 5, 5, 5, 5]);
  assert.deepEqual(saved.ratings.customer, [3, 4, 5, 5, 5, 5, 5]);
  // unselected: 1, except the template profile (Sales & payments: operational = overall − 1)
  assert.deepEqual(saved.ratings.reputational, [1, 1, 1, 1, 1, 1, 1]);
  assert.deepEqual(saved.ratings.operational, [2, 3, 4, 4, 4, 4, 4]);
  assert.deepEqual(saved.ratings.legal, [1, 1, 1, 1, 1, 1, 1]);
  assert.equal(saved.rpoHours, 1);
  assert.deepEqual(saved.dependencies.itSystems, ['Payment gateway']);
  assert.deepEqual(saved.dependencies.facilities, ['Head office']);
  assert.deepEqual(saved.dependencies.suppliers, ['Bank', 'Payment provider']);

  // The Methodology page explains how Quick add fills the matrix
  await page.goto(`${base}#/about`);
  assert.match(await page.locator('#about-quick').innerText(), /^Quick add: .*the other categories are rated 1/);

  // The detailed form is still reachable for a new process
  await page.goto(`${base}#/processes/new`);
  await page.waitForSelector('#f-name');
  assert.match(await page.locator('#page-title').innerText(), /detailed form/);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Quick add in Arabic on a phone: Save & add another and Open the detailed form', async () => {
  const { ctx, page, problems } = await freshPage({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('.findings-list li');
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => /النتائج/.test(document.getElementById('page-title')?.textContent || ''));
  await page.goto(`${base}#/processes/quick`);
  await page.waitForSelector('#wiz-name');
  assert.match(await page.locator('.wiz-progress').innerText(), /الخطوة 1 من 4/);
  const fill = async (name) => {
    await page.fill('#wiz-name', name);
    await page.fill('#wiz-department', 'الموارد البشرية');
    await page.fill('#wiz-owner', 'مدير الموارد البشرية');
    await page.click('label.chip:has-text("الرواتب")');
    // keyboard only from here: Next buttons are focusable and activate with Enter
    await page.focus('#wiz-next');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.wiz-q');
    assert.match(await page.locator('.wiz-q legend').first().innerText(), /إذا توقفت هذه العملية لمدة ساعة واحدة/);
    const sw = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(sw <= 360, `wizard scrolls sideways (${sw})`);
    // D6: the impact step stays under 1.5 phone screens
    const ratio = await page.evaluate(() => document.querySelector('.wiz-card').getBoundingClientRect().height / innerHeight);
    assert.ok(ratio < 1.5, `impact step is ${ratio.toFixed(2)} screens tall`);
    await page.click('#wiz-next');
    await page.click('#wiz-skip');
    await page.waitForSelector('#wiz-summary');
  };
  await fill('رواتب الشهر');
  await page.click('#wiz-save-another');
  await page.waitForFunction(() => document.querySelector('.wiz-progress')?.textContent.includes('1'));
  assert.equal(await page.inputValue('#wiz-name'), '');
  await fill('رواتب المكافآت');
  await page.click('#wiz-advanced'); // "Open the detailed form" (Summary only)
  await page.waitForFunction(() => /^#\/processes\/[0-9a-f-]{36}$/.test(location.hash));
  await page.waitForSelector('#f-name');
  assert.equal(await page.inputValue('#f-name'), 'رواتب المكافآت');
  const names = await page.evaluate(() => JSON.parse(localStorage.getItem('bia-tool-v1')).processes.map((p) => p.name));
  assert.ok(names.includes('رواتب الشهر') && names.includes('رواتب المكافآت'));
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Round 3 / Part A regressions: no stray "null", error pill on a blank form, Arabic digits, tour language', async () => {
  const { ctx, page, problems } = await freshPage();
  await page.goto(`${base}#/organization`);
  await page.waitForSelector('#org-name');
  assert.ok(!/\bnull\b/.test(await page.locator('main').innerText()), 'no stray "null" on Organization');

  // A blank Advanced form has errors: the pill says so at once (not "Saved")
  await page.goto(`${base}#/processes/new`);
  await page.waitForSelector('#f-name');
  assert.match(await page.locator('#save-status').innerText(), /Not saved – 3 to fix/);

  // Arabic-Indic digits in a numeric field become Western digits and are saved
  await page.fill('#f-name', 'Digits test');
  await page.fill('#f-department', 'QA');
  await page.fill('#f-owner', 'Tester');
  await page.click('#tab-objectives');
  await page.locator('#f-rpoHours').pressSequentially('٢٤');
  assert.equal(await page.inputValue('#f-rpoHours'), '24');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('bia-tool-v1') || '{}').processes?.some((p) => p.name === 'Digits test' && p.rpoHours === 24));
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('first visit with an Arabic browser starts in Arabic; the tour can switch language', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-SA', reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  await page.goto(base);
  await page.waitForSelector('#home-tour');
  assert.equal(await page.locator('dialog.tour[open]').count(), 0, 'Round 5: the tour never opens by itself');
  await page.click('#home-tour');
  await page.waitForSelector('dialog.tour[open]');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'ar');
  await page.click('dialog.tour .tour-lang-btn[lang="en"]');
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  await page.waitForFunction(() => /Welcome/.test(document.querySelector('dialog.tour .dialog-title')?.textContent || ''));
  assert.equal(await page.locator('dialog.tour[open]').count(), 1, 'tour stays open');
  await page.click('dialog.tour .tour-lang-btn[lang="ar"]');
  await page.waitForFunction(() => document.documentElement.dir === 'rtl');
  assert.equal(await page.evaluate(() => localStorage.getItem('bia-tool-lang')), 'ar');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Home is the landing page: hero, stepper from the data, numbered nav and Next step bars', async () => {
  for (const lang of ['en', 'ar']) {
    const { ctx, page, problems } = await freshPage();
    await page.addInitScript((l) => localStorage.setItem('bia-tool-lang', l), lang);
    await page.goto(base);
    await page.waitForSelector('.home-steps .step');
    assert.match(await page.locator('#page-title').innerText(), lang === 'en' ? /^Business Impact Analysis Tool$/ : /^أداة تحليل أثر الأعمال$/);
    // Round 7: the header menu holds no step links (the stepper is the one step navigation), only Home
    assert.deepEqual(await page.locator('.nav-list a').evaluateAll((as) => as.map((a) => a.getAttribute('href'))), ['#/home']);
    // Round 6: "How it works" explains the four steps with plain numbers (no ticks, no buttons)
    assert.deepEqual((await page.locator('.home-steps .step-num').allTextContents()).map((x) => x.trim()), ['1', '2', '3', '4']);
    assert.equal(await page.locator('.home-steps .step.done, .home-steps button').count(), 0);
    assert.match(await page.locator('#header-author').innerText(), lang === 'en' ? /by Ali Alhejji/ : /علي آل حجي/);
    // Step footers follow the workflow (Round 5)
    await page.goto(`${base}#/organization`);
    await page.waitForSelector('#step-footer #step-next[href="#/processes"]');
    await page.goto(`${base}#/processes`);
    await page.waitForSelector('#step-footer #step-next[href="#/dashboard"]');
    await page.goto(`${base}#/dashboard`);
    await page.waitForSelector('#step-footer #step-next[href="#/report"]');
    assert.match(await page.locator('#page-title').innerText(), lang === 'en' ? /^Results$/ : /^النتائج$/);
    // "See a sample analysis" goes to the Results dashboard
    await page.goto(`${base}#/home`);
    await page.click('#home-sample');
    await page.waitForSelector('.findings-list li');
    assert.deepEqual(problems, []);
    await ctx.close();
  }
});

test('tour: the Home link starts it; it spotlights each step (English and Arabic)', async () => {
  for (const lang of ['en', 'ar']) {
    const { ctx, page, problems } = await freshPage();
    await page.addInitScript((l) => {
      if (!sessionStorage.getItem('e2e-tour')) {
        sessionStorage.setItem('e2e-tour', '1');
        localStorage.removeItem('bia-tool-tour-seen');
        localStorage.setItem('bia-tool-lang', l);
      }
    }, lang);
    await page.goto(base);
    await page.waitForSelector('#home-tour');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('dialog.tour').count(), 0, 'no auto-start (Round 5)');
    await page.click('#home-tour');
    await page.waitForSelector('dialog.tour[open][data-step="welcome"]');
    assert.ok(await page.locator('dialog.tour .tour-contacts').isVisible(), 'author links in step 1');
    const seen = [];
    for (const id of ['welcome', 'steps', 'why', 'findings', 'undo', 'report', 'start']) {
      await page.waitForSelector(`dialog.tour[open][data-step="${id}"]`);
      await page.waitForFunction(() => !document.querySelector('dialog.tour .tour-hole').hidden);
      seen.push(await page.evaluate(() => location.hash.replace(/\/[0-9a-f-]{36}$/, '/:id')));
      await page.click('dialog.tour .tour-next');
    }
    assert.deepEqual(seen, ['#/home', '#/organization', '#/processes/:id', '#/dashboard', '#/dashboard', '#/report', '#/home']);
    await page.waitForFunction(() => !document.querySelector('dialog.tour'));
    assert.equal(await page.evaluate(() => localStorage.getItem('bia-tool-tour-seen')), '1');
    assert.deepEqual(problems, []);
    await ctx.close();
  }
});

test('tour on a phone: no auto-start and no floating chip; the Home link and Help offer it', async () => {
  const { ctx, page, problems } = await freshPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e-tour')) {
      sessionStorage.setItem('e2e-tour', '1');
      localStorage.removeItem('bia-tool-tour-seen');
    }
  });
  await page.goto(base);
  await page.waitForSelector('#home-tour');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('dialog.tour').count(), 0);
  assert.equal(await page.locator('#tour-chip').count(), 0);
  // Help in the phone menu
  await page.click('.nav-toggle');
  await page.click('.nav-help-btn[data-action="help-tour"]');
  await page.waitForSelector('dialog.tour[open][data-step="welcome"]');
  await page.click('dialog.tour .tour-skip');
  assert.equal(await page.evaluate(() => localStorage.getItem('bia-tool-tour-seen')), '1');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Arabic UI: Export opens the Arabic print report (real Arabic text, A4, charts as images)', async () => {
  const { ctx, page, problems } = await freshPage();
  await page.addInitScript(() => {
    localStorage.setItem('bia-tool-lang', 'ar');
    window.print = () => {
      window.top.__printed = (window.top.__printed || 0) + 1;
    };
  });
  await page.goto(`${base}#/report`);
  await page.waitForSelector('#export-report');
  assert.match(await page.locator('#export-report').innerText(), /تنزيل التقرير/);
  assert.match(await page.locator('#pdf-note').innerText(), /PDF/);
  assert.equal(await page.locator('.pdf-note').count(), 1, 'only the short note, no long jsPDF notice');
  await page.click('#export-report');
  await page.waitForFunction(() => window.__printed === 1);
  const frame = page.frameLocator('#bia-print-frame');
  const html = await page.evaluate(() => document.getElementById('bia-print-frame').srcdoc);
  assert.match(html, /<html lang="ar" dir="rtl">/);
  assert.match(html, /size: A4/);
  assert.match(await frame.locator('h1').innerText(), /^تقرير تحليل أثر الأعمال$/);
  assert.ok((await frame.locator('img.chart').count()) >= 2, 'charts rendered as images');
  for (const h of ['الملخص التنفيذي', 'المنهجية', 'الملحق أ: صحائف العمليات', 'سجل الإصدار والاعتماد']) {
    assert.ok(html.includes(h), `report has "${h}"`);
  }
  // Printed with the bundled Arabic font: the PDF embeds IBM Plex Sans Arabic
  const pdfPage = await ctx.newPage();
  await pdfPage.goto(`${base}index.html#/home`);
  await pdfPage.setContent(html, { waitUntil: 'load' });
  await pdfPage.evaluate(() => document.fonts.ready);
  const pdf = await pdfPage.pdf({ preferCSSPageSize: true });
  assert.ok(pdf.includes('IBMPlexSansArabic'), 'Arabic font embedded in the printed PDF');
  // The English PDF is under "Other formats" on the Report page (Round 5)
  await page.click('#report-other > summary');
  assert.ok(await page.locator('#report-pdf-en').isVisible());
  assert.deepEqual(problems, []);
  await ctx.close();
});

// Phones cannot print from an iframe: the Arabic report opens in a new tab
// (opened in the tap, before any await), with a print button that is hidden
// when printed. Chromium with a phone profile stands in for Android Chrome.
const PHONE = { ...devices['Pixel 7'], acceptDownloads: true, reducedMotion: 'reduce' };
const IPHONE = { ...devices['iPhone 14'], acceptDownloads: true, reducedMotion: 'reduce' };
delete PHONE.defaultBrowserType;
delete IPHONE.defaultBrowserType;

test('phone, Arabic UI: Download report opens the report in a new tab and prints there', async () => {
  const { ctx, page, problems } = await freshPage(PHONE);
  await page.addInitScript(() => {
    localStorage.setItem('bia-tool-lang', 'ar');
    window.print = () => {
      window.__framePrinted = true; // the desktop iframe path must not run
    };
    const open = window.open;
    window.open = (...args) => {
      const w = open.apply(window, args);
      if (w)
        w.print = () => {
          window.__tabPrinted = (window.__tabPrinted || 0) + 1;
        };
      return w;
    };
  });
  await page.goto(`${base}#/report`);
  await page.waitForSelector('#export-report');
  const [tab] = await Promise.all([ctx.waitForEvent('page'), page.tap('#export-report')]);
  await page.waitForFunction(() => window.__tabPrinted === 1);
  assert.equal(await page.locator('#bia-print-frame').count(), 0, 'no iframe on phones');
  assert.equal(await page.evaluate(() => window.__framePrinted), undefined);
  assert.equal(await tab.evaluate(() => document.documentElement.dir), 'rtl');
  assert.match(await tab.locator('h1').innerText(), /^تقرير تحليل أثر الأعمال$/);
  assert.ok((await tab.locator('img.chart').count()) >= 2, 'charts rendered as images');
  assert.ok(await tab.evaluate(() => document.fonts.check("12px 'IBM Plex Sans Arabic'", 'عربي')), 'Arabic font loaded');
  // the visible print button prints again (in case auto-print did not fire) ...
  const btn = tab.locator('#bia-print-btn');
  assert.equal(await btn.innerText(), 'طباعة / حفظ PDF');
  assert.ok(await btn.isVisible());
  await btn.tap();
  await page.waitForFunction(() => window.__tabPrinted === 2);
  // ... and is not part of the printed page
  await tab.emulateMedia({ media: 'print' });
  assert.equal(await btn.isVisible(), false);
  // step 4 "Export the report" counts as done
  assert.equal(await page.evaluate(() => localStorage.getItem('bia-tool-exported')), '1');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('phone, Arabic UI: pop-up blocked shows a message in Arabic and English and offers the English PDF', async () => {
  const { ctx, page, problems } = await freshPage(PHONE);
  await page.addInitScript(() => {
    localStorage.setItem('bia-tool-lang', 'ar');
    window.open = () => null; // a pop-up blocker
  });
  await page.goto(`${base}#/report`);
  await page.waitForSelector('#export-report');
  await page.tap('#export-report');
  const dlg = page.locator('dialog[open]');
  await dlg.waitFor();
  const text = await dlg.innerText();
  assert.match(text, /منع المتصفح فتح التقرير في تبويب جديد/);
  assert.match(text, /The browser blocked the report from opening in a new tab/);
  const [download] = await Promise.all([page.waitForEvent('download'), dlg.locator('[data-action="popup-pdf-en"]').tap()]);
  assert.match(download.suggestedFilename(), /^bia-report-.*\.pdf$/);
  assert.equal(await page.locator('dialog[open]').count(), 0, 'the message closes');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('iPhone: the English PDF opens in a new tab (opened in the tap)', async () => {
  const { ctx, page, problems } = await freshPage(IPHONE);
  await page.goto(`${base}#/report`);
  await page.waitForSelector('#export-report');
  const [tab] = await Promise.all([ctx.waitForEvent('page'), page.tap('#export-report')]);
  // headless Chromium has no PDF viewer: the PDF sent to the tab arrives as a download there
  const pdf = await tab.waitForEvent('download');
  assert.ok(pdf.url().startsWith(`blob:${base.replace(/\/$/, '')}`), pdf.url());
  assert.ok((await readFile(await pdf.path())).subarray(0, 5).toString() === '%PDF-', 'a PDF');
  assert.match(await page.locator('.toast').last().innerText(), /PDF/);
  assert.deepEqual(problems, []);
  await ctx.close();
});

// `--font` is a system-font stack, so text width depends on the host's fonts
// (e.g. DejaVu Sans on Ubuntu CI is wider than Inter). The "wide text" pass adds
// letter-spacing so a layout that only fits with a narrow font fails everywhere.
const WIDE_TEXT = '* { letter-spacing: 0.06em !important; }';

test('nothing is clipped at 360 px and 390 px (English and Arabic)', async () => {
  for (const lang of ['en', 'ar'])
  for (const width of [360, 390]) {
    for (const wide of [false, true]) {
      const { ctx, page } = await freshPage({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });
      await page.addInitScript((l) => localStorage.setItem('bia-tool-lang', l), lang);
      if (wide) {
        await page.addInitScript((css) => {
          document.addEventListener('DOMContentLoaded', () => {
            const style = document.createElement('style');
            style.textContent = css;
            document.head.append(style);
          });
        }, WIDE_TEXT);
      }
      await page.goto(`${base}#/dashboard`);
      await page.waitForSelector('.findings-list li');
      const label = (route) => `${lang} ${route} at ${width}px${wide ? ' (wide text)' : ''}`;
      // Round 5 / Part G: the header, stepper, step footer, banners and toasts stay inside the screen
      const outside = () =>
        page.evaluate((w) => {
          const bad = [];
          for (const sel of ['.site-header', '.header-inner > *', '.stepper-nav', '#step-footer', '#step-footer .btn', '.banner', '.banner .btn', '#toast-region .toast']) {
            for (const el of document.querySelectorAll(sel)) {
              if (!el.getClientRects().length) continue;
              const r = el.getBoundingClientRect();
              if (r.left < -0.5 || r.right > w + 0.5) bad.push(`${sel} ${Math.round(r.left)}..${Math.round(r.right)}`);
            }
          }
          return bad;
        }, width);
      for (const route of ['#/home', '#/dashboard', '#/processes', '#/processes/quick', '#/processes/new', '#/processes/00000000-0000-4000-8000-000000000001', '#/organization', '#/settings', '#/about', '#/report']) {
        await page.goto(base + route);
        await page.waitForTimeout(250);
        const sw = await page.evaluate(() => document.documentElement.scrollWidth);
        assert.ok(sw <= width, `${label(route)} scrolls sideways (${sw})`);
        assert.deepEqual(await outside(), [], label(route));
        assert.doesNotMatch(await page.locator('main').innerText(), /\b(null|undefined)\b/, `${label(route)}: stray "null" text`);
        const headerH = await page.evaluate(() => document.querySelector('.header-inner').getBoundingClientRect().height);
        assert.ok(headerH <= 80, `${label(route)}: the header wraps (${headerH}px)`);
        const bannerH = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('.banner-info')].map((b) => b.getBoundingClientRect().height)));
        assert.ok(bannerH <= 56, `${label(route)}: banner taller than 56px (${bannerH})`);
      }
      // An Undo toast sits above the sticky step footer
      await page.goto(`${base}#/processes`);
      await page.waitForSelector('.prioritized-table tbody tr');
      await page.locator('.row-more').first().click();
      await page.click('.menu:not([hidden]) [data-action="delete"]');
      await page.waitForSelector('#toast-region .toast .toast-action');
      await page.waitForTimeout(150);
      assert.deepEqual(await outside(), [], label('undo toast'));
      const overlap = await page.evaluate(() => {
        const a = document.querySelector('#toast-region .toast').getBoundingClientRect();
        const b = document.getElementById('step-footer').getBoundingClientRect();
        return !(a.bottom <= b.top || a.top >= b.bottom || a.right <= b.left || a.left >= b.right);
      });
      assert.equal(overlap, false, `${label('undo toast')}: the toast covers the step footer`);
      await ctx.close();
    }
  }
});

test('Round 3 / Part C: retail bank demo, Arabic demo text, approval rules, tier thresholds', async () => {
  const { ctx, page, problems } = await freshPage();
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('.findings-list li');
  // Round 5: the demos are under Advanced settings → Your data
  await page.goto(`${base}#/settings`);
  await page.click('#s-data-sec > summary');
  await page.click('#set-demo-bank');
  assert.equal(await page.locator('dialog[open]').count(), 0, 'Round 5: no question');
  await page.waitForFunction(() => /Card payments \(mada\) authorisation/.test(document.querySelector('.findings-list')?.textContent || ''));
  const findings = await page.locator('.findings-list').innerText();
  assert.match(findings, /Single points of failure: .*Core banking system/);
  assert.match(findings, /Recovery capability gap/);
  assert.match(await page.locator('#banner-sample').innerText(), /Sample company/);
  // Switch to Arabic: the unedited demo is shown in Arabic
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => /مصرف الوادي/.test(document.querySelector('main')?.textContent || ''));
  assert.match(await page.locator('.findings-list').innerText(), /النظام المصرفي الأساسي/);
  // Back to English for the rest
  await page.click('.lang-btn[lang="en"]');
  await page.waitForFunction(() => /Al-Wadi Retail Bank/.test(document.querySelector('main')?.textContent || ''));

  // Approved needs name/role/date; a data change makes it a draft with a banner
  await page.goto(`${base}#/organization`);
  await page.waitForSelector('#ap-status', { state: 'attached' });
  // Round 5: the approval fields are folded away until opened
  assert.equal(await page.evaluate(() => document.getElementById('ap-details').open), false);
  await page.click('#ap-details > summary');
  // Round 6: the sample is "In review"; mark it approved to check the approval rules
  assert.equal(await page.inputValue('#ap-status'), 'review');
  await page.selectOption('#ap-status', 'approved');
  // Round 7: the sample approval record has no name or date, so fill the name
  await page.fill('#ap-approvedBy', 'Sample Approver');
  await page.fill('#ap-approverRole', '');
  await page.waitForSelector('#ap-approverRole-msg .field-error');
  await page.fill('#ap-approverRole', 'Chief Risk Officer');
  await page.fill('#ap-approvalDate', '2000-01-01');
  await page.waitForSelector('#ap-approvalDate-msg .field-warning');
  await page.fill('#org-location', 'Jeddah, Saudi Arabia');
  await page.waitForFunction(() => document.getElementById('ap-status')?.value === 'draft');
  // Round 6: one banner at a time – while the sample is loaded only the Try mode banner shows
  assert.equal(await page.locator('#banner-approval').count(), 0);
  assert.equal(await page.inputValue('#ap-status'), 'draft');
  assert.match(await page.locator('#ap-status option[value="draft"]').innerText(), /Draft \(changed since approval v1\.0\)/);

  // Tier thresholds: T1 up to 1h makes the 4h processes Tier 2
  await page.goto(`${base}#/settings`);
  await page.evaluate(() => { document.getElementById('s-tiers-sec').open = true; });
  await page.fill('#tier-1', '1');
  await page.fill('#tier-2', '0.5');
  await page.waitForSelector('#tier-msgs .field-error');
  await page.fill('#tier-2', '24');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('bia-tool-v1') || '{}').settings?.tierThresholds?.join() === '1,24,168');
  await page.goto(`${base}#/processes`);
  await page.waitForSelector('.prioritized-table .tier-badge');
  const tiers = await page.locator('.prioritized-table .tier-badge').evaluateAll((els) => [1, 2, 3, 4].map((n) => els.filter((e) => e.classList.contains(`tier-${n}`)).length).join(','));
  assert.equal(tiers, '1,3,2,0');
  await page.goto(`${base}#/settings`);
  await page.evaluate(() => { document.getElementById('s-tiers-sec').open = true; });
  await page.click('#tier-restore');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('bia-tool-v1') || '{}').settings?.tierThresholds?.join() === '4,24,168');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Round 3 / Part D: sample PDF from Data ▾, one-line footer, intro collapses after the first visit', async () => {
  const { ctx, page, problems } = await freshPage();
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('.findings-list li');
  // Round 5: no introduction card in Try mode (the Try mode banner explains), one line instead
  assert.equal(await page.locator('.card.hero').count(), 0, 'no introduction card in Try mode');
  await page.goto(`${base}#/settings`);
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('.jump-more a[href="#/home"]');
  assert.equal(await page.locator('.card.hero').count(), 0, 'one line after the first visit');
  // Footer: one line with a link to the full disclaimer
  assert.equal(await page.locator('.site-footer p').count(), 1);
  assert.match(await page.locator('.footer-line').innerText(), /^Educational\/portfolio tool — not a substitute for a professional BIA\. Data stays in your browser\. Read full disclaimer$/);
  await page.click('#footer-disclaimer');
  await page.waitForFunction(() => location.hash === '#/about');
  await page.waitForSelector('#a-disc');
  // Sample PDF from the Report page (Round 5), offered only once the user's own data is loaded (Round 6)
  await page.goto(`${base}#/report`);
  await page.waitForSelector('#export-report');
  assert.equal(await page.locator('#report-sample-pdf').count(), 0, 'not while the sample is loaded');
  await page.click('#banner-sample button.btn-primary');
  await page.waitForFunction(() => location.hash === '#/organization');
  await page.goto(`${base}#/report`);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#report-sample-pdf')]);
  assert.match(download.suggestedFilename(), /^bia-report-najd-horizon-logistics-co-\d{4}-\d{2}-\d{2}\.pdf$/);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Round 3 / Part E: Quick add with every template; switching template and Back keep the user\'s choices; dependency chips follow the language', async () => {
  const { ctx, page, problems } = await freshPage();
  const ids = ['customerService', 'payroll', 'itWebsite', 'salesPayments', 'warehouse', 'finance', 'healthcare'];
  for (const id of ids) {
    await page.goto(`${base}#/processes/quick`);
    await page.waitForSelector('#wiz-name');
    await page.fill('#wiz-name', `Tpl ${id}`);
    await page.fill('#wiz-department', 'Dept');
    await page.fill('#wiz-owner', 'Owner');
    await page.check(`input[name="wiz-template"][value="${id}"]`);
    await page.click('#wiz-next');
    await page.waitForSelector('.wiz-q');
    await page.click('#wiz-next');
    await page.waitForSelector('#wiz-dep-add');
    assert.ok((await page.locator('.chip-toggle').count()) > 0, `${id}: template dependencies shown`);
    await page.click('#wiz-next');
    await page.waitForSelector('#wiz-summary');
    await page.click('#wiz-save');
    await page.waitForFunction(() => location.hash === '#/processes');
    const p = await page.evaluate((n) => JSON.parse(localStorage.getItem('bia-tool-v1')).processes.find((x) => x.name === n), `Tpl ${id}`);
    assert.ok(p, `${id} saved`);
    for (const row of Object.values(p.ratings)) assert.ok(row.every((v) => v >= 1 && v <= 5), `${id}: complete matrix`);
    assert.ok(Object.values(p.dependencies).flat().length > 0, `${id}: dependencies saved`);
  }

  // switching template after editing the answers asks first; "Cancel" keeps them
  await page.goto(`${base}#/processes/quick`);
  await page.waitForSelector('#wiz-name');
  await page.fill('#wiz-name', 'Switcher');
  await page.fill('#wiz-department', 'Dept');
  await page.fill('#wiz-owner', 'Owner');
  await page.check('input[name="wiz-template"][value="payroll"]');
  await page.click('#wiz-next');
  await page.locator('.wiz-q').nth(0).locator('.wiz-opt-3').click();
  const answers = () => page.evaluate(() => [...document.querySelectorAll('.wiz-q')].map((q) => q.querySelector('input:checked')?.value || '-').join(''));
  const edited = await answers();
  await page.click('#wiz-back');
  await page.check('input[name="wiz-template"][value="warehouse"]');
  // Round 5: no dialog; the answers are replaced and the inline Undo puts them back
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await page.waitForSelector('#wiz-tpl-note');
  await page.click('#wiz-tpl-undo');
  await page.check('input[name="wiz-template"][value="warehouse"]');
  await page.click('#wiz-tpl-undo');
  assert.ok(await page.locator('input[name="wiz-template"][value="payroll"]').isChecked());
  await page.click('#wiz-next');
  assert.equal(await answers(), edited, 'Undo keeps the edited answers');
  await page.click('#wiz-back');
  await page.check('input[name="wiz-template"][value="warehouse"]');
  await page.click('#wiz-next');
  assert.notEqual(await answers(), edited, 'the template answers replace them');
  await page.locator('.wiz-q').nth(0).locator('.wiz-opt-3').click();
  await page.click('#wiz-next');
  await page.waitForSelector('#wiz-dep-add');
  assert.match(await page.locator('.wiz-dep-group').first().innerText(), /Warehouse staff/);
  // untick one, go Back and forward: still unticked
  await page.locator('.chip-toggle').first().click();
  await page.click('#wiz-back');
  await page.click('#wiz-next');
  await page.waitForSelector('#wiz-dep-add');
  assert.equal(await page.locator('.chip-toggle').first().getAttribute('aria-pressed'), 'false');
  // E1: the chips are keys, so switching language translates them in place
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => /موظفو المستودع|المستودع/.test(document.querySelector('.wiz-dep-group')?.textContent || ''));
  assert.equal(await page.locator('.chip-toggle').first().getAttribute('aria-pressed'), 'false');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('basic accessibility check (axe-core, offline): no serious or critical violations on the main pages, English and Arabic', async () => {
  const axeSource = await readFile(join(root, 'node_modules/axe-core/axe.min.js'), 'utf8');
  const { ctx, page } = await freshPage({ bypassCSP: true }); // axe is injected inline, which the app's CSP rightly blocks
  const routes = ['#/home', '#/dashboard', '#/processes', '#/processes/quick', '#/dependencies', '#/organization', '#/settings', '#/about', '#/report'];
  const found = [];
  for (const lang of ['en', 'ar']) {
    await page.goto(`${base}#/home`);
    await page.waitForSelector('.home-steps');
    if (lang === 'ar') {
      await page.click('.lang-btn[lang="ar"]');
      await page.waitForFunction(() => document.documentElement.lang === 'ar');
    }
    for (const route of routes) {
      await page.goto(`${base}${route}`);
      await page.waitForSelector('#page-title');
      await page.waitForTimeout(300);
      if (!(await page.evaluate(() => !!window.axe))) await page.addScriptTag({ content: axeSource });
      const res = await page.evaluate(async () => {
        const r = await window.axe.run(document, { resultTypes: ['violations'], runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } });
        return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', ')}`);
      });
      for (const v of res) found.push(`${lang} ${route} ${v}`);
    }
  }
  assert.deepEqual(found, []);
  await ctx.close();
});

test('Round 4 / Part B: own data hides sample actions, quiet form errors, Quick add toast, info notes, translated dialogs, phone filters', async () => {
  const { ctx, page, problems } = await freshPage();
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('.findings-list li');
  // B1: the untouched demo clears without a dialog
  await page.click('#banner-sample button.btn-primary');
  await page.waitForFunction(() => location.hash === '#/organization');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  // B3: nothing flagged on first load; a field shows its error once left empty
  await page.waitForSelector('#org-name');
  assert.equal(await page.locator('.field-error').count(), 0, 'no errors on first load');
  await page.focus('#org-name');
  await page.focus('#org-sector');
  await page.waitForSelector('#org-name-msg .field-error');
  await page.fill('#org-name', 'Gulf Dental Clinics');
  await page.selectOption('#org-sector', { index: 1 });
  await page.fill('#org-location', 'Khobar');
  await page.fill('#org-assessor', 'Ali');
  await page.fill('#org-scope', 'All clinics');
  // B4: Quick add -> back to the list with a toast; "Not sure" RPO is a note, not a warning
  await page.goto(`${base}#/processes/quick`);
  await page.fill('#wiz-name', 'Patient appointments');
  await page.fill('#wiz-department', 'Front desk');
  await page.fill('#wiz-owner', 'Clinic manager');
  await page.check('input[name="wiz-template"][value="healthcare"]');
  await page.click('#wiz-next');
  await page.click('#wiz-next');
  // no dependencies, to see the empty dependency summary later
  while (await page.locator('.chip-toggle[aria-pressed="true"]').count()) await page.locator('.chip-toggle[aria-pressed="true"]').first().click();
  await page.click('#wiz-next');
  await page.waitForSelector('#wiz-summary');
  assert.ok(await page.locator('#wiz-rpo-note').isVisible(), 'RPO "Not sure" info note');
  assert.ok(await page.locator('#wiz-mbco-note').isVisible(), 'MBCO info note on a Tier 1/2 result');
  await page.click('#wiz-save');
  await page.waitForFunction(() => location.hash === '#/processes');
  assert.match(await page.locator('.toast .toast-text').last().innerText(), /^Process saved — priority T[12], recover within \d+h\.$/);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('bia-tool-v1')).processes[0]);
  assert.equal(saved.rpoUnsure, true);
  await page.click('a:has-text("Patient appointments")');
  await page.click('[role="tab"]:has-text("Objectives")');
  await page.waitForSelector('#msg-rpoHours .field-info');
  assert.equal(await page.locator('#msg-rpoHours .field-warning').count(), 0, 'no "RPO is not set" warning');
  // B2: own data -> no sample banner, no "Start your own BIA"; Data menu offers "New analysis"
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('#page-title');
  assert.equal(await page.locator('#banner-sample').count(), 0);
  assert.equal(await page.locator('#start-own-bia').count(), 0);
  // Round 6: no dependency section until there are dependencies
  assert.equal(await page.locator('section[aria-labelledby="d-deps"]').count(), 0);
  await page.goto(`${base}#/home`);
  assert.equal(await page.locator('#home-start').count(), 0);
  assert.equal(await page.locator('#home-continue').innerText(), 'Continue my BIA');
  // B5: dialog buttons follow the language
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => document.documentElement.lang === 'ar');
  // Round 5: delete asks nothing; the toast's Undo follows the language
  await page.goto(`${base}#/processes`);
  await page.click('.row-more >> nth=0');
  await page.click('.menu:not([hidden]) [data-action="delete"]');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal(await page.locator('#toast-region .toast-action').last().innerText(), 'تراجع');
  await page.locator('#toast-region .toast-action').last().click();
  await page.waitForSelector('.process-link');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Round 4 / Part B: Processes filters fold away on a phone (Round 6: only from 8 processes)', async () => {
  const { ctx, page, problems } = await freshPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await page.goto(`${base}#/processes`);
  await page.waitForSelector('.prioritized-table tbody tr');
  assert.equal(await page.locator('.filter-details').count(), 0, 'no filters for 6 processes');
  for (const n of [7, 8]) {
    await page.click('.row-more >> nth=0');
    await page.click('.menu:not([hidden]) [data-action="duplicate"]');
    await page.waitForFunction((k) => document.querySelectorAll('.process-link').length === k, n);
  }
  await page.waitForSelector('.filter-details');
  assert.equal(await page.locator('.filter-details').getAttribute('open'), null, 'closed on a phone');
  await page.click('.filter-details > summary');
  await page.selectOption('.filter-details select >> nth=1', '1');
  await page.waitForSelector('.filter-details[open] .filter-count');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Round 4 / Part C: depends-on, owner validation, IT RPO, CSV export, finance hint', async () => {
  const { ctx, page, problems } = await freshPage();
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('.findings-list li');
  const findings = await page.locator('.findings-list').innerText();
  assert.match(findings, /Recovery order conflict: Warehouse Inventory Management \(RTO 8h\) recovers after Shipment Dispatch & Fleet Routing needs it \(RTO 1h\)\./);
  assert.match(findings, /4 of 6 processes validated by owners\./);
  // C3: validate one more process in the editor
  const id = '00000000-0000-4000-8000-000000000005';
  await page.goto(`${base}#/processes/${id}`);
  await page.click('[role="tab"]:has-text("Details")');
  await page.check('#f-ownerValidated');
  await page.fill('#f-validatedBy', 'Owner Five');
  await page.fill('#f-validatedDate', '2026-12-01');
  // C1: depends on another process
  await page.click('[role="tab"]:has-text("Dependencies")');
  await page.locator('input[name="dependsOn"]').first().check();
  await page.waitForTimeout(400);
  const p5 = await page.evaluate((pid) => JSON.parse(localStorage.getItem('bia-tool-v1')).processes.find((p) => p.id === pid), id);
  assert.deepEqual(p5.ownerValidation, { validated: true, by: 'Owner Five', date: '2026-12-01' });
  assert.equal(p5.dependsOn.length, 1);
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('.findings-list li');
  assert.match(await page.locator('.findings-list').innerText(), /5 of 6 processes validated by owners\./);
  // C2: IT systems show the required data recovery point (Round 7: the tables start folded)
  await page.evaluate(() => document.querySelectorAll('details.dep-type').forEach((d) => { d.open = true; }));
  await page.waitForSelector('.dep-table');
  assert.ok((await page.locator('.dep-table th').allInnerTexts()).includes('Required data recovery point'));
  // C4 / C6
  await page.goto(`${base}#/settings`);
  assert.match(await page.locator('#fin-scale-hint').textContent(), /Set these to your organisation's size/);
  await page.goto(`${base}#/about`);
  assert.match(await page.locator('#about-rto-granularity').innerText(), /Suggested RTO is the previous time step/);
  // C1 in Quick add step 3
  await page.goto(`${base}#/processes/quick`);
  await page.fill('#wiz-name', 'Returns handling');
  await page.fill('#wiz-department', 'Ops');
  await page.fill('#wiz-owner', 'Ops lead');
  await page.check('input[name="wiz-template"][value="warehouse"]');
  await page.click('#wiz-next');
  await page.click('#wiz-next');
  await page.waitForSelector('.wiz-depends-on input[name="wiz-depends-on"]', { state: 'attached' });
  await page.goto(`${base}#/dashboard`);
  if (await page.locator('dialog[open]').count()) await page.click('dialog[open] .dialog-actions .btn-danger, dialog[open] .dialog-actions .btn:last-child');
  // C5: CSV in both languages, with BOM
  for (const lang of ['en', 'ar']) {
    if (lang === 'ar') {
      await page.click('.lang-btn[lang="ar"]');
      await page.waitForFunction(() => /التقرير/.test(document.getElementById('page-title')?.textContent || ''));
    }
    // Round 5: CSV is on the Report page, under Other formats
    await page.goto(`${base}#/report`);
    await page.click('#report-other > summary');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#report-csv')]);
    assert.match(download.suggestedFilename(), /^bia-.*\.csv$/);
    const fs = await import('node:fs/promises');
    const buf = await fs.readFile(await download.path());
    assert.deepEqual([...buf.subarray(0, 3)], [0xef, 0xbb, 0xbf], 'UTF-8 BOM');
    const text = buf.toString('utf8');
    assert.ok(text.includes(lang === 'en' ? '"Prioritised processes"' : '"العمليات حسب الأولوية"'));
  }
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Round 4 / Part D1: unreadable saved data is kept as a backup and can be downloaded', async () => {
  const { ctx, page, problems } = await freshPage();
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('.findings-list li');
  const broken = '{"schemaVersion":2,"organization":{"name":"Mine"},"processes":[{"name":"half';
  await page.evaluate((text) => localStorage.setItem('bia-tool-v1', text), broken);
  await page.reload();
  await page.waitForSelector('#banner-corrupt');
  assert.match(await page.locator('#banner-corrupt').innerText(), /Saved data could not be loaded — download backup/);
  assert.equal(await page.evaluate(() => localStorage.getItem('bia-tool-v1-backup')), broken);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#banner-corrupt button:has-text("Download backup")')]);
  const fs = await import('node:fs/promises');
  assert.equal(await fs.readFile(await download.path(), 'utf8'), broken);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('Round 4 / Part D4: Chart.js is only downloaded on pages with charts', async () => {
  const { ctx, page, problems, requests } = await freshPage();
  for (const route of ['#/home', '#/organization', '#/processes', '#/settings', '#/about']) {
    await page.goto(`${base}${route}`);
    await page.waitForSelector('#page-title');
  }
  assert.ok(!requests.some((u) => u.includes('chart.umd')), 'no Chart.js on pages without charts');
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('.chart-doughnut canvas');
  await page.waitForFunction(() => !!window.Chart && document.querySelectorAll('.chart-box canvas').length > 0);
  assert.equal(requests.filter((u) => u.includes('chart.umd')).length, 1, 'loaded once, versioned');
  assert.ok(requests.some((u) => /lib\/chart\.umd\.min\.js\?v=/.test(u)));
  assert.deepEqual(problems, []);
  await ctx.close();
});

// ---------------------------------------------------------------------------
// Round 5 / Part A: stale or mixed module versions (GitHub Pages deploy window)
// ---------------------------------------------------------------------------
/** engine.js as a stale cache serves it: the pre-Round 4 file had no ownerValidated export.
 * Built from the current file (CI checks out one commit, so git history is not available). */
const OLD_ENGINE = readFileSync(join(root, 'js/engine.js'), 'utf8').replace('export function ownerValidated(', 'function ownerValidated(');
const RAW_ERROR = /does not provide an export|Failed to fetch dynamically imported module|SyntaxError/;

test('Round 5 / A4: a stale engine.js at startup is recovered by one reload, never shown raw', async () => {
  const { ctx, page } = await freshPage();
  let served = 0;
  await page.route('**/js/engine.js*', async (route) => {
    if (served++ === 0) return route.fulfill({ status: 200, contentType: 'text/javascript', body: OLD_ENGINE });
    return route.continue();
  });
  const navigations = [];
  page.on('framenavigated', (f) => f === page.mainFrame() && navigations.push(f.url()));
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('.findings-list li', { timeout: 15000 });
  assert.ok(served >= 2, 'the fresh engine.js was fetched after the stale one');
  assert.equal(navigations.length, 2, 'exactly one automatic reload');
  assert.match(await page.locator('.findings-list').innerText(), /processes validated by owners/);
  assert.doesNotMatch(await page.locator('body').innerText(), RAW_ERROR);
  await ctx.close();
});

test('Round 5 / A4: an engine.js that stays stale shows the friendly message, not the raw error', async () => {
  for (const lang of ['en', 'ar']) {
    const { ctx, page } = await freshPage();
    if (lang === 'ar') await page.addInitScript(() => localStorage.setItem('bia-tool-lang', 'ar'));
    await page.route('**/js/engine.js*', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: OLD_ENGINE }));
    await page.goto(`${base}#/dashboard`);
    await page.waitForSelector('#bia-boot-banner.boot-banner-error', { timeout: 15000 });
    const text = await page.locator('#bia-boot-banner').innerText();
    assert.match(text, lang === 'en' ? /Couldn't load this feature\. Please refresh the page \(Ctrl\+Shift\+R\)\./ : /تعذّر تحميل هذه الميزة/);
    assert.doesNotMatch(await page.locator('body').innerText(), RAW_ERROR);
    await ctx.close();
  }
});

test('Round 5 / A3: a mixed-version feature module (old page, new file) reloads once, then works', async () => {
  const { ctx, page, problems } = await freshPage();
  await page.addInitScript(() => {
    window.print = () => {
      window.top.__printed = (window.top.__printed || 0) + 1;
    };
  });
  await page.goto(`${base}#/dashboard`);
  await page.waitForSelector('.findings-list li');
  // the next print.js "comes from the new deploy" and needs an export the loaded engine lacks
  let broken = 0;
  await page.route('**/js/print.js*', async (route) => {
    if (broken++ === 0) return route.fulfill({ status: 200, contentType: 'text/javascript', body: "import { notInThisVersion } from './engine.js';\nexport const printReport = () => notInThisVersion;\n" });
    return route.continue();
  });
  await page.evaluate(() => { window.__beforeReload = true; });
  const reloaded = page.waitForEvent('load');
  page.evaluate(() => import('./js/actions.js').then((m) => m.printArabic())).catch(() => {});
  await reloaded;
  await page.waitForSelector('.findings-list li');
  assert.equal(await page.evaluate(() => window.__beforeReload), undefined, 'the page reloaded');
  await page.evaluate(() => import('./js/actions.js').then((m) => m.printArabic()));
  await page.waitForFunction(() => window.__printed === 1);
  assert.ok(await page.locator('#bia-print-frame').count());
  assert.deepEqual(problems.filter((p) => !RAW_ERROR.test(p)), []);
  await ctx.close();
});

test('Round 5 / A3: a feature that keeps failing shows the friendly bilingual message once', async () => {
  for (const lang of ['en', 'ar']) {
    const { ctx, page } = await freshPage();
    if (lang === 'ar') await page.addInitScript(() => localStorage.setItem('bia-tool-lang', 'ar'));
    await page.route('**/js/csv.js*', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: "import { gone } from './engine.js';\nexport const buildCsv = gone;\n" }));
    await page.goto(`${base}#/dashboard`);
    await page.waitForSelector('.findings-list li');
    // first failure: one automatic reload
    const reloaded = page.waitForEvent('load');
    page.evaluate(() => import('./js/actions.js').then((m) => m.exportCsv())).catch(() => {});
    await reloaded;
    await page.waitForSelector('.findings-list li');
    // second failure in this tab: the friendly message
    page.evaluate(() => import('./js/actions.js').then((m) => m.exportCsv())).catch(() => {});
    await page.waitForSelector('dialog[open]');
    const text = await page.locator('dialog[open]').innerText();
    assert.match(text, lang === 'en' ? /Couldn't load this feature\. Please refresh the page \(Ctrl\+Shift\+R\)\./ : /تعذّر تحميل هذه الميزة\. يُرجى تحديث الصفحة/);
    assert.doesNotMatch(text, RAW_ERROR);
    assert.equal(await page.locator('dialog[open]').count(), 1, 'one message, no second error dialog');
    await ctx.close();
  }
});

test('Round 5 / A2: a newer version.json shows "A new version is available — reloading…" and reloads only once', async () => {
  const { ctx, page, problems } = await freshPage();
  await page.route('**/version.json*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{"version":"newer-build"}' }));
  // the banner is only up until the reload: record what it said
  await page.addInitScript(() => {
    new MutationObserver(() => {
      const b = document.getElementById('bia-boot-banner');
      if (b && b.textContent) sessionStorage.setItem('e2e-banner', b.textContent);
    }).observe(document, { childList: true, subtree: true });
  });
  const navigations = [];
  page.on('framenavigated', (f) => f === page.mainFrame() && navigations.push(f.url()));
  await page.goto(`${base}#/dashboard`);
  await page.waitForFunction(() => sessionStorage.getItem('e2e-banner'));
  assert.equal(await page.evaluate(() => sessionStorage.getItem('e2e-banner')), 'A new version is available — reloading…');
  await page.waitForTimeout(2500); // the server still reports the newer build: no second reload
  await page.waitForSelector('.findings-list li');
  assert.equal(navigations.length, 2, 'one reload, no loop');
  assert.deepEqual(problems, []);
  await ctx.close();
});
