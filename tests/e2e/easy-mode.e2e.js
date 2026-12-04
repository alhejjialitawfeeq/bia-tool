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
