import { describe, expect, it } from 'vitest';
import { commentTargetKind } from '../src/ui/menu/locate';
import { El } from './helpers/dom';

const kind = (...els: El[]) => commentTargetKind(els as unknown as Element[]);

describe('commentTargetKind：评论区右键目标分类', () => {
  it('用户名 / 头像 / 时间归 header', () => {
    expect(kind(new El('a', 'user-name'), new El('bili-comment-thread-renderer'))).toBe('header');
    expect(kind(new El('bili-avatar'), new El('bili-comment-thread-renderer'))).toBe('header');
    expect(kind(new El('span', '', { id: 'pubdate' }), new El('bili-comment-thread-renderer'))).toBe('header');
  });

  it('评论正文归 body（正文优先于外层 header 祖先）', () => {
    expect(kind(new El('div', 'reply-content'), new El('bili-comment-thread-renderer'))).toBe('body');
    expect(kind(new El('bili-rich-text'), new El('a', 'user-name'), new El('bili-comment-thread-renderer'))).toBe('body');
  });

  it('既不是头部也不是正文 → other（默认放行原生菜单）', () => {
    expect(kind(new El('div', 'unknown'), new El('bili-comment-thread-renderer'))).toBe('other');
    expect(kind()).toBe('other');
  });
});
