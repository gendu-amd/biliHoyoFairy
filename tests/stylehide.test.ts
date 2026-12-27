import { beforeEach, describe, expect, it } from 'vitest';
import { CONFIG, DEFAULT_CONFIG } from '../src/config';
import { health } from '../src/health';
import { STYLE_HIDES, applyAllStyleHides } from '../src/stylehide';

// 极简 Document 替身：只实现 toggleStyle 真正用到的 getElementById/createElement/head/querySelectorAll。
// 不引 jsdom，和仓库现有测试策略一致。
function fakeDoc() {
  const styles = new Map<string, { id: string; textContent: string; remove: () => void }>();
  const doc = {
    head: {
      appendChild(el: { id: string }) {
        styles.set(el.id, el as never);
      },
    },
    getElementById(id: string) {
      return styles.get(id) || null;
    },
    createElement() {
      const el = {
        id: '',
        textContent: '',
        remove: () => styles.delete(el.id),
      };
      return el;
    },
    querySelectorAll() {
      return [];
    },
  };
  return { doc: doc as unknown as Document, styles };
}

beforeEach(() => {
  Object.assign(CONFIG, structuredClone(DEFAULT_CONFIG));
  health.styleHideApplied = 0;
  health.styleHideMatched = 0;
});

describe('applyAllStyleHides：生命周期与总开关', () => {
  it('注册了两个 spec：热搜与首页角标卡', () => {
    expect(STYLE_HIDES.map((s) => s.configKey)).toEqual(['hideHotSearch', 'hideFloorBadgeCard']);
  });

  it('开关打开时注入样式，关闭时移除', () => {
    const { doc, styles } = fakeDoc();
    CONFIG.hideHotSearch = true;
    CONFIG.hideFloorBadgeCard = true;
    applyAllStyleHides(doc);
    expect(styles.size).toBe(2);
    expect(styles.get('bfb-hotsearch-style')!.textContent).toContain('.trending');
    expect(styles.get('bfb-floorbadge-style')!.textContent).toContain(':has(.badge)');
    expect(health.styleHideApplied).toBe(2);

    CONFIG.hideHotSearch = false;
    CONFIG.hideFloorBadgeCard = false;
    applyAllStyleHides(doc);
    expect(styles.size).toBe(0);
    expect(health.styleHideApplied).toBe(0);
  });

  it('总开关关闭时即使分项开着也不注入（暂停即恢复页面）', () => {
    const { doc, styles } = fakeDoc();
    CONFIG.enabled = false;
    CONFIG.hideHotSearch = true;
    CONFIG.hideFloorBadgeCard = true;
    applyAllStyleHides(doc);
    expect(styles.size).toBe(0);
    expect(health.styleHideApplied).toBe(0);
  });

  it('重复调用是幂等的，不会重复插入 style', () => {
    const { doc, styles } = fakeDoc();
    CONFIG.hideHotSearch = true;
    applyAllStyleHides(doc);
    applyAllStyleHides(doc);
    expect(styles.size).toBe(1);
  });
});

it('独立切换热搜时保留推广卡样式，恢复时复用相同的样式 ID', () => {
  const { doc, styles } = fakeDoc();
  CONFIG.hideHotSearch = CONFIG.hideFloorBadgeCard = true;
  applyAllStyleHides(doc);
  const [hot, promo] = STYLE_HIDES;
  const original = styles.get(promo.id);
  CONFIG.hideHotSearch = false;
  applyAllStyleHides(doc);
  expect(styles.has(hot.id)).toBe(false);
  expect(styles.get(promo.id)).toBe(original);
  CONFIG.hideHotSearch = true;
  applyAllStyleHides(doc);
  expect(styles.get(hot.id)?.textContent).toContain(hot.selector);
  expect(styles.size).toBe(2);
});
