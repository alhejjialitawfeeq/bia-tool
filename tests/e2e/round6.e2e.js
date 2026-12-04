// Round 6: final polish (bugs, one journey, shorter pages, wording).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { env, freshPage, stored, PHONE } from './harness.mjs';

const go = (page, hash) => page.goto(`${env.base}${hash}`);
const draftKeys = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('bia-tool-draft-')));
const startOwn = async (page) => {
  await page.click('#banner-sample button.btn-primary');
  await page.waitForFunction(() => location.hash === '#/organization');
  await page.waitForSelector('#banner-return');
};

// ------------------------------------------------------------------ Part A

test('A1: a half-typed Quick add on the sample is gone after "Start my own BIA" and after "Reset sample"', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/processes/quick');
  await page.fill('#wiz-name', 'Half typed');
  await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('bia-tool-draft-')));
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  await startOwn(page);
  assert.deepEqual(await draftKeys(page), []);
  await go(page, '#/processes/quick');
  assert.equal(await page.inputValue('#wiz-name'), '');
  // back to the sample, edit it, start a Quick add, then Reset sample
  await page.click('#banner-return [data-action="return-restore"]');
  await page.waitForTimeout(300);
  await go(page, '#/organization');
  await page.fill('#org-location', 'Somewhere else');
  await page.waitForSelector('#banner-sample [data-action="sample-reset"]');
  await go(page, '#/processes/quick');
  await page.fill('#wiz-name', 'Another half');
  await page.waitForFunction(() => Object.keys(localStorage).some((k) => k.startsWith('bia-tool-draft-quick')));
  await page.click('#banner-sample [data-action="sample-reset"]');
  await page.waitForTimeout(300);
  assert.deepEqual(await draftKeys(page), []);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('A2: the sample comes back in the current language (Back to the sample, and Undo)', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  await startOwn(page);
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => document.documentElement.lang === 'ar');
  await page.click('#banner-return [data-action="return-restore"]');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('bia-tool-v1')).organization.name === 'شركة نجد هورايزن للخدمات اللوجستية');
  // Undo path: start own in English, switch to Arabic, Undo
  await page.click('.lang-btn[lang="en"]');
  await page.waitForFunction(() => document.documentElement.lang === 'en');
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  await startOwn(page);
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => document.documentElement.lang === 'ar');
  await page.click('#undo-btn');
  await page.waitForFunction(() => JSON.parse(localStorage.getItem('bia-tool-v1')).organization.name === 'شركة نجد هورايزن للخدمات اللوجستية');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('A3/A4/A6: a download marks step 4 done at once; at most 10 undo steps are stored; the save status is not a live region', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/report');
  await page.waitForSelector('#export-report');
  assert.equal(await page.locator('.stepper-item.done .stepper-link[data-step="report"]').count(), 0);
  await Promise.all([page.waitForEvent('download'), page.click('#export-report')]);
  await page.waitForSelector('.stepper-item.done .stepper-link[data-step="report"]');
  assert.equal(await page.locator('#save-status[role], #save-status[aria-live]').count(), 0);
  await go(page, '#/organization');
  for (let i = 0; i < 14; i += 1) {
    await page.fill('#org-location', `Place ${i}`);
    await page.locator('#org-location').blur();
    await page.waitForTimeout(2100); // outside the 2 s typing merge
  }
  const h = await page.evaluate(() => JSON.parse(localStorage.getItem('bia-tool-history-v1')));
  assert.equal(h.past.length, 10);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('A5: typing then reloading at once keeps the last keystrokes', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/organization');
  await page.fill('#org-location', 'Jubail');
  await page.reload();
  await page.waitForSelector('#org-location');
  assert.equal((await stored(page)).organization.location, 'Jubail');
  assert.deepEqual(problems, []);
  await ctx.close();
});
