// 「整段样式隐藏」的统一开关：开=注入一段 display:none 样式，关=移除。
//
// 适用对象是扫描器认不出的纯 UI 元素——它们不是视频卡，逐卡判定那套用不上：
//   1. 搜索面板的热搜榜（HOTSEARCH_SELECTORS）
//   2. 首页信息流带角标的整宽推广单卡（FLOOR_BADGE_CARD_SELECTOR，官方运营位）
// 两者都是主文档元素（不在 shadow tree 里），一段文档级样式即可。
//
// 这里同时是「生命周期」的唯一入口：启动、导入配置、多标签页同步、暂停/恢复都调 applyAllStyleHides()，
// 避免出现「配置里开了但样式没注入」「暂停了样式还挂着」这类两套行为。
import { CONFIG } from './config';
import { health } from './health';
import { FLOOR_BADGE_CARD_SELECTOR, HOTSEARCH_SELECTORS } from './selectors';

interface StyleHideSpec {
  id: string;
  configKey: 'hideHotSearch' | 'hideFloorBadgeCard';
  selector: string;
}

export const STYLE_HIDES: StyleHideSpec[] = [
  {
    id: 'bfb-hotsearch-style',
    configKey: 'hideHotSearch',
    selector: HOTSEARCH_SELECTORS.join(','),
  },
  {
    id: 'bfb-floorbadge-style',
    configKey: 'hideFloorBadgeCard',
    selector: FLOOR_BADGE_CARD_SELECTOR,
  },
];

/** 该样式隐藏当前是否应当生效：总开关 + 分项开关。 */
function styleHideEnabled(spec: StyleHideSpec): boolean {
  return !!CONFIG.enabled && !!CONFIG[spec.configKey];
}

/** 注入/移除一段样式。doc 可注入，便于无 DOM 环境测试。 */
function toggleStyle(doc: Document, id: string, css: string, on: boolean): void {
  let st = doc.getElementById(id);
  if (on) {
    if (!st) {
      if (!doc.head) return; // document-start 阶段 head 可能还没建：调用方会在 DOM 就绪后重试
      st = doc.createElement('style');
      st.id = id;
      doc.head.appendChild(st);
    }
    st.textContent = css;
  } else if (st) {
    st.remove();
  }
}

/**
 * 按当前 CONFIG 重新应用全部样式隐藏。
 * 注意 FLOOR_BADGE_CARD_SELECTOR 使用 :has()：Firefox 121+ / Chromium 105+ 默认支持；
 * 更老的浏览器上这条规则会被静默忽略（样式节点仍在，但选择器不命中）。
 */
export function applyAllStyleHides(doc: Document = document): void {
  let applied = 0;
  let matched = 0;
  for (const spec of STYLE_HIDES) {
    const on = styleHideEnabled(spec);
    toggleStyle(doc, spec.id, spec.selector + '{display:none !important}', on);
    if (on) {
      applied++;
      try {
        matched += doc.querySelectorAll(spec.selector).length;
      } catch (e) {
        /* :has() 不被支持 / 选择器异常：样式规则本身也会被浏览器忽略，不影响其它功能 */
      }
    }
  }
  health.styleHideApplied = applied;
  health.styleHideMatched = matched;
}
