import { launch, fixture, card, version, shot, source } from './browser.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// Only append the container we remove. The fixture's leading HTML comment otherwise leaks sibling nodes.
const sample = card.slice(card.indexOf('<div class="container')).trim();
const browser = await launch();
const prior = process.env.BFB_COMPARE;
const bundles = prior ? [readFileSync(prior, 'utf8'), source] : [source];
const long = process.argv.includes('--long');
try {
  console.log({ version, browser: browser.version(), long });
  const results = new Map();
  for (let run = 0; run < (long ? 1 : 6); run++) {
    for (const bundle of run % 2 ? [...bundles].reverse() : bundles) {
      const label = (prior ? (bundle === source ? 'after-' : 'before-') : '') + bundle.match(/@version\s+(\S+)/)[1];
      if (!results.has(label)) results.set(label, []);
      const rounds = results.get(label);
      const start = performance.now();
      const { page, ctx, finish } = await fixture(browser, {
        bundle,
        html: sample.repeat(50),
        config: { block: { keywords: Array.from({ length: 500 }, (_, i) => '样本词' + i) } },
      });
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Performance.enable');
      const metrics = async () =>
        Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
      const before = await metrics();
      await page.waitForSelector('[data-bfb-done]');
      const initial = performance.now() - start;
      const panel = await page.evaluate(() => {
        const t = performance.now();
        document.querySelector('#bfb-badge').click();
        return performance.now() - t;
      });
      if (run === 0 && !long) await shot(page, 'base-' + label);
      const rebuild = await page.evaluate(() => {
        const t = performance.now();
        document.querySelector('#bfb-fuzzy').click();
        document.querySelector('#bfb-panel .x').click();
        window.slow = [];
        new PerformanceObserver((list) => window.slow.push(...list.getEntries().map((e) => e.duration))).observe({
          type: 'longtask',
        });
        return performance.now() - t;
      });

      const times = [];
      const samples = [];
      const since = performance.now();
      for (let i = 0; long ? performance.now() - since < 900000 : i < 100; i++) {
        const t = performance.now();
        await page.evaluate((html) => {
          document.body.insertAdjacentHTML('beforeend', html);
          window.scrollTo(0, document.body.scrollHeight);
          if (document.querySelectorAll('.container').length > 100) document.querySelector('.container').remove();
        }, sample);
        if (long) await page.waitForTimeout(1000);
        else await page.waitForFunction(() => !document.querySelector('.bili-video-card:not([data-bfb-done])'));
        const marked = await page.evaluate(() => !document.querySelector('.bili-video-card:not([data-bfb-done])'));
        assert.ok(marked);
        times.push(performance.now() - t);
        if (i % 20 === 0) {
          await cdp.send('HeapProfiler.collectGarbage');
          const m = await metrics();
          samples.push([i, +(m.JSHeapUsedSize / 1048576).toFixed(2), m.Nodes, +m.TaskDuration.toFixed(3)]);
          if (long && i % 100 === 0) console.log(samples.at(-1));
        }
      }
      const end = await metrics();
      times.sort((a, b) => a - b);
      const row = {
        initial,
        panel,
        rebuild,
        p50: times[Math.floor(times.length * 0.5)],
        p95: times[Math.floor(times.length * 0.95)],
        cpuMs: (end.TaskDuration - before.TaskDuration) * 1000,
        MB: end.JSHeapUsedSize / 1048576,
        ...(await page.evaluate(() => ({ longTasks: slow.length, requests: requests.length }))),
      };
      console.log(JSON.stringify({ label, run, row, samples, batches: times.length }));
      if (run) rounds.push(row);
      await finish();
    }
  }
  if (!long)
    for (const [label, rounds] of results)
      console.log(
        'median',
        label,
        JSON.stringify(
          Object.fromEntries(Object.keys(rounds[0]).map((k) => [k, rounds.map((r) => r[k]).sort((a, b) => a - b)[2]]))
        )
      );
} finally {
  await browser.close();
}
