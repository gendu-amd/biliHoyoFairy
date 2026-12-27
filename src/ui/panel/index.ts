// 设置面板：外壳（Tab 条 + 分组容器 + 打开/关闭/重渲）+ 分区注册表。
//
// 这里只负责「骨架」与「顺序」，每个分区的内容都在 ./sections/*。想加一个新分区，
// 写一个 { tab, render(host, ctx) } 模块并加进下面的 SECTIONS 数组即可，不必再动这个文件的其它部分。
import { searchPanel } from './search';
import type { Destination } from '../hooks';
import { glyph } from '../icons';
import { escapeHtml } from '../../util';
import { updateBadge } from '../toast';
import { REPO_URL, VERSION } from '../../constants';
import { wireGuides } from './guides';
import { setStatsRefresh, runStatsRefresh, hasStatsRefresh, q } from './ctx';
import type { PanelCtx, PanelGroups, PanelSection } from './ctx';
import '../panel.styles';

import { baseSection } from './sections/base';
import { blackListsSection, apiListsSection, allowListsSection } from './sections/lists';
import { advancedSection } from './sections/advanced';
import { commentSection } from './sections/comment';
import { presetsSection } from './sections/presets';
import { regexTesterSection } from './sections/regex-tester';
import { ioSection } from './sections/io';
import { backupsSection } from './sections/backups';
import { nameListSection } from './sections/name-list';
export { refreshSubscriptionList } from './sections/subscriptions';
import { subscriptionsSection } from './sections/subscriptions';
import { batchBlockSection } from './sections/batch-block';
import { resetSection } from './sections/reset';
import { helpSection } from './sections/help';
import { healthSection } from './sections/health';
import { ruleHealthSection } from './sections/rule-health';
import { logSection } from './sections/log';

// 顶部分组 Tab：把杂乱的长列表归类成「基础 / 黑名单 / 进阶 / 评论 / 白名单 / 工具」
const PANEL_TABS: [id: string, label: string, tip: string][] = [
  ['base', '基础', ''],
  ['black', '黑名单', '匹配任一规则时屏蔽视频。'],
  ['api', '进阶', '标签和作者条件需要联网过滤。'],
  ['comment', '评论', '评论名单与视频名单相互独立。'],
  ['allow', '白名单', '优先放行符合条件的视频。'],
  ['tools', '工具', ''],
];

// 分区注册表：**数组顺序即面板内的显示顺序**（按 tab 分流后依次 render）。
const SECTIONS: PanelSection[] = [
  baseSection,
  blackListsSection,
  advancedSection,
  apiListsSection,
  commentSection,
  allowListsSection,
  logSection,
  presetsSection,
  subscriptionsSection,
  nameListSection,
  batchBlockSection,
  ioSection,
  backupsSection,
  healthSection,
  ruleHealthSection,
  regexTesterSection,
  helpSection,
  resetSection,
];

let activeTab = 'base'; // 记住当前激活的 Tab（重渲时保留）
let finderQuery = '';
let lastSearch = '';
let navigate: PanelCtx['go'];
let lastFocus: HTMLElement | null = null; // 打开面板前的焦点，关闭时归还（键盘可达性）

function panelEl(): HTMLElement | null {
  return document.getElementById('bfb-panel');
}
function isPanelOpen(): boolean {
  const p = panelEl();
  return !!(p && p.classList.contains('open'));
}

// 建壳（只建一次，不渲内容）。返回面板根节点，让调用方不必再 getElementById 一遍去处理「理论上的 null」。
function buildPanel(): HTMLElement {
  const exist = panelEl();
  if (exist) return exist;
  const p = document.createElement('div');
  p.id = 'bfb-panel';
  p.tabIndex = -1; // 可编程聚焦：打开时把焦点移入面板，便于键盘操作
  p.setAttribute('role', 'dialog');
  p.setAttribute('aria-label', 'biliHoyoFairy 设置');
  // 拦住面板输入框的键盘事件，别冒泡到 B 站全局「按键即搜索」快捷键
  ['keydown', 'keypress', 'keyup', 'input'].forEach((ev) => {
    p.addEventListener(ev, (e: Event) => {
      e.stopPropagation();
    });
  });
  // Esc 关闭面板；若此刻有确认弹窗，则让弹窗先吃掉 Esc（弹窗自带 Esc=取消）。
  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'Escape' || !p.classList.contains('open')) return;
      if (document.querySelector('.bfb-modal-back')) return;
      e.stopPropagation();
      closePanel();
    },
    true
  );
  document.body.appendChild(p);
  return p;
}

function renderPanel(p: HTMLElement) {
  // 执行控制器的停止按钮属于本次渲染。关开面板、跨标签同步不能丢掉它。
  if (p.querySelector('[data-busy]')) return;
  const scroll = p.scrollTop;
  // 批量操作完成后重建各名单，同时保留结果和导出按钮上的事件。
  const batchResults = Array.from(p.querySelectorAll('#bfb-list-status, #bfb-batch-result'));
  const inputs = 'input[type=text]:not(.bfb-finder input),textarea';
  const drafts = Array.from(p.querySelectorAll<HTMLInputElement>(inputs), (el) => el.value);
  const expanded = Array.from(
    p.querySelectorAll<HTMLDetailsElement>('details:not(.bfb-sub-rules)'),
    (d) => d.open
  );
  const logOpen = p.querySelector<HTMLElement>('#bfb-log-list')?.style.display === 'block';
  p.innerHTML = '';
  setStatsRefresh(null); // 旧的刷新器指向已销毁的节点，log section 会在下面重新注册
  const head = document.createElement('div');
  head.className = 'bfb-head';
  head.innerHTML = `<h2><span class="bfb-logo">${glyph('shield')}</span>
    <span class="bfb-brand">biliHoyoFairy
      <span class="bfb-meta"><small>v${escapeHtml(VERSION)}</small>
        <a href="${REPO_URL}" target="_blank" rel="noopener noreferrer" aria-label="打开 GitHub 仓库">GitHub ${glyph('external')}</a>
      </span>
    </span>
    <button id="bfb-find-open" aria-label="搜索设置与规则" title="搜索设置与规则">${glyph('search')}</button>
    <button id="bfb-settings" aria-label="浏览偏好" title="浏览偏好">${glyph('sliders')}</button>
    <button class="x" aria-label="关闭设置面板">${glyph('close')}</button></h2>`;
  p.appendChild(head);
  q(head, '.x').onclick = closePanel;

  // —— Tab 条 + 各分组容器（一次性全部渲染，切 Tab 只切显隐，保证绑定与记录刷新始终有效）——
  const tabBar = document.createElement('div');
  tabBar.className = 'tabs';
  head.appendChild(tabBar);
  if (!PANEL_TABS.some(([id]) => id === activeTab)) activeTab = 'base';
  const groups: PanelGroups = {};
  PANEL_TABS.forEach(([id, label, tip]) => {
    const tb = document.createElement('button');
    tb.className = 'tab' + (id === activeTab ? ' active' : '');
    tb.textContent = label;
    tb.setAttribute('aria-pressed', String(id === activeTab));
    tabBar.appendChild(tb);
    const g = document.createElement('div');
    g.className = 'bfb-group' + (id === activeTab ? ' active' : '');
    const tipEl = document.createElement('div');
    tipEl.className = 'grp-tip';
    tipEl.textContent = tip;
    if (tip) g.appendChild(tipEl);
    g.dataset.tab = id;
    p.appendChild(g);
    groups[id] = g;
    tb.onclick = () => {
      if (finderQuery) {
        finderQuery = '';
        fInput.value = '';
      }
      hideFinder();
      if (id === 'base' || id === 'tools') runStatsRefresh();
      activeTab = id;
      tabBar.querySelectorAll('.tab').forEach((x) => {
        x.classList.remove('active');
        x.setAttribute('aria-pressed', String(x === tb));
      });
      tb.classList.add('active');
      Object.values(groups).forEach((x) => x.classList.remove('active'));
      g.classList.add('active');
      g.dispatchEvent(new Event('bfb-show'));
      p.scrollTop = 0;
    };
  });

  const names = new Map(PANEL_TABS.map(([id, name]) => [id, name]));
  const results = document.createElement('div');
  results.id = 'bfb-results';
  p.append(results);
  const finder = document.createElement('div');
  finder.className = 'bfb-finder';
  finder.innerHTML = `${glyph('search')}<input type="text" aria-label="搜索设置与规则" placeholder="搜索设置与规则">
    <span class="fst"></span><button aria-label="关闭搜索">${glyph('close')}</button>`;
  const fInput = q<HTMLInputElement>(finder, 'input');
  const fStat = q(finder, '.fst');
  const searchButton = q(head, '#bfb-find-open');
  const back = document.createElement('button');
  back.className = 'bfb-return';
  back.textContent = '‹ 返回搜索结果';
  back.hidden = !lastSearch;
  head.insertBefore(finder, tabBar);
  head.append(back);
  const hideFinder = () => {
    p.classList.remove('finding');
    finder.hidden = results.hidden = true;
    searchButton.setAttribute('aria-expanded', 'false');
    back.hidden = !lastSearch;
  };
  const jump = (tab: string, target?: HTMLElement | null, filter?: string) => {
    const index = PANEL_TABS.findIndex(([id]) => id === tab);
    tabBar.children[index]?.dispatchEvent(new Event('click'));
    if (!target) return;
    if (target.id === 'bfb-search-strict' && target.matches(':disabled'))
      target = q(groups.api, '#bfb-search-mode');
    if (target.closest('.bfb-scope[hidden]')) target = q(groups.base, '#bfb-rclick');
    if (target.closest('#bfb-api-body[hidden]')) target = q(groups.api, '#bfb-api');
    if (target.closest('#bfb-cmt-body[hidden]')) target = q(groups.comment, '#bfb-cmt');
    const details = target.closest('details');
    if (details) details.open = true;
    if (target.id === 'bfb-log-toggle' && target.getAttribute('aria-expanded') === 'false') target.click();
    const sec = target.closest<HTMLElement>('.sec') || target;
    if (sec instanceof HTMLDetailsElement) sec.open = true;
    sec.querySelector<HTMLElement>(':scope > .field-head[aria-expanded=false]')?.click();
    const input = sec.querySelector<HTMLInputElement>('.chip-search input');
    if (input && filter) {
      input.value = filter;
      input.dispatchEvent(new Event('input'));
    }
    const focus = target.matches('button,input,select') && !target.matches(':disabled') ? target : sec;
    if (focus === sec) sec.tabIndex = -1;
    const anchor = target.closest<HTMLElement>('.switch') || sec;
    anchor.scrollIntoView({ block: 'start' });
    focus.focus({ preventScroll: true });
  };
  navigate = (tab, selector, filter) => jump(tab, selector ? groups[tab].querySelector(selector) : null, filter);
  q(head, '#bfb-settings').onclick = () => navigate('base', '.preferences');
  const runFinder = () => {
    finder.hidden = false;
    searchButton.setAttribute('aria-expanded', 'true');
    back.hidden = true;
    finderQuery = fInput.value;
    const kw = finderQuery.trim();
    p.classList.toggle('finding', !!kw);
    results.hidden = !kw;
    const total = searchPanel(groups, names, kw, results, (result) => {
      lastSearch = finderQuery;
      jump(result.tab, result.target, result.filter);
    });
    fStat.textContent = kw ? total + ' 项' : '';
    p.scrollTop = 0;
  };
  const closeSearch = () => {
    fInput.value = finderQuery = lastSearch = '';
    hideFinder();
    searchButton.focus();
  };
  searchButton.onclick = () => {
    if (!finder.hidden) return closeSearch();
    runFinder();
    fInput.focus();
  };
  back.onclick = () => {
    fInput.value = lastSearch;
    runFinder();
    fInput.focus();
  };
  q(finder, 'button').onclick = closeSearch;
  fInput.oninput = runFinder;
  fInput.value = finderQuery;
  hideFinder();

  const ctx: PanelCtx = {
    panel: p,
    go: navigate,
    groups,
    // 重渲整个面板并保持打开状态（分区改了会影响别处展示时用）
    rerender: () => renderPanel(p),
    refreshStats: () => runStatsRefresh(),
    setStatsRefresh,
  };

  const groupsBySection = new Map<PanelSection, string>([
    [logSection, '拦截与账号'],
    [presetsSection, '规则来源'],
    [nameListSection, '名单管理'],
    [ioSection, '导入与备份'],
    [healthSection, '诊断'],
    [helpSection, '使用帮助'], [resetSection, '重置'],
  ]);
  const jumps = document.createElement('nav');
  jumps.className = 'tool-links';
  jumps.setAttribute('aria-label', '工具分组');
  groups.tools.appendChild(jumps);
  for (const sec of SECTIONS) {
    const host = groups[sec.tab];
    if (!host) continue; // 分区声明了不存在的 tab：跳过而不是让整个面板渲染失败
    const heading = groupsBySection.get(sec);
    if (heading) {
      const h = document.createElement('h3');
      h.textContent = heading;
      h.tabIndex = -1;
      host.appendChild(h);
      const jump = document.createElement('button');
      jump.textContent = heading;
      jump.onclick = () => {
        h.scrollIntoView({ block: 'start' });
        h.focus({ preventScroll: true });
      };
      jumps.appendChild(jump);
    }
    sec.render(host, ctx);
  }
  for (const result of batchResults) q(p, '#' + result.id).replaceChildren(...result.childNodes);
  wireGuides(ctx);
  p.querySelectorAll<HTMLInputElement>(inputs).forEach((el, i) => {
    if (!drafts[i] || el.value) return;
    el.value = drafts[i];
    if (el.matches('.rule-input, .chip-search input') || el.id === 'bfb-list-input') el.dispatchEvent(new Event('input'));
  });
  p.querySelectorAll<HTMLDetailsElement>('details:not(.bfb-sub-rules)').forEach((el, i) => {
    if (expanded[i]) el.open = true;
  });
  if (logOpen) q(p, '#bfb-log-toggle').click();
  updateBadge();
  if (finderQuery) runFinder();
  p.scrollTop = scroll;
}

export function openPanel(destination?: Destination): void {
  // 只记住真正能收回焦点的元素（activeElement 静态类型只到 Element，SVG/自定义元素上没有 focus）
  lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const p = buildPanel();
  renderPanel(p);
  p.classList.add('open');
  p.removeAttribute('inert');
  if (destination === 'presets') return navigate('tools', '#bfb-presets');
  if (destination === 'log') return navigate('tools', '#bfb-log-toggle');
  if (destination) return navigate(destination, destination === 'comment' ? '.allow' : undefined);
  try {
    p.focus();
  } catch (e) {
    /* 焦点是可达性增强，拿不到不影响面板可用 */
  }
}
function closePanel() {
  const p = panelEl();
  if (p) {
    p.classList.remove('open');
    p.setAttribute('inert', '');
  }
  if (lastFocus) {
    try {
      lastFocus.focus();
    } catch (e) {
      /* 原焦点元素可能已被页面移除，归还失败无所谓 */
    }
  }
  lastFocus = null;
}
// 换页只更新与路由有关的部分，保留输入、焦点和正在执行的操作。
export function refreshPageContext(): void {
  const panel = panelEl();
  if (!panel?.classList.contains('open')) return;
  panel.querySelectorAll('.bfb-group').forEach((group) => group.dispatchEvent(new Event('bfb-route')));
}
export function refreshPanelIfOpen(): void {
  const p = panelEl();
  if (!p || !p.classList.contains('open')) return;
  renderPanel(p);
}
// 命中记账后由 stats 监听器调用：面板打开时刷新「屏蔽记录」计数（角标更新在 main 里另做）。
export function refreshStatsIfOpen(): void {
  if (hasStatsRefresh() && isPanelOpen()) runStatsRefresh();
}
