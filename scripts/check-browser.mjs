import { launch, fixture, shot, home, card, version } from './browser.mjs';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const browser = await launch();
console.log(browser.version(), version);
let failed = 0;
async function check(name, options, run) {
  let test;
  try {
    test = await fixture(browser, options);
    await run(test.page, test.ctx);
    await test.finish();
    console.log('PASS', name);
  } catch (e) {
    failed++;
    console.error('FAIL', name, e.message, test?.errors);
    if (test) await shot(test.page, 'failure-' + failed, null).catch(() => {});
    await test?.ctx.close();
  }
}
const open = async (p, tab = '基础') => {
  await p.click('#bfb-badge');
  await p.locator('.tabs .tab').filter({ hasText: tab }).click();
};
const feed = async (p) =>
  p.evaluate(
    async () => (await (await fetch('https://api.bilibili.com/x/web-interface/popular')).json()).data.list.length
  );
const login = async (p) =>
  p.evaluate(() => {
    document.cookie = 'bili_jct=fixture; path=/';
    document.cookie = 'DedeUserID=999; path=/';
  });
const writes = async (p) =>
  p.evaluate(() => requests.filter((r) => r.method === 'POST').map((r) => new URLSearchParams(r.data).get('fid')));
const accept = (p) => p.click('.bfb-modal-btns button:last-child');
const blocked = { block: { keywords: ['Demo'] } };

await check('NET allow removes candidate', { config: blocked }, async (p) => {
  assert.equal(await feed(p), 1);
  await open(p, '工具');
  await p.click('#bfb-log-toggle');
  await p.locator('#bfb-log-list .log-pass').filter({ hasText: '放行此 UP' }).click();
  await p.click('#bfb-batch-block');
  assert.equal(await p.locator('.bfb-modal').count(), 0);
  assert.deepEqual(await writes(p), []);
});
await check('其他标签页已放行作者时，旧预览不能提交账号操作', { config: blocked }, async (p) => {
  await login(p);
  await feed(p);
  await open(p, '工具');
  await p.click('#bfb-batch-block');
  await p.waitForSelector('.bfb-modal');
  // 在同一个事件循环内模拟跨页通知和用户确认，覆盖配置合并前的等待期。
  await p.evaluate(() => {
    const key = 'bfb_config_v2';
    const oldValue = localStorage[key];
    const newValue = JSON.stringify({ ...JSON.parse(oldValue), allow: { uids: ['101'] } });
    localStorage[key] = newValue;
    dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue }));
    document.querySelector('.bfb-modal-btns button:last-child').click();
  });
  assert.deepEqual(await writes(p), []);
  await p.waitForFunction(() => !document.querySelector('#bfb-batch-block').disabled);
  assert.deepEqual(await writes(p), []);
});
await check('测试器和实际过滤使用相同的繁简、模糊和正则处理', {
  config: { tradNorm: true, fuzzyMatch: true },
}, async (p) => {
  await open(p, '工具');
  const before = await p.evaluate(() => localStorage.bfb_config_v2);
  for (const [pattern, text, result] of [
    ['/摄影/', '攝影教學', '命中'],
    ['摄 影', '攝·影', '命中'],
    ['/摄影/y', '学攝影', '命中'],
    ['/摄影/', '旅行', '未命中'],
  ]) {
    await p.fill('#bfb-re-pat', pattern);
    await p.fill('#bfb-re-txt', text);
    assert.equal(await p.innerText('#bfb-re-out'), result);
  }
  await p.fill('#bfb-re-pat', '/[/');
  assert.match(await p.innerText('#bfb-re-out'), /语法错误/);
  assert.equal(await p.evaluate(() => localStorage.bfb_config_v2), before);
});

await check('同词多作用域时从记录核对名单，不提供歧义删除', {
  config: { block: { keywords: ['up:Demo', 'title:Demo'] } },
}, async (p) => {
  assert.equal(await feed(p), 1);
  await open(p, '工具');
  await p.click('#bfb-log-toggle');
  await p.click('#bfb-log-list .log-more');
  assert.equal(await p.locator('#bfb-log-list .log-delete').count(), 0);
  await p.getByRole('button', { name: '核对本地关键词' }).click();
  const field = p.locator('.bfb-group.active [data-field="keywords"]');
  assert.equal(await field.locator('.chip-search input').inputValue(), 'Demo');
  assert.equal(await field.locator('.chip').count(), 2);
});

await check('no undo for pre-existing block', {}, async (p) => {
  await login(p);
  await p.evaluate(() => replies.push({ code: 22120 }));
  await open(p, '工具');
  await p.fill('#bfb-list-input', '101');
  await p.click('#bfb-list-block');
  await accept(p);
  await p.waitForFunction(() => document.querySelector('#bfb-list-status').textContent.includes('完成'));
  await p.click('#bfb-log-toggle');
  assert.deepEqual(await writes(p), ['101']);
  assert.equal(await p.locator('#bfb-log-list .log-undo').count(), 0);
});
await check('Enter on Cancel never submits', {}, async (p) => {
  await login(p);
  await open(p, '工具');
  await p.fill('#bfb-list-input', '101');
  await p.click('#bfb-list-block');
  await p.keyboard.press('Enter');
  assert.deepEqual(await writes(p), []);
  assert.equal(await p.locator('.bfb-modal').count(), 0);
});
await check(
  'ignore stale tag result',
  { config: { apiFilters: true, block: { tags: ['Demo'] } } },
  async (p) => {
    await open(p, '进阶');
    await p.uncheck('#bfb-api');
    await p.evaluate(() =>
      requests[0].onload({ responseText: JSON.stringify({ code: 0, data: [{ tag_name: 'Demo' }] }) })
    );
    assert.equal(await p.locator('[data-bfb-blocked]').count(), 0);
  }
);
const bewly = readFileSync('tests/fixtures/html/bewly-card.html', 'utf8');
await check(
  'Shadow DOM grid reflows and restores',
  { config: { block: { bvids: ['BV1ETug6DEj7'] } } },
  async (p) => {
    await p.evaluate((html) => {
      const root = document.body.appendChild(document.createElement('div')).attachShadow({ mode: 'open' });
      root.innerHTML =
        '<style>.grid{display:grid;grid-template-columns:200px 200px}</style><div class="grid"><div class="video-card-slot">' +
        html +
        '</div><div id="next">Next</div></div>';
    }, bewly);
    await p.waitForSelector('.video-card[data-bfb-blocked]', { state: 'attached' });
    const x = () => p.locator('#next').evaluate((el) => el.offsetLeft);
    const first = await x();
    await open(p);
    await p.uncheck('#bfb-enabled');
    assert.equal((await x()) - first, 200);
  }
);
await check(
  'show collaborators before write',
  { config: { ...blocked, blacklistCollab: true } },
  async (p) => {
    await login(p);
    await feed(p);
    await p.evaluate(() =>
      replies.push(
        {
          code: 0,
          data: { owner: { mid: 101, name: 'Author' }, staff: [{ mid: 102, name: 'Other' }, { mid: 101 }] },
        },
        { code: 0 }
      )
    );
    await open(p, '工具');
    await p.click('#bfb-batch-block');
    await p.waitForSelector('.bfb-modal');
    assert.equal(await p.locator('.bfb-modal input[type=checkbox]').count(), 2);
    assert.deepEqual(await writes(p), []);
    await p.locator('.bfb-modal input[type=checkbox]').first().uncheck();
    await accept(p);
    assert.deepEqual(await writes(p), ['102']);
  }
);
await check(
  '#7: search exemption',
  { url: 'https://search.bilibili.com/all?keyword=Demo', config: { ...blocked, searchMode: 'exempt' } },
  async (p) => {
    assert.equal(await feed(p), 2);
  }
);

await check(
  '#1: index.html, path boundaries and SPA context menus',
  {
    url: home + 'index.html?from=/v/popular/rank',
    config: { rightClickPages: { 首页: 'off', 排行榜: 'off', 播放页: 'off' } },
  },
  async (p) => {
    await open(p);
    await p.click('.bfb-scope summary');
    const menu = () =>
      p
        .locator('.bili-video-card')
        .evaluate((el) => el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
    for (const [path, type, native] of [
      [null, '首页', true],
      ['/v/popular/all?next=/ranking', '热门', false],
      ['/v/popular/rank/all', '排行榜', true],
      ['/video/av42?next=/v/popular', '播放页', true],
      ['/read/cv123?url=/video/av42', '其他', false],
      ['/index.html', '首页', true],
    ]) {
      if (path) await p.evaluate((url) => history.pushState({}, '', url), path);
      await p.waitForFunction(
        (expected) => document.querySelector('.bfb-scope summary').textContent.endsWith(expected),
        type
      );
      assert.equal(await menu(), native, type);
      assert.equal(await p.locator('#bfb-ctxmenu').count(), native ? 0 : 1);
    }
    await p.locator('.tab').last().click();
    assert.match(await p.textContent('#bfb-health-timing'), /页面 首页/);
  }
);
await check(
  '#5/#7: BewlyCat search switches on the home route without changing stored rules',
  { url: home + 'index.html', config: { ...blocked, searchMode: 'exempt', rightClickPages: { 搜索页: 'off' } } },
  async (p) => {
    await open(p);
    const cfg = await p.evaluate(() => localStorage.bfb_config_v2);
    assert.equal(await feed(p), 1);
    await p.evaluate(() => history.pushState({}, '', '/?page=SearchResults&keyword=Demo'));
    await p.waitForSelector('#bfb-search-context');
    assert.equal(await feed(p), 2);
    assert.equal(
      await p
        .locator('.bili-video-card')
        .evaluate((el) => el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }))),
      true
    );
    await p.evaluate(() => history.replaceState({}, '', '/?page=SearchResults&keyword=Keep'));
    assert.equal(await feed(p), 1);
    await p.evaluate(() => history.back());
    await p.waitForSelector('#bfb-search-context', { state: 'hidden' });
    assert.equal(await feed(p), 1);
    assert.equal(await p.evaluate(() => localStorage.bfb_config_v2), cfg);
  }
);
await check(
  '#6: repository link, version and compact badge',
  { viewport: { width: 320, height: 640 } },
  async (p) => {
    await open(p);
    const repo = p.locator('.bfb-meta a');
    assert.equal(await repo.getAttribute('href'), 'https://github.com/gendu-amd/biliHoyoFairy');
    assert.equal(await repo.getAttribute('target'), '_blank');
    assert.equal(await p.innerText('.bfb-meta small'), 'v' + version);
    await p.check('#bfb-compact');
    assert.equal(await p.textContent('#bfb-badge'), '0');
    await p.uncheck('#bfb-enabled');
    assert.match(await p.getAttribute('#bfb-badge', 'title'), /已暂停.*累计/);
    assert.equal(await p.textContent('#bfb-badge'), '0');
  }
);
await check('XHR text / JSON, reuse and network count', { config: blocked }, async (p) => {
  const results = await p.evaluate(async () => {
    const x = new XMLHttpRequest();
    const result = [];
    for (const type of ['text', 'json']) {
      x.open('GET', 'https://api.bilibili.com/x/web-interface/popular');
      x.responseType = type;
      const done = new Promise((res) => (x.onload = res));
      x.send();
      await done;
      const obj = type === 'json' ? x.response : JSON.parse(x.responseText);
      result.push([obj.data.list.length, obj.data.list[0].title]);
      void x.response;
    }
    return result;
  });
  assert.deepEqual(results, [
    [1, 'Keep'],
    [1, 'Keep'],
  ]);
  await open(p, '工具');
  assert.equal(await p.textContent('#bfb-foot-session'), '2');
});
await check('real undo only once, preserve local', { config: { block: { uids: ['101'] } } }, async (p) => {
  await login(p);
  await open(p, '工具');
  assert.equal(await p.evaluate(() => requests.length), 0);
  await p.evaluate(() => replies.push({ code: 0 }, { code: 0 }));
  await p.fill('#bfb-list-input', '101');
  await p.click('#bfb-list-block');
  await p.keyboard.press('Shift+Tab');
  assert.equal(await p.evaluate(() => document.activeElement.type), 'checkbox');
  await p.keyboard.press('Shift+Tab');
  assert.equal(await p.evaluate(() => document.activeElement.textContent), '拉黑 1 人');
  await accept(p);
  await p.waitForFunction(() => document.querySelector('#bfb-list-status').textContent.includes('完成'));
  await p.click('#bfb-log-toggle');
  await p.click('#bfb-log-list .log-undo');
  await accept(p);
  assert.deepEqual(await p.evaluate(() => requests.map((r) => new URLSearchParams(r.data).get('act'))), [
    '5',
    '6',
  ]);
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.bfb_config_v2).block.uids), ['101']);
  assert.equal(await p.locator('#bfb-log-list .log-undo').count(), 0);
});
await check('stop pending request and dismiss preview', {}, async (p) => {
  await login(p);
  await open(p, '工具');
  await p.fill('#bfb-list-input', '104 105 104');
  await p.click('#bfb-list-block');
  await p.keyboard.press('Escape');
  assert.deepEqual(await writes(p), []);
  await p.click('#bfb-list-block');
  await accept(p);
  await p.click('#bfb-panel .x');
  await open(p, '工具');
  await p.click('#bfb-list-stop');
  await p.evaluate(() => requests[0].ontimeout());
  assert.deepEqual(await writes(p), ['104']);
  assert.equal(await p.inputValue('#bfb-list-input'), '105');
  assert.match(await p.textContent('#bfb-list-status'), /未知/);
});
await check(
  'node reuse and inflight coalescing',
  { html: card + card, config: { apiFilters: true, block: { tags: ['Demo'] } } },
  async (p) => {
    assert.equal(await p.evaluate(() => requests.length), 1);
    await p.evaluate(() => {
      document
        .querySelectorAll('.container')[0]
        .querySelectorAll('a[href*="/video/"]')
        .forEach((a) => (a.href = '/video/BVNEW/'));
      requests[0].onload({ responseText: '{"code":0,"data":[{"tag_name":"Demo"}]}' });
    });
    assert.equal(await p.locator('[data-bfb-blocked]').count(), 1);
    assert.ok(await p.locator('.bili-video-card').first().isVisible());
  }
);
await check(
  '#1/#4: scoped context menu, fast hover and local-only action',
  {
    html: card + card.replaceAll('100001', '100002'),
    config: { cardHoverBtn: true, rightClickPages: { 首页: 'off' } },
  },
  async (p) => {
    const cards = p.locator('.bili-video-card');
    assert.ok(
      await cards
        .first()
        .evaluate((c) => c.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })))
    );
    await cards.first().hover();
    await cards.last().hover();
    await p.click('#bfb-overlay-host .more');
    await p.click('#bfb-overlay-host .local');
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.bfb_config_v2).block.uids), ['100002']);
    assert.deepEqual(await writes(p), []);
  }
);
await check(
  '#3: profile mode recomputes immediately',
  { config: { apiFilters: true, block: { minUpLevel: 4, minUpFans: 10 } } },
  async (p) => {
    await p.evaluate(() =>
      requests[0].onload({
        responseText: JSON.stringify({ code: 0, data: { card: { level_info: { current_level: 2 }, fans: 100 } } }),
      })
    );
    assert.equal(await p.locator('[data-bfb-blocked]').count(), 0);
    await open(p, '进阶');
    await p.selectOption('#bfb-up-mode', 'any');
    assert.equal(await p.locator('[data-bfb-blocked]').count(), 1);
  }
);
await check(
  'SPA search, review and reset',
  {
    url: encodeURI('https://search.bilibili.com/all?keyword=原神'),
    config: { searchMode: 'exempt', block: { keywords: ['title:原神'] } },
  },
  async (p) => {
    assert.equal(await p.locator('[data-bfb-blocked]').count(), 0);
    await p.evaluate(() => history.pushState({}, '', '?keyword=Other'));
    await p.waitForSelector('[data-bfb-blocked]', { state: 'attached' });
    await open(p);
    await p.check('#bfb-review');
    assert.ok(await p.locator('.bfb-review').isVisible());
    await p.evaluate(() => history.back());
    await p.waitForSelector('[data-bfb-blocked]', { state: 'detached' });
  }
);
await check(
  'comment threads, native context and Alt',
  { config: { comment: { enabled: true, keywords: ['Demo'] } } },
  async (p) => {
    await p.evaluate(() => {
      const c = document.body.appendChild(document.createElement('bili-comment-thread-renderer'));
      c.__data = { mid: 123, member: { uname: 'tester' }, content: { message: 'Demo' } };
      c.attachShadow({ mode: 'open' }).innerHTML =
        '<div class="text">Demo</div><bili-comment-replies-renderer style="display:block">reply</bili-comment-replies-renderer>';
    });
    await p.waitForSelector('.bfb-ph-act');
    const reply = p.locator('bili-comment-replies-renderer');
    assert.equal(await reply.evaluate((e) => e.style.display), 'none');
    await p.click('.bfb-ph-act');
    assert.equal(await reply.evaluate((e) => e.style.display), 'block');
    const result = await p
      .locator('bili-comment-thread-renderer .text')
      .evaluate((el) =>
        [false, true].map((altKey) =>
          el.dispatchEvent(
            new MouseEvent('contextmenu', { bubbles: true, composed: true, cancelable: true, altKey })
          )
        )
      );
    assert.deepEqual(result, [true, false]);
  }
);
await check(
  'PR2: promotion CSS and paused state',
  { html: card + '<div class="floor-single-card"><div class="badge">ad</div></div>' },
  async (p) => {
    await open(p);
    const ad = p.locator('.floor-single-card');
    assert.ok(await ad.isVisible());
    await p.check('#bfb-floorbadge');
    assert.ok(!(await ad.isVisible()));
    await p.uncheck('#bfb-enabled');
    assert.ok(await ad.isVisible());
  }
);
await check('two tabs, entries and empty network writes', {}, async (p, ctx) => {
  const second = await fixture(browser, { context: ctx });
  await open(p, '黑名单');
  const input = p.locator('.bfb-group.active .addrow .rule-input').first();
  await input.fill('原神');
  await input.press('Enter');
  await second.page.waitForSelector('[data-bfb-blocked]', { state: 'attached' });
  await open(second.page, '工具');
  await second.page.fill('#bfb-list-input', '123456');
  await second.page.click('#bfb-list-hide');
  await p.waitForFunction(() => JSON.parse(localStorage.bfb_config_v2).block.uids.includes('123456'));
  const result = await p.evaluate(() => JSON.parse(localStorage.bfb_config_v2).block);
  assert.deepEqual(result.keywords, ['原神']);
  assert.deepEqual(result.uids, ['123456']);
  assert.deepEqual(second.errors, []);
  assert.deepEqual(await writes(second.page), []);
});
await check('import, duplicate rules and subscription isolation', {}, async (p) => {
  await open(p, '工具');
  const chooser = p.waitForEvent('filechooser');
  await p.click('#bfb-import');
  await (
    await chooser
  ).setFiles({
    name: 'rules.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        block: { keywords: ['原神', '原神'] },
        subscriptions: [{ url: 'https://example.invalid', enabled: true }],
      })
    ),
  });
  await p.waitForSelector('[data-bfb-blocked]', { state: 'attached' });
  const cfg = await p.evaluate(() => JSON.parse(localStorage.bfb_config_v2));
  assert.deepEqual(cfg.subscriptions ?? [], []);
  assert.deepEqual(cfg.block.keywords, ['原神']);
  assert.equal(await p.evaluate(() => requests.length), 0);
});

await check(
  'first run, hotkeys, empty lists and neutral badge',
  { seed: {}, html: '<main></main>' },
  async (p) => {
    assert.deepEqual(await p.evaluate(() => Object.keys(menus).slice(0, 2)), ['打开设置面板', '暂停/启用拦截']);
    assert.ok(await p.evaluate(() => JSON.parse(localStorage.bfb_config_v2).onboarded));
    await p.waitForSelector('#bfb-badge');
    assert.equal(await p.locator('#bfb-badge.warn').count(), 0);
    await p.evaluate(() => menus['打开设置面板']());
    await p.locator('.tab').nth(1).click();
    const group = p.locator('.bfb-group.active');
    await shot(p, 'empty');
    const field = group.locator('.field-head').first();
    await field.focus();
    await field.press('Space');
    assert.equal(await field.getAttribute('aria-expanded'), 'false');
    await field.press('Enter');
    assert.equal(await group.locator('.addrow .chip-search-x').count(), 0);
    await group.locator('.bfb-help-link').click();
    assert.ok(await p.isVisible('#bfb-help-syntax[open] p'));
    assert.equal(await p.innerText('#bfb-health-sum'), '暂无数据');
    await p.locator('.tab').nth(1).click();
    assert.ok(await group.locator('.field-body .hint').first().isVisible());
    await p.evaluate(() => {
      window.siteShortcut = 0;
      document.addEventListener('keydown', () => window.siteShortcut++);
    });
    await p.click('#bfb-find-open');
    await p.locator('.bfb-finder input').pressSequentially('UID');
    assert.equal(await p.evaluate(() => window.siteShortcut), 0);
    await p.click('.bfb-finder button');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('#bfb-panel').isVisible(), false);
  }
);
await check(
  'damaged field types backed up before saving defaults',
  { seed: { bfb_config_v2: '{"block":null}' } },
  async (p) => {
    assert.equal(await p.evaluate(() => localStorage.bfb_config_corrupt_backup), '{"block":null}');
    await open(p);
    assert.ok(await p.isChecked('#bfb-enabled'));
  }
);
await check(
  'replacing the BV of an already hidden card re-evaluates the same node',
  { config: { block: { bvids: ['BV1aa411a1a1'] } } },
  async (p) => {
    const c = p.locator('.bili-video-card');
    await c.waitFor({ state: 'hidden' });
    await c.evaluate((card) =>
      card.querySelectorAll('a[href*="/video/"]').forEach((a) => (a.href = '/video/BV222/'))
    );
    await p.waitForSelector('.bili-video-card[data-bfb-done]');
    assert.equal(await p.locator('[data-bfb-blocked]').count(), 0);
    await c.evaluate((card) =>
      card.querySelectorAll('a[href*="/video/"]').forEach((a) => (a.href = '/video/BV1aa411a1a1/'))
    );
    await c.waitFor({ state: 'hidden' });
    assert.match(await p.getAttribute('#bfb-badge', 'aria-label'), /本次加载命中 2 次/);
  }
);
await check(
  'whitelist skips lookup, pending tags after pause or detach cannot count',
  { config: { apiFilters: true, allow: { bvids: ['BV1aa411a1a1'] }, block: { tags: ['Demo'] } } },
  async (p) => {
    assert.equal(await p.evaluate(() => requests.length), 0);
    await p.evaluate(
      (html) => document.body.insertAdjacentHTML('beforeend', html),
      card.replaceAll('BV1aa411a1a1', 'BV2ETug6DEj7')
    );
    await p.waitForFunction(() => requests.length === 1);
    await open(p);
    await p.uncheck('#bfb-enabled');
    await p.evaluate(() => requests[0].onload({ responseText: '{"code":0,"data":[{"tag_name":"Demo"}]}' }));
    assert.equal(await p.locator('[data-bfb-blocked]').count(), 0);
    await p.evaluate(() => document.querySelectorAll('.container')[1].remove());
    await p.check('#bfb-enabled');
    assert.match(await p.textContent('#bfb-total'), /本次加载命中 0 次/);
  }
);
await check(
  'cancel author lookup, re-open and de-duplicate',
  { config: { ...blocked, blacklistCollab: true } },
  async (p) => {
    await feed(p);
    await login(p);
    await open(p, '工具');
    await p.click('#bfb-batch-block');
    await p.waitForFunction(() => requests.length === 1);
    await shot(p, 'resolving');
    await p.click('#bfb-batch-stop');
    await p.click('#bfb-batch-block');
    await p.evaluate(() =>
      requests[0].onload({
        responseText: JSON.stringify({
          code: 0,
          data: { owner: { mid: 101, name: 'Author' }, staff: [{ mid: 102 }, { mid: 102 }] },
        }),
      })
    );
    await p.waitForSelector('.bfb-modal');
    assert.equal(await p.locator('.bfb-targets label').count(), 2);
    assert.equal(await p.evaluate(() => requests.length), 1);
    await p.keyboard.press('Escape');
    assert.deepEqual(await writes(p), []);
  }
);
await check('stale confirmation after navigation writes nothing', { config: blocked }, async (p) => {
  await login(p);
  await feed(p);
  await open(p, '工具');
  await p.click('#bfb-batch-block');
  await p.waitForSelector('.bfb-modal');
  await p.evaluate(() => history.pushState({}, '', '/video/BVNEW'));
  await accept(p);
  assert.deepEqual(await writes(p), []);
});
await check(
  'account batch and remote rule edits preserve both tabs, skip remaining targets',
  {},
  async (p, ctx) => {
    const other = await fixture(browser, { context: ctx });
    await login(p);
    await open(p, '工具');
    await p.fill('#bfb-list-input', '123 234 作者甲');
    await p.click('#bfb-list-block');
    await accept(p);
    await other.page.waitForFunction(() =>
      JSON.parse(localStorage.bfb_config_v2).block.upNames.includes('作者甲')
    );
    await open(other.page, '黑名单');
    const input = other.page.locator('.bfb-group.active .addrow .rule-input').first();
    await input.fill('原神');
    await input.press('Enter');
    await p.waitForSelector('[data-bfb-blocked]', { state: 'attached' });
    await p.evaluate(() => requests[0].onload({ responseText: '{"code":0}' }));
    await p.waitForFunction(() => document.querySelector('#bfb-list-status').textContent.includes('已停止'));
    assert.deepEqual(await writes(p), ['123']);
    const cfg = await p.evaluate(() => JSON.parse(localStorage.bfb_config_v2));
    assert.deepEqual(cfg.block.keywords, ['原神']);
    assert.deepEqual(cfg.block.upNames, ['作者甲']);
    assert.deepEqual(cfg.block.uids, ['123']);
    assert.deepEqual(other.errors, []);
  }
);
await check('subscription failure retains working cache and disabled entry', {}, async (p) => {
  await open(p, '工具');
  await p.evaluate(() => replies.push({ rules: { keywords: ['原神', '示例'] } }));
  await p.fill('#bfb-sub-url', 'https://example.invalid/rules');
  await p.click('#bfb-sub-add');
  await p.waitForSelector('[data-bfb-blocked]', { state: 'attached' });
  await p.click('.sub-refresh');
  await p.evaluate(() => requests.at(-1).onerror());
  assert.match(await p.textContent('.bfb-sub-status'), /更新失败，沿用缓存/);
  assert.ok(!(await p.isVisible('.bili-video-card')));
  await shot(p, 'cached');
  await p.click('.bfb-sub-rules summary');
  await p.locator('.bfb-sub-rules .chip').first().click();
  await p.click('.chip-toggle');
  await p.waitForSelector('.bili-video-card');
  await p.reload();
  await p.waitForSelector('.bili-video-card[data-bfb-done]');
  assert.deepEqual(await writes(p), []);
});
await check(
  'export, restore after clearing and nonportable preferences',
  { config: { ...blocked, debug: true } },
  async (p) => {
    await open(p, '工具');
    const download = p.waitForEvent('download');
    await p.click('#bfb-export');
    const json = JSON.parse(readFileSync(await (await download).path(), 'utf8'));
    assert.deepEqual(json.config.block.keywords, ['Demo']);
    for (const key of ['blockedCount', 'disabled', 'subscriptions', 'debug', 'uidNames'])
      assert.ok(!(key in json.config));
    await p.click('#bfb-reset');
    await accept(p);
    await p.waitForFunction(() => JSON.parse(localStorage.bfb_config_v2).block.keywords.length === 0);
    await p.locator('#bfb-bk-list .log-undo').first().click();
    await accept(p);
    await p.waitForFunction(() => JSON.parse(localStorage.bfb_config_v2).block.keywords.includes('Demo'));
  }
);
await check(
  'switching tabs and restoring drafts does not drop a list filter',
  { config: { block: { keywords: Array.from({ length: 80 }, (_, i) => '样本' + i) } } },
  async (p) => {
    await open(p, '黑名单');
    const first = p.locator('.bfb-group.active .field').first();
    await first.locator('.chip-search input').fill('样本70');
    await first.locator('.addrow .rule-input').fill('尚未提交');
    await p.click('#bfb-panel .x');
    await p.click('#bfb-badge');
    assert.equal(await first.locator('.chip').count(), 1);
    assert.equal(await first.locator('.addrow .rule-input').inputValue(), '尚未提交');
    await p.locator('.tab').last().click();
    await p.locator('.tool-links button').filter({ hasText: '名单管理' }).click();
    assert.equal(await p.evaluate(() => document.activeElement.textContent), '名单管理');
    assert.ok(
      await p.evaluate(
        () =>
          document.activeElement.getBoundingClientRect().top >=
          document.querySelector('.bfb-head').getBoundingClientRect().bottom - 1
      )
    );
    assert.equal(await p.evaluate(() => requests.length), 0);
  }
);

await check('no login: synchronous completion restores controls and only writes local rules', {}, async (p) => {
  await open(p, '工具');
  await p.fill('#bfb-list-input', '7777');
  await p.click('#bfb-list-block');
  await accept(p);
  assert.equal(await p.isEnabled('#bfb-list-block'), true);
  assert.equal(await p.isVisible('#bfb-list-stop'), false);
  assert.deepEqual(await writes(p), []);
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.bfb_config_v2).block.uids), ['7777']);
});
await check(
  'hover collaboration can stop while a write is pending',
  { config: { cardHoverBtn: true, blacklistCollab: true } },
  async (p) => {
    await login(p);
    await p.evaluate(() =>
      replies.push({
        code: 0,
        data: { owner: { mid: 100001, name: '演示' }, staff: [{ mid: 333, name: '联合投稿人' }] },
      })
    );
    await p.hover('.bili-video-card');
    await p.click('#bfb-overlay-host .more');
    await p.click('#bfb-overlay-host .blk');
    await p.waitForSelector('.bfb-targets');
    assert.deepEqual(await writes(p), []);
    await accept(p);
    await p.click('.bfb-modal-btn.ghost');
    await p.evaluate(() => requests.at(-1).onload({ responseText: '{"code":0}' }));
    await p.waitForFunction(() => document.querySelector('#bfb-toasts')?.textContent.includes('已停止'));
    assert.deepEqual(await writes(p), ['100001']);
  }
);
await check(
  'late Fetch and XHR from previous route never become batch candidates',
  { config: blocked },
  async (p) => {
    const results = await p.evaluate(async () => {
      const url = 'https://api.bilibili.com/x/web-interface/popular';
      const req = fetch(url).then((r) => r.json());
      const get = (type) =>
        new Promise((resolve) => {
          const x = new XMLHttpRequest();
          x.open('GET', url);
          x.responseType = type;
          x.onload = () => resolve(type === 'text' ? JSON.parse(x.responseText) : x.response);
          x.send();
        });
      const all = [req, get('json'), get('text')];
      history.pushState({}, '', '/video/BV2');
      return (await Promise.all(all)).map((x) => x.data.list.length);
    });
    assert.deepEqual(results, [2, 2, 2]);
    await open(p, '工具');
    await p.click('#bfb-batch-block');
    assert.equal(await p.locator('.bfb-modal').count(), 0);
    assert.deepEqual(await writes(p), []);
  }
);
await check('account change invalidates the pending confirmation', {}, async (p) => {
  await login(p);
  await p.evaluate(() => (document.cookie = 'DedeUserID=1; path=/'));
  await open(p, '工具');
  await p.fill('#bfb-list-input', '910');
  await p.click('#bfb-list-block');
  await p.waitForSelector('.bfb-modal');
  await p.evaluate(() => (document.cookie = 'DedeUserID=2; path=/'));
  await accept(p);
  assert.deepEqual(await writes(p), []);
  assert.equal(await p.inputValue('#bfb-list-input'), '910');
});
await check(
  'BewlyCat legacy fallback and shared slot do not hide a sibling',
  {
    config: { block: { bvids: ['BV1ETug6DEj7'] } },
    html:
      bewly +
      '<div class="video-card-slot">' +
      bewly +
      bewly.replaceAll('BV1ETug6DEj7', 'BV2222222222') +
      '</div>',
  },
  async (p) => {
    await p.waitForSelector('.video-card[data-bfb-blocked]', { state: 'attached' });
    assert.equal(
      await p
        .locator('.video-card-container')
        .first()
        .evaluate((e) => e.style.display),
      'none'
    );
    assert.equal(await p.locator('.video-card-slot').evaluate((e) => e.style.display), '');
    assert.ok(await p.locator('.video-card').last().isVisible());
  }
);
await check(
  'import promotion preference syncs to a second tab without hiding regular cards',
  {},
  async (p, ctx) => {
    const second = await fixture(browser, {
      context: ctx,
      html: card + '<div class="floor-single-card"><div class="badge">ad</div></div>',
    });
    await open(p, '工具');
    const chooser = p.waitForEvent('filechooser');
    await p.click('#bfb-import');
    await (
      await chooser
    ).setFiles({
      name: 'local.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ hideFloorBadgeCard: true })),
    });
    await second.page.locator('.floor-single-card').waitFor({ state: 'hidden' });
    assert.ok(await second.page.isVisible('.bili-video-card'));
    assert.deepEqual(second.errors, []);
  }
);
await check(
  'context scope, selected text and global switch',
  { config: { rightClickPages: { 首页: 'on' } } },
  async (p) => {
    const menu = () =>
      p.locator('.bili-video-card').evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el.querySelector('h3'));
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        return el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      });
    assert.equal(await menu(), false);
    assert.match(await p.textContent('#bfb-ctxmenu'), /关键词/);
    await open(p);
    await p.uncheck('#bfb-rclick');
    await p.click('#bfb-panel .x');
    assert.equal(await menu(), true);
  }
);
await check('repeated navigation keeps a single panel and listener set', {}, async (p) => {
  await open(p);
  const metrics = await p.evaluate(async () => {
    const tabs = document.querySelectorAll('#bfb-panel .tab');
    const times = [];
    for (let i = 0; i < 60; i++) {
      const start = performance.now();
      tabs[i % tabs.length].click();
      document.querySelector('.bfb-group.active').getBoundingClientRect();
      times.push(performance.now() - start);
    }
    for (let i = 0; i < 10; i++) {
      document.querySelector('#bfb-panel .x').click();
      document.querySelector('#bfb-badge').click();
    }
    return {
      tabs: document.querySelectorAll('#bfb-panel .tab').length,
      panels: document.querySelectorAll('#bfb-panel').length,
      requests: requests.length,
      p50: times.sort((a, b) => a - b)[30],
    };
  });
  assert.deepEqual([metrics.tabs, metrics.panels, metrics.requests], [6, 1, 0]);
  console.log('Tab switch with layout p50 (ms)', metrics.p50);
  await p.keyboard.press('Escape');
  assert.ok(!(await p.isVisible('#bfb-panel')));
});

await check(
  'BewlyCat: hover stays on the correct card within one shadow root',
  { config: { cardHoverBtn: true } },
  async (p) => {
    await p.evaluate((html) => {
      const shadow = document.body.appendChild(document.createElement('section')).attachShadow({ mode: 'open' });
      shadow.innerHTML =
        '<style>.cards{display:flex;padding:36px;gap:10px}.video-card{width:235px;height:190px}</style>' +
        '<div class="cards">' +
        html +
        html.replaceAll('BV1ETug6DEj7', 'BV2ETug6DEj7') +
        '</div>';
    }, bewly);
    const cards = p.locator('.video-card');
    const first = await cards.first().boundingBox();
    const second = await cards.last().boundingBox();
    await p.mouse.move(first.x - 20, first.y + 40);
    await p.mouse.move(first.x + 95, first.y + 40);
    const bar = p.locator('#bfb-overlay-host section');
    await bar.waitFor({ state: 'visible' });
    await p.mouse.move(second.x + 95, second.y + 40);
    await p.waitForFunction((x) => {
      const box = document.querySelector('#bfb-overlay-host')?.shadowRoot?.querySelector('section');
      return box && box.getBoundingClientRect().left >= x;
    }, second.x);
    await p.click('#bfb-overlay-host .hidev');
    await cards.last().waitFor({ state: 'hidden' });
    assert.ok(await cards.first().isVisible());
    assert.deepEqual(await writes(p), []);
  }
);

await check('批量注释、导入 JSON、跨入口误选', {}, async (p) => {
  await open(p, '工具');
  await p.fill('#bfb-list-input', '# 日期 20261227\n! 记录 54321\nuid:67890');
  await p.click('#bfb-list-block');
  assert.equal(await p.locator('.bfb-targets input:checked').count(), 1);
  assert.match(await p.innerText('.bfb-targets'), /67890/);
  await p.keyboard.press('Escape');
  const upload = async (id, value) => {
    const chooser = p.waitForEvent('filechooser');
    await p.click(id);
    await (await chooser).setFiles({ name: 'rules.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(value)) });
  };
  const sub = { app: 'biliHoyoFairy', format: 1, rules: { uids: ['12345', '67890'], upNames: ['123456'] } };
  const before = await p.evaluate(() => localStorage.bfb_config_v2);
  await upload('#bfb-import', sub);
  await p.waitForFunction(() => document.querySelector('#bfb-toasts')?.textContent.includes('这是订阅名单'));
  assert.equal(await p.evaluate(() => localStorage.bfb_config_v2), before);
  await p.fill('#bfb-list-input', '');
  await upload('#bfb-list-file', sub);
  await p.waitForFunction(() => document.querySelector('#bfb-list-summary').textContent.includes('2 个 UID · 1 个名称'));
  await p.click('#bfb-list-hide');
  const cfg = await p.evaluate(() => JSON.parse(localStorage.bfb_config_v2));
  assert.deepEqual(cfg.block.uids, ['12345','67890']);
  assert.deepEqual(cfg.block.upNames, ['123456']);
  assert.deepEqual(await writes(p), []);
});

await check('批量完成可见，撤销不会误删重加的本地 UID', {}, async (p) => {
  await login(p);
  await open(p, '工具');
  await p.evaluate(() => replies.push({ code: 0 }, { code: 0 }));
  await p.fill('#bfb-list-input', '123456');
  await p.click('#bfb-list-block');
  await accept(p);
  await p.waitForFunction(() => document.querySelector('#bfb-list-status').textContent.includes('完成'));
  await p.locator('.tabs .tab').filter({ hasText: '黑名单' }).click();
  const authors = p.locator('.bfb-group.active .field').nth(1);
  await authors.locator('.chip').filter({ hasText: '123456' }).click();
  await p.click('.chip-remove');
  await authors.locator('.rule-input').fill('123456');
  await authors.locator('.rule-input').press('Enter');
  await p.locator('.tabs .tab').filter({ hasText: '工具' }).click();
  await p.click('#bfb-log-toggle');
  await p.click('#bfb-log-list .log-undo');
  await accept(p);
  assert.deepEqual(await writes(p), ['123456','123456']);
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.bfb_config_v2).block.uids), ['123456']);
});

await check('账号换号时整次导入作废，同账号重新导入正常', {}, async (p) => {
  await login(p);
  await open(p, '工具');
  await p.evaluate(() => replies.push({ code: 0, data: { total: 51, list: Array.from({ length: 50 }, (_, i) => ({ mid: 1000 + i })) } }));
  await p.click('#bfb-list-account');
  await p.waitForFunction(() => document.querySelector('#bfb-list-status').textContent.includes('50/'));
  await p.evaluate(() => (document.cookie = 'DedeUserID=222; path=/'));
  await p.waitForFunction(() => document.querySelector('#bfb-list-status').textContent.includes('未导入'));
  await p.evaluate(() => replies.push({ code: 0, data: { total: 1, list: [{ mid: 2001 }] } }));
  await p.click('#bfb-list-account');
  await p.waitForFunction(() => document.querySelector('#bfb-list-status').textContent.includes('新增 1'));
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.bfb_config_v2).block.uids), ['2001']);
  assert.deepEqual(await writes(p), []);
});

const rulesUrl = 'https://example.invalid/rules';
const replySub = (p, responseText, index = -1) => p.evaluate(
  ({ responseText, index }) => requests.at(index).onload({status: 200, responseText}), {responseText, index}
);
await check('订阅缓存保留、最新请求优先、删除后丢弃旧响应', {}, async (p) => {
  await open(p, '工具');
  await p.fill('#bfb-sub-url', rulesUrl);
  await p.click('#bfb-sub-add');
  await p.click('.sub-refresh');
  await replySub(p, 'kw:原神');
  await replySub(p, 'kw:过期内容', 0);
  await p.waitForSelector('[data-bfb-blocked]', { state: 'attached' });
  for (const response of ['<html>Service unavailable</html>', '{"message":"error"}',
    Array.from({ length: 5001 }, (_, i) => 'kw:' + i).join('\n')]) {
    await p.click('.sub-refresh');
    await replySub(p, response);
    assert.match(await p.innerText('.bfb-sub-status'), /沿用缓存/);
    assert.equal(await p.isVisible('.bili-video-card'), false);
  }
  await p.click('#bfb-sub-refresh');
  await replySub(p, 'kw:原神');
  assert.match(await p.innerText('#bfb-toasts'), /0 个来源规则有变动/);
  await p.click('.sub-refresh');
  await p.click('.sub-del');
  await accept(p);
  await replySub(p, 'kw:原神');
  assert.equal(await p.evaluate((url) => JSON.parse(localStorage.bfb_subs_v1)[url], rulesUrl), undefined);
  await p.waitForSelector('.bili-video-card');
});
await check('跨页订阅同步与并发刷新', {}, async (p, ctx) => {
  await open(p, '工具');
  await p.evaluate(() => replies.push({ rules: { keywords: ['原神'] } }));
  await p.fill('#bfb-sub-url', rulesUrl);
  await p.click('#bfb-sub-add');
  await p.waitForSelector('[data-bfb-blocked]', { state: 'attached' });
  const other = await fixture(browser, { context: ctx });
  const q = other.page;
  await q.waitForSelector('[data-bfb-blocked]', { state: 'attached' });
  await open(q, '工具');
  await q.click('.sub-refresh');
  await p.click('.sub-refresh');
  await replySub(p, '{"rules":{}}');
  await replySub(q, 'kw:原神');
  for (const tab of [p,q]) {
    await tab.waitForSelector('.bili-video-card');
    assert.match(await tab.innerText('.bfb-sub-status'), /已同步 · 0 条/);
  }
  assert.deepEqual(other.errors, []);
});

await browser.close();
if (failed) process.exitCode = 1;
