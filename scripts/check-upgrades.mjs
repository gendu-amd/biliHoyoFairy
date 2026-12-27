// Usage: node scripts/check-upgrades.mjs old.user.js before.user.js
import { launch, fixture, version } from './browser.mjs';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
// A same-version rebuild must keep all controls and the same saved settings.
const inventory = (p) =>
  p.evaluate(() => {
    const elements = (selector) => Array.from(document.querySelectorAll('#bfb-panel ' + selector));
    return {
      controls: elements(':is(input,textarea,button,select)[id]').map((el) => el.id),
      preferences: elements(':is(input[type=checkbox],input[type=number],select)[id]')
        .map((el) => [el.id, el.type === 'checkbox' ? el.checked : el.value])
        .sort(),
      options: elements('select[id] option')
        .map((el) => el.parentNode.id + ' ' + el.value)
        .sort(),
      fields: elements('.field .lt').map((el) => el.textContent).sort(),
      tabs: elements('.tabs .tab').map((el) => el.textContent),
      commands: Object.keys(menus).sort(),
    };
  });
// Added settings are allowed on upgrade. Existing lists must retain every item in order.
function checkPreserved(actual, expected, path = 'config') {
  if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
    assert.ok(actual && typeof actual === 'object' && !Array.isArray(actual), path);
    for (const [key, value] of Object.entries(expected)) checkPreserved(actual[key], value, path + '.' + key);
  } else {
    assert.deepEqual(actual, expected, path);
  }
}

assert.ok(process.argv.length > 2, 'Provide a previous userscript path or - for stdin');
const browser = await launch();
try {
  for (const file of process.argv.slice(2)) {
    const bundle = readFileSync(file === '-' ? 0 : file, 'utf8');
    const old = bundle.match(/@version\s+(\S+)/)[1];
    const sameVersion = old === version;
    const prev = await fixture(browser, {
      bundle,
      config: {
        block: {
          keywords: ['保留', '原神'],
          partitions: ['资讯'],
          upNames: ['保留的作者'],
          uids: ['333'],
          bvids: ['BV1ab411a1a1'],
          tags: ['示例标签'],
          dualTags: ['标签 组合'],
          upBio: ['示例简介'],
          minViews: 2.5,
          ...(sameVersion ? { minUpFans: 120 } : {}),
        },
        comment: {
          enabled: true,
          minLevel: 2,
          keywords: ['评论规则'],
          collapse: true,
          ...(sameVersion ? { uids: ['556'], allowUids: ['557'], allowNames: ['保留'] } : {}),
        },
        ...(sameVersion ? {
          rightClickPages: { 首页: 'off', 播放页: 'on' },
          rightClickCommentMode: 'any',
          searchStrict: true,
          hideDynamicTypes: ['DYNAMIC_TYPE_FORWARD'],
        } : {}),
        cardHoverBtn: true,
        hideCharging: true,
        blacklistCollab: true,
        subscriptions: [{ url: 'https://example.invalid/list', name: '停用的订阅', enabled: false }],
        disabled: { 'block.keywords': ['原神'] },
        allow: { uids: ['777'] },
      },
    });
    await prev.page.click('#bfb-badge');
    await prev.page.locator('#bfb-review').check();
    if (sameVersion) {
      // A second save in the previous bundle fills defaults missing from the partial fixture.
      await prev.page.uncheck('#bfb-review');
      await prev.page.check('#bfb-review');
    }
    const baseline = sameVersion ? await inventory(prev.page) : null;
    const seed = await prev.page.evaluate(() => ({ ...localStorage }));
    assert.ok(JSON.parse(seed.bfb_config_v2).reviewMode);
    await prev.finish();
    const curr = await fixture(browser, { seed });
    const p = curr.page;
    await p.click('#bfb-badge');
    assert.ok(await p.isChecked('#bfb-review'));
    if (baseline) {
      const actual = await inventory(p);
      assert.deepEqual(actual, baseline);
      console.log(
        'Preserved UI inventory',
        Object.fromEntries(Object.entries(baseline).map(([k, v]) => [k, v.length]))
      );
    }
    // 同版本更换构建不会重复生成升级快照。核对既有快照，并单独验证改版前的配置未变。
    const prior = JSON.parse(seed.bfb_config_v2);
    let restoreTarget = prior;
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.bfb_config_v2)), prior);
    if (sameVersion) {
      const before = JSON.parse(seed.bfb_backups_v1);
      const current = await p.evaluate(() => JSON.parse(localStorage.bfb_backups_v1));
      assert.deepEqual(current, before);
      restoreTarget = JSON.parse(seed['bfb_backups_v1:' + before[0].ts]);
    }
    await p.uncheck('#bfb-review');
    await p.check('#bfb-compact');
    const upgraded = await p.evaluate(() => JSON.parse(localStorage.bfb_config_v2));
    assert.equal(upgraded.searchMode, 'global');
    assert.equal(upgraded.rightClickPages.首页, sameVersion ? 'off' : 'inherit');
    if (sameVersion) {
      assert.equal(prior.apiFilters, false);
      assert.equal(prior.block.minUpFans, 120);
      assert.deepEqual(prior.hideDynamicTypes, ['DYNAMIC_TYPE_FORWARD']);
      assert.deepEqual(upgraded, { ...prior, reviewMode: false, badgeCompact: true });
      console.log('Compared all stored settings including nested lists, flags and subscriptions');
    } else {
      checkPreserved(upgraded, { ...prior, reviewMode: false, badgeCompact: true });
    }
    assert.equal(await p.evaluate(() => requests.length), 0);
    assert.deepEqual(upgraded.block.keywords, ['保留', '原神']);
    assert.deepEqual(upgraded.disabled['block.keywords'], ['原神']);
    assert.deepEqual(upgraded.allow.uids, ['777']);
    await p.locator('.tab').last().click();
    await p.locator('#bfb-bk-list .log-undo').first().click();
    await p.click('.bfb-modal-btn.danger');
    await p.waitForFunction(() => !JSON.parse(localStorage.bfb_config_v2).badgeCompact);
    const restored = await p.evaluate(() => ({ ...localStorage }));
    assert.deepEqual(JSON.parse(restored.bfb_config_v2), restoreTarget);
    await curr.finish();
    const rollback = await fixture(browser, { bundle, seed: restored });
    await rollback.page.click('#bfb-badge');
    assert.equal(await rollback.page.isChecked('#bfb-review'), !!restoreTarget.reviewMode);
    assert.deepEqual(await rollback.page.evaluate(() => JSON.parse(localStorage.bfb_config_v2).block.keywords), [
      '保留',
      '原神',
    ]);
    await rollback.finish();
    console.log('PASS', old, '→', version, '→ restored', old);
  }
} finally {
  await browser.close();
}
