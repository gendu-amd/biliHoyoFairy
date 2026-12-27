import { describe, expect, it } from 'vitest';
import { hideEl, showEl, isHidden } from '../src/hide';

// 只实现 hide.ts 用到的 style API；重点是「原值存档 + 按存档还原」这条不变量。
function fakeEl(initialDisplay = '') {
  const props = new Map<string, { value: string; priority: string }>();
  if (initialDisplay) props.set('display', { value: initialDisplay, priority: '' });
  const el = {
    style: {
      getPropertyValue: (k: string) => props.get(k)?.value || '',
      getPropertyPriority: (k: string) => props.get(k)?.priority || '',
      setProperty: (k: string, v: string, p = '') => props.set(k, { value: v, priority: p }),
      removeProperty: (k: string) => props.delete(k),
    },
  };
  return { el: el as unknown as HTMLElement, display: () => props.get('display')?.value || '' };
}

describe('hide.ts：隐藏与恢复', () => {
  it('隐藏后 display:none !important，恢复回站点原本的内联值', () => {
    const { el, display } = fakeEl('flex');
    hideEl(el);
    expect(display()).toBe('none');
    expect(isHidden(el)).toBe(true);
    showEl(el);
    expect(display()).toBe('flex');
    expect(isHidden(el)).toBe(false);
  });

  it('站点原本没有内联 display：恢复为未设置，而不是留下空值/ none', () => {
    const { el, display } = fakeEl();
    hideEl(el);
    showEl(el);
    expect(display()).toBe('');
  });

  it('重复隐藏/恢复是幂等的，不会把存档覆盖成 none', () => {
    const { el, display } = fakeEl('grid');
    hideEl(el);
    hideEl(el);
    showEl(el);
    expect(display()).toBe('grid');
  });
});

it('未由脚本隐藏的 display:none 在重复恢复后不变', () => {
  const {el, display} = fakeEl('none');
  showEl(el);
  hideEl(el);
  showEl(el);
  showEl(el);
  expect(display()).toBe('none');
});
