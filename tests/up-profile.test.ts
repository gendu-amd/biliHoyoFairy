import { beforeEach, describe, expect, it } from 'vitest';
import { CONFIG, DEFAULT_CONFIG } from '../src/config';
import { apiNeeds, matchApi, rebuildRules } from '../src/match/engine';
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

const upCard = (over: Record<string, unknown> = {}) => ({
  card: {
    level_info: { current_level: 2 },
    fans: 500,
    regtime: Math.floor(Date.now() / 1000) - 10 * 86400,
    ...over,
  },
});

describe('UP 画像：等级 / 粉丝 / 注册时间', () => {
  it('默认全关：不需要 card 接口，也不产生命中', () => {
    expect(apiNeeds()).toEqual({ needTag: false, needView: false, needCard: false });
    expect(matchApi(card(), null, null, upCard())).toBe(null);
  });

  it('等级阈值：低于才命中；需要 card 接口', () => {
    CONFIG.block.minUpLevel = 3;
    rebuildRules();
    expect(apiNeeds().needCard).toBe(true);
    expect(matchApi(card(), null, null, upCard())).toBe('UP画像(等级2<3)');
    expect(matchApi(card(), null, null, upCard({ level_info: { current_level: 4 } }))).toBe(null);
  });

  it('粉丝阈值：低于才命中，原因串带可读单位', () => {
    CONFIG.block.minUpFans = 1000;
    rebuildRules();
    expect(matchApi(card(), null, null, upCard())).toBe('UP画像(粉丝500<1000)');
    expect(matchApi(card(), null, null, upCard({ fans: 5000 }))).toBe(null);
    CONFIG.block.minUpFans = 20000;
    rebuildRules();
    expect(matchApi(card(), null, null, upCard({ fans: 5000 }))).toBe('UP画像(粉丝5000<2万)');
  });

  it('注册天数：不足阈值才命中', () => {
    CONFIG.block.minUpAgeDays = 30;
    rebuildRules();
    expect(matchApi(card(), null, null, upCard())).toBe('UP画像(注册10天<30)');
    const old = Math.floor(Date.now() / 1000) - 365 * 86400;
    expect(matchApi(card(), null, null, upCard({ regtime: old }))).toBe(null);
  });

  it('all 模式：所有已配置条件都命中才拦', () => {
    CONFIG.block.minUpLevel = 3; // 2 < 3，命中
    CONFIG.block.minUpFans = 1000; // 500 < 1000，命中
    CONFIG.block.upProfileMode = 'all';
    rebuildRules();
    expect(matchApi(card(), null, null, upCard())).toBe('UP画像(等级2<3、粉丝500<1000)');

    // 粉丝不低 → all 不成立
    expect(matchApi(card(), null, null, upCard({ fans: 5000 }))).toBe(null);
    // any 模式则仍会因等级命中
    CONFIG.block.upProfileMode = 'any';
    expect(matchApi(card(), null, null, upCard({ fans: 5000 }))).toBe('UP画像(等级2<3)');
  });

  it('all 模式缺数据时不判（避免把“不知道”当成“满足”）', () => {
    CONFIG.block.minUpLevel = 3;
    CONFIG.block.minUpFans = 1000;
    CONFIG.block.upProfileMode = 'all';
    rebuildRules();
    const partial = { card: { level_info: { current_level: 2 } } };
    expect(matchApi(card(), null, null, partial)).toBe(null);
    CONFIG.block.upProfileMode = 'any';
    expect(matchApi(card(), null, null, partial)).toBe('UP画像(等级2<3)');
  });

  it('没有 card 数据时不误伤', () => {
    CONFIG.block.minUpLevel = 6;
    rebuildRules();
    expect(matchApi(card(), null, null, null)).toBe(null);
  });
});
