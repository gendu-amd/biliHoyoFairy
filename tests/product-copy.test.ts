/// <reference types="vite/client" />
import { describe, it, expect } from 'vitest';
import { PRESET_LIBRARY } from '../src/presets';
import { compileScopedKeywords, kwHit } from '../src/match/normalize';
import { displayReason } from '../src/ui/reason';
import { formatBlockResult } from '../src/ui/account-result';
import { parseSubscription } from '../src/subscriptions/parse';
import generalJson from '../examples/general.example.json?raw';
import generalText from '../examples/general.example.txt?raw';
import legacyJson from '../examples/blocklist.example.json?raw';
import legacyText from '../examples/blocklist.example.txt?raw';

describe('规则展示与订阅兼容性', () => {
  it('预置标题仅按标题匹配，标签单独添加', () => {
    expect(new Set(PRESET_LIBRARY.map((p) => p.cat))).toEqual(
      new Set(['标题夸张与诱导', '广告与推广', '营销话术'])
    );
    for (const { rules } of PRESET_LIBRARY) {
      if (rules.tags) {
        expect(rules).toEqual({ tags: ['商业推广', '品牌推广'] });
        continue;
      }
      const matcher = compileScopedKeywords(rules.keywords);
      for (const rule of rules.keywords) {
        expect(rule).toMatch(/^title:/);
        const text = rule.slice(6);
        expect(kwHit(matcher, 'title', text)).toBe(true);
        expect(kwHit(matcher, 'up', text)).toBe(false);
        expect(kwHit(matcher, 'part', text)).toBe(false);
      }
      expect(kwHit(matcher, 'title', '这次旅行竟然遇到大雨')).toBe(false);
    }
  });
  it('原因转换保留关键词中的前缀、旧称与符号', () => {
    expect(displayReason('关键词:title:UP画像(营销号)')).toBe('关键词 · title:UP画像(营销号)');
    expect(displayReason('营销号(赞率<0.5%)')).toBe('点赞率低于 0.5%');
    expect(displayReason('双标签:旅行+摄影')).toBe('组合标签 · 旅行+摄影');
    expect(displayReason('UP画像(等级2<3)')).toBe('作者条件 · 等级2<3');
  });
  it('批量拉黑区分未知、失败和停止时剩余的名单', () => {
    const result = formatBlockResult({
      added: 1,
      already: 1,
      addedUids: ['111'],
      alreadyUids: ['222'],
      failed: [
        { uid: '333', code: null },
        { uid: '444', code: -101 },
      ],
      total: 6,
      done: 4,
      cancelled: true,
    });
    for (const text of [
      '已停止',
      '新增拉黑 1',
      '已在黑名单 1',
      '失败 1',
      '未登录',
      '结果未知 1',
      '核对账号黑名单',
      '未处理 2',
      '本地屏蔽',
    ])
      expect(result).toContain(text);
  });
  it('通用示例的两种格式解析结果一致', () => {
    const rules = parseSubscription(generalJson).rules;
    expect(rules).toEqual(JSON.parse(generalJson).rules);
    expect(parseSubscription(generalText).rules).toEqual(rules);
  });
  it('保留历史两份示例各自的 UID 名单', () => {
    const rules = parseSubscription(legacyJson).rules;
    expect(rules.uids).toEqual(['12345678', '87654321']);
    expect(parseSubscription(legacyText).rules).toEqual({ ...rules, uids: ['12345678'] });
  });
});
