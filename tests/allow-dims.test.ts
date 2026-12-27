import { beforeEach, describe, expect, it } from 'vitest';
import { CONFIG, DEFAULT_CONFIG } from '../src/config';
import { apiNeeds, matchApi, matchRule, rebuildRules } from '../src/match/engine';
import type { CardInfo } from '../src/cardinfo';

function reset() {
  Object.assign(CONFIG, structuredClone(DEFAULT_CONFIG));
  rebuildRules();
}
beforeEach(reset);

const card = (over: Partial<CardInfo> = {}): CardInfo => ({
  title: '', up: '', uid: '', partition: '', bvid: '', link: '',
  duration: null, views: null, likes: null, isLive: false, isAd: false,
  ...over,
});

describe('白名单维度：BV / 分区 / 标签', () => {
  it('BV 白名单优先于关键词/UP 黑名单', () => {
    CONFIG.block.keywords = ['原神'];
    CONFIG.allow.bvids = ['BV1ok'];
    rebuildRules();
    expect(matchRule(card({ title: '原神攻略', bvid: 'BV1ok' }))).toBe(null);
    expect(matchRule(card({ title: '原神攻略', bvid: 'BV1bad' }))).toBe('关键词:原神');
  });

  it('分区白名单支持普通词与正则', () => {
    CONFIG.block.partitions = ['游戏'];
    CONFIG.allow.partitions = ['/音乐|舞蹈/'];
    rebuildRules();
    expect(matchRule(card({ partition: '音乐' }))).toBe(null);
    expect(matchRule(card({ partition: '游戏' }))).toBe('分区:游戏');
  });

  it('标签白名单在 matchApi 里生效；普通 matchRule 没有标签数据', () => {
    CONFIG.block.tags = ['鬼畜'];
    CONFIG.allow.tags = ['音乐'];
    rebuildRules();
    expect(matchApi(card(), null, ['鬼畜', '音乐'], null)).toBe(null);
    expect(matchApi(card(), null, ['鬼畜'], null)).toBe('标签:鬼畜');
    // 没有标签数据时不能凭空放行
    expect(matchApi(card(), null, null, null)).toBe(null);
  });

  it('只配置标签白名单也会触发标签接口（否则白名单永远不生效）', () => {
    CONFIG.allow.tags = ['音乐'];
    rebuildRules();
    expect(apiNeeds().needTag).toBe(true);
  });
});
