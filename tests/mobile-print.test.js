// Mobile "Download report": phones and tablets cannot print from an iframe, so
// the Arabic report opens in its own tab there (with an on-screen print
// button), and on iOS the English PDF opens in a tab. Desktops are unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isIOS, isMobileBrowser } from '../js/storage.js';
import { buildReportHtml } from '../js/report-html.js';
import { buildDemoData } from '../js/demo.js';
import { translator } from '../js/i18n/index.js';

const UA = {
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidTablet: 'Mozilla/5.0 (Linux; Android 13; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  ipadOS: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
};
const nav = (userAgent, maxTouchPoints = 0, extra = {}) => ({ userAgent, maxTouchPoints, ...extra });
const media = (touchOnly) => () => ({ matches: touchOnly });

test('phones and tablets are detected (iPadOS reports a Mac with touch)', () => {
  for (const n of [nav(UA.android, 5), nav(UA.iphone, 5), nav(UA.iphoneChrome, 5), nav(UA.ipadOS, 5)]) assert.equal(isMobileBrowser(n, media(false)), true, n.userAgent);
  // an Android tablet asking for the desktop site: no "Mobile" in the UA, touch only
  assert.equal(isMobileBrowser(nav(UA.androidTablet, 5), media(true)), true);
  assert.equal(isMobileBrowser(nav(UA.windowsChrome, 0, { userAgentData: { mobile: true } }), media(false)), true);
});

test('desktops keep the iframe print (touch-screen laptops included)', () => {
  assert.equal(isMobileBrowser(nav(UA.windowsChrome, 0), media(false)), false);
  assert.equal(isMobileBrowser(nav(UA.windowsChrome, 10), media(false)), false, 'touch laptop with a mouse/trackpad');
  assert.equal(isMobileBrowser(nav(UA.macSafari, 0), media(false)), false);
  assert.equal(isMobileBrowser(nav(UA.windowsChrome, 0), () => { throw new Error('no matchMedia'); }), false);
  assert.equal(isMobileBrowser(undefined), false);
  assert.equal(isMobileBrowser(nav(UA.windowsChrome), undefined), false);
});

test('iOS (every iOS browser, iPadOS too) is detected for the PDF tab', () => {
  assert.equal(isIOS(nav(UA.iphone, 5)), true);
  assert.equal(isIOS(nav(UA.iphoneChrome, 5)), true);
  assert.equal(isIOS(nav(UA.ipadOS, 5)), true);
  assert.equal(isIOS(nav(UA.macSafari, 0)), false);
  assert.equal(isIOS(nav(UA.android, 5)), false);
  assert.equal(isIOS(undefined), false);
});

test('report in its own tab: print button on screen, hidden when printed, mobile viewport', () => {
  const tr = translator('ar');
  const html = buildReportHtml(buildDemoData('2026-01-01', { lang: 'ar' }), tr, { today: '2026-01-01', printButton: tr('rep.printBtn') });
  assert.match(html, /<button type="button" class="print-btn" id="bia-print-btn">طباعة \/ حفظ PDF<\/button>/);
  assert.match(html, /@media print \{ \.print-bar \{ display: none !important; \} \}/);
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
  assert.doesNotMatch(html, /<script/i, 'no script runs in the report');
  assert.equal(translator('en')('rep.printBtn'), 'Print / Save as PDF');
});

test('desktop iframe report is unchanged: no button, no viewport', () => {
  const tr = translator('ar');
  const html = buildReportHtml(buildDemoData('2026-01-01', { lang: 'ar' }), tr, { today: '2026-01-01' });
  assert.doesNotMatch(html, /print-btn|print-bar|name="viewport"/);
});

test('the new tab is opened in the tap itself, before any await', () => {
  const src = readFileSync('js/actions.js', 'utf8');
  const body = (name) => {
    const start = src.search(new RegExp(`export (async )?function ${name}\\(`));
    assert.ok(start >= 0, name);
    return src.slice(start, src.indexOf('\n}\n', start)).replace(/\/\/.*$/gm, ''); // code only
  };
  // printArabic is synchronous up to window.open()
  const print = body('printArabic');
  assert.doesNotMatch(print, /\bawait\b/);
  assert.match(print, /window\.open\(/);
  for (const name of ['exportPdf', 'downloadSamplePdf']) {
    const fn = body(name);
    assert.ok(fn.indexOf('openDownloadTab()') >= 0 && fn.indexOf('openDownloadTab()') < fn.indexOf('await'), `${name}: tab first`);
  }
});

test('pop-up blocked: the message is in Arabic and English, with the English PDF', () => {
  for (const lang of ['ar', 'en']) {
    const tr = translator(lang);
    for (const k of ['act.popupBlockedTitle', 'act.popupBlockedText', 'act.popupBlockedPdf']) assert.notEqual(tr(k), k, `${lang} ${k}`);
  }
  assert.match(translator('ar')('act.popupBlockedText'), /[؀-ۿ]/);
});
