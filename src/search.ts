// 搜索页「严格搜索」：B 站会往搜索结果里塞与搜索词无关的个性化视频。
// 这里不做语义判断，只检查标题/简介/标签是否包含搜索词——粗糙、会漏，默认关。
import { pageType } from './page';
import { normMatch } from './match/normalize';
import type { CardInfo } from './cardinfo';

/** 从搜索页 URL 取关键词；空格分隔的多个词按「全部命中」处理。 */
export function searchTerms(href: string = typeof location !== 'undefined' ? location.href : ''): string[] {
  if (!href) return [];
  try {
    const u = new URL(href, 'https://search.bilibili.com/');
    const kw = (u.searchParams.get('keyword') || '').trim();
    return kw ? kw.split(/\s+/).filter(Boolean) : [];
  } catch (e) {
    return [];
  }
}

export function isSearchPage(): boolean {
  return typeof location !== 'undefined' && pageType() === '搜索页';
}

/**
 * 返回第一个未命中的搜索词；全部命中返回 null。
 * `searchText` 由 normFeedItem（标题+简介+标签）或 extractCardInfo（卡片可见文本）提供；
 * 没有该字段时跳过，避免在拿不到数据时把所有卡都误杀。
 */
export function searchBluntReason(info: CardInfo, terms: string[] = searchTerms()): string | null {
  if (!terms.length) return null;
  if (!info.searchText) return null;
  const hay = normMatch(info.searchText);
  for (const t of terms) {
    const needle = normMatch(t);
    if (needle && !hay.includes(needle)) return `搜索不相关:${t}`;
  }
  return null;
}
