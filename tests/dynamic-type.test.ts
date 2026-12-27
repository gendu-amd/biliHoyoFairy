import { beforeEach, describe, expect, it } from 'vitest';
import { CONFIG, DEFAULT_CONFIG } from '../src/config';
import { rebuildRules, matchRule } from '../src/match/engine';
import { normDynamicItem } from '../src/cardinfo';

function reset() {
  Object.assign(CONFIG, structuredClone(DEFAULT_CONFIG));
  rebuildRules();
}
beforeEach(reset);

const dyn = (type: string) =>
  normDynamicItem({
    type,
    modules: {
      module_author: { mid: 1, name: 'UP' },
      module_dynamic: { desc: { text: '动态正文' }, major: null },
    },
  })!;

describe('动态类型过滤', () => {
  it('默认空数组：不命中', () => {
    expect(matchRule(dyn('DYNAMIC_TYPE_FORWARD'))).toBe(null);
    expect(matchRule(dyn('DYNAMIC_TYPE_AV'))).toBe(null);
  });

  it('按顶层 type 命中并给出可读名称', () => {
    CONFIG.hideDynamicTypes = ['DYNAMIC_TYPE_FORWARD', 'DYNAMIC_TYPE_DRAW'];
    rebuildRules();
    expect(matchRule(dyn('DYNAMIC_TYPE_FORWARD'))).toBe('动态类型:转发');
    expect(matchRule(dyn('DYNAMIC_TYPE_DRAW'))).toBe('动态类型:图文');
    expect(matchRule(dyn('DYNAMIC_TYPE_AV'))).toBe(null);
  });

  it('未知 type 原样显示，不抛错', () => {
    CONFIG.hideDynamicTypes = ['DYNAMIC_TYPE_FUTURE'];
    rebuildRules();
    expect(matchRule(dyn('DYNAMIC_TYPE_FUTURE'))).toBe('动态类型:DYNAMIC_TYPE_FUTURE');
  });

  it('配置被写坏成字符串时不当作逐字符黑名单', () => {
    (CONFIG as any).hideDynamicTypes = 'DYNAMIC_TYPE_FORWARD';
    rebuildRules();
    expect(matchRule(dyn('DYNAMIC_TYPE_FORWARD'))).toBe(null);
  });
});
