// Compare real bundle layouts. At 200% use half the CSS viewport and double the scale factor.
import { launch, fixture, shot, version, card } from './browser.mjs';
import assert from 'node:assert/strict';
const browser = await launch();
const issues = [];
try {
  console.log(browser.version(), version);
  for (const [width, height, scale] of [
    [1440, 900, 1],
    [1280, 720, 1],
    [390, 844, 1],
    [320, 640, 1],
    [720, 450, 2],
  ]) {
    for (const theme of ['light', 'dark']) {
      const id = [width, theme, scale].join('-');
      const context = await browser.newContext({
        viewport: { width, height },
        colorScheme: theme,
        deviceScaleFactor: scale,
        serviceWorkers: 'block',
      });
      const { page: p, finish } = await fixture(browser, {
        context,
        html: card.replaceAll('【原神】新版本前瞻全解析', '旅行摄影｜周末出发前的准备').replaceAll('样本UP甲', '山间相册'),
        config: {
          block: {
            uids: Array.from({length: 13}, (_, i) => String(100000 + i)),
            keywords: [
              '/长规则' + '测'.repeat(240) + '/',
              '旅行摄影',
              ...Array.from({ length: 500 }, (_, i) => '关键词' + i),
            ],
          },
          disabled: { 'block.uids': ['100000'] },
          uidNames: { '100000': '很长的名称'.repeat(10), '100001': '山海放映室' },
          allow: { upNames: ['放行作者'], uids: ['100001'] },
        },
      });
      await p.click('#bfb-badge');
      const tabs = p.locator('.tabs .tab');
      assert.equal(await tabs.count(), 6);
      for (const i of [0, 1, 2, 3, 4, 5, 6, 7, 8]) {
        await tabs.nth(i < 6 ? i : i === 8 ? 5 : i - 4).click();
        if (i === 1) {
          const authors = p.locator('.bfb-group.active .field').nth(1);
          await authors.locator('.chip-manage').click();
          await authors.locator('.chip').first().click();
          assert.equal(await authors.locator('.chip.sel.off').count(), 1);
          await authors.locator('.chip-search input').fill('/^100/');
          await authors.locator('.chip-bar button').first().click();
          assert.equal(await authors.locator('.chip.sel').count(), 13);
          const columns = await authors.locator('.people').evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length);
          assert.equal(columns, 2);
          await authors.locator('.chip').last().click();
          await p.locator('#bfb-panel').evaluate(el => { el.scrollTop = 0; });
        }
        if (i === 6) await p.check('#bfb-api');
        if (i === 7) await p.check('#bfb-cmt');
        // Opening an offscreen switch scrolls the panel. Check that switch against
        // the sticky header first, then measure the group at its original scroll position.
        if (i === 8) {
          await p.locator('.bfb-help').evaluateAll((nodes) => nodes.forEach((el) => el.open = true));
          await p.click('#bfb-health-timing >> xpath=../summary');
          await p.locator('#bfb-help-account').evaluate((el) => el.scrollIntoView({block:'center'}));
          if (width === 390) await shot(p, id + '-help');
          await p.locator('#bfb-panel').evaluate((el) => { el.scrollTop = 0; });
        }
        if (i === 6 || i === 7) {
          const control = i === 6 ? '#bfb-api' : '#bfb-cmt';
          const visible = await p.locator(control).evaluate((el) => {
            const box = el.getBoundingClientRect();
            return (
              box.top >= document.querySelector('.bfb-head').getBoundingClientRect().bottom &&
              box.bottom <= innerHeight
            );
          });
          assert.ok(visible, id + ' ' + control);
          if (width === 390 && theme === 'dark') await shot(p, id + '-expanded-' + i);
          await p.locator('#bfb-panel').evaluate((el) => {
            el.scrollTop = 0;
          });
        }
        const layout = await p.evaluate(() => {
          const panel = document.querySelector('#bfb-panel');
          const header = panel.querySelector('.bfb-head');
          const group = panel.querySelector('.bfb-group.active');
          const rect = (e) => e.getBoundingClientRect();
          const overlap = rect(header).bottom > rect(group).top + 1;
          const overflow = [panel, ...group.querySelectorAll('.sec,.switch,.toolbar,.addrow,.chip-tools,.chip-bar,.chips,.chip,.numgrid')]
            .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 2)
            .map((e) => e.className + ' ' + (e.scrollWidth - e.clientWidth));
          const outside = Array.from(panel.querySelectorAll('button,input,select,textarea'))
            .filter(
              (e) => e.offsetWidth && (rect(e).left < rect(panel).left - 1 || rect(e).right > innerWidth + 1)
            )
            .map((e) => e.id || e.className);
          return { overlap, overflow, outside };
        });
        if (layout.overlap || layout.overflow.length || layout.outside.length) issues.push({ id, i, ...layout });
        if (i === 0 || (width === 390 && theme === 'dark') || (width === 1440 && theme === 'light'))
          await shot(p, id + '-' + i);
      }
      if (width === 390 && theme === 'light') {
        await tabs.last().click();
        await p.fill('#bfb-list-input', '10001\n10002\n10003');
        await p.click('#bfb-list-block');
        await p.waitForSelector('.bfb-modal');
        assert.equal(await p.evaluate(() => document.activeElement.textContent), '取消');
        await p.keyboard.press('Tab');
        await p.keyboard.press('Tab');
        assert.ok(await p.evaluate(() => document.activeElement.closest('.bfb-modal') !== null));
        await shot(p, 'confirm', null);
        await p.keyboard.press('Escape');
        assert.ok(await p.isVisible('#bfb-panel'));
        assert.equal(await p.evaluate(() => document.activeElement.id), 'bfb-list-block');
        await tabs.first().click();
        await p.check('#bfb-compact');
        await p.uncheck('#bfb-enabled');
        await shot(p, 'paused');
        await p.keyboard.press('Escape');
        await p.waitForSelector('#bfb-panel', { state: 'hidden' });
        await shot(p, 'compact', '#bfb-badge');
      }
      console.log('checked', id, '6 tabs + 3 expanded');
      await finish();
    }
  }
  assert.deepEqual(issues, []);
} finally {
  await browser.close();
}
