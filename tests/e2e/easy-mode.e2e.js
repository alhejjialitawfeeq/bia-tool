// Round 5 "easy mode": undo everywhere, one-click back, try mode, clear steps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { env, freshPage, stored } from './harness.mjs';

const go = (page, hash) => page.goto(`${env.base}${hash}`);

test('A: header Undo reverses a Settings change; nothing to undo disables it', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/settings');
  await page.waitForSelector('#t-4');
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
  assert.match(await page.locator('#toast-region .toast-text').last().innerText(), /Your previous work is back\./);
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

test('B: own work -> Load sample -> "Back to my work" restores it exactly; the Home card offers it too', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  await startOwn(page);
  await page.fill('#org-name', 'Gulf Dental Clinics');
  await page.fill('#org-assessor', 'Ali');
  await page.waitForTimeout(400);
  const own = await stored(page);
  await go(page, '#/processes');
  await page.click('main .empty-state button:has-text("Load demo")');
  await page.waitForSelector('.findings-list li');
  assert.equal(await page.locator('dialog[open]').count(), 0);
  assert.match(await page.locator('#banner-return').innerText(), /You're looking at the sample\. Your own work \(Gulf Dental Clinics, 0 processes\) is kept safe\./);
  assert.match(await page.locator('#toast-region .toast-text').last().innerText(), /^Sample loaded: Najd Horizon Logistics Co\. \(fictional\)\.$/);
  await go(page, '#/home');
  assert.match(await page.locator('#home-prev').innerText(), /Previous work: Gulf Dental Clinics, 0 processes, saved \d{4}-\d{2}-\d{2}\./);
  await page.click('#banner-return [data-action="return-restore"]');
  await page.waitForTimeout(400);
  assert.deepEqual(await stored(page), own);
  // pressing Restore again swaps back to the sample
  await page.waitForSelector('#home-prev-restore');
  await page.click('#home-prev-restore');
  await page.waitForTimeout(400);
  assert.equal((await stored(page)).processes.length, 6);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('B: Erase all data asks once, then "Restore it"; a valid backup file opens at once, then "Restore earlier data"', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/settings');
  await page.waitForSelector('#t-4');
  const sample = await stored(page);
  await page.click('main button:has-text("Reset all data"), main button:has-text("Erase all data")');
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
  await page.waitForSelector('#t-4');
  await page.click('main .menu-wrap > button');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.menu-item:has-text("Import JSON"), .menu-item:has-text("Open a backup file")')]);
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
  await page.waitForSelector('#t-4');
  await page.click('main .menu-wrap > button');
  const [bad] = await Promise.all([page.waitForEvent('filechooser'), page.click('.menu-item:has-text("Import JSON"), .menu-item:has-text("Open a backup file")')]);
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
        await page.waitForSelector('.stepper-nav');
        assert.equal(await page.locator('.stepper-link[aria-current="step"]').getAttribute('data-step'), id, `${lang} ${hash}`);
        assert.equal(await page.locator('.step-eyebrow').count() > 0 || hash.includes('quick'), true);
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
  assert.equal(await page.locator('#step-footer .step-back').count(), 0, 'step 1 has no Back');
  assert.match(await page.locator('#step-footer').innerText(), /You can come back to this later\./);
  assert.match(await page.locator('#step-next').innerText(), /Next: Your processes/);
  for (const [hash, title] of [['#/processes', /Processes/], ['#/dashboard', /Results/], ['#/report', /Report/]]) {
    await page.click('#step-next');
    await page.waitForFunction(([h, re]) => location.hash === h && new RegExp(re).test(document.getElementById('page-title')?.textContent || ''), [hash, title.source]);
  }
  assert.equal(await page.locator('#step-next').count(), 0);
  assert.match(await page.locator('#step-finish').innerText(), /Finish – go to Home/);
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
  await page.click('.nav-list a[data-key="dashboard"]');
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
  await page.click('.nav-list a[data-key="organization"]');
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
