// Browser-level journeys for the panel and inline actions. Isolated GM storage and fixtures only.
import { launch, fixture, shot, card, version } from './browser.mjs';
import assert from 'node:assert/strict';
const browser = await launch();
console.log(browser.version(), version);
const two = card + card.replaceAll('BV1aa411a1a1', 'BV1aa411a1a2').replaceAll('新版本前瞻全解析', '蒙德攻略');
const read = (p) => p.evaluate(() => JSON.parse(localStorage.bfb_config_v2));
const tab = (p, label) => p.locator('.tabs .tab').filter({ hasText: label }).click();
const open = async (p, label) => {
  await p.click('#bfb-badge');
  if (label) await tab(p, label);
};
const undo = (p) => p.locator('.bfb-toast-act').filter({ hasText: '撤销' }).click();
const accept = (p) => p.click('.bfb-modal-btns button:last-child');
const right = async (p, label) => {
  await p.locator('.bili-video-card').first().click({ button: 'right' });
  await p.locator('.bfb-ctx-item').filter({ hasText: label }).click();
};
const search = async (p, text) => {
  await p.click('#bfb-find-open');
  await p.fill('.bfb-finder input', text);
  await p.click('#bfb-results button:first-child');
};
const hidden = (p) => p.locator('[data-bfb-blocked]').count();
async function check(name, options, run) {
  const { page: p, ctx, finish } = await fixture(browser, options);
  try {
    await run(p, ctx);
    assert.equal(await p.evaluate(() => requests.filter((r) => r.method === 'POST').length), 0);
    await finish();
    console.log('PASS', name);
  } catch (e) {
    console.error('FAIL', name, e.message);
    await shot(p, 'error-' + name, null).catch(() => {});
    await ctx.close();
    process.exitCode = 1;
  }
}

await check('first-choice', { seed: {} }, async (p) => {
  await p.click('.bfb-toast-act');
  assert.ok(await p.isVisible('.bfb-group.active #bfb-presets'));
  await p.locator('#bfb-presets button').filter({ hasText: '推广标签' }).click();
  await accept(p);
  assert.match(await p.innerText('.bfb-modal'), /联网过滤/);
  await p.keyboard.press('Escape');
  const cfg = await read(p);
  assert.equal(cfg.apiFilters, false);
  assert.deepEqual(cfg.block.tags, []);
  assert.equal(await p.evaluate(() => requests.length), 0);
});
await check(
  'preset-undo',
  { config: { block: { keywords: ['title:震惊全网'] }, disabled: { 'block.keywords': ['title:震惊全网'] } } },
  async (p) => {
    await open(p);
    await p.click('#bfb-library');
    await p.locator('#bfb-presets button').first().click();
    assert.match(await p.innerText('.bfb-modal'), /新增 2 条，跳过 1 条/);
    await accept(p);
    assert.equal((await read(p)).block.keywords.length, 3);
    await undo(p);
    assert.deepEqual((await read(p)).block.keywords, ['title:震惊全网']);
    assert.deepEqual((await read(p)).disabled['block.keywords'], ['title:震惊全网']);
  }
);
await check('title-preview', { html: two }, async (p) => {
  await open(p);
  await p.click('#bfb-add');
  await p.fill('.bfb-quick input', '攻略');
  assert.match(await p.innerText('.bfb-modal'), /2 张卡片中，1 张匹配/);
  await p.keyboard.press('Escape');
  assert.equal(await hidden(p), 0);
  await p.click('#bfb-add');
  await p.fill('.bfb-quick input', '原神');
  await p.keyboard.press('Enter');
  assert.deepEqual((await read(p)).block.keywords, ['title:原神']);
  assert.equal(await hidden(p), 2);
  await undo(p);
  assert.equal(await hidden(p), 0);
  assert.ok(await p.evaluate(() => !!localStorage.bfb_backups_v1));
  assert.equal(await p.locator('.bfb-toast.warn').count(), 0);
});
await check('scope', { html: two, config: { block: { keywords: ['原神'] } } }, async (p) => {
  await open(p);
  await shot(p, 'overview');
  await p.locator('#bfb-recent .primary').first().click();
  assert.equal(await hidden(p), 1);
  assert.equal((await read(p)).allow.bvids.length, 1);
  await p.locator('#bfb-recent .log-pass').filter({ hasText: '放行此 UP' }).first().click();
  assert.equal(await hidden(p), 0);
  assert.deepEqual((await read(p)).allow.uids, ['100001']);
  await p.click('#bfb-panel .x');
  await right(p, '本地屏蔽 UP');
  assert.match(await p.innerText('#bfb-toasts'), /放行规则优先/);
  assert.deepEqual((await read(p)).block.uids, []);
});
await check('net-restore', { config: { block: { keywords: ['Demo'] } } }, async (p) => {
  const feed = () =>
    p.evaluate(
      async () => (await (await fetch('https://api.bilibili.com/x/web-interface/popular')).json()).data.list.length
    );
  assert.equal(await feed(), 1);
  await open(p);
  await p.click('#bfb-recent .primary');
  assert.match(await p.innerText('#bfb-recent'), /下次加载生效/);
  assert.equal(await feed(), 2);
});
await check('single-card', { html: two }, async (p) => {
  const before = await read(p);
  await right(p, '仅隐藏这张');
  assert.equal(await hidden(p), 1);
  await undo(p);
  assert.equal(await hidden(p), 0);
  assert.deepEqual(await read(p), before);
});
await check('hover-undo', { config: { cardHoverBtn: true } }, async (p) => {
  await p.hover('.bili-video-card');
  await p.click('#bfb-overlay-host .hidev');
  assert.equal((await read(p)).block.bvids.length, 1);
  await undo(p);
  assert.equal(await hidden(p), 0);
  assert.deepEqual((await read(p)).block.bvids, []);
});
await check(
  'search-list',
  { config: { block: { keywords: Array.from({ length: 410 }, (_, i) => '条目' + i) } } },
  async (p) => {
    await open(p);
    await search(p, '条目407');
    assert.match(await p.innerText('.bfb-group.active .chips'), /条目407/);
    await p.click('.bfb-return');
    assert.equal(await p.inputValue('.bfb-finder input'), '条目407');
    await p.fill('.bfb-finder input', '误伤');
    await p.click('#bfb-results button:first-child');
    assert.equal(await p.getAttribute('#bfb-log-toggle', 'aria-expanded'), 'true');
  }
);
await check('precision', { config: { block: { minUpFans: 100, tags: ['原神'] } } }, async (p) => {
  await open(p, '进阶');
  assert.ok(await p.isHidden('#bfb-api-body'));
  for (const [key, value] of [
    ['minviews', '20'],
    ['maxviews', '10'],
  ]) {
    await p.fill('#bfb-' + key, value);
    await p.press('#bfb-' + key, 'Tab');
  }
  assert.match(await p.innerText('.numgrid + .stat'), /下限大于上限/);
  await p.check('#bfb-api');
  assert.equal(await p.inputValue('#bfb-up-fans'), '100');
  await p.uncheck('#bfb-api');
  assert.deepEqual((await read(p)).block.tags, ['原神']);
  assert.equal((await read(p)).block.minUpFans, 100);
});
await check(
  'comment-settings',
  { config: { comment: { minLevel: 3, keywords: ['评论规则'], allowUids: ['100001'] } } },
  async (p) => {
    await open(p, '评论');
    assert.ok(await p.isHidden('#bfb-cmt-body'));
    await p.check('#bfb-cmt');
    assert.equal(await p.inputValue('#bfb-cmt-level'), '3');
    await p.uncheck('#bfb-cmt');
    const cfg = await read(p);
    assert.deepEqual(cfg.comment.allowUids, ['100001']);
    assert.deepEqual(cfg.comment.keywords, ['评论规则']);
    assert.deepEqual(cfg.allow.uids, []);
    assert.deepEqual(cfg.block.keywords, []);
  }
);
await check(
  'search-context',
  { url: 'https://search.bilibili.com/all?keyword=Demo', config: { searchMode: 'exempt' } },
  async (p) => {
    await open(p);
    await p.click('#bfb-search-context');
    assert.equal(await p.evaluate(() => document.activeElement.id), 'bfb-search-mode');
    assert.equal(await p.inputValue('#bfb-search-mode'), 'exempt');
  }
);
await check('batch-preview', {}, async (p) => {
  await open(p, '工具');
  await p.fill('#bfb-list-input', '123,123,456,up:示例,示例');
  assert.match(await p.innerText('#bfb-list-summary'), /2 个 UID · 1 个名称/);
  await p.click('#bfb-list-block');
  await p.waitForSelector('.bfb-modal');
  await p.keyboard.press('Escape');
  assert.equal(await p.inputValue('#bfb-list-input'), '123,123,456,up:示例,示例');
});
await check('stale-undo', {}, async (p, ctx) => {
  const other = await fixture(browser, { context: ctx });
  await right(p, '屏蔽此视频');
  await other.page.waitForSelector('[data-bfb-blocked]', { state: 'attached' });
  await open(other.page, '工具');
  await other.page.fill('#bfb-list-input', '999');
  await other.page.click('#bfb-list-hide');
  assert.deepEqual((await read(p)).block.uids, ['999']);
  await undo(p);
  assert.match(await p.innerText('#bfb-toasts'), /规则已变化/);
  const cfg = await read(p);
  assert.deepEqual(cfg.block.uids, ['999']);
  assert.deepEqual(cfg.block.bvids, ['BV1aa411a1a1']);
  assert.deepEqual(other.errors, []);
});
await check('search-dependencies', {}, async (p) => {
  await open(p);
  await search(p, '屏蔽 UP');
  assert.equal(await p.evaluate(() => document.activeElement.querySelector('.lt')?.textContent), 'UP 主');
  await search(p, '屏蔽充电');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'bfb-api');
  assert.ok(!(await p.isChecked('#bfb-api')));
  await search(p, '评论者等级');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'bfb-cmt');
});
await check('account-from-log', { config: { block: { keywords: ['原神'] } } }, async (p) => {
  await open(p);
  await p.click('#bfb-recent .log-more');
  await p.click('#bfb-recent .log-blk');
  await p.waitForSelector('.bfb-modal');
  assert.match(await p.innerText('.bfb-modal'), /屏蔽记录/);
  await p.keyboard.press('Escape');
  assert.equal(await hidden(p), 1);
  assert.deepEqual((await read(p)).block.keywords, ['原神']);
});
await check(
  'review-only-one',
  { html: two, config: { reviewMode: true, block: { keywords: ['原神'] } } },
  async (p) => {
    await p.locator('.bfb-tag button').filter({ hasText: '只放行此视频' }).first().click();
    assert.equal(await p.locator('.bfb-tag').count(), 1);
    assert.deepEqual((await read(p)).allow.uids, []);
    await undo(p);
    assert.equal(await p.locator('.bfb-tag').count(), 2);
  }
);
await check(
  'locate-allow',
  {
    config: {
      block: { keywords: ['原神'] },
      allow: { bvids: Array.from({ length: 330 }, (_, i) => 'BVtest' + i) },
    },
  },
  async (p) => {
    await open(p);
    await p.click('#bfb-recent .primary');
    await p.locator('#bfb-recent button').filter({ hasText: '查看放行规则' }).click();
    assert.equal(await p.evaluate(() => document.activeElement.dataset.field), 'bvids');
    assert.match(await p.innerText('.bfb-group.active [data-field=bvids] .chips'), /BV1aa411a1a1/);
  }
);
await check('confirm-online', {}, async (p) => {
  await open(p);
  await p.click('#bfb-library');
  await p.locator('#bfb-presets button').filter({ hasText: '推广标签' }).click();
  assert.equal(await p.evaluate(() => requests.length), 0);
  await accept(p);
  assert.equal(await p.evaluate(() => requests.length), 0);
  await accept(p);
  assert.ok((await read(p)).apiFilters);
  assert.equal((await read(p)).block.tags.length, 2);
  await undo(p);
  assert.ok((await read(p)).apiFilters);
  assert.deepEqual((await read(p)).block.tags, []);
});
await check(
  'recent-pagination',
  {
    config: { block: { keywords: ['原神'] } },
    html: Array.from({ length: 24 }, (_, i) =>
      card.replaceAll('BV1aa411a1a1', 'BV1aa411a1' + i.toString().padStart(2, '0'))
    ).join(''),
  },
  async (p) => {
    await open(p);
    assert.equal(await p.locator('#bfb-recent article').count(), 3);
    await p.click('#bfb-recent .recent-head button');
    assert.equal(await p.locator('#bfb-log-list article').count(), 20);
    await p.click('.log-next');
    assert.equal(await p.locator('#bfb-log-list article').count(), 24);
  }
);
await check('quick-author', {}, async (p) => {
  await open(p);
  await p.click('#bfb-add');
  await p.selectOption('.bfb-quick select', 'up');
  await p.fill('.bfb-quick input', '100001');
  await accept(p);
  assert.deepEqual((await read(p)).block.uids, ['100001']);
  assert.equal(await hidden(p), 1);
  await undo(p);
  assert.equal(await hidden(p), 0);
});
await check('names-only-preview', {}, async (p) => {
  await open(p, '工具');
  const before = await read(p);
  await p.fill('#bfb-list-input', '示例,示例');
  await p.click('#bfb-list-block');
  assert.match(await p.innerText('.bfb-modal'), /只有 1 个名称/);
  await p.keyboard.press('Escape');
  assert.deepEqual(await read(p), before);
  await p.click('#bfb-list-block');
  await accept(p);
  assert.deepEqual((await read(p)).block.upNames, ['示例']);
});
await check('help-offline-and-aliases', {}, async (p) => {
  await open(p);
  const before = await read(p);
  const aliases = [
    ['运行自检', '运行状态'],
    ['规则体检', '规则分析'],
    ['营销号识别', '低点赞率过滤'],
    ['精确过滤', '联网过滤'],
    ['UP 画像', '作者条件'],
    ['反绕过', '模糊匹配'],
    ['搜索页钝刀模式', '严格搜索'],
    ['使用帮助', '规则语法'],
  ];
  for (const [alias, title] of aliases) {
    await p.click('#bfb-find-open');
    await p.fill('.bfb-finder input', alias);
    const result = p.locator('#bfb-results button').first();
    assert.ok((await result.innerText()).includes(title), alias);
    await result.click();
  }
  assert.ok(await p.isVisible('#bfb-help-syntax[open] p'));
  assert.equal(await p.locator('.bfb-help').count(), 5);
  for (const [label, section] of [
    ['进阶', 'network'],
    ['评论', 'priority'],
    ['白名单', 'priority'],
  ]) {
    await tab(p, label);
    await p.click('.bfb-group.active .bfb-help-link');
    assert.ok(await p.isVisible('#bfb-help-' + section + '[open] p'));
  }
  assert.deepEqual(await read(p), before);
  assert.equal(await p.evaluate(() => requests.length), 0);
});
await check('status-and-empty-states', {}, async (p) => {
  await open(p);
  assert.match(await p.innerText('#bfb-recent'), /暂无屏蔽规则/);
  await tab(p, '工具');
  await p.click('#bfb-health-refresh');
  assert.equal(await p.innerText('#bfb-health-sum'), '未发现异常');
  assert.equal(await p.isVisible('#bfb-health-timing'), false);
  await tab(p, '基础');
  await p.uncheck('#bfb-enabled');
  await tab(p, '工具');
  assert.equal(await p.innerText('#bfb-health-sum'), '已暂停');
});
await check(
  'neutral-title-scope',
  {
    html: card
      .replaceAll('样本UP甲', '震惊全网')
      .replaceAll('【原神】新版本前瞻全解析', '旅行摄影｜周末出发前的准备'),
  },
  async (p) => {
    await open(p);
    await p.click('#bfb-library');
    await p.locator('#bfb-presets button').first().click();
    assert.match(await p.innerText('.bfb-modal'), /1 张卡片中，0 张匹配/);
    await accept(p);
    await tab(p, '基础');
    assert.equal(await hidden(p), 0);
    assert.match(await p.innerText('#bfb-recent'), /暂无拦截记录/);
  }
);
await check('missing-like-data', { config: { block: { minLikes: 1 } } }, async (p) => {
  await p.evaluate(async () => (await fetch('https://api.bilibili.com/x/web-interface/popular')).json());
  await open(p, '工具');
  assert.equal(await p.innerText('#bfb-health-sum'), '部分功能受限');
  assert.match(await p.innerText('#bfb-health-warn'), /未提供点赞数/);
  assert.equal(await p.evaluate(() => requests.length), 0);
});
await check('list-inventory', {
  config: {
    block: { keywords: ['规则'], upNames: ['名字'], uids: ['98765'], bvids: ['BV123'], partitions: ['数码'],
      tags: ['摄影'], dualTags: ['旅行+摄影'], upBio: ['简介'] },
    allow: { keywords: ['允许'], upNames: ['12345'], uids: ['98765'], bvids: ['BV456'], tags: ['影视'], partitions: ['知识'] },
    comment: { keywords: ['评论'], userNames: ['甲'], uids: ['98765'], userNameKeywords: ['名称'], allowUids: ['98766'], allowNames: ['乙'] },
    uidNames: { '98765': '示例作者' }, disabled: { 'allow.uids': ['98765'] },
  },
}, async (p) => {
  const original = await read(p);
  await open(p, '黑名单');
  const fields = p.locator('.bfb-group .field');
  assert.equal(await fields.count(), 19);
  assert.equal(await fields.locator('.people').count(), 7);
  assert.equal(await fields.locator('.chip-manage').count(), 19);
  assert.equal(await fields.locator('.chip[aria-haspopup=dialog]').count(), 20);
  assert.equal(await fields.locator('.chip.off').count(), 1);
  for (const label of ['黑名单', '进阶', '评论', '白名单']) {
    await tab(p, label);
    const active = p.locator('.bfb-group.active .field');
    for (const f of await active.all()) {
      await f.locator('.chip-manage').click();
      const item = f.getByRole('checkbox').first();
      await item.press('Space');
      assert.equal(await item.getAttribute('aria-checked'), 'true');
      await f.locator('.chip-manage').click();
    }
  }
  assert.deepEqual(await read(p), original);
  assert.equal(await p.evaluate(() => requests.length), 0);
  const uid = p.locator('.bfb-group.active [data-field=uids] .chip');
  await uid.press('Enter');
  assert.equal(await p.innerText('.chip-detail'), 'UID 98765');
  assert.equal(await p.innerText('.bfb-modal-title'), '示例作者');
  await p.keyboard.press('Escape');
  assert.ok(await uid.evaluate(e => e === document.activeElement));
  await uid.click();
  await p.click('.chip-toggle');
  assert.equal(await uid.locator('.chip-state').count(), 0);
  const names = p.locator('.bfb-group.active [data-field=upNames]');
  await names.locator('.rule-input').fill('23456');
  await names.locator('.rule-input').press('Enter');
  const cfg = await read(p);
  assert.deepEqual(cfg.allow.upNames, ['12345', '23456']);
  assert.deepEqual(cfg.allow.uids, ['98765']);
  assert.deepEqual(cfg.block.uids, ['98765']);
  assert.deepEqual(cfg.comment.uids, ['98765']);
});

await check('list-entry-actions', { theme: 'dark', viewport: { width: 320, height: 640 } }, async p => {
  await open(p, '黑名单');
  const fields = p.locator('.bfb-group.active .field');
  const authors = fields.nth(1);
  const add = authors.locator('.rule-input');
  await add.fill('甲\n123456\n789012，乙\n甲');
  await add.press('Enter');
  assert.deepEqual((await read(p)).block.uids, ['123456', '789012']);
  assert.deepEqual((await read(p)).block.upNames, ['甲', '乙']);
  const uid = authors.locator('.chip').nth(2);
  await uid.click();
  await p.click('.chip-toggle');
  assert.deepEqual((await read(p)).disabled['block.uids'], ['123456']);
  assert.equal(await uid.locator('.chip-state').innerText(), '已停用');
  await uid.click();
  await p.click('.chip-remove');
  assert.deepEqual((await read(p)).block.uids, ['789012']);
  await undo(p);
  assert.deepEqual((await read(p)).block.uids, ['123456', '789012']);
  assert.ok(await uid.locator('.chip-state').isVisible());
  const keywords = fields.first();
  const long = '<b>测试</b>' + '长名称'.repeat(60);
  await keywords.locator('.rule-input').fill('/旅行.{1,3}分享/\n' + long);
  await keywords.locator('.addrow button').click();
  assert.deepEqual((await read(p)).block.keywords, ['/旅行.{1,3}分享/', long]);
  await keywords.locator('.chip').last().click();
  assert.equal(await p.textContent('.bfb-modal-title'), long);
  assert.equal(await p.locator('.bfb-modal-title b').count(), 0);
  const rect = await p.locator('.bfb-modal').boundingBox();
  assert.ok(rect.x >= 0 && rect.y >= 0 && rect.x + rect.width <= 320 && rect.y + rect.height <= 640);
  await p.keyboard.press('Escape');
  await tab(p, '进阶');
  const group = p.locator('[data-field=dualTags]');
  await group.locator('.rule-input').fill('自然 摄影');
  await group.locator('.rule-input').press('Enter');
  assert.deepEqual((await read(p)).block.dualTags, ['自然+摄影']);
  assert.equal(await group.locator('.chip-text').innerText(), '自然 & 摄影');
});

await check('list-filter-bulk', {
  config: { block: { upNames: ['示例甲', '保留'], uids: Array.from({length: 410}, (_, i) => String(i + 10000)) },
    uidNames: { '10409': '示例乙' } },
}, async p => {
  await open(p, '黑名单');
  const f = p.locator('.bfb-group.active .field').nth(1);
  const query = f.locator('.chip-search input');
  const action = (label) => f.locator('.chip-bar button').filter({ hasText: label });
  assert.equal(await f.locator('.chip').count(), 300);
  assert.ok(await f.locator('.chip-search-x').isHidden());
  await f.locator('.chip-manage').click();
  await action('全选').click();
  assert.match(await action('删除所选').innerText(), /412/);
  await query.fill('/^示例/');
  assert.equal(await f.locator('.chip').count(), 2);
  assert.ok(await action('删除所选').isDisabled());
  await f.locator('.chip').first().click();
  await action('反选').click();
  await action('删除所选').click();
  await p.keyboard.press('Escape');
  assert.equal((await read(p)).block.uids.length, 410);
  await action('删除所选').click();
  await accept(p);
  assert.equal((await read(p)).block.uids.at(-1), '10408');
  assert.deepEqual((await read(p)).block.upNames, ['示例甲', '保留']);
  await query.fill('/^10/');
  await action('删除匹配').click();
  assert.match(await p.innerText('.bfb-modal'), /409/);
  await accept(p);
  assert.deepEqual((await read(p)).block.uids, []);
  assert.deepEqual((await read(p)).block.upNames, ['示例甲', '保留']);
  await f.locator('.chip-search-x').click();
  assert.ok(await query.isHidden());
  await action('清空').click();
  await accept(p);
  assert.deepEqual((await read(p)).block.upNames, []);
  assert.ok(await f.locator('.chip-manage').isHidden());
});

const sourceUrl = 'https://example.invalid/rules';
const subCache = JSON.stringify({ [sourceUrl]: { ok: true, lastSync: Date.now(), count: 320,
  rules: { uids: Array.from({length: 320}, (_, i) => String(10000 + i)) } } });
await check('list-subscription', {
  seed: { bfb_config_v2: JSON.stringify({ onboarded: true, subscriptions: [{ url: sourceUrl, enabled: false }] }),
    bfb_subs_v1: subCache },
}, async p => {
  await open(p, '工具');
  const sub = p.locator('.bfb-sub-rules');
  await sub.locator('summary').click();
  await sub.locator('.chip-search input').fill('10319');
  assert.equal(await sub.locator('.chip,.rule-input,.chip-manage').count(), 1);
  await sub.locator('.chip').click();
  assert.equal(await p.locator('.chip-remove').count(), 0);
  await p.click('.chip-toggle');
  assert.deepEqual((await read(p)).disabled['sub:' + sourceUrl + ':uids'], ['10319']);
  assert.equal(await p.evaluate(() => localStorage.bfb_subs_v1), subCache);
  await sub.locator('.chip').click();
  await p.click('.chip-toggle');
  assert.equal((await read(p)).disabled['sub:' + sourceUrl + ':uids'], undefined);
  await sub.locator('.field-head').click();
  await p.click('#bfb-find-open');
  await p.fill('.bfb-finder input', '规则订阅');
  const first = p.locator('#bfb-results button').first();
  assert.equal(await first.locator('span').innerText(), '规则订阅');
  await first.click();
  assert.equal(await sub.locator('.field-head').getAttribute('aria-expanded'), 'false');
});
await check('50k-uid-filter', {
  config: { block: { uids: Array.from({ length: 50000 }, (_, i) => String(i + 10000)) } },
}, async p => {
  await open(p, '黑名单');
  const f = p.locator('.bfb-group.active .field').nth(1);
  await f.locator('.chip-manage').click();
  await f.locator('.chip-search input').fill('/^599/');
  assert.equal(await f.locator('.chip').count(), 100);
  await f.locator('.chip-bar button').filter({ hasText: '删除匹配' }).click();
  await accept(p);
  const kept = (await read(p)).block.uids;
  assert.equal(kept.length, 49900);
  assert.equal(kept.at(-1), '59899');
});
await browser.close();
