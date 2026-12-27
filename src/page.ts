// 页面模型：识别当前页类型、定位“内层视频卡”与要隐藏的网格格子。
// 选择器字符串本身统一登记在 ./selectors，本文件只负责「怎么用」。
import { CELL_CONTAINERS, UNSAFE_HIDE_CONTAINERS, VIDEO_CARD_SELECTORS } from './selectors';
import { PROCESSED } from './constants';

export const PAGE_TYPES = ['首页', '热门', '排行榜', '搜索页', '播放页', '动态', '其他'] as const;
export type PageType = (typeof PAGE_TYPES)[number];

// 只检查站点和完整路径段。分享链接、回跳地址和搜索词都可能包含其他页面的路径。
export function classifyPage(url: URL): PageType {
  const { hostname, pathname } = url;
  if (hostname === 'search.bilibili.com') return '搜索页';
  if (hostname === 't.bilibili.com') return '动态';
  if (hostname !== 'www.bilibili.com') return '其他';
  if (/^\/(?:index\.html?\/?)?$/i.test(pathname)) {
    // BewlyCat 在首页内切换搜索结果。单独的 keyword 参数不代表正在搜索。
    return url.searchParams.get('page') === 'SearchResults' ? '搜索页' : '首页';
  }
  if (/^\/(?:v\/popular\/rank(?:ing)?|ranking(?:\.html)?)(?:\/|$)/i.test(pathname)) return '排行榜';
  if (/^\/v\/popular(?:\/|$)/i.test(pathname)) return '热门';
  if (/^\/video\/[^/]+/i.test(pathname)) return '播放页';
  return '其他';
}

// 每次路由变化只解析一次，匹配大量卡片时复用结果。
let lastHref: string | undefined;
let currentPage: PageType = '其他';
export function pageType(): PageType {
  const href = location.href;
  if (href !== lastHref) {
    currentPage = classifyPage(new URL(href));
    lastHref = href;
  }
  return currentPage;
}

// 「内层视频卡」选择器（兼容首页 / 热门 / 排行榜 / 搜索 / 播放页）。
export const VIDEO_CARD_SELECTOR = VIDEO_CARD_SELECTORS.join(',');

// 「还没处理过的卡」。扫描热路径专用：把「跳过已处理」交给选择器引擎，
// 而不是把整页卡片取回来再逐个 getAttribute——稳态下绝大多数卡都是已处理的，
// 那一遍遍历纯属白做（每 250ms 一次 × 页面上所有卡）。
// 逐条加后缀而不是给整串包一层：`a,b:not(x)` 只会作用在最后一段上。
export const UNPROCESSED_CARD_SELECTOR = VIDEO_CARD_SELECTORS.map((s) => s + `:not([${PROCESSED}])`).join(',');

// 定位要隐藏的网格格子：显式有序链，避免破坏布局。
export function cellOf(el: Element): Element {
  // 逐个 closest 按 CELL_CONTAINERS 的优先级（由外到内）取——不能 join 成一条，
  // 那样返回的是「最近的祖先」，会停在内层 .bili-feed-card，留下占位的空网格单元。
  for (const sel of CELL_CONTAINERS) {
    const fc = el.closest(sel);
    if (fc) return fc;
  }
  // 仅原生搜索结果使用父容器兜底，首页的第三方网格仍按 CELL_CONTAINERS 定位。
  if (location.hostname === 'search.bilibili.com' && el.parentElement && el.parentElement !== document.body) return el.parentElement;
  return el;
}
// 护栏：隐藏时别误删大容器/含多卡的元素（会连带删掉加载哨兵）。
export function isUnsafeHideTarget(el: Element | null): boolean {
  if (!el || el === document.body || el === document.documentElement) return true;
  if (el.matches && el.matches(UNSAFE_HIDE_CONTAINERS)) return true;
  try {
    if (el.querySelectorAll(VIDEO_CARD_SELECTOR).length > 1) return true;
  } catch (e) {
    /* 选择器异常忽略 */
  }
  return false;
}
