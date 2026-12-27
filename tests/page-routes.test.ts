import { describe, expect, it } from 'vitest';
import { classifyPage, PAGE_TYPES } from '../src/page';
import { DEFAULT_CONFIG } from '../src/config';

describe('页面识别与按页设置', () => {
  it('所有页面都能单独配置右键菜单', () => {
    expect(Object.keys(DEFAULT_CONFIG.rightClickPages)).toEqual([...PAGE_TYPES]);
  });

  it.each([
    ['/', '首页'],
    ['/index.html', '首页'],
    ['/index.html?spm_id_from=1#top', '首页'],
    ['/index.htm/', '首页'],
    ['/INDEX.HTML/', '首页'],
    ['/?keyword=/video/BV1&from=/ranking#foo', '首页'],
    ['/index.html?next=/v/popular', '首页'],
    ['/?page=SearchResults&keyword=旅行', '搜索页'],
    ['/index.html?keyword=旅行&page=SearchResults', '搜索页'],
    ['/v/popular', '热门'],
    ['/v/popular/all?next=/v/popular/rank/all', '热门'],
    ['/v/popular/weekly#top', '热门'],
    ['/v/popular/rank', '排行榜'],
    ['/v/popular/rank/all?from=/video/123', '排行榜'],
    ['/v/popular/ranking/', '排行榜'],
    ['/ranking', '排行榜'],
    ['/ranking/all/0/0/3', '排行榜'],
    ['/ranking.html?from=1', '排行榜'],
    ['/video/BV1xx411c7mD/?p=2&next=/v/popular', '播放页'],
    ['/video/av42#reply', '播放页'],
    ['/video/BV42?page=SearchResults&keyword=/ranking', '播放页'],
    ['/read/cv123?from=/video/av42', '其他'],
    ['/index.html/other', '其他'],
    ['/index.html.bak', '其他'],
    ['/v/popularity', '其他'],
    ['/rankings', '其他'],
    ['/v/popular/rankings', '热门'],
    ['/activity/video/av42', '其他'],
    ['/video/', '其他'],
    ['/blackboard/#/ranking', '其他'],
    ['https://t.bilibili.com/123?from=/ranking', '动态'],
    ['https://search.bilibili.com/all?keyword=/v/popular/rank', '搜索页'],
    ['https://search.bilibili.com/video?keyword=/ranking', '搜索页'],
    ['https://www.bilibili.com.example.org/video/av42', '其他'],
    ['https://space.bilibili.com/123/video/', '其他'],
  ])('%s → %s', (path, expected) => {
    expect(classifyPage(new URL(path, 'https://www.bilibili.com/'))).toBe(expected);
  });
});
