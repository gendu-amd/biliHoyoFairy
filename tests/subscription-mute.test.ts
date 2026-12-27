import { beforeEach, describe, expect, it } from 'vitest';
import { CONFIG, DEFAULT_CONFIG, setRuleDisabled, subRulePath } from '../src/config';
import { rebuildRules, matchRule, locateRule } from '../src/match/engine';
import { collectSubRules, saveSubStore } from '../src/subscriptions/store';
import type { CardInfo } from '../src/cardinfo';

const card = (over: Partial<CardInfo> = {}): CardInfo => ({
  title: '', up: '', uid: '', partition: '', bvid: '', link: '',
  duration: null, views: null, likes: null, isLive: false, isAd: false,
  ...over,
});

function reset() {
  Object.assign(CONFIG, structuredClone(DEFAULT_CONFIG));
  saveSubStore({});
  rebuildRules();
}
beforeEach(reset);

const URL_A = 'https://example.com/a.json';
const URL_B = 'https://example.com/b.json';

describe('订阅规则：单条停用', () => {
  it('停用后该条不再进入匹配；同订阅其他规则不受影响', () => {
    saveSubStore({ [URL_A]: { ok: true, rules: { keywords: ['订阅词', '保留词'] } } });
    CONFIG.subscriptions.push({ url: URL_A, name: 'A', enabled: true });
    rebuildRules();
    expect(matchRule(card({ title: '订阅词' }))).toBe('关键词:订阅词');

    setRuleDisabled(subRulePath(URL_A, 'keywords'), '订阅词', true);
    rebuildRules();
    expect(collectSubRules().keywords).toEqual(['保留词']);
    expect(matchRule(card({ title: '订阅词' }))).toBe(null);
    expect(matchRule(card({ title: '保留词' }))).toBe('关键词:保留词');
  });

  it('按订阅 URL 隔离：停用 A 不会连带停用 B 的同一条规则', () => {
    saveSubStore({
      [URL_A]: { ok: true, rules: { keywords: ['同名词'] } },
      [URL_B]: { ok: true, rules: { keywords: ['同名词'] } },
    });
    CONFIG.subscriptions.push(
      { url: URL_A, name: 'A', enabled: true },
      { url: URL_B, name: 'B', enabled: true }
    );
    rebuildRules();
    setRuleDisabled(subRulePath(URL_A, 'keywords'), '同名词', true);
    rebuildRules();
    expect(collectSubRules().keywords).toEqual(['同名词']);
    expect(matchRule(card({ title: '同名词' }))).toBe('关键词:同名词');
  });

  it('重新启用后恢复', () => {
    saveSubStore({ [URL_A]: { ok: true, rules: { keywords: ['订阅词'] } } });
    CONFIG.subscriptions.push({ url: URL_A, name: 'A', enabled: true });
    setRuleDisabled(subRulePath(URL_A, 'keywords'), '订阅词', true);
    rebuildRules();
    expect(matchRule(card({ title: '订阅词' }))).toBe(null);
    setRuleDisabled(subRulePath(URL_A, 'keywords'), '订阅词', false);
    rebuildRules();
    expect(matchRule(card({ title: '订阅词' }))).toBe('关键词:订阅词');
  });
});

it('订阅和本地规则产生相同原因时，记录不能指向另一条本地规则', () => {
  saveSubStore({ [URL_A]: { ok: true, rules: { keywords: ['title:旅行'] } } });
  CONFIG.subscriptions.push({ url: URL_A, name: 'A', enabled: true });
  CONFIG.block.keywords = ['up:旅行'];
  rebuildRules();
  expect(locateRule(matchRule(card({ title: '旅行' }))!)).toBeNull();
  setRuleDisabled(subRulePath(URL_A, 'keywords'), 'title:旅行', true);
  rebuildRules();
  expect(locateRule('关键词:旅行')).toEqual({ field: 'keywords', line: 'up:旅行' });
});
