import { beforeEach, describe, expect, it } from 'vitest';
import { CONFIG, DEFAULT_CONFIG } from '../src/config';
import { rebuildRules, matchRule } from '../src/match/engine';
import { extractCardInfo, normFeedItem } from '../src/cardinfo';
import { VIDEO_CARD_SELECTOR } from '../src/page';
import { fromHtml } from './helpers/dom';

function reset() {
  Object.assign(CONFIG, structuredClone(DEFAULT_CONFIG));
  rebuildRules();
}
beforeEach(reset);

const feed = (over: Record<string, unknown>) =>
  normFeedItem({
    title: '样本',
    owner: { mid: 1, name: 'UP' },
    bvid: 'BV1x',
    uri: 'https://www.bilibili.com/video/BV1x',
    ...over,
  })!;

describe('内容类型：番剧 / 课程 / 文章 / 竖屏', () => {
  it('默认全关，不产生命中', () => {
    expect(matchRule(feed({ goto: 'bangumi' }))).toBe(null);
    expect(matchRule(feed({ goto: 'cheese' }))).toBe(null);
    expect(matchRule(feed({ goto: 'article' }))).toBe(null);
    expect(matchRule(feed({ dimension: { width: 1080, height: 1920 } }))).toBe(null);
  });

  it('番剧/影视：goto=bangumi 或 /bangumi/play/ 链接', () => {
    CONFIG.hidePgc = true;
    rebuildRules();
    expect(matchRule(feed({ goto: 'bangumi' }))).toBe('番剧/影视');
    expect(matchRule(feed({ goto: 'av', uri: 'https://www.bilibili.com/bangumi/play/ep1' }))).toBe('番剧/影视');
    expect(matchRule(feed({ goto: 'av' }))).toBe(null);
  });

  it('课程：goto=cheese 或 /cheese/play/ 链接', () => {
    CONFIG.hideCourse = true;
    rebuildRules();
    expect(matchRule(feed({ goto: 'cheese' }))).toBe('课程');
    expect(matchRule(feed({ goto: 'av', uri: 'https://www.bilibili.com/cheese/play/ss1' }))).toBe('课程');
  });

  it('专栏/文章：goto=article 或 /read/cv 链接', () => {
    CONFIG.hideArticle = true;
    rebuildRules();
    expect(matchRule(feed({ goto: 'article' }))).toBe('专栏/文章');
    expect(matchRule(feed({ goto: 'av', uri: 'https://www.bilibili.com/read/cv123' }))).toBe('专栏/文章');
  });

  it('竖屏：dimension 高>宽；无 dimension 不误伤', () => {
    CONFIG.hideVertical = true;
    rebuildRules();
    expect(matchRule(feed({ dimension: { width: 1080, height: 1920 } }))).toBe('竖屏');
    expect(matchRule(feed({ dimension: { width: 1920, height: 1080 } }))).toBe(null);
    expect(matchRule(feed({ goto: 'av' }))).toBe(null);
  });

  it('DOM 版式：番剧/课程/文章按链接识别（竖屏无 dimension 不判）', () => {
    CONFIG.hidePgc = true;
    CONFIG.hideCourse = true;
    CONFIG.hideArticle = true;
    CONFIG.hideVertical = true;
    rebuildRules();
    const cases = [
      ['/bangumi/play/ep1', '番剧/影视'],
      ['/cheese/play/ss1', '课程'],
      ['/read/cv123', '专栏/文章'],
    ] as const;
    for (const [href, reason] of cases) {
      const html = `<div class="bili-video-card"><a href="${href}"><h3 class="bili-video-card__info--tit">样本</h3></a></div>`;
      const el = fromHtml(html, VIDEO_CARD_SELECTOR) as unknown as Element;
      const info = extractCardInfo(el as any);
      expect(matchRule(info), href).toBe(reason);
    }
  });
});
