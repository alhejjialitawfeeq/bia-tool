// Browser smoke test (Playwright + node:test). Run: npm run test:e2e
// Needs a Chromium for Playwright 1.63 (CI: npx playwright install --with-deps chromium).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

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
  await page.goto(base);
  await page.waitForSelector('.findings-list li');

  // Sample company on the first visit
  assert.match(await page.locator('#banner-sample').innerText(), /sample company/);
  const kpis = (await page.locator('.kpi .kpi-value').allInnerTexts()).join(',');
  assert.equal(kpis, '6,6,0,1,2,2,1');
  assert.match(await page.locator('.findings-list li').first().innerText(), /^Recover Shipment Dispatch & Fleet Routing first/);

  // Versioned ES modules, no external requests, jsPDF not loaded yet
  assert.ok(requests.some((u) => /\/js\/engine\.js\?v=/.test(u)), 'modules are loaded with ?v=');
  assert.ok(requests.every((u) => u.startsWith(base)), 'no external requests');
  assert.ok(!requests.some((u) => u.includes('jspdf')), 'jsPDF is lazy-loaded');

  // Open a process
  await page.click('.heatmap a >> nth=0');
  await page.waitForSelector('.why-tier');
  assert.match(await page.locator('.why-tier').innerText(), /Tier 1 because Operational impact reaches 4 \(Major\) at 4h/);

  // Export PDF (< 2 MB)
  await page.goto(`${base}#/dashboard`);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('main button:has-text("Export PDF")')]);
  const path = await download.path();
  const size = (await stat(path)).size;
  assert.ok(size < 2 * 1024 * 1024, `PDF is ${size} bytes`);
  assert.match(download.suggestedFilename(), /^bia-report-najd-horizon-logistics-co-\d{4}-\d{2}-\d{2}\.pdf$/);

  // Switch language (persists after reload)
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => document.documentElement.dir === 'rtl');
  await page.reload();
  await page.waitForSelector('.findings-list li');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'ar');
  assert.match(await page.locator('#page-title').innerText(), /لوحة المعلومات/);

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

test('"Start your own BIA" offers a backup, clears everything and opens the Organization page', async () => {
  for (const lang of ['en', 'ar']) {
    const { ctx, page, problems } = await freshPage();
    await page.goto(base);
    await page.waitForSelector('.findings-list li');
    if (lang === 'ar') {
      await page.click('.lang-btn[lang="ar"]');
      // dir flips first; the view re-renders after the Arabic font loads (up to 1.5 s)
      await page.waitForFunction(() => /لوحة المعلومات/.test(document.getElementById('page-title')?.textContent || ''));
    }
    const button = page.locator('.page-header #start-own-bia');
    assert.equal(await button.innerText(), lang === 'ar' ? 'ابدأ تحليلك الخاص' : 'Start your own BIA');

    // Cancel keeps the data
    await button.click();
    await page.click('dialog[open] [data-action="start-cancel"]');
    assert.equal(await page.locator('dialog[open]').count(), 0);
    assert.ok(await page.locator('.findings-list li').count() > 0);

    // Export backup first: downloads JSON and the dialog stays open
    await button.click();
    if (lang === 'en') assert.match(await page.locator('dialog[open] .dialog-body').innerText(), /This will clear all current data \(including the demo\) from this browser\. Export a JSON backup first if you need it\./);
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('dialog[open] [data-action="start-export"]')]);
    assert.match(download.suggestedFilename(), /\.json$/);
    const backup = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(backup.processes.length, 6);
    assert.equal(await page.locator('dialog[open]').count(), 1, 'dialog stays open after the backup');

    // Clear and start: everything gone, Organization page with the Step 1 hint
    await page.click('dialog[open] [data-action="start-clear"]');
    await page.waitForFunction(() => location.hash === '#/organization');
    await page.waitForSelector('#start-hint');
    if (lang === 'en') assert.equal(await page.locator('#start-hint').innerText(), 'Step 1: enter your organization details, then add your first process.');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('bia-tool-v1') || 'null'));
    assert.ok(!stored || (stored.processes.length === 0 && !stored.organization.name), 'all data cleared');
    assert.equal(await page.locator('#banner-sample').count(), 0, 'sample banner is gone');
    assert.equal(await page.inputValue('#org-name'), '');

    // The button stays on the Dashboard when there is no data
    await page.goto(`${base}#/dashboard`);
    await page.waitForSelector('.page-header #start-own-bia');
    assert.deepEqual(problems, []);
    await ctx.close();
  }
});

// `--font` is a system-font stack, so text width depends on the host's fonts
// (e.g. DejaVu Sans on Ubuntu CI is wider than Inter). The "wide text" pass adds
// letter-spacing so a layout that only fits with a narrow font fails everywhere.
const WIDE_TEXT = '* { letter-spacing: 0.06em !important; }';

test('nothing is clipped at 360 px and 390 px', async () => {
  for (const width of [360, 390]) {
    for (const wide of [false, true]) {
      const { ctx, page } = await freshPage({ viewport: { width, height: 800 }, isMobile: true, hasTouch: true });
      if (wide) {
        await page.addInitScript((css) => {
          document.addEventListener('DOMContentLoaded', () => {
            const style = document.createElement('style');
            style.textContent = css;
            document.head.append(style);
          });
        }, WIDE_TEXT);
      }
      await page.goto(base);
      await page.waitForSelector('.findings-list li');
      for (const route of ['#/dashboard', '#/processes', '#/processes/00000000-0000-4000-8000-000000000001', '#/organization', '#/settings', '#/about']) {
        await page.goto(base + route);
        await page.waitForTimeout(250);
        const sw = await page.evaluate(() => document.documentElement.scrollWidth);
        assert.ok(sw <= width, `${route} at ${width}px${wide ? ' (wide text)' : ''} scrolls sideways (${sw})`);
      }
      await ctx.close();
    }
  }
});
