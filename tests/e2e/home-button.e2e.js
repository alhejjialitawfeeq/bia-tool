// A visible way back to Home: the header Home button, the phone menu, step 1's Back and the Report's Done.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { env, freshPage } from './harness.mjs';

const ROUTES = ['#/organization', '#/processes', '#/processes/quick', 'editor', '#/dashboard', '#/report', '#/settings', '#/about'];
const LABEL = { en: 'Home', ar: 'الرئيسية' };

async function open(w, lang) {
  const phone = w < 1000;
  const r = await freshPage({ viewport: { width: w, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone });
  await r.page.addInitScript((l) => localStorage.setItem('bia-tool-lang', l), lang);
  await r.page.goto(`${env.base}#/home`);
  await r.page.waitForSelector('#home-sample, #home-continue');
  return r;
}
const editorHash = (page) => page.evaluate(() => `#/processes/${encodeURIComponent(JSON.parse(localStorage.getItem('bia-tool-v1')).processes[0].id)}`);

for (const w of [1366, 390]) {
  for (const lang of ['en', 'ar']) {
    test(`Home button on every page (${lang}, ${w}px): visible, labelled, one click to Home`, async () => {
      const { ctx, page, problems } = await open(w, lang);
      assert.equal(await page.locator('#header-home').isVisible(), false, 'hidden on Home itself');
      for (const r of ROUTES) {
        const hash = r === 'editor' ? await editorHash(page) : r;
        await page.goto(`${env.base}${hash}`);
        await page.waitForSelector('#page-title, .wiz-progress');
        const btn = page.locator('#header-home');
        assert.ok(await btn.isVisible(), `${hash}: visible`);
        assert.equal((await btn.innerText()).trim(), LABEL[lang], `${hash}: icon + text`);
        assert.equal(await btn.locator('svg').count(), 1);
        const box = await btn.boundingBox();
        assert.ok(box.height >= 44 && box.width >= 44, `${hash}: touch target ${box.width}x${box.height}`);
        // at the start of the header actions: before Undo (left in English, right in Arabic)
        const undo = await page.locator('.undo-btn').boundingBox();
        assert.ok(lang === 'ar' ? box.x > undo.x : box.x < undo.x, `${hash}: before Undo`);
        await btn.click();
        await page.waitForFunction(() => location.hash === '#/home');
        await page.waitForSelector('#home-sample, #home-continue');
      }
      assert.deepEqual(problems, []);
      await ctx.close();
    });
  }
}

test('360px: no horizontal overflow and a one-row header on every page (EN and AR)', async () => {
  for (const lang of ['en', 'ar']) {
    const { ctx, page, problems } = await open(360, lang);
    for (const r of ROUTES) {
      const hash = r === 'editor' ? await editorHash(page) : r;
      await page.goto(`${env.base}${hash}`);
      await page.waitForSelector('#page-title, .wiz-progress');
      const m = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, hh: document.querySelector('.site-header').getBoundingClientRect().height }));
      assert.ok(m.sw <= m.cw, `${lang} ${hash}: overflow ${m.sw} > ${m.cw}`);
      assert.ok(m.hh < 80, `${lang} ${hash}: header wraps (${m.hh}px)`);
      assert.ok(await page.locator('#header-home').isVisible(), `${lang} ${hash}`);
    }
    assert.deepEqual(problems, []);
    await ctx.close();
  }
});

test('phone menu starts with Home; step 1 Back and the Report Done go Home', async () => {
  for (const lang of ['en', 'ar']) {
    const { ctx, page, problems } = await open(390, lang);
    await page.goto(`${env.base}#/processes`);
    await page.waitForSelector('#page-title');
    await page.click('.nav-toggle');
    const first = page.locator('#nav-list > li').first();
    assert.equal((await first.innerText()).trim(), LABEL[lang]);
    await first.locator('a').click();
    await page.waitForFunction(() => location.hash === '#/home');

    await page.goto(`${env.base}#/organization`);
    const back = page.locator('#step-home');
    await back.waitFor();
    assert.equal((await back.innerText()).trim(), LABEL[lang]);
    // the chevron is drawn by CSS: "‹ Home" / «› الرئيسية»
    assert.equal(await back.locator('.chev-start').evaluate((el) => getComputedStyle(el, '::before').content), lang === 'ar' ? '"›"' : '"‹"');
    await back.click();
    await page.waitForFunction(() => location.hash === '#/home');

    await page.goto(`${env.base}#/report`);
    const done = page.locator('#step-finish');
    await done.waitFor();
    assert.equal((await done.innerText()).trim(), lang === 'ar' ? 'تم' : 'Done');
    await done.click();
    await page.waitForFunction(() => location.hash === '#/home');
    assert.deepEqual(problems, []);
    await ctx.close();
  }
});
