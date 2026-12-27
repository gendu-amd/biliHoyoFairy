import { beforeEach, describe, expect, it } from 'vitest';
import { CONFIG, DEFAULT_CONFIG } from '../src/config';
import { rebuildRules, matchRule } from '../src/match/engine';
import { normDynamicItem, normFeedItem } from '../src/cardinfo';

function reset() {
  Object.assign(CONFIG, structuredClone(DEFAULT_CONFIG));
  rebuildRules();
}
beforeEach(reset);

const DAY = 86400;
const feed = (pubdate: number | null) =>
  normFeedItem({
    title: '样本',
    owner: { mid: 1, name: 'UP' },
    bvid: 'BV1x',
    uri: 'https://www.bilibili.com/video/BV1x',
    pubdate,
  })!;

describe('发布时效', () => {
  it('超过 N 天 / 不足 N 天；0=不启用', () => {
    const now = Date.now() / 1000;
    CONFIG.block.maxAgeDays = 7;
    rebuildRules();
    expect(matchRule(feed(now - 10 * DAY))).toBe('发布>7天');
    expect(matchRule(feed(now - 3 * DAY))).toBe(null);

    CONFIG.block.maxAgeDays = 0;
    CONFIG.block.minAgeDays = 3;
    rebuildRules();
    expect(matchRule(feed(now - 1 * DAY))).toBe('发布<3天');
    expect(matchRule(feed(now - 5 * DAY))).toBe(null);
  });

  it('缺 pubdate / 0 时跳过，不误伤', () => {
    CONFIG.block.maxAgeDays = 1;
    CONFIG.block.minAgeDays = 1;
    rebuildRules();
    expect(matchRule(feed(null))).toBe(null);
    expect(matchRule(feed(0))).toBe(null);
  });

  it('动态流用 module_author.pub_ts', () => {
    CONFIG.block.maxAgeDays = 7;
    rebuildRules();
    const item = normDynamicItem({
      type: 'DYNAMIC_TYPE_WORD',
      modules: {
        module_author: { mid: 1, name: 'UP', pub_ts: Date.now() / 1000 - 10 * DAY },
        module_dynamic: { desc: { text: '旧动态' }, major: null },
      },
    })!;
    expect(matchRule(item)).toBe('发布>7天');
  });
});
