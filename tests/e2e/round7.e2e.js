// Round 7: data safety (A1–A5) and the last polish.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { env, freshPage, stored } from './harness.mjs';

const go = (page, hash) => page.goto(`${env.base}${hash}`);
const startOwn = async (page) => {
  await page.click('#banner-sample [data-action="sample-start"]');
  await page.waitForFunction(() => location.hash === '#/organization');
  await page.waitForSelector('#banner-return');
};
const storedName = (page, name) => page.waitForFunction((n) => JSON.parse(localStorage.getItem('bia-tool-v1') || '{}').organization?.name === n, name);

test('A1: a second "Start my own BIA" becomes "Back to my BIA" and never drops the user\'s own work', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  await startOwn(page);
  await page.fill('#org-assessor', 'Ali');
  await page.fill('#org-name', 'My shop');
  await storedName(page, 'My shop');
  // Back to the sample
  await page.click('#banner-return [data-action="return-restore"]');
  await page.waitForFunction(() => /Najd Horizon/.test(JSON.parse(localStorage.getItem('bia-tool-v1')).organization.name));
  assert.match(await page.locator('#toast-region').innerText(), /The sample is back\./);
  const btn = page.locator('#banner-sample [data-action="sample-start"]');
  assert.equal((await btn.innerText()).trim(), 'Back to my BIA');
  // Home offers the same, and has no separate "Previous work" card
  await go(page, '#/home');
  await page.waitForSelector('#home-start');
  assert.equal((await page.locator('#home-start').innerText()).trim(), 'Back to my BIA');
  assert.equal(await page.locator('#home-prev').count(), 0);
  await page.click('#home-start');
  await storedName(page, 'My shop');
  assert.match(await page.locator('#toast-region').innerText(), /Your previous work is back\./);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('A2: "Erase all data" really erases once its message is closed (no previous work, no history after a reload)', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/settings');
  await page.waitForSelector('#s-data-sec');
  await page.click('#s-data-sec > summary');
  await page.click('#set-erase');
  await page.waitForSelector('dialog[open]');
  assert.match(await page.locator('dialog[open]').innerText(), /Until you close the next message, "Restore it" brings them back\./);
  await page.click('dialog[open] .btn-danger');
  await page.waitForSelector('#banner-return');
  assert.equal(await page.locator('#toast-region .toast-action').count(), 0, 'the banner offers the way back: no second Undo');
  await page.click('#banner-return [data-action="return-dismiss"]');
  await page.reload();
  await page.waitForSelector('#page-title');
  const left = await page.evaluate(() => ({
    prev: localStorage.getItem('bia-tool-previous'),
    past: JSON.parse(localStorage.getItem('bia-tool-history-v1') || '{"past":[]}').past.length
  }));
  assert.deepEqual(left, { prev: null, past: 0 });
  assert.equal((await stored(page)).processes.length, 0);
  assert.ok(await page.locator('#undo-btn').isDisabled());
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('A3: typing a name (one undo step) does not make "Back to the sample" go away', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  await startOwn(page);
  await page.fill('#org-assessor', 'Ali');
  // 13 keystrokes, each one saved, but one undo step (the banner used to go after about 4)
  await page.locator('#org-name').pressSequentially('Corner bakery', { delay: 30 });
  await storedName(page, 'Corner bakery');
  assert.ok(await page.locator('#banner-return').isVisible());
  // once the new BIA has content the banner says so
  assert.match(await page.locator('#banner-return').innerText(), /This is your own BIA\. The sample is one click away\./);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('A4: after Start own → Undo, nothing offers to "restore" the data that is already open', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  await startOwn(page);
  await page.click('#undo-btn');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('bia-tool-v1')).processes.length === 6);
  await go(page, '#/home');
  await page.waitForSelector('#home-start');
  assert.equal(await page.locator('#banner-return').count(), 0);
  assert.equal((await page.locator('#home-start').innerText()).trim(), 'Start my own BIA');
  assert.doesNotMatch(await page.locator('main').innerText(), /Previous work/);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('A5: with an unsaved draft with errors, one Undo only discards the draft', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/processes');
  await page.waitForSelector('.process-link');
  // a saved change first, so there is something Undo could also take back
  await page.click('.row-more >> nth=0');
  await page.click('.menu:not([hidden]) [data-action="duplicate"]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('bia-tool-v1')).processes.length === 7);
  const before = await stored(page);
  await page.click('.process-link >> nth=0');
  await page.waitForSelector('#f-name');
  const name = await page.inputValue('#f-name');
  await page.fill('#f-name', '');
  await page.waitForSelector('#save-status.status-error');
  await page.click('#undo-btn');
  await page.waitForFunction(() => /Undone: unsaved change/.test(document.getElementById('toast-region').textContent));
  assert.equal(await page.inputValue('#f-name'), name);
  assert.equal((await stored(page)).processes.length, 7, 'the duplicate is still there');
  assert.deepEqual((await stored(page)).processes, before.processes);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('A6/A7: the "download backup" banner survives a language switch; the phone stepper leaves no listener behind', async () => {
  const { ctx, page, problems } = await freshPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  await page.evaluate(() => localStorage.setItem('bia-tool-v1', '{"schemaVersion":2,"organization":{"name":"Mine"},"processes":[{"name":"half'));
  await page.reload();
  await page.waitForSelector('#banner-corrupt');
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => document.documentElement.lang === 'ar');
  await page.waitForSelector('#banner-corrupt');
  await page.click('.lang-btn[lang="en"]');
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  // open the phone step list, then re-render the page: a later tap must not hit a stale listener
  await go(page, '#/processes');
  await page.waitForSelector('.stepper-toggle');
  await page.click('.stepper-toggle');
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('bia:rerender')));
  await page.click('.stepper-toggle');
  assert.equal(await page.locator('.stepper-toggle').getAttribute('aria-expanded'), 'true');
  await page.mouse.click(200, 780); // a tap outside closes it
  await page.waitForFunction(() => document.querySelector('.stepper-toggle').getAttribute('aria-expanded') === 'false');
  assert.deepEqual(problems, []);
  await ctx.close();
});

// ------------------------------------------------------------------ Parts B and C

test('B/C: Saved pill only after an edit; Quick add "Step n of 4" with Back/Next at the ends; Results has no Priority order card and folded tables', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  assert.equal(await page.locator('#save-status').isVisible(), false, 'nothing to report before an edit');
  assert.equal(await page.locator('#d-prio').count(), 0);
  assert.equal(await page.locator('details.dep-type[open]').count(), 0);
  // the stepper never ticks Results
  assert.equal(await page.locator('.stepper-item.done .stepper-link[data-step="results"]').count(), 0);
  // the jump list carries "How this tool works"
  assert.equal(await page.locator('.intro-line').count(), 0);
  assert.equal(await page.locator('.jump-list a[href="#/home"]').count(), 1);
  await go(page, '#/processes/quick');
  await page.waitForSelector('.wiz-progress');
  assert.equal(await page.locator('.wiz-progress').innerText(), 'Step 1 of 4: Basics');
  assert.equal(await page.locator('.wiz-card h2').count(), 0, 'no heading repeating "Basics"');
  const [back, nextBtn] = await Promise.all([page.locator('#wiz-back').boundingBox(), page.locator('#wiz-next').boundingBox()]);
  const card = await page.locator('.wiz-card').boundingBox();
  assert.ok(nextBtn.x + nextBtn.width > card.x + card.width - 40, 'Next at the end');
  assert.ok(back.x < card.x + 40, 'Back at the start');
  // a real edit: the pill appears
  await go(page, '#/processes');
  await page.click('.row-more >> nth=0');
  await page.click('.menu:not([hidden]) [data-action="duplicate"]');
  await page.waitForSelector('#save-status', { state: 'visible' });
  // Help menu: no "Show introduction"
  await page.click('.help-menu-btn');
  assert.equal(await page.locator('.site-header [data-action="help-intro"]').count(), 0);
  assert.deepEqual(problems, []);
  await ctx.close();
});
