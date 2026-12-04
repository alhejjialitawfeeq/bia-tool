// Shared Playwright harness for the Round 5 e2e tests (not a test file itself).
import { before, after } from 'node:test';
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

export const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json' };

export const env = { base: null, browser: null };
let server;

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
  env.base = `http://127.0.0.1:${server.address().port}/`;
  env.browser = await chromium.launch();
});

after(async () => {
  await env.browser?.close();
  server?.close();
});

/** A fresh context: empty storage on the first load only (reloads keep the data), tour marked seen unless asked. */
export async function freshPage(opts = {}, { tourSeen = true } = {}) {
  const ctx = await env.browser.newContext({ viewport: { width: 1366, height: 900 }, acceptDownloads: true, reducedMotion: 'reduce', ...opts });
  const page = await ctx.newPage();
  const problems = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(m.text());
  });
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`);
  });
  await page.addInitScript((seen) => {
    if (!sessionStorage.getItem('e2e-init')) {
      sessionStorage.setItem('e2e-init', '1');
      localStorage.clear();
      if (seen) localStorage.setItem('bia-tool-tour-seen', '1');
    }
  }, tourSeen);
  return { ctx, page, problems };
}

export const stored = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('bia-tool-v1') || 'null'));
export const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
