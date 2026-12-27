import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { searchTerms, searchBluntReason } from '../src/search';
import { CONFIG, DEFAULT_CONFIG } from '../src/config';
import { apiRulesActive, matchRule, matchApi, rebuildRules } from '../src/match/engine';
import type { CardInfo } from '../src/cardinfo';

const card = (searchText?: string): CardInfo => ({ searchText }) as CardInfo;

describe('严格搜索', () => {
  it('从 keyword 解析多个词', () => {
    expect(searchTerms('https://search.bilibili.com/all?keyword=%E5%8E%9F%E7%A5%9E%20%E6%94%BB%E7%95%A5')).toEqual([
      '原神',
      '攻略',
    ]);
    expect(searchTerms('https://search.bilibili.com/all?keyword=')).toEqual([]);
    expect(searchTerms('')).toEqual([]);
  });

  it('所有词都命中才放行；缺一个就返回原因', () => {
    expect(searchBluntReason(card('原神 4.2 攻略大全'), ['原神', '攻略'])).toBe(null);
    expect(searchBluntReason(card('原神 4.2 前瞻'), ['原神', '攻略'])).toBe('搜索不相关:攻略');
  });

  it('大小写/全半角归一', () => {
    expect(searchBluntReason(card('Ｂ站 iOS 客户端'), ['ios'])).toBe(null);
  });

  it('没有搜索词或没有可判文本时跳过，不误杀', () => {
    expect(searchBluntReason(card('原神'), [])).toBe(null);
    expect(searchBluntReason(card(undefined), ['原神'])).toBe(null);
    expect(searchBluntReason(card(''), ['原神'])).toBe(null);
  });
});

describe('搜索豁免只适用于本次查询的普通标题词', () => {
  const info: CardInfo = {
    title: '原神 B站 攻略',
    up: '作者',
    uid: '81',
    bvid: 'BV1',
    partition: '',
    isAd: false,
    isLive: false,
    views: null,
    duration: null,
    likes: null,
    searchText: '原神 B站 攻略',
  };
  function search(query: string) {
    vi.stubGlobal('location', new URL('https://search.bilibili.com/all?keyword=' + encodeURIComponent(query)));
  }
  beforeEach(() => {
    Object.assign(CONFIG, structuredClone(DEFAULT_CONFIG));
    CONFIG.searchMode = 'exempt';
    search('原神 Ｂ站');
    CONFIG.block.keywords = ['原.神', 'title:b站', '原神 B站'];
  });
  afterEach(() => vi.unstubAllGlobals());
  it('整句、独立词、字段前缀、全半角与分隔符', () => {
    rebuildRules();
    expect(matchRule(info)).toBeNull();
    expect(CONFIG.allow.keywords).toEqual([]);
    search('');
    expect(matchRule(info)).toMatch(/^关键词/);
    vi.stubGlobal('location', new URL('https://www.bilibili.com/?keyword=原神'));
    expect(matchRule(info)).toMatch(/^关键词/);
  });
  it.each(['攻略', '/原神/', 'title:/原神/', 'up:作者'])('其他规则 %s 仍能拦截同一结果', (keyword) => {
    CONFIG.block.keywords.push(keyword);
    rebuildRules();
    expect(matchRule(info)).toMatch(/^关键词/);
  });
  it('同词仍用于 UP 名，严格过滤继续生效', () => {
    CONFIG.searchStrict = true;
    rebuildRules();
    expect(matchRule({ ...info, up: '原神' })).toMatch(/^关键词/);
    expect(matchRule({ ...info, searchText: '原神' })).toMatch(/^搜索不相关/);
  });
  it('关闭结果过滤后跳过严格搜索、本地规则、精确过滤，首页不受影响', () => {
    CONFIG.searchStrict = CONFIG.apiFilters = true;
    CONFIG.searchMode = 'off';
    CONFIG.block.tags = ['标签'];
    CONFIG.block.bvids = ['BV1'];
    rebuildRules();
    expect(apiRulesActive()).toBe(false);
    expect(matchRule({ ...info, searchText: '其他' })).toBeNull();
    expect(matchApi(info, null, ['标签'], null)).toBeNull();
    vi.stubGlobal('location', new URL('https://www.bilibili.com/'));
    expect(matchRule(info)).toBeTruthy();
    expect(apiRulesActive()).toBe(true);
  });
});
