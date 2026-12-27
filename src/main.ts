import { displayReason } from './ui/reason';
// 入口 bootstrap：在 document-start 安装拦截层 + shadow 钩子，文档就绪后启动 DOM 兜底/评论扫描，
// 接线各模块的注入 seam（面板回调 / stats 监听 / 规则变更 / 卡片检测开关），注册菜单命令与 MutationObserver。
// 业务逻辑全部在各 src 模块；本文件只负责装配。
// bootstrap 只依赖各模块的「入口/接线」符号；其余模块经依赖图传递性加载（无需在此直接 import）。
import { VERSION, BLACKLIST_MANAGE_URL, STARTUP_SUMMARY_MS } from './constants';
import { CONFIG, configRescue, saveConfig, installConfigSync, setConfigNotifier } from './config';
import { safe, logErr, BADGE } from './logging';
import { healthReport, markHealthReady, setTimingEnabled } from './health';
import { configureCardDetect } from './cardinfo';
import { pageType } from './page';
import { installNetworkHooks } from './net';
import { addShadowRoot, harvestShadowRoots } from './shadow';
import { clearBlockedTargets, sessionBlocked, tallyLog, setStatsListener } from './stats';
import { updateBadge, toast } from './ui/toast';
import { setPanelHooks } from './ui/hooks';
import { installSubSync } from './subscriptions/store';
import { refreshSubscriptions } from './subscriptions/refresh';
import { setRulesChangedHandler } from './events';
import { scanComments, scheduleCommentScan } from './comments';
import { isCommentTag } from './selectors';
import { applyAllStyleHides } from './stylehide';
import { scanAll, rescanAfterRuleChange } from './dom';
import { startScanner } from './scanner';
import { onContextMenu, onCardHover, hideHoverBtn, closeCtxMenu } from './ui/menu';
import { openPanel, refreshPageContext, refreshPanelIfOpen, refreshStatsIfOpen, refreshSubscriptionList } from './ui/panel';
/*
 * 架构（拦截优先 + DOM 兜底）：
 *   1. 拦截层（主）：document-start hook fetch/XHR，把命中规则的项从响应 JSON 里删掉——
 *      页面只渲染保留项，无遮罩、无闪烁，且不重发请求、不需 WBI、不触发风控。
 *   2. DOM 兜底（薄）：首屏 SSR 漏网、需联网取数的进阶维度、搜索热搜词。
 *   3. 两层共用同一套 matchRule + 维度注册表，数据源不同、判定一致。
 *   4. 确认拉黑后同时写入账号黑名单和本地视频名单。
 */
(function () {
  'use strict';

  // 使用 @noframes 限制顶层注入。Tampermonkey 沙箱的 top 和 self 可能是不同的代理，
  // 在脚本内比较二者会让顶层页面也跳过初始化。

  /* ===================== 1. 注入 seam 接线 ===================== */
  // 匹配引擎 ./match/engine 在自身模块加载时已绑定 fuzzy 取值器并构建首个 M；
  // 此处仅把卡片广告/直播检测开关注入 ./cardinfo（保持 cardinfo 不直接依赖 CONFIG）。
  configureCardDetect(() => ({ detectAd: CONFIG.hideAd }));
  setTimingEnabled(CONFIG.debug); // 耗时采样跟着调试模式走（关时零开销）
  // 注入 UI 回调桥：低层模块（stats 等）经此回调到面板/角标，避免 import 面板成环。
  setPanelHooks({
    refreshPanelIfOpen: () => refreshPanelIfOpen(),
    openPanel,
  });
  // stats 命中记账后回调：更新角标 + 面板打开时刷新计数（document.body 未就绪时跳过角标）。
  setStatsListener(() => {
    if (document.body) updateBadge();
    refreshStatsIfOpen();
  });
  // 规则变更 seam：rules / subscriptions 发事件，这里落到 DOM 层的重建+重扫（打断 dom↔rules 环）。
  setRulesChangedHandler(() => rescanAfterRuleChange());
  // 配置层的告警口子（规则骤降等）：config 是底层模块，不能自己弹 toast。
  setConfigNotifier((msg) => {
    logErr('配置告警', msg);
    if (document.body) toast(msg, 'warn', undefined, 12000);
  });
  // 多标签页同步 seam：别的标签页改了配置 → 本页已就地采纳，这里负责让它可见（重扫 + 角标 + 面板）。
  installSubSync((changed) => {
    if (changed) rescanAfterRuleChange();
    refreshSubscriptionList();
  });
  installConfigSync(() => {
    rescanAfterRuleChange();
    if (document.body) updateBadge();
    // 正在面板里打字时不重渲：会把没提交完的输入清掉。配置已采纳，少刷一次只是显示滞后。
    const ae = document.activeElement;
    const typing = !!(ae && ae.closest('#bfb-panel') && ae.matches('input, textarea, select'));
    if (!typing) refreshPanelIfOpen();
    toast('已同步其他标签页的设置');
  });

  /* ===================== 2. shadow 钩子（依赖 comments/shadow，故留在 bootstrap） ===================== */
  // hook attachShadow，把每个开放 shadowRoot 收进注册表。必须在 document-start 装，
  // 先于 B 站构建评论组件（借鉴 bilibili-cleaner）。补丁带标记，装两遍时不会套娃 hook。
  type AttachShadow = (this: Element, init: ShadowRootInit) => ShadowRoot;
  type MarkedAttachShadow = AttachShadow & { __bfb?: boolean };
  function installShadowHook() {
    const orig = Element.prototype.attachShadow as MarkedAttachShadow;
    if (orig.__bfb) return;
    const wrapped: MarkedAttachShadow = function (this: Element, init: ShadowRootInit): ShadowRoot {
      const root = orig.call(this, init);
      try {
        addShadowRoot(root);
        if (isCommentTag(this.tagName)) scheduleCommentScan();
      } catch (e) {
        logErr('attachShadow.hook', e); // 记录但不吞掉原生行为：下面照常返回 root
      }
      return root;
    };
    wrapped.__bfb = true;
    try {
      Element.prototype.attachShadow = wrapped;
    } catch (e) {
      logErr('installShadowHook', e); // 装不上=评论过滤与 shadow 内卡片穿透失效，必须可见
    }
  }

  /* ===================== 3. 启动 ===================== */
  function start() {
    console.log(
      `%c[biliHoyoFairy]%c v${VERSION} 已启动 | 页面:${pageType()} | 拦截:${CONFIG.enabled ? '开' : '关'}${CONFIG.debug ? ' | 调试' : ''}`,
      BADGE + ';font-weight:bold',
      'color:#fb7299'
    );
    // 存档损坏：配置已回落默认值、原文另存了一份，必须当场说——否则用户只会以为脚本坏了。
    // 不受 CONFIG.enabled 限制（配置本身就没读出来，那个开关的值也不作数）。
    if (configRescue.corrupted) {
      logErr('配置存档损坏', `已回落到默认配置；原始内容存于 GM 存储键 ${configRescue.backupKey}`);

      toast('配置读取失败，已使用默认设置。请先检查备份。', 'error');
    }
    updateBadge();
    applyAllStyleHides();
    harvestShadowRoots(document);
    scanAll();
    scanComments();
    // 订阅：用缓存先生效（buildMatchers 已并入），再按 expires 后台刷新（到期才拉，完成自动重扫）
    refreshSubscriptions(false, refreshSubscriptionList);
    // SPA 换页时丢弃旧的账号候选，复用的搜索结果卡按新关键词重新判定。
    let route = location.href;
    const onRoute = () => {
      if (route === location.href) return;
      route = location.href;
      refreshPageContext();
      clearBlockedTargets();
      hideHoverBtn();
      closeCtxMenu();
      rescanAfterRuleChange();
    };
    const navigation = (window as Window & {navigation?: EventTarget}).navigation;
    navigation?.addEventListener('currententrychange', onRoute);
    window.addEventListener('popstate', onRoute);
    window.addEventListener('hashchange', onRoute);
    if (!navigation) setInterval(onRoute, 500);
    // 事件处理全部走错误边界，单次异常不致让监听器静默失效
    document.addEventListener('contextmenu', safe('onContextMenu', onContextMenu), true);
    document.addEventListener('mouseover', hoverHandler, true);
    document.addEventListener('scroll', scrollHandler, true);
    // 右键菜单的关闭时机。放这儿而不是 menu 模块里的顶层副作用——那种写法在拆文件时看不见，
    // 上一轮拆 menu.ts 就把 click/scroll 两条漏搬了，菜单弹出后除非点菜单项否则不消失。
    document.addEventListener('click', safe('closeCtxMenu', closeCtxMenu), true);
    document.addEventListener('scroll', safe('closeCtxMenu', closeCtxMenu), true);
    document.addEventListener(
      'keydown',
      safe('closeCtxMenu', (e: KeyboardEvent) => {
        if (e.key === 'Escape') closeCtxMenu();
      }),
      true
    );

    // 信息流的增量扫描由 ./scanner 负责，且早在 document-start 就已装好（首屏 SSR 的卡
    // 必须在解析出来的当帧判定，等到这里就已经画在屏幕上了）。此处不再另装观察器。

    // 首屏稳定后弹一次「本次拦截」汇总：让你确认脚本真的在干活（区别于 B 站随机换批）
    setTimeout(() => {
      // 先开闸再判断：此前计数天然是 0，提前判定全是误报。
      markHealthReady();
      updateBadge(); // 管线疑似失效时角标在这一刻变黄
      if (!CONFIG.enabled) return;
      // 运行状态：B 站换接口/换类名会让脚本静默失效（照常运行、什么都不拦）。
      // 只在控制台报警、不弹 toast——误报的代价是骚扰所有人，而排查的人一定会看控制台。
      for (const w of healthReport()) logErr('运行状态', w);
      if (sessionBlocked <= 0) return;
      const top = Object.entries(tallyLog())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([k, v]) => `${displayReason(k)} × ${v}`)
        .join('、');
      toast(`本次加载命中 ${sessionBlocked} 次 · ${top}`);
    }, STARTUP_SUMMARY_MS);

    // 首次安装引导：装完只看到一个角标，用户未必知道该点它，更不知道有预置规则库。
    // 一次性、可忽略、不打断——但「最快上手」这一步该出现在产品里，而不是只写在 README 里。
    if (!CONFIG.onboarded) {
      CONFIG.onboarded = true;
      saveConfig();
      toast('可添加规则，或右键点击视频进行屏蔽。', 'success', { label: '挑选规则', onClick: () => openPanel('presets') }, 15000);
    }

    GM_registerMenuCommand('打开设置面板', () => openPanel());
    GM_registerMenuCommand('暂停/启用拦截', () => {
      CONFIG.enabled = !CONFIG.enabled;
      saveConfig();
      updateBadge();
      // 暂停/恢复都走同一条重扫路径：暂停时恢复已隐藏卡片和样式隐藏，恢复时重新判定。
      rescanAfterRuleChange();
    });
    GM_registerMenuCommand('打开官方黑名单管理页', () => window.open(BLACKLIST_MANAGE_URL, '_blank'));
  }

  // 拦截层必须尽早安装（document-start，先于页面脚本发起请求 / 构建评论组件）
  installNetworkHooks();
  installShadowHook();
  // DOM 兜底层的**扫描**同样要尽早：首页首屏是 SSR，卡片由解析器一张张吐出来，
  // 拦截层（改 JSON）够不着，等 DOMContentLoaded 再扫它们早就绘制出来了。
  // 只隐藏肯定命中的卡，故不存在「脚本挂了 → 空白首页」的失败模式。
  const hoverHandler = safe('onCardHover', onCardHover);
  const scrollHandler = safe('hideHoverBtn', hideHoverBtn);
  // 同一影子树内切换卡片时，mouseover 和滚动事件可能不会传到 document。
  startScanner((root) => {
    root.addEventListener('mouseover', hoverHandler as EventListener, true);
    root.addEventListener('scroll', scrollHandler, true);
  });

  // 其余 DOM 相关启动（事件监听 / 评论 / 菜单 / 汇总）延迟到文档就绪
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
