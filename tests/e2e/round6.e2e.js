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

// ------------------------------------------------------------------ Part B

test('B: one stepper (no step links in the desktop header, no "Step n of 4" kicker), short labels, no tour pill, no intro card', async () => {
  const { ctx, page, problems } = await freshPage({}, { tourSeen: false });
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  assert.equal(await page.locator('.site-header a[data-key]:visible').count(), 0, 'no step links in the header');
  assert.equal(await page.locator('.stepper-nav').count(), 1);
  assert.equal(await page.locator('.step-eyebrow').count(), 0);
  assert.deepEqual((await page.locator('.stepper-name').allInnerTexts()).map((x) => x.trim()), ['Organization', 'Processes', 'Results', 'Report']);
  assert.equal(await page.locator('#tour-chip').count(), 0);
  assert.equal(await page.locator('.card.hero').count(), 0);
  assert.equal(await page.locator('dialog.tour').count(), 0);
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => document.documentElement.lang === 'ar');
  assert.deepEqual((await page.locator('.stepper-name').allInnerTexts()).map((x) => x.trim()), ['المنظمة', 'العمليات', 'النتائج', 'التقرير']);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('B3: Quick add – no page stepper, "Step n of 4", Back on question 1 leaves, three buttons on the Summary', async () => {
  for (const opts of [{}, PHONE]) {
    const { ctx, page, problems } = await freshPage(opts);
    await go(page, '#/processes');
    await page.waitForSelector('#add-process');
    await page.click('#add-process');
    await page.waitForSelector('#wiz-name');
    assert.equal(await page.locator('.stepper-nav').isVisible(), false);
    assert.match(await page.locator('.wiz-progress').innerText(), /^Step 1 of 4: Basics$/);
    assert.equal(await page.locator('#wiz-leave').count(), 0, 'no top Back button');
    assert.equal(await page.locator('#wiz-advanced').count(), 0, 'detailed form link only on the Summary');
    // templates come before the name field
    assert.ok(await page.evaluate(() => document.querySelector('.wiz-templates').compareDocumentPosition(document.getElementById('wiz-name')) & Node.DOCUMENT_POSITION_FOLLOWING));
    await page.click('#wiz-back');
    await page.waitForFunction(() => location.hash === '#/processes');
    await page.click('#add-process');
    await page.fill('#wiz-name', 'Returns');
    await page.fill('#wiz-department', 'Ops');
    await page.fill('#wiz-owner', 'Lead');
    await page.check('input[name="wiz-template"][value="warehouse"]');
    await page.click('#wiz-next');
    await page.click('#wiz-next');
    await page.click('#wiz-next');
    await page.waitForSelector('#wiz-save');
    assert.match(await page.locator('.wiz-progress').innerText(), /Summary/);
    assert.deepEqual((await page.locator('.wiz-nav button').allInnerTexts()).map((x) => x.trim()), ['Back', 'Save & add another', 'Save']);
    assert.equal(await page.locator('#wiz-advanced').innerText(), 'Open the detailed form');
    assert.deepEqual(problems, []);
    await ctx.close();
  }
});

test('B4–B6: one banner and one toast at a time; Home hides the previous-work card while the return banner shows', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/organization');
  await page.waitForSelector('#org-location');
  // an approved-looking sample edit must not add the approval banner on top of Try mode
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('bia-tool-v1'));
    s.organization.approval = { ...s.organization.approval, status: 'draft', changedSince: '1.0' };
    localStorage.setItem('bia-tool-v1', JSON.stringify(s));
  });
  await page.reload();
  await page.waitForSelector('#banner-sample');
  assert.equal(await page.locator('#banner-approval').count(), 0);
  // toasts: the newest replaces the old
  await go(page, '#/processes');
  await page.waitForSelector('.row-more');
  for (let i = 0; i < 2; i += 1) {
    await page.locator('.row-more').first().click();
    await page.click('.menu:not([hidden]) [data-action="duplicate"]');
  }
  assert.equal(await page.locator('#toast-region .toast').count(), 1);
  // Start own → Home: the banner offers the way back, the card does not repeat it
  await go(page, '#/dashboard');
  await page.click('#banner-sample button.btn-primary');
  await page.waitForSelector('#banner-return');
  await go(page, '#/home');
  await page.waitForSelector('.home-steps');
  assert.equal(await page.locator('#home-prev').count(), 0);
  await page.click('#banner-return [data-action="return-dismiss"]');
  // Round 7: no "Previous work" card at all; the slot holds the sample, so Home still says "Start my own BIA"
  await page.waitForFunction(() => !document.getElementById('banner-return'));
  assert.equal(await page.locator('#home-prev').count(), 0);
  assert.equal((await page.locator('#home-start').innerText()).trim(), 'Start my own BIA');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('B8/B9: Home "How it works" has plain numbers and no buttons; the banner hides "My own BIA" on Home only', async () => {
  const { ctx, page, problems } = await freshPage(PHONE);
  await go(page, '#/home');
  await page.waitForSelector('.home-steps');
  assert.equal(await page.locator('#home-steps-title').innerText(), 'How it works');
  assert.deepEqual((await page.locator('.home-steps .step-num').allInnerTexts()).map((x) => x.trim()), ['1', '2', '3', '4']);
  assert.equal(await page.locator('.home-steps button, .home-steps .icon').count(), 0);
  // Round 7: on Home the whole bare banner is hidden on a phone
  assert.equal(await page.locator('#banner-sample').isVisible(), false);
  await go(page, '#/processes');
  await page.waitForSelector('.row-more');
  assert.ok(await page.locator('#banner-sample [data-action="sample-start"]').isVisible());
  assert.deepEqual(problems, []);
  await ctx.close();
});

// ------------------------------------------------------------------ Part C

test('C1: Results has no KPI tiles, no threshold line; the dependency tables fit at 1366 px', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  assert.equal(await page.locator('.kpi').count(), 0);
  assert.doesNotMatch(await page.locator('main').innerText(), /Unacceptable level = 4/);
  assert.equal(await page.locator('#d-deps').innerText(), 'Dependencies – check workarounds (optional)');
  // Round 7: the tables start folded; open them to measure
  await page.evaluate(() => document.querySelectorAll('details.dep-type').forEach((d) => { d.open = true; }));
  const over = await page.locator('.dep-table').evaluateAll((ts) => ts.filter((tb) => tb.offsetWidth > tb.parentElement.clientWidth + 1).length);
  assert.equal(over, 0, 'no dependency table scrolls sideways');
  // Own data with no dependencies: the section is hidden
  await startOwn(page);
  await go(page, '#/dashboard');
  await page.waitForSelector('#page-title');
  assert.equal(await page.locator('#d-deps').count(), 0);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('C2: Processes list: no filters under 8, only manual RTOs are tagged, plain "things to check" text', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/processes');
  await page.waitForSelector('.prioritized-table tbody tr');
  assert.equal(await page.locator('.filter-details').count(), 0);
  const text = await page.locator('main').innerText();
  assert.doesNotMatch(text, /RTO tag|\(s\)|\(es\)/);
  assert.match(text, /6 of 6 complete processes shown\./);
  const tags = await page.locator('.prioritized-table .rto-tag').allInnerTexts();
  assert.ok(tags.length >= 1 && tags.every((x) => x === 'set manually'), tags.join());
  for (const issue of await page.locator('.name-cell .issue:not(.issue-ok)').allInnerTexts()) assert.match(issue.trim(), /^(1 thing|\d+ things) to check$/);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('C3: Report page: no "Open a backup file", no sample PDF on the sample, the last step says Done', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/report');
  await page.waitForSelector('#export-report');
  assert.equal(await page.locator('#report-open, #report-import').count(), 0);
  assert.equal(await page.locator('#report-sample-pdf').count(), 0);
  assert.equal(await page.locator('.step-later').count(), 0);
  assert.equal((await page.locator('#step-finish').innerText()).trim(), 'Done');
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => document.documentElement.lang === 'ar');
  assert.equal((await page.locator('#step-finish').innerText()).trim(), 'تم');
  assert.deepEqual(problems, []);
  await ctx.close();
});

// ------------------------------------------------------------------ Part D

test('D: sample is "In review"; Arabic validation wording, priority sentence and week/day axis words', async () => {
  const { ctx, page, problems } = await freshPage();
  await go(page, '#/dashboard');
  await page.waitForSelector('.findings-list li');
  assert.equal((await stored(page)).organization.approval.status, 'review');
  assert.match(await page.locator('.findings-list li').first().innerText(), /becomes unacceptable at 4h \(target recovery 1h\)\./);
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => document.documentElement.lang === 'ar');
  const heads = await page.locator('.heatmap thead th').allInnerTexts();
  assert.ok(heads.includes('أسبوعين') && heads.includes('30 يوماً'), heads.join('|'));
  assert.ok(!heads.some((x) => /\d+ أسبوع/.test(x)), heads.join('|'));
  const main = await page.locator('main').innerText();
  assert.match(main, /تحقّق منها مالكوها/);
  assert.doesNotMatch(main, /المعتمدة من مالكيها/);
  await page.click('.findings-list a.process-link, .heatmap .hm-name a >> nth=0');
  await page.waitForSelector('.why-tier:not([hidden])');
  assert.match(await page.locator('.why-tier').innerText(), /الأولوية T1: يصبح .* عند 4 س، لذا استعِد خلال 1 س\./);
  assert.deepEqual(problems, []);
  await ctx.close();
});

// ------------------------------------------------------------------ Part E

test('E: author line on Home; phone header shows the app name and no save dot', async () => {
  const { ctx, page, problems } = await freshPage(PHONE);
  await go(page, '#/home');
  await page.waitForSelector('.home-by a');
  assert.equal(await page.locator('.home-by a').innerText(), 'by Ali Alhejji · Risk Management & Business Continuity student, IAU');
  assert.ok(await page.locator('.brand-name').isVisible());
  assert.equal(await page.locator('.brand-name').innerText(), 'BIA Tool');
  assert.equal(await page.locator('.save-dot').count(), 0);
  assert.equal(await page.locator('#save-status').isVisible(), false);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.click('.lang-btn[lang="ar"]');
  await page.waitForFunction(() => document.documentElement.lang === 'ar');
  // the header re-renders after the language switch: wait for it rather than read it at once
  await page.waitForFunction(() => document.querySelector('.brand-name')?.textContent === 'أداة BIA');
  await page.waitForFunction(() => /جامعة الإمام عبدالرحمن بن فيصل/.test(document.querySelector('.home-by a')?.textContent || ''));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  assert.deepEqual(problems, []);
  await ctx.close();
});
