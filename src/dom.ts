import { displayReason } from './ui/reason';
// DOM 兜底层：处理网络拦截层覆盖不到的部分（首屏 SSR 漏网、需联网取数的进阶维度），命中即安全隐藏整张卡。
// 单卡处理有错误边界，异形卡不会中断整轮扫描。
import { CONFIG } from './config';
import { ATTR_API, ATTR_BLOCKED, PROCESSED, GUTTER_RECALC_MS } from './constants';
import { cellOf, isUnsafeHideTarget, UNPROCESSED_CARD_SELECTOR } from './page';
import { SWIPE_BANNER } from './selectors';
import { extractCardInfo, cacheCardInfo, cachedCardInfo, videoIdOf } from './cardinfo';
import type { CardInfo } from './cardinfo';
import { M, matchRule, matchApi, apiNeeds, apiRulesActive, isWhitelisted, rebuildRules, ruleVersion } from './match/engine';
import { fetchView, fetchTags, fetchCard } from './api';
import { recordBlock } from './stats';
import { shadowRoots, commentRoots } from './shadow';
import { scanComments } from './comments';
import { videoAction } from './ui/local-actions';
import { log, logErr, safe } from './logging';
import { health, timed } from './health';
import { hideEl, showEl } from './hide';
import { applyAllStyleHides } from './stylehide';


const countedEls = new WeakSet<Element>(); // DOM 兜底「已计数」去重

// 撤销 DOM 层对某卡的隐藏 / 审查标记（规则变更后重扫时调用）。
function clearVisual(card: HTMLElement) {
  showEl(card);
  card.classList.remove('bfb-review');
  const t = card.querySelector(':scope > .bfb-tag');
  if (t) t.remove();
  card.removeAttribute(ATTR_BLOCKED);
  const cell = cellOf(card) as HTMLElement;
  if (cell !== card) showEl(cell);
}

// 虚拟列表可能复用已标记的卡片。只对视频链接身份变化的卡重新排队。
export function invalidateReusedCard(element: Element): boolean {
  const card = element.closest<HTMLElement>('[' + PROCESSED + ']');
  if (!card) return false;
  const previous = cachedCardInfo(card);
  if (!previous || previous.bvid === videoIdOf(card)) return false;
  countedEls.delete(card);
  card.removeAttribute(PROCESSED);
  card.removeAttribute(ATTR_API);
  clearVisual(card);
  return true;
}

// 审查模式：不隐藏，给卡片打醒目标记 + 原因 + 就地「放行」按钮，便于核对防误伤。
function markCard(card: HTMLElement, reason: string, info: CardInfo) {
  card.classList.add('bfb-review');
  if (card.querySelector(':scope > .bfb-tag')) return;
  const tag = document.createElement('div');
  tag.className = 'bfb-tag';
  const rs = document.createElement('span');
  rs.className = 'rs';
  rs.textContent = '审查模式 · ' + displayReason(reason);
  tag.appendChild(rs);
  const addPass = (single: boolean) => {
    const pass = document.createElement('button');
    pass.textContent = single ? '只放行此视频' : '放行此 UP 主';
    pass.onclick = e => {
      e.preventDefault();
      e.stopPropagation();
      videoAction(info, single ? 'allowVideo' : 'allowUp');
    };
    tag.appendChild(pass);
  };
  if (info.bvid) addPass(true);
  if (info.up || info.uid) addPass(false);
  card.appendChild(tag);
}

// DOM 兜底层：审查模式标记、否则直接隐藏漏网卡。主路径由网络拦截层在渲染前就删除。
// 有些版式的列间距是靠 `:nth-child(odd){margin-right:Xpx}` 拼出来的（热门页就是这样）。
// 而 display:none **不会重排 nth-child 的序号**：藏掉一项后，后面那项仍按原来的奇偶带着右边距，
// 宽度差那几像素就挤不进空出来的格子 → 换行 → 留下一个补不上的洞。
//
// 修法是把列间距从「子项的奇偶」搬到「容器」上：容器加 column-gap、子项右边距清零。
// 间距值**实测**而非写死（站点在不同断点常换间距），且窗口尺寸变化时整套重算——
// 只测一次就冻住的话，跨过响应式断点后间距就错了。
const gutterBoxes = new Set<HTMLElement>();

// 重新判定并施加/撤销修正。先撤掉自己上一次的手脚，否则读到的 margin 是我们写的 0，
// 站点自己的规则说不上话（这也是「只测一次」那版没法重算的原因：信息来源被自己砸了）。
function applyGutterFix(box: HTMLElement): void {
  box.classList.remove('bfb-gutter-fix');
  box.style.removeProperty('column-gap');
  try {
    const cs = getComputedStyle(box);
    if (!cs.display.includes('flex') || cs.flexWrap !== 'wrap') return;
    if (parseFloat(cs.columnGap) > 0) return; // 站点自己有 gap（首页那种），轮不到我们插手
    // 判据：有的子项带右边距、有的不带——那正是奇偶写法的签名。整齐划一的不动。
    let gutter = 0;
    let sawZero = false;
    for (const ch of Array.from(box.children)) {
      const m = parseFloat(getComputedStyle(ch as HTMLElement).marginRight) || 0;
      if (m > 0) gutter = gutter || m;
      else sawZero = true;
      if (gutter && sawZero) break;
    }
    if (!gutter || !sawZero) return;
    box.style.columnGap = gutter + 'px';
    box.classList.add('bfb-gutter-fix');
    log(() => `列间距改由容器提供（${gutter}px），避免隐藏后 nth-child 奇偶错位`);
  } catch (e) {
    /* 拿不到计算样式：放弃修正，不影响隐藏本身 */
  }
}

let gutterResizeArmed = false;
function armGutterResize(): void {
  if (gutterResizeArmed) return;
  gutterResizeArmed = true;
  let t: ReturnType<typeof setTimeout> | null = null;
  window.addEventListener('resize', () => {
    if (t) clearTimeout(t);
    t = setTimeout(() => {
      t = null;
      for (const box of gutterBoxes) {
        if (!box.isConnected) gutterBoxes.delete(box); // 顺手回收，别攥着已脱离文档的容器
        else applyGutterFix(box);
      }
    }, GUTTER_RECALC_MS);
  });
}

function fixParityGutter(box: Element | null): void {
  if (!box || !(box instanceof HTMLElement)) return;
  if (gutterBoxes.has(box)) return; // 每个容器只在首次隐藏时判一次；之后交给 resize 重算
  gutterBoxes.add(box);
  armGutterResize();
  applyGutterFix(box);
}

// 手动隐藏只影响目标节点。撤销时重新检查复用的卡片和现行规则。
export function hideOnce(card: HTMLElement, info: CardInfo): () => boolean {
  card.setAttribute(PROCESSED, '1');
  blockVideo(card, '手动', info);
  const version = ruleVersion;
  const url = location.href;
  return () => {
    if (ruleVersion !== version || url !== location.href || !card.isConnected || videoIdOf(card) !== info.bvid) return false;
    clearVisual(card);
    card.removeAttribute(PROCESSED);
    processCard(card);
    return true;
  };
}

export function blockVideo(card: HTMLElement, reason: string, info: CardInfo): void {
  if (CONFIG.reviewMode) {
    markCard(card, reason, info);
  } else {
    // 隐藏统一走 hide.ts：文档级 class 到不了影子树（评论宿主、界面替换类扩展的卡片都在里面），
    // 而直接 removeProperty 恢复会删掉站点自己的 display。详见该文件。
    const cell = cellOf(card) as HTMLElement;
    if (!isUnsafeHideTarget(cell)) hideEl(cell);
    hideEl(card);
    fixParityGutter(cell.parentElement);
  }
  card.setAttribute(ATTR_BLOCKED, '1'); // 供「批量拉黑」扫描
  if (countedEls.has(card)) return;
  countedEls.add(card);
  recordBlock(reason, info, 'DOM');
}

// 单卡处理用错误边界包裹：异形卡导致 extractCardInfo/matchRule 抛错时，只跳过这一张、不中断整轮扫描。
const processCard = safe('processCard', function (card: HTMLElement) {
  if (!CONFIG.enabled) return;
  const info = extractCardInfo(card, M.needUid); // 无 UID 规则时跳过昂贵的 innerHTML 兜底
  if (!info.title && !info.up && !info.isLive) return; // 骨架卡，等填充后再处理（直播卡常无标题，放行交给规则判定）
  card.setAttribute(PROCESSED, '1');
  cacheCardInfo(card, info);
  const hit = matchRule(info);
  // 惰性：这行每张卡都会走一次，debug 关时不该付拼串的代价
  if (!hit) log(() => `放行 | 标题:${info.title || '(无)'} | UP:${info.up || '(无)'} | 标签:${info.partition || '(无)'}`);
  if (hit) {
    blockVideo(card, hit, info);
    return;
  }
  // 过了本地规则、未命中白名单、且开了精确过滤 → 按需取数再判（限速、缓存）
  if (info.bvid && apiRulesActive() && !isWhitelisted(info)) evaluateApi(card, info);
});

// 异步评估：只取需要的接口，命中则隐藏/标记（与本地规则同一套出口 blockVideo）。
function evaluateApi(card: HTMLElement, info: CardInfo) {
  if (card.getAttribute(ATTR_API)) return;
  card.setAttribute(ATTR_API, '1');
  const version = ruleVersion;
  const route = location.href;
  const valid = () => CONFIG.enabled && CONFIG.apiFilters && version === ruleVersion &&
    card.isConnected && route === location.href && cachedCardInfo(card) === info &&
    videoIdOf(card) === info.bvid;
  const need = apiNeeds();
  // card 维度只需要 mid：DOM 已有 UID 时不必为它取 video view；没有 UID 才用 view.owner 兜底。
  const needView = need.needView || (need.needCard && !info.uid);
  let view: any = null;
  let tags: string[] | null = null;
  let cardData: any = null;
  let pending = 1; // 守卫位：占位到所有同步派发完成再释放，避免缓存命中的同步回调导致 pending 中途归零、提前 finish
  const finish = () => {
    if (pending > 0) return;
    if (!valid() || isWhitelisted(info)) return;
    const hit = matchApi(info, view, tags, cardData);
    if (hit) blockVideo(card, hit, info);
    else log(`API放行 | ${info.title || ''}`);
  };
  const afterView = () => {
    // UP 卡片需要 mid：优先用 DOM 解析到的，没有就用 view.owner.mid
    if (need.needCard && valid()) {
      const mid = info.uid || (view && view.owner && view.owner.mid);
      if (mid) {
        pending++;
        fetchCard(mid, (c) => {
          cardData = c;
          pending--;
          finish();
        });
      }
    }
    finish();
  };
  if (needView) {
    pending++;
    fetchView(info.bvid, (v) => {
      view = v;
      pending--;
      afterView();
    });
  } else {
    afterView();
  }
  if (need.needTag) {
    pending++;
    fetchTags(info.bvid, (t) => {
      tags = t;
      pending--;
      finish();
    });
  }
  pending--; // 释放守卫：同步派发已结束；若此刻请求都已（同步）完成则在此真正评估一次
  finish();
}

// 跨主文档与所有存活 shadow root 的查询。
// 单一入口：卡片扫描与规则变更后的重扫必须用同一套根集合——只查主文档会漏掉 shadow 内的卡，
// 导致它们的 PROCESSED 标记永远清不掉、规则改了也不重判（曾经的 bug）。
export function queryAllRoots(selector: string, skipCommentRoots = false): HTMLElement[] {
  const out: HTMLElement[] = Array.from(document.querySelectorAll<HTMLElement>(selector));
  for (const r of shadowRoots) {
    if (!r.host || !r.host.isConnected) continue; // 回收由 shadow.pruneShadowRoots 统一负责
    // 评论 shadow root 里没有视频卡：视频页评论多时，每 250ms 在每个评论 root 上跑一遍
    // 复杂卡片选择器纯属浪费。评论扫描有自己的 commentRoots 路径。
    if (skipCommentRoots && commentRoots.has(r)) continue;
    try {
      const found = r.querySelectorAll<HTMLElement>(selector);
      if (found.length) out.push(...found);
    } catch (e) {
      logErr('queryAllRoots', e); // 选择器/已失效 root 异常：跳过该 root 但要可见
    }
  }
  return out;
}

export function scanAll(): void {
  if (!CONFIG.enabled) return;
  // 只取**未处理**的卡：稳态下页面上绝大多数卡都已处理，把它们全取回来再逐个 getAttribute
  // 是每 250ms 白做一遍的活。语义不变（已处理的本来就会被跳过），只是让选择器引擎代劳。
  const cards = timed('scan.query', () => queryAllRoots(UNPROCESSED_CARD_SELECTOR, true));
  // 自检取的是「一轮里认出过多少张卡」的峰值。首轮全部未处理，峰值照常取到；
  // 之后只增不减，所以「选择器还认不认得出卡片」这个判据不受影响。
  if (cards.length > health.cardsSeen) health.cardsSeen = cards.length;
  // 循环本身单独计时：scan.query 只量了 querySelectorAll，而稳态下 :not([data-bfb-done])
  // 之后循环里剩的都是「不打标记、每轮重抽」的卡（骨架卡，以及渲染好了但选择器没认出来的），
  // 持续开销恰恰藏在这里。改 extractCardInfo 之前先看这个数。
  timed('scan.cards', () =>
    cards.forEach((card) => {
      if (card.closest && card.closest(SWIPE_BANNER)) return; // 顶部轮播 banner，跳过
      processCard(card);
    })
  );
}

export function rescanAfterRuleChange(): void {
  timed('rules.rebuild', rebuildRules);
  // 规则/开关变化也可能影响“整段样式隐藏”（导入配置、多标签页同步、暂停/恢复都走这里），
  // 统一在这里重应用，避免只有面板勾选那一条路径生效。
  applyAllStyleHides();
  // 必须穿透 shadow：扫描会处理 shadow 内的卡，这里就得能把它们的标记一并清掉
  queryAllRoots('[' + PROCESSED + ']', true).forEach((el) => {
    el.removeAttribute(PROCESSED);
    el.removeAttribute(ATTR_API);
    clearVisual(el);
  });
  scanAll();
  scanComments(); // ruleVersion 已自增，评论会按新规则重判
}
