// Round 5 "easy mode": undo everywhere, one-click back, try mode, clear steps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { env, freshPage, stored, PHONE } from './harness.mjs';

const go = (page, hash) => page.goto(`${env.base}${hash}`);

test('A: header Undo reverses a Settings change; nothing to undo disables it', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/settings');
  await page.waitForSelector('#s-t-sec');
  await page.click('#s-t-sec > summary');
  assert.ok(await page.locator('#undo-btn').isDisabled(), 'fresh visit: nothing to undo');
  await page.check('#t-3');
  await page.waitForFunction(() => !document.getElementById('undo-btn').disabled);
  assert.equal(await page.getAttribute('#undo-btn', 'title'), 'Undo: settings change');
  assert.match(await page.locator('#toast-region .toast').last().innerText(), /Undo/);
  await page.waitForTimeout(400);
  assert.equal((await stored(page)).settings.threshold, 3);
  await page.click('#undo-btn');
  await page.waitForFunction(() => document.getElementById('t-4')?.checked);
  await page.waitForTimeout(400);
  assert.equal((await stored(page)).settings.threshold, 4);
  assert.match(await page.locator('#toast-region .toast').last().innerText(), /Undone: settings change/);
  // Redo from the toast
  await page.locator('#toast-region .toast').last().locator('.toast-action').click();
  await page.waitForFunction(() => document.getElementById('t-3')?.checked);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('A: deleting a process asks nothing; Undo in the toast brings it back with the same id and rank', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/processes');
  await page.waitForSelector('.prioritized-table tbody tr');
  const before = await stored(page);
  const row = page.locator('.prioritized-table tbody tr').nth(1);
  const name = (await row.locator('.process-link').innerText()).trim();
  const id = before.processes.find((p) => p.name === name).id;
  await row.locator('.row-more').click();
  await row.locator('[data-action="delete"]').click();
  assert.equal(await page.locator('dialog[open]').count(), 0, 'no confirm dialog');
  await page.waitForTimeout(400);
  assert.equal((await stored(page)).processes.length, 5);
  const t = page.locator('#toast-region .toast').last();
  assert.match(await t.innerText(), new RegExp(`Deleted "${name.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}"`));
  await t.locator('.toast-action').click();
  await page.waitForTimeout(400);
  const after = await stored(page);
  assert.deepEqual(after, before, 'exactly the same data');
  assert.equal((await page.locator('.prioritized-table tbody tr').nth(1).locator('.process-link').innerText()).trim(), name, 'same rank');
  assert.ok(after.processes.some((p) => p.id === id));
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('A: Ctrl+Z outside a field undoes a name edit; inside a field it is the browser\'s own; history survives a reload', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/processes');
  await page.waitForSelector('.process-link');
  await page.click('.process-link >> nth=0');
  await page.waitForSelector('#f-name');
  const oldName = await page.inputValue('#f-name');
  // Ctrl+Z inside a text field is the browser's own text undo, not the app's
  await page.click('#f-department');
  await page.keyboard.press('End');
  await page.keyboard.type('x');
  await page.keyboard.press('Control+z');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('#toast-region .toast:has-text("Undone")').count(), 0);
  await page.fill('#f-name', 'Renamed process');
  await page.waitForTimeout(400);
  // click outside, then Ctrl+Z
  await page.click('h1#page-title');
  await page.keyboard.press('Control+z');
  await page.waitForFunction((n) => document.getElementById('f-name')?.value === n, oldName);
  // Redo, reload, then Undo still works
  await page.click('h1#page-title');
  await page.keyboard.press('Control+Shift+z');
  await page.waitForFunction(() => document.getElementById('f-name')?.value === 'Renamed process');
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('#f-name');
  assert.equal(await page.inputValue('#f-name'), 'Renamed process');
  assert.match(await page.getAttribute('#undo-btn', 'title'), /Undo: edit to "Renamed process"/);
  await page.click('#undo-btn');
  await page.waitForFunction((n) => document.getElementById('f-name')?.value === n, oldName);
  await page.waitForTimeout(400);
  assert.ok((await stored(page)).processes.some((p) => p.name === oldName));
  assert.deepEqual(problems, []);
  await ctx.close();
});

const startOwn = async (page) => {
  await page.click('#banner-sample button.btn-primary');
  await page.waitForFunction(() => location.hash === '#/organization');
  await page.waitForSelector('#banner-return');
};

test('B: Start my own BIA asks nothing; "Back to the sample" returns the exact sample (also after editing it); browser Back only changes the page', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  const sample = await stored(page);
  await startOwn(page);
  assert.equal(await page.locator('dialog[open]').count(), 0, 'no dialog');
  assert.equal(await page.inputValue('#org-name'), '');
  assert.match(await page.locator('#banner-return').innerText(), /You started a new, empty BIA\. The sample is still one click away\./);
  assert.match(await page.locator('#banner-return [data-action="return-restore"]').innerText(), /Back to the sample/);
  assert.equal(await page.locator('#banner-return .arrow-start').count(), 1, 'arrow flips with the direction');
  // the browser's Back goes to the previous page; the data and the banner stay
  await page.goBack();
  await page.waitForFunction(() => location.hash === '#/dashboard');
  await page.waitForSelector('#banner-return');
  assert.equal((await stored(page)).processes.length, 0);
  // survives a reload
  await page.reload();
  await page.waitForSelector('#banner-return');
  await page.click('#banner-return [data-action="return-restore"]');
  await page.waitForFunction(() => !document.getElementById('banner-return'));
  await page.waitForTimeout(400);
  assert.deepEqual(await stored(page), sample, 'the exact sample is back');
  assert.match(await page.locator('#toast-region .toast-text').last().innerText(), /^The sample is back\.$/); // Round 7: says what came back
  assert.equal(await page.locator('#banner-sample').count(), 1, 'Try mode again');

  // edit the sample, start new, come back: the edit is still there
  await go(page, '#/organization');
  await page.fill('#org-assessor', 'Edited by me');
  await page.waitForTimeout(400);
  const edited = await stored(page);
  await go(page, '#/dashboard');
  await page.waitForSelector('#banner-sample');
  await startOwn(page);
  await page.click('#banner-return [data-action="return-restore"]');
  await page.waitForFunction(() => document.getElementById('org-assessor')?.value === 'Edited by me');
  await page.waitForTimeout(400);
  assert.deepEqual(await stored(page), edited);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('B: own work -> Load sample -> "Back to my work" restores it exactly', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  await startOwn(page);
  await page.fill('#org-name', 'Gulf Dental Clinics');
  await page.fill('#org-assessor', 'Ali');
  await page.waitForTimeout(400);
  const own = await stored(page);
  // Round 6: the empty states no longer offer the sample; it is under Advanced settings → Your data
  await go(page, '#/settings');
  await page.click('#s-data-sec > summary');
  await page.click('#set-demo-logistics');
  await page.waitForSelector('.findings-list li');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.match(await page.locator('#banner-return').innerText(), /You're looking at the sample\. Your own work \(Gulf Dental Clinics\) is kept safe\./);
  assert.match(await page.locator('#toast-region .toast-text').last().innerText(), /^Sample loaded: Najd Horizon Logistics Co\. \(illustrative\)\.$/);
  await go(page, '#/home');
  // Round 6: one offer at a time – the Home card waits until the banner is gone
  await page.waitForSelector('.home-steps');
  assert.equal(await page.locator('#home-prev').count(), 0);
  await page.click('#banner-return [data-action="return-restore"]');
  await page.waitForTimeout(400);
  assert.deepEqual(await stored(page), own);
  // Round 7: no separate "Previous work" card on Home; own work shows "Continue my BIA"
  await page.waitForSelector('#home-continue');
  assert.equal(await page.locator('#home-prev').count(), 0);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('B: Erase all data asks once, then "Restore it"; a valid backup file opens at once, then "Restore earlier data"', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/settings');
  await page.waitForSelector('#s-data-sec');
  const sample = await stored(page);
  await page.click('#s-data-sec > summary');
  await page.click('#set-erase');
  await page.waitForSelector('dialog[open]');
  assert.equal(await page.locator('dialog[open] input').count(), 0, 'no "type RESET" step');
  await page.click('dialog[open] .btn-danger');
  await page.waitForSelector('#banner-return');
  assert.equal(await page.locator('dialog[open]').count(), 0, 'one dialog only');
  assert.match(await page.locator('#banner-return').innerText(), /All data erased\./);
  assert.equal((await stored(page)).processes.length, 0);
  await page.click('#banner-return [data-action="return-restore"]');
  await page.waitForTimeout(400);
  assert.deepEqual(await stored(page), sample);

  // open a valid backup file (an empty BIA with a name)
  const file = JSON.parse(JSON.stringify(sample));
  file.organization.name = 'From a file';
  file.processes = [];
  file.resources = {};
  await go(page, '#/settings');
  await page.waitForSelector('#s-data-sec');
  await page.evaluate(() => { document.getElementById('s-data-sec').open = true; });
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('#set-import')]);
  await chooser.setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await page.waitForSelector('#banner-return');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.equal((await stored(page)).organization.name, 'From a file');
  assert.match(await page.locator('#banner-return').innerText(), /Backup opened\. Your earlier data is kept\./);
  await page.click('#banner-return [data-action="return-restore"]');
  await page.waitForTimeout(400);
  assert.deepEqual(await stored(page), sample);
  // an invalid file still gets its error dialog
  await go(page, '#/settings');
  await page.waitForSelector('#s-data-sec');
  await page.evaluate(() => { document.getElementById('s-data-sec').open = true; });
  const [bad] = await Promise.all([page.waitForEvent('filechooser'), page.click('#set-import')]);
  await bad.setFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{nope') });
  await page.waitForSelector('dialog[open]');
  await page.click('dialog[open] .btn-primary');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('A/B: Undo after "Start my own BIA" brings the sample back and the return banner goes away', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  const sample = await stored(page);
  await startOwn(page);
  assert.equal(await page.getAttribute('#undo-btn', 'title'), 'Undo: start a new BIA');
  await page.click('#undo-btn');
  await page.waitForFunction(() => !document.getElementById('banner-return'));
  await page.waitForTimeout(400);
  assert.deepEqual(await stored(page), sample);
  assert.equal(await page.locator('#banner-sample').count(), 1, 'the sample flag came back too');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('C: Try mode: edit the sample, Reset sample brings the original back, Undo brings the edit back', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/organization');
  await page.waitForSelector('#banner-sample');
  const original = await stored(page);
  assert.equal(await page.locator('#banner-sample [data-action="sample-reset"]').count(), 0);
  await page.fill('#org-assessor', 'Trying things');
  await page.waitForSelector('#banner-sample [data-action="sample-reset"]');
  await page.waitForTimeout(400);
  const edited = await stored(page);
  await page.click('#banner-sample [data-action="sample-reset"]');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await page.waitForFunction((v) => document.getElementById('org-assessor')?.value === v, original.organization.assessor);
  await page.waitForTimeout(400);
  assert.deepEqual(await stored(page), original);
  assert.equal(await page.locator('#banner-sample [data-action="sample-reset"]').count(), 0);
  const toastEl = page.locator('#toast-region .toast').last();
  assert.match(await toastEl.innerText(), /Sample reset to the original\./);
  await toastEl.locator('.toast-action').click();
  await page.waitForFunction(() => document.getElementById('org-assessor')?.value === 'Trying things');
  await page.waitForTimeout(400);
  assert.deepEqual(await stored(page), edited);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('C: on a phone the Try mode banner is one row, at most 56 px tall (English and Arabic)', async () => {
  for (const lang of ['en', 'ar']) {
    const { ctx, page, problems } = await freshPage({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, locale: lang === 'ar' ? 'ar-SA' : 'en-US' });
    await go(page, '#/organization');
    await page.waitForSelector('#banner-sample');
    await page.fill('#org-assessor', 'x');
    await page.waitForSelector('#banner-sample [data-action="sample-reset"]');
    const box = await page.locator('#banner-sample').boundingBox();
    assert.ok(box.height <= 56, `${lang}: ${box.height}px`);
    assert.ok(box.x >= 0 && box.x + box.width <= 360, `${lang}: inside the screen`);
    assert.equal(await page.locator('#banner-sample [data-action="sample-start"]').getAttribute('data-action'), 'sample-start');
    assert.deepEqual(problems, []);
    await ctx.close();
  }
});

const STEP_ROUTES = [
  ['#/organization', 'organization', 1],
  ['#/processes', 'processes', 2],
  ['#/processes/quick', 'processes', 2],
  ['#/dashboard', 'results', 3],
  ['#/report', 'report', 4]
];

test('D: the stepper shows the current step on each route (English and Arabic, desktop and phone); none on Home, Settings, Methodology', async () => {
  for (const lang of ['en', 'ar']) {
    for (const phone of [false, true]) {
      const opts = phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : {};
      const { ctx, page, problems } = await freshPage(opts);
      await page.addInitScript((l) => localStorage.setItem('bia-tool-lang', l), lang);
      for (const [hash, id, n] of STEP_ROUTES) {
        await go(page, hash);
        if (hash.includes('quick')) {
          // Quick add shows only its own question bar (Round 6: at every width), so its first card is on the first screen
          await page.waitForSelector('.wiz-card');
          assert.equal(await page.locator('.stepper-nav').isVisible(), false);
          const top = await page.locator('.wiz-card, #wiz-step-title').first().evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
          if (phone) assert.ok(top <= 300, `${lang}: the Quick add card starts at ${top}px`);
          continue;
        }
        await page.waitForSelector('.stepper-nav');
        assert.equal(await page.locator('.stepper-link[aria-current="step"]').getAttribute('data-step'), id, `${lang} ${hash}`);
        assert.equal(await page.locator('.step-eyebrow').count(), 0, 'Round 6: no "Step n of 4" kicker next to the stepper');
        if (phone) {
          const text = await page.locator('.stepper-toggle-text').innerText();
          assert.match(text, lang === 'en' ? new RegExp(`^Step ${n} of 4 · `) : new RegExp(`^الخطوة ${n} من 4 · `));
          assert.ok(await page.locator('.stepper-toggle').isVisible());
          assert.ok(!(await page.locator('.stepper-list').isVisible()), 'the list opens on tap');
        } else {
          assert.ok(await page.locator('.stepper-list').isVisible());
        }
      }
      if (phone) {
        await page.click('.stepper-toggle');
        assert.ok(await page.locator('.stepper-list').isVisible());
        await page.keyboard.press('Escape');
        assert.ok(!(await page.locator('.stepper-list').isVisible()));
        assert.equal(await page.evaluate(() => document.activeElement.className), 'stepper-toggle', 'focus back on the trigger');
      }
      for (const hash of ['#/home', '#/settings', '#/about']) {
        await go(page, hash);
        await page.waitForSelector('#page-title');
        assert.equal(await page.locator('.stepper-nav').count(), 0, hash);
      }
      assert.deepEqual(problems, []);
      await ctx.close();
    }
  }
});

test('D: Next goes 1 -> 4, Back goes 4 -> 3; Next is never blocked', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  await startOwn(page);
  await page.waitForSelector('#step-footer');
  // step 1's Back goes Home
  assert.equal(await page.locator('#step-footer .step-back').getAttribute('href'), '#/home');
  assert.equal(await page.locator('.step-later').count(), 0, 'Round 6: no "come back later" line');
  assert.match(await page.locator('#step-next').innerText(), /Next: Processes/);
  for (const [hash, title] of [['#/processes', /Processes/], ['#/dashboard', /Results/], ['#/report', /Report/]]) {
    await page.click('#step-next');
    await page.waitForFunction(([h, re]) => location.hash === h && new RegExp(re).test(document.getElementById('page-title')?.textContent || ''), [hash, title.source]);
  }
  assert.equal(await page.locator('#step-next').count(), 0);
  assert.match(await page.locator('#step-finish').innerText(), /^Done$/);
  assert.match(await page.locator('#step-footer .step-back').innerText(), /Back: Results/);
  await page.click('#step-footer .step-back');
  await page.waitForFunction(() => location.hash === '#/dashboard');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('D: on a phone the step footer is visible without scrolling and never covers the last field', async () => {
  for (const lang of ['en', 'ar']) {
    const { ctx, page, problems } = await freshPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await page.addInitScript((l) => localStorage.setItem('bia-tool-lang', l), lang);
    await go(page, '#/organization');
    await page.waitForSelector('#step-footer');
    const f = await page.locator('#step-footer').boundingBox();
    assert.ok(f.y >= 0 && f.y + f.height <= 844 + 1, `${lang}: footer in view (${f.y}, ${f.height})`);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(150);
    const f2 = await page.locator('#step-footer').boundingBox();
    const last = await page.locator('main .view > section.card, main .view > details').last().boundingBox();
    assert.ok(last.y + last.height <= f2.y + 1, `${lang}: last section ends above the footer`);
    assert.deepEqual(problems, []);
    await ctx.close();
  }
});

test('D: Quick add keeps its answers when leaving (no dialog), after a reload, and offers Continue / Discard', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/processes');
  await page.waitForSelector('#add-process');
  await page.click('#add-process');
  await page.waitForSelector('#wiz-name');
  await page.fill('#wiz-name', 'Draft process');
  await page.fill('#wiz-department', 'Ops');
  await go(page, '#/dashboard'); // Round 6: no page stepper in Quick add; leave by changing the page
  await page.waitForFunction(() => location.hash === '#/dashboard');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  await go(page, '#/processes');
  await page.waitForSelector('#quick-draft');
  assert.match(await page.locator('#quick-draft').innerText(), /You have an unfinished process: "Draft process"\./);
  await page.reload();
  await page.waitForSelector('#quick-draft');
  await page.click('#quick-draft-continue');
  await page.waitForSelector('#wiz-name');
  assert.equal(await page.inputValue('#wiz-name'), 'Draft process');
  assert.equal(await page.inputValue('#wiz-department'), 'Ops');
  // Back on step 1 leaves Quick add (to the previous page) and keeps the draft
  await page.click('#wiz-back');
  await page.waitForFunction(() => location.hash === '#/processes');
  await page.waitForSelector('#quick-draft');
  // Discard is instant; Undo in the toast brings it back
  await page.click('#quick-draft-discard');
  await page.waitForFunction(() => !document.getElementById('quick-draft'));
  await page.locator('#toast-region .toast:has-text("discarded") .toast-action').click();
  await page.waitForSelector('#quick-draft');
  // a reload inside Quick add shows the draft too
  await page.click('#quick-draft-continue');
  await page.waitForSelector('#wiz-name');
  await page.reload();
  await page.waitForSelector('#wiz-name');
  assert.equal(await page.inputValue('#wiz-name'), 'Draft process');
  assert.equal(await page.locator('#quick-draft').count(), 1);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('D: an editor draft with errors is kept when leaving and shown again on return', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/processes');
  await page.waitForSelector('.process-link');
  const href = await page.locator('.process-link').first().getAttribute('href');
  const before = await stored(page);
  await page.click('.process-link >> nth=0');
  await page.waitForSelector('#f-name');
  await page.fill('#f-name', '');
  await page.click('.stepper-link[data-step="organization"]');
  await page.waitForFunction(() => location.hash === '#/organization');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.match(await page.locator('#toast-region .toast-text').last().innerText(), /are kept as a draft\./);
  assert.deepEqual(await stored(page), before, 'the invalid draft was not saved over the data');
  await go(page, href);
  await page.waitForSelector('#ed-draft-note');
  assert.equal(await page.inputValue('#f-name'), '');
  assert.equal(await page.getAttribute('#f-name', 'aria-invalid'), 'true');
  await page.click('#ed-discard-draft');
  await page.waitForFunction(() => document.getElementById('f-name')?.value !== '');
  assert.equal(await page.locator('#ed-draft-note').count(), 0);
  assert.deepEqual(problems, []);
  await ctx.close();
});

// ------------------------------------------------------------------ Part E

test('E: the header holds at most 9 controls at 1366 px; Help holds the tour, methodology, settings and introduction', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  const n = await page.evaluate(() =>
    [...document.querySelectorAll('.site-header a, .site-header button, .site-header select, .site-header input')].filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden').length
  );
  assert.ok(n <= 9, `${n} interactive elements in the header`);
  await page.click('.help-menu-btn');
  const items = await page.locator('.site-header .menu:not([hidden]) [role="menuitem"], .site-header .menu:not([hidden]) button').allInnerTexts();
  assert.deepEqual(items.map((s) => s.trim()), ['Take the 1-minute tour', 'How BIA works (Methodology)', 'Advanced settings']); // Round 7: no "Show introduction" (the logo goes Home)
  await page.keyboard.press('Escape');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('E: Advanced settings sections are collapsed on load; Your data holds backup and erase', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/settings');
  await page.waitForSelector('.settings-section');
  assert.equal(await page.locator('#page-title').innerText(), 'Advanced settings');
  const open = await page.evaluate(() => [...document.querySelectorAll('details.settings-section')].map((d) => d.open));
  assert.ok(open.length >= 4);
  assert.ok(open.every((o) => !o), 'all sections collapsed');
  await page.click('#s-data-sec > summary');
  for (const id of ['#set-export', '#set-import', '#set-erase']) assert.ok(await page.locator(id).isVisible(), id);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('E: the approval section is collapsed on the sample and shows no "changed since approval" warning', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/organization');
  await page.waitForSelector('#ap-details');
  assert.equal(await page.evaluate(() => document.getElementById('ap-details').open), false);
  assert.match(await page.locator('#ap-details > summary').innerText(), /Approval and version \(optional/);
  assert.equal(await page.locator('#banner-approval').count(), 0);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('E: the process table shows 6 columns; "Show all columns" adds the rest and is remembered', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/processes');
  await page.waitForSelector('.prioritized-table');
  const visibleHeads = () => page.evaluate(() => [...document.querySelectorAll('.prioritized-table thead th')].filter((th) => th.getClientRects().length).length);
  assert.equal(await visibleHeads(), 6);
  await page.check('#toggle-cols');
  assert.equal(await visibleHeads(), 11);
  await page.reload();
  await page.waitForSelector('.prioritized-table');
  assert.equal(await visibleHeads(), 11, 'remembered after a reload');
  assert.ok(await page.isChecked('#toggle-cols'));
  await page.uncheck('#toggle-cols');
  assert.equal(await visibleHeads(), 6);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('E: phone cards show the essentials only (Round 6: no "More details")', async () => {
  const { ctx, page, problems } = await freshPage(PHONE);
  await go(page, '#/processes');
  await page.waitForSelector('.prioritized-table tbody tr');
  const row = page.locator('.prioritized-table tbody tr').first();
  const shown = () => row.evaluate((tr) => [...tr.querySelectorAll('td')].filter((td) => td.getClientRects().length).length);
  assert.equal(await shown(), 5, 'name, priority, MTPD, RTO and the actions');
  assert.equal(await page.locator('.more-details').count(), 0);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('E: no tour opens by itself at 1366 px (Round 6: no chip either); Results has a jump list and no intro card', async () => {
  const { ctx, page, problems } = await freshPage({}, { tourSeen: false });
  await page.goto(env.base);
  await page.waitForSelector('#page-title');
  await page.waitForTimeout(800);
  assert.equal(await page.locator('dialog.tour[open]').count(), 0, 'no tour modal');
  assert.equal(await page.locator('#tour-chip').count(), 0, 'the tour is offered only from the Home link and Help');
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  assert.equal(await page.locator('.card.hero').count(), 0, 'no introduction card');
  assert.deepEqual(await page.locator('.jump-list button').allInnerTexts(), ['Findings', 'Heat map', 'Dependencies']);
  await page.click('.jump-list button[data-jump="d-heat"]');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'd-heat');
  // the Home link starts the tour; its second step points at the step bar
  await go(page, '#/home');
  await page.click('#home-tour');
  await page.waitForSelector('dialog.tour[open]');
  await page.click('.tour-next');
  await page.waitForFunction(() => document.querySelector('dialog.tour')?.getAttribute('data-step') === 'steps');
  await page.keyboard.press('Escape');
  assert.deepEqual(problems, []);
  await ctx.close();
});

// ------------------------------------------------------------------ Part F

test('F: plain column names on the Processes page (English and Arabic) and explanations on Results', async () => {
  for (const [lang, word] of [['en', 'Max. downtime'], ['ar', 'أقصى مدة توقف']]) {
    const { ctx, page, problems } = await freshPage();
    await page.addInitScript((l) => localStorage.setItem('bia-tool-lang', l), lang);
    await go(page, '#/processes');
    await page.waitForSelector('.prioritized-table thead th');
    const heads = (await page.locator('.prioritized-table thead th').allInnerTexts()).join(' | ');
    assert.ok(heads.includes(word), `${lang}: ${heads}`);
    await go(page, '#/dashboard');
    await page.waitForSelector('.findings .term-note li');
    assert.equal(await page.locator('.findings .term-note li').count(), 3);
    assert.deepEqual(problems, []);
    await ctx.close();
  }
});

// ------------------------------------------------------------------ Part G

test('G: on a phone, menus and dialogs close with Escape and with a tap outside, and focus goes back', async () => {
  const { ctx, page, problems } = await freshPage(PHONE);
  await go(page, '#/processes');
  await page.waitForSelector('.prioritized-table tbody tr');
  const more = page.locator('.row-more').first();
  const openMenus = () => page.locator('.menu:not([hidden])').count();
  // the ⋯ row menu (a bottom sheet): Escape
  await more.click();
  assert.equal(await openMenus(), 1);
  const rowH = await page.locator('.menu:not([hidden]) [data-action="delete"]').evaluate((el) => el.getBoundingClientRect().height);
  assert.ok(rowH >= 48, `sheet rows are ${rowH}px`);
  await page.keyboard.press('Escape');
  assert.equal(await openMenus(), 0);
  assert.ok(await more.evaluate((el) => el === document.activeElement), 'focus back on ⋯');
  // tap outside
  await more.click();
  await page.mouse.click(20, 400);
  assert.equal(await openMenus(), 0);
  // the stepper list
  await page.click('.stepper-toggle');
  assert.ok(await page.locator('.stepper-list').isVisible());
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('.stepper-list').isVisible(), false);
  assert.ok(await page.locator('.stepper-toggle').evaluate((el) => el === document.activeElement));
  await page.click('.stepper-toggle');
  await page.mouse.click(200, 700);
  assert.equal(await page.locator('.stepper-list').isVisible(), false);
  // the phone menu
  await page.click('.nav-toggle');
  assert.ok(await page.locator('#nav-list').isVisible());
  // Round 7: only the Help items (the stepper dropdown lists the steps)
  assert.equal(await page.locator('#nav-list a[data-key]').count(), 0);
  assert.deepEqual(await page.locator('#nav-list .nav-help-btn').evaluateAll((bs) => bs.map((b) => b.dataset.action)), ['help-tour', 'help-method', 'help-settings']);
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#nav-list').isVisible(), false);
  assert.ok(await page.locator('.nav-toggle').evaluate((el) => el === document.activeElement));
  // a dialog: Escape, then a tap on the backdrop
  await go(page, '#/settings');
  await page.waitForSelector('#s-data-sec');
  await page.click('#s-data-sec > summary');
  await page.click('#set-erase');
  await page.waitForSelector('dialog[open]');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  assert.ok(await page.locator('#set-erase').evaluate((el) => el === document.activeElement), 'focus back on Erase');
  await page.click('#set-erase');
  await page.waitForSelector('dialog[open]');
  await page.mouse.click(5, 5);
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
  assert.equal((await stored(page)).processes.length, 6, 'nothing erased');
  assert.deepEqual(problems, []);
  await ctx.close();
});
