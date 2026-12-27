// Playwright uses a fresh context. Offline pages only see our fixtures and GM doubles.
import { chromium, firefox } from 'playwright';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

export const output = process.env.BFB_OUTPUT;
if (output) mkdirSync(output, { recursive: true });
export const source = readFileSync(process.env.BFB_SCRIPT || 'biliHoyoFairy.user.js', 'utf8');
export const version = source.match(/@version\s+(\S+)/)[1];
export const card = readFileSync('tests/fixtures/html/home-feed-card.html', 'utf8');
export const home = 'https://www.bilibili.com/';
export function launch() {
  const channel = process.env.BFB_BROWSER || (existsSync(chromium.executablePath()) ? 'chromium' : 'chrome');
  return channel === 'firefox' ? firefox.launch() : chromium.launch(channel === 'chromium' ? {} : { channel });
}

export function mockGM({ config, version, live, seed }) {
  const storage = live ? {} : localStorage;
  if (seed) Object.assign(storage, seed);
  if (!seed && !storage.bfb_config_v2) storage.bfb_config_v2 = JSON.stringify({ onboarded: true, ...config });
  const listeners = {};
  addEventListener('storage', (e) => listeners[e.key]?.forEach((fn) => fn(e.key, e.oldValue, e.newValue, true)));
  Object.assign(window, {
    GM_info: { script: { version } },
    GM_getValue: (key, fallback) => storage[key] ?? fallback,
    GM_setValue: (key, value) => {
      storage[key] = value;
    },
    GM_deleteValue: (key) => {
      delete storage[key];
    },
    GM_addValueChangeListener: (key, fn) => (listeners[key] ||= []).push(fn),
    GM_addStyle: (css) => {
      const style = document.createElement('style');
      style.textContent = css;
      const put = () => (document.head || document.documentElement).append(style);
      if (document.documentElement) put();
      else document.addEventListener('DOMContentLoaded', put, { once: true });
      return style;
    },
    menus: {},
    requests: [],
    replies: [],
    GM_registerMenuCommand: (name, action) => {
      window.menus[name] = action;
    },
    GM_xmlhttpRequest: (opts) => {
      window.requests.push(opts);
      const reply = window.replies.shift();
      if (reply) queueMicrotask(() => opts.onload({ status: 200, responseText: JSON.stringify(reply) }));
      else if (live) opts.onerror();
    },
  });
}

export async function fixture(
  browser,
  {
    url = home,
    config = {},
    html = card,
    seed,
    bundle = source,
    context,
    theme = 'light',
    viewport = { width: 1440, height: 900 },
  } = {}
) {
  const ctx = context || (await browser.newContext({ colorScheme: theme, viewport, serviceWorkers: 'block' }));
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  await page.route('**/*', (route) => {
    const req = route.request();
    if (req.method() === 'GET' && req.isNavigationRequest() && req.url() === url)
      return route.fulfill({
        contentType: 'text/html',
        body:
          '<!doctype html><meta charset="utf-8"><style>body{background:#f1f3f6;font:14px system-ui} .container{width:240px;min-height:120px} .bili-video-card{padding:10px;background:white;min-height:90px}a{color:inherit}</style><body>' +
          html,
      });
    if (req.method() === 'GET' && req.url().startsWith('https://api.bilibili.com/x/'))
      return route.fulfill({
        json: {
          code: 0,
          data: {
            list: [
              { title: 'Demo', owner: { mid: 101, name: 'Author' }, bvid: 'BV101' },
              { title: 'Keep', bvid: 'BV102' },
            ],
          },
        },
      });
    errors.push('Unexpected request: ' + req.method() + ' ' + req.url());
    return route.abort();
  });
  await page.addInitScript({
    content:
      '(' +
      mockGM.toString() +
      ')(' +
      JSON.stringify({ config, version: bundle.match(/@version\s+(\S+)/)[1], seed, live: false }) +
      ');\n' +
      bundle,
  });
  page.setDefaultTimeout(4500);
  await page.goto(url);
  await page.waitForSelector('#bfb-badge');
  return {
    page,
    ctx,
    errors,
    finish: async () => {
      await ctx.close();
      assert.deepEqual(errors, []);
    },
  };
}

export async function shot(page, name, selector = '#bfb-panel') {
  if (!output) return;
  const path = join(output, name + '.png');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(320);
  if (selector) await page.locator(selector).screenshot({ path, animations: 'disabled' });
  else await page.screenshot({ path, animations: 'disabled' });
}
