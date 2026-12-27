import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/config';
import { SUB_DIMS } from '../src/subscriptions/parse';
import { REASON_RULE_FIELD, COMMENT_REASON_FIELD } from '../src/match/engine';
import { RULE_DIMS, VIDEO_RULE_DIMS, COMMENT_RULE_DIMS } from '../src/rule-dims';

describe('RuleDimSpec：元数据与现有代码不漂移', () => {
  it('每个维度的 field 都能在 DEFAULT_CONFIG 里找到对应数组', () => {
    for (const d of VIDEO_RULE_DIMS) {
      expect(Array.isArray((DEFAULT_CONFIG.block as any)[d.field]), d.key).toBe(true);
    }
    for (const d of COMMENT_RULE_DIMS) {
      expect(Array.isArray((DEFAULT_CONFIG.comment as any)[d.field]), d.key).toBe(true);
    }
  });

  it('reasonDim 与 engine 的反查表逐项一致', () => {
    for (const d of VIDEO_RULE_DIMS) expect(REASON_RULE_FIELD[d.reasonDim]).toBe(d.field);
    for (const d of COMMENT_RULE_DIMS) expect(COMMENT_REASON_FIELD[d.reasonDim]).toBe(d.field);
  });

  it('subscribable 与 subscriptions 的 SUB_DIMS 集合一致（dualTags 明确不订阅）', () => {
    const meta = new Set(VIDEO_RULE_DIMS.filter((d) => d.subscribable).map((d) => d.field));
    expect([...meta].sort()).toEqual([...SUB_DIMS].sort());
    expect(meta.has('dualTags')).toBe(false);
  });

  it('key / scope / field 唯一，避免同一字段被两套规则重复枚举', () => {
    const keys = RULE_DIMS.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    const scoped = RULE_DIMS.map((d) => d.scope + ':' + d.field);
    expect(new Set(scoped).size).toBe(scoped.length);
  });
});
