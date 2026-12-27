// ==UserScript==
// @name         B站(bilibili)推荐流净化·屏蔽拉黑去广告 — biliHoyoFairy 抗击黑潮
// @name:zh-CN   biliHoyoFairy — B 站内容过滤
// @name:en      biliHoyoFairy — Bilibili Content Filter
// @namespace    https://github.com/gendu-amd/biliHoyoFairy
// @version      0.1.0
// @description  按关键词或 UP 主过滤 B 站视频，隐藏不想看的评论和推广卡片。支持白名单和规则订阅，本地屏蔽不影响 B 站账号。
// @description:en  Filter Bilibili videos by keyword or creator, hide comments and promotions, and subscribe to rules. Local filters leave your account unchanged.
// @author       gendu-amd
// @homepageURL  https://github.com/gendu-amd/biliHoyoFairy
// @supportURL   https://github.com/gendu-amd/biliHoyoFairy/issues
// @match        https://www.bilibili.com/*
// @match        https://search.bilibili.com/*
// @match        https://t.bilibili.com/*
// @updateURL    https://raw.githubusercontent.com/gendu-amd/biliHoyoFairy/main/biliHoyoFairy.user.js
// @downloadURL  https://raw.githubusercontent.com/gendu-amd/biliHoyoFairy/main/biliHoyoFairy.user.js
// @connect      api.bilibili.com
// @connect      raw.githubusercontent.com
// @connect      cdn.jsdelivr.net
// @connect      gitee.com
// @grant        GM_setValue
// @grant        GM_getValue
// @grant        GM_addValueChangeListener
// @grant        GM_deleteValue
// @grant        GM_addStyle
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// @run-at       document-start
// @noframes
// @license      MIT
// ==/UserScript==

"use strict";
(() => {
  // src/ui/reason.ts
  var labels = new Map(
    Object.entries({
      UP主: "UP 主",
      BV: "BV 号",
      UP简介: "UP 主简介",
      双标签: "组合标签",
      评论用户: "评论者用户名",
      评论UID: "评论者 UID",
      评论昵称词: "用户名关键词",
      AI机器人: "AI 机器人",
      召唤AI: "提及 AI 机器人",
      "纯@评论": "仅含 @ 提及",
      新拉黑: "已拉黑",
      原已拉黑: "已在账号黑名单",
      账号结果未知: "拉黑结果未知"
    })
  );
  function displayReason(reason) {
    const i = reason.indexOf(":");
    if (i >= 0) {
      const key = reason.slice(0, i);
      return (labels.get(key) || key) + " · " + reason.slice(i + 1);
    }
    return labels.get(reason) || reason.replace(/^营销号\(赞率<([\d.]+%)\)$/, "点赞率低于 $1").replace(/^UP画像\((.*)\)$/, "作者条件 · $1").replace(/^评论赞</, "评论点赞数低于 ").replace(/^评论回复>/, "回复数超过 ");
  }

  // src/meta.js
  var version = "0.1.0";

  // src/constants.ts
  var VERSION = typeof GM_info !== "undefined" && GM_info.script && GM_info.script.version || version;
  var STORE_KEY = "bfb_config_v2";
  var STORE_BACKUP_KEY = "bfb_config_corrupt_backup";
  var STATS_KEY = "bfb_stats_v1";
  var BACKUP_KEY = "bfb_backups_v1";
  var BACKUP_MAX = 5;
  var SHRINK_ALERT_MIN = 5;
  var SCHEMA_VERSION = 1;
  var SUB_STORE_KEY = "bfb_subs_v1";
  var REPO_URL = "https://github.com/gendu-amd/biliHoyoFairy";
  var BLACKLIST_MANAGE_URL = "https://account.bilibili.com/account/blacklist";
  var ATTR_API = "data-bfb-api";
  var ATTR_BLOCKED = "data-bfb-blocked";
  var PROCESSED = "data-bfb-done";
  var COMMENT_BOTS = /* @__PURE__ */ new Set([
    "机器工具人",
    "有趣的程序员",
    "AI视频小助理",
    "AI视频小助理总结一下",
    "AI笔记侠",
    "AI视频助手",
    "哔哩哔理点赞姬",
    "课代表猫",
    "AI课代表呀",
    "木几萌Moe",
    "星崽丨StarZai",
    "AI沈阳美食家",
    "AI头脑风暴",
    "GPT_5",
    "Juice_AI",
    "AI全文总结",
    "AI视频总结",
    "AI总结视频",
    "AI工具集",
    "Ai的评论",
    "AI识片酱",
    "AI知识总结",
    "AI小精灵呀",
    "AI课程教学",
    "Ai好记",
    "MilkyAi",
    "视频AI问答助手"
  ]);
  var COMMENT_AD_RE = /(bili2233\.cn|b23\.tv)\/(mall-|cm-)|领券|gaoneng\.bilibili\.com/i;
  var UNSAFE_KEYS = /* @__PURE__ */ new Set(["__proto__", "constructor", "prototype"]);
  var BLOCKED_LOG_MAX = 300;
  var BLOCKED_TARGET_MAX = 1e3;
  var SAVE_DEBOUNCE_MS = 1200;
  var SYNC_COALESCE_MS = 300;
  var STARTUP_SUMMARY_MS = 3500;
  var GUTTER_RECALC_MS = 200;
  var LIST_SEARCH_MIN = 8;
  var CHIP_RENDER_MAX = 300;
  var NAME_RESOLVE_MAX = 20;
  var RISK_CODES = /* @__PURE__ */ new Set([-352, -412, -509, -799]);

  // src/selectors.ts
  var VIDEO_CARD_SELECTORS = [
    "div.bili-video-card",
    // 首页 / 分区 / 搜索
    "div.video-page-card-small",
    // 播放页右侧推荐
    "li.bili-rank-list-video__item",
    // 分区右侧热门
    "div.video-card",
    // 综合热门 / 每周必看 / 入站必刷
    "li.rank-item",
    // 排行榜
    "div.video-card-reco",
    "div.video-card-common",
    "div.bili-dyn-list__item",
    // 动态信息流（t.bilibili.com）
    "div.floor-card.single-card"
    // 首页信息流里的「直播推荐」单卡（链向 live.bilibili.com）
  ];
  var VIDEO_PAGE_UP_BOX = ".up-info-container, .membersinfo-upcard, .up-detail, .video-info-container";
  var VIDEO_PAGE_UP_NAME = ".up-name, .up-name__text";
  var PAGE_HEADER_SELECTOR = ".bili-header, #biliMainHeader, #bili-header-container";
  var CELL_CONTAINERS = [
    "div.feed-card",
    // 首页信息流网格项（.container 的直接子元素，必须优先）
    "div.floor-single-card",
    // 首页「直播推荐」单卡的带宽高占位外层，只隐内层会留黑框
    "div.bili-feed-card",
    // 兜底：无外层 .feed-card 的场景（旧版式/其它信息流）
    "div.video-card-slot",
    // BewlyCat 新版外层网格项，优先于内层容器
    "div.video-card-container"
    // 旧版回退
  ];
  var UNSAFE_HIDE_CONTAINERS = ".container, .feed2, .bili-feed4, #i_cecream, #app, .bili-header";
  var SWIPE_BANNER = ".recommended-swipe";
  var CARD_TITLE_SELECTORS = [
    ".bili-video-card__info--tit",
    ".video-name",
    "h3[title]",
    ".title",
    ".bili-dyn-card-video__title",
    // 动态内视频标题
    ".dyn-card-opus__title",
    // 动态专栏/图文标题
    ".bili-dyn-content__orig__desc",
    // 动态正文（文字动态，便于关键词命中）
    ".video-card-title"
    // BewlyCat 卡片标题
  ];
  var CARD_UP_SELECTORS = [
    ".bili-video-card__info--author",
    ".up-name__text",
    ".up-name",
    ".bili-video-card__info--owner span",
    ".upname .name",
    ".bili-dyn-title__text",
    // 动态发布者
    ".channel-name"
    // BewlyCat 的 UP 名（其作者链接仍是 //space.bilibili.com/{mid}，UID 照常抠得到）
  ];
  var CARD_PARTITION_SELECTORS = [".bili-video-card__info--tag", ".rcmd-tag"];
  var CARD_DURATION_SELECTORS = [
    ".bili-video-card__stats__duration",
    ".duration",
    ".bili-dyn-card-video__duration",
    ".video-card-cover-stats__item--duration"
    // BewlyCat
  ];
  var CARD_VIEWS_SELECTORS = [
    ".bili-video-card__stats--item",
    ".play-text",
    ".cover-stat-view .video-card-cover-stats__value"
    // BewlyCat
  ];
  var CARD_LIKES_SELECTORS = [".cover-stat-like .video-card-cover-stats__value"];
  var CARD_MID_ATTR_SELECTOR = "[data-mid],[data-up-mid],[data-user-id]";
  var CARD_MID_ATTRS = ["data-mid", "data-up-mid", "data-user-id"];
  var LIVE_CARD_SELECTOR = '.bili-live-card, [class*="live-card"]';
  var AD_CARD_SELECTOR = '.bili-video-card__info--ad,a[href*="cm.bilibili.com"],a[href*="//mall.bilibili.com"],a[href*="specialRecommendByOp"]';
  var FLOOR_BADGE_CARD_SELECTOR = ".floor-single-card:has(.badge)";
  var HOTSEARCH_SELECTORS = [
    ".trending",
    ".search-panel .trending-list",
    ".search-panel-popover .trending",
    '.bili-header [class*="trending"]',
    '.center-search-container [class*="trending"]',
    '.search-panel [class*="trending"]',
    '.history-panel [class*="trending"]'
  ];
  var COMMENT_HEADER_SELECTORS = [
    "#user-name",
    '[class*="user-name"]',
    '[class*="userinfo"]',
    '[class*="user-info"]',
    "#pubdate",
    "bili-avatar",
    '[class*="avatar"]'
  ];
  var COMMENT_BODY_SELECTORS = [
    "#comment-content",
    '[class*="reply-content"]',
    '[class*="comment-content"]',
    '[class*="sub-reply"]',
    "bili-rich-text",
    '[class*="rich-text"]'
  ];
  var COMMENT_TAGS = {
    "BILI-COMMENT-THREAD-RENDERER": false,
    "BILI-COMMENT-REPLY-RENDERER": true
  };
  function isCommentTag(tagName) {
    return COMMENT_TAGS[tagName] !== void 0;
  }

  // src/page.ts
  var PAGE_TYPES = ["首页", "热门", "排行榜", "搜索页", "播放页", "动态", "其他"];
  function classifyPage(url) {
    const { hostname, pathname } = url;
    if (hostname === "search.bilibili.com") return "搜索页";
    if (hostname === "t.bilibili.com") return "动态";
    if (hostname !== "www.bilibili.com") return "其他";
    if (/^\/(?:index\.html?\/?)?$/i.test(pathname)) {
      return url.searchParams.get("page") === "SearchResults" ? "搜索页" : "首页";
    }
    if (/^\/(?:v\/popular\/rank(?:ing)?|ranking(?:\.html)?)(?:\/|$)/i.test(pathname)) return "排行榜";
    if (/^\/v\/popular(?:\/|$)/i.test(pathname)) return "热门";
    if (/^\/video\/[^/]+/i.test(pathname)) return "播放页";
    return "其他";
  }
  var lastHref;
  var currentPage = "其他";
  function pageType() {
    const href = location.href;
    if (href !== lastHref) {
      currentPage = classifyPage(new URL(href));
      lastHref = href;
    }
    return currentPage;
  }
  var VIDEO_CARD_SELECTOR = VIDEO_CARD_SELECTORS.join(",");
  var UNPROCESSED_CARD_SELECTOR = VIDEO_CARD_SELECTORS.map((s) => s + `:not([${PROCESSED}])`).join(",");
  function cellOf(el2) {
    for (const sel of CELL_CONTAINERS) {
      const fc = el2.closest(sel);
      if (fc) return fc;
    }
    if (location.hostname === "search.bilibili.com" && el2.parentElement && el2.parentElement !== document.body) return el2.parentElement;
    return el2;
  }
  function isUnsafeHideTarget(el2) {
    if (!el2 || el2 === document.body || el2 === document.documentElement) return true;
    if (el2.matches && el2.matches(UNSAFE_HIDE_CONTAINERS)) return true;
    try {
      if (el2.querySelectorAll(VIDEO_CARD_SELECTOR).length > 1) return true;
    } catch (e) {
    }
    return false;
  }

  // src/health.ts
  var API_RE = /api\.bilibili\.com\/x\/|\/x\/web-interface\//;
  var FEED_LIKE_RE = /\/(feed\/rcmd|ranking\/v\d|popular|archive\/related|search\/type|search\/all)/;
  var health = {
    apiSeen: 0,
    // 见到的 B 站数据接口请求数（含未被 hook 的）
    feedLike: 0,
    // 其中「疑似推荐」的请求数（判断该不该报警的前提）
    feedMatched: 0,
    // 命中 FEED_HOOKS 的响应数
    feedParsed: 0,
    // 命中后又成功取出可过滤列表的响应数
    feedItems: 0,
    // 累计经过拦截层判定的列表项数
    feedLikes: 0,
    // 其中**带到了点赞数**的条数。点赞类规则的命根子：接口不给这个字段，
    // 那些规则在信息流上就是死的，而这种失效完全无声——正是要靠计数器才看得出来。
    cardsSeen: 0,
    // DOM 兜底层识别到的视频卡数
    commentRoots: 0,
    // 当前收集到的评论 shadow root 数（评论选择器是否还认得出组件的旁证）
    commentHostSeen: false,
    // 页面上是否看到了 <bili-comments>（组件在但 shadow root 抓不到 = 钩子/标签可能变了）
    styleHideApplied: 0,
    // 当前生效的「整段样式隐藏」条数（热搜/角标卡等）
    styleHideMatched: 0,
    // 这些选择器在当前页实际命中的元素数（0 可能只是本页没有该元素）
    blacklistRequests: 0,
    // 账号黑名单写入/撤销请求数
    blacklistFailed: 0,
    // 其中未成功（网络错误/非 0/非 22120）的请求数
    signedSkipped: 0,
    // 因携带 WBI 签名(w_rid)而放弃改写的请求数（见 net.ts SIGNED_RE）
    noteRequest(url) {
      if (!url || !API_RE.test(url)) return;
      this.apiSeen++;
      if (FEED_LIKE_RE.test(url)) this.feedLike++;
    }
  };
  var ready = false;
  function markHealthReady() {
    ready = true;
  }
  function healthDegraded() {
    if (!ready) return false;
    if (health.feedLike > 0 && health.feedMatched === 0) return true;
    if (health.feedMatched > 0 && health.feedParsed === 0) return true;
    return false;
  }
  var timings = /* @__PURE__ */ new Map();
  var timingOn = false;
  function setTimingEnabled(on) {
    timingOn = on;
    if (!on) timings.clear();
  }
  function timed(label, fn) {
    if (!timingOn || typeof performance === "undefined") return fn();
    const t0 = performance.now();
    try {
      return fn();
    } finally {
      const dt = performance.now() - t0;
      let e = timings.get(label);
      if (!e) timings.set(label, e = { n: 0, ms: 0, max: 0 });
      e.n++;
      e.ms += dt;
      if (dt > e.max) e.max = dt;
    }
  }
  function timingReport() {
    return [...timings.entries()].sort((a, b) => b[1].ms - a[1].ms).map(([k, v]) => `${k}: ${v.n} 次 · 共 ${v.ms.toFixed(1)}ms · 均 ${(v.ms / v.n).toFixed(2)}ms · 峰 ${v.max.toFixed(1)}ms`);
  }
  function healthReport() {
    const w = [];
    if (health.feedLike > 0 && health.feedMatched === 0) {
      w.push("未识别推荐请求，接口路径可能已变更。请加载更多视频后刷新状态。");
    } else if (health.feedMatched > 0 && health.feedParsed === 0) {
      w.push("无法读取推荐列表，接口返回结构可能已变更。请刷新页面后重试。");
    }
    if (health.signedSkipped > 0) {
      w.push("部分请求带有签名，无法调整首页加载数量。其他过滤规则仍可使用。");
    }
    return w;
  }
  function filterStatus(enabled, needsLikes) {
    if (!enabled) return { title: "已暂停", tips: ["在「基础」中开启过滤后，再刷新运行状态。"] };
    const tips = healthReport();
    const likes = likesDataWarning(needsLikes);
    if (likes) tips.push(likes);
    if (tips.length) return { title: "部分功能受限", tips };
    if (!health.cardsSeen && !health.feedItems && !health.commentRoots && !health.styleHideMatched)
      return { title: "暂无数据", tips: ["请加载视频或评论后刷新运行状态。"] };
    return { title: "未发现异常", tips: [] };
  }
  function likesDataWarning(hasLikeRule) {
    if (!hasLikeRule || health.feedItems === 0 || health.feedLikes > 0) return null;
    return "当前列表未提供点赞数。可在「进阶」开启联网过滤，按需查询点赞数。";
  }
  function healthNotes() {
    const notes = [];
    if (!health.feedMatched && !health.feedLike) notes.push("尚未收到推荐请求，可滚动加载更多视频后再查看。");
    if (pageType() !== "其他" && !health.cardsSeen && health.feedParsed)
      notes.push("尚未识别到页面视频卡片。若页面已有视频，请刷新后重试。");
    if (health.commentHostSeen && !health.commentRoots) notes.push("评论区尚未就绪，请在评论加载后再查看。");
    return notes;
  }
  function healthSummary() {
    return `页面 ${pageType()} · 接口请求 ${health.apiSeen}（疑似推荐 ${health.feedLike}）· 命中推荐接口 ${health.feedMatched} · 解析出列表 ${health.feedParsed}（${health.feedItems} 项）· 识别卡片 ${health.cardsSeen} · 其中带点赞数 ${health.feedLikes}` + (health.commentRoots ? ` · 评论树 ${health.commentRoots}` : "") + (health.blacklistRequests ? ` · 黑名单请求 ${health.blacklistRequests}（失败 ${health.blacklistFailed}）` : "") + (health.styleHideApplied ? ` · 样式隐藏 ${health.styleHideApplied} 条（当前页命中 ${health.styleHideMatched}）` : "") + (health.signedSkipped ? ` · 已跳过签名请求 ${health.signedSkipped}` : "");
  }

  // src/subscriptions/parse.ts
  var SUB_DIMS = ["uids", "upNames", "keywords", "partitions", "tags", "upBio", "bvids"];
  var SUB_LINE_PREFIX = { uid: "uids", up: "upNames", kw: "keywords", part: "partitions", tag: "tags", bio: "upBio", bv: "bvids" };
  var SUB_PREFIX_RE = new RegExp("^(" + Object.keys(SUB_LINE_PREFIX).join("|") + ")\\s*:\\s*(.+)$", "i");
  var SUB_CAP = { uids: 5e4, upNames: 5e4, bvids: 5e4 };
  var SUB_CAP_DEFAULT = 5e3;
  function sanitizeSubRules(rawRules) {
    const out = {};
    for (const dim of SUB_DIMS) {
      const arr = rawRules && rawRules[dim];
      if (!Array.isArray(arr)) continue;
      const max = SUB_CAP[dim] || SUB_CAP_DEFAULT;
      const seen = /* @__PURE__ */ new Set();
      const clean = [];
      for (const x of arr) {
        if (typeof x !== "string") continue;
        const v = x.trim();
        if (!v || seen.has(v)) continue;
        seen.add(v);
        clean.push(v);
        if (clean.length > max) throw new Error(dim + " 超过 " + max + " 条上限");
      }
      if (clean.length) out[dim] = clean;
    }
    return out;
  }
  function parseSubscription(text) {
    const t = (text || "").trim();
    if (!t) throw new Error("空内容");
    if (/^\s*<|^\[\s*(?:[\]{"\d]|$)/im.test(t) || /^(?:[45]\d\d[: ]+)?(?:bad gateway|service unavailable|not found|forbidden|gateway timeout|internal server error)$/i.test(t))
      throw new Error("需要 JSON 对象或纯文本名单");
    if (t[0] === "{") {
      const obj = JSON.parse(t);
      const meta2 = obj.meta && typeof obj.meta === "object" ? obj.meta : {};
      const raw = "rules" in obj ? obj.rules : obj.config?.block;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error("缺少规则对象");
      if (Object.keys(raw).length && !SUB_DIMS.some((dim) => dim in raw)) throw new Error("未识别订阅规则");
      for (const dim of SUB_DIMS) {
        if (!(dim in raw)) continue;
        if (!Array.isArray(raw[dim]) || raw[dim].some((x) => typeof x !== "string" || !x.trim()))
          throw new Error(dim + " 需要非空字符串数组");
      }
      return { meta: meta2, rules: sanitizeSubRules(raw) };
    }
    const meta = {};
    const buckets = {};
    for (let line of t.split(/\r?\n/)) {
      line = line.trim();
      if (!line || line[0] === "#") continue;
      if (line[0] === "!") {
        const m = line.slice(1).match(/^\s*([a-zA-Z][\w-]*)\s*:\s*(.+)$/);
        if (m) meta[m[1]] = m[2].trim();
        continue;
      }
      line = line.replace(/\s+#.*$/, "").trim();
      if (!line) continue;
      const pm = !line.startsWith("/") && line.match(SUB_PREFIX_RE);
      const dim = pm ? SUB_LINE_PREFIX[pm[1].toLowerCase()] : "keywords";
      const val = pm ? pm[2].trim() : line;
      (buckets[dim] = buckets[dim] || []).push(val);
    }
    if (!Object.keys(buckets).length) throw new Error("未找到订阅规则");
    return { meta, rules: sanitizeSubRules(buckets) };
  }

  // src/config.ts
  var DEFAULT_CONFIG = {
    schemaVersion: SCHEMA_VERSION,
    enabled: true,
    reviewMode: false,
    // 审查模式：被拦视频不删/不隐，而是标记+就地放行，便于核对防误伤
    rightClickBlock: true,
    rightClickPages: { 首页: "inherit", 热门: "inherit", 排行榜: "inherit", 搜索页: "inherit", 播放页: "inherit", 动态: "inherit", 其他: "inherit" },
    badgeCompact: false,
    searchMode: "global",
    rightClickCommentMode: "header",
    // 评论正文右键保留原生菜单；用户名/头像/时间才弹脚本菜单
    cardHoverBtn: false,
    // 悬停卡片时显示快捷「拉黑」浮层按钮（独立浮层，不改 B 站卡片 DOM）
    fuzzyMatch: true,
    // 反绕过：普通关键词匹配前剔除分隔符（“原 神/原.神”也命中）；隐形字符始终剔除
    tradNorm: false,
    // 简繁归一（默认关：多数用户用不到，且要多建一张 2.8k 条的表）
    blacklistCollab: false,
    // 拉黑联合投稿时，是否把所有合作者一并拉黑
    block: {
      keywords: [],
      // 命中 标题/UP名/分区（纯本地，不联网；标签匹配请用 tags 维度）；普通词=包含，/.../ =正则
      partitions: [],
      // 视频分区(tname)黑名单；普通词=包含，/.../ =正则（网络拦截层最准）
      upNames: [],
      uids: [],
      bvids: [],
      minDuration: 0,
      maxDuration: 0,
      minViews: 0,
      maxViews: 0,
      minLikes: 0,
      maxLikes: 0,
      maxAgeDays: 0,
      // 发布超过 N 天屏蔽；0=不启用
      minAgeDays: 0,
      // 发布不足 N 天屏蔽；0=不启用
      // UP 画像（需要 card 接口；仅在「精确过滤」开启时生效，默认全关）
      minUpLevel: 0,
      // 低于此等级屏蔽；0=不启用
      minUpFans: 0,
      // 低于此粉丝数屏蔽；0=不启用
      minUpAgeDays: 0,
      // 注册不足 N 天屏蔽；0=不启用
      upProfileMode: "all",
      // all=所有已配置条件同时命中；any=任一命中
      spamLikeRatio: 0,
      // %；>0 时，点赞率(点赞/播放)低于此值且播放≥下方阈值的视频判为营销号/搬运号（仅 feed 有点赞数据时生效）
      spamMinViews: 10,
      // 万；营销号识别的最低播放门槛（避免冤枉小/新视频）
      // —— 以下为需要读取接口数据的维度（仅在开启「精确过滤」后生效）——
      tags: [],
      // 视频标签黑名单（标题区看不到，需调接口；支持 /正则/）
      dualTags: [],
      // 双重标签，“原神+鸣潮” 形式，同时命中两组才拦（治引战）
      upBio: []
      // UP 简介关键词黑名单（支持 /正则/）
    },
    allow: { keywords: [], upNames: [], uids: [], bvids: [], tags: [], partitions: [] },
    hideAd: false,
    hideLiveCard: false,
    // 屏蔽信息流里的直播推荐卡（首页/动态里链向 live.bilibili.com 的卡）
    hidePgc: false,
    // 屏蔽番剧/影视/OGV 卡（接口 goto=bangumi 或 /bangumi/play/ 链接）
    hideCourse: false,
    // 屏蔽课程卡（goto=cheese 或 /cheese/play/ 链接）
    hideArticle: false,
    // 屏蔽专栏/文章卡（goto=article 或 /read/cv 链接）
    hideVertical: false,
    // 屏蔽竖屏视频（接口 dimension 高>宽；部分接口不返回 dimension）
    hideDynamicTypes: [],
    // 动态流 type 黑名单（DYNAMIC_TYPE_*）；空=不启用
    hideFloorBadgeCard: false,
    // 屏蔽首页带角标的整宽推广单卡（.floor-single-card:has(.badge)；:has 需新内核）
    hideHotSearch: false,
    apiFilters: false,
    // 只控制精确过滤与 UID 名称补全，订阅和账号操作另行触发
    hideCharging: false,
    // 充电专属视频（API）
    boostFeedLoad: false,
    // 增大首页推荐每次请求的视频数（拦截层删项后仍保持信息流饱满）
    searchStrict: false,
    // 严格搜索：会漏掉相关结果，默认关
    // —— 评论区过滤（独立一套，读评论组件 __data；仅在有评论的页面生效）——
    comment: {
      enabled: false,
      // 评论区过滤总开关（关=完全不处理评论）
      keywords: [],
      // 评论正文关键词黑名单（独立于视频关键词；支持 /正则/、作用域前缀无意义）
      userNames: [],
      // 评论用户名精确黑名单
      userNameKeywords: [],
      // 评论用户名昵称关键词黑名单（支持 /正则/）
      uids: [],
      // 评论者 UID 黑名单（稳定身份；用户名会改名/重名）
      allowUids: [],
      // 评论者 UID 白名单
      allowNames: [],
      // 评论者用户名白名单（无 UID 的旧数据兜底）
      minLevel: 0,
      // 评论者等级低于此值则隐藏（0=不启用）
      minWords: 0,
      // 评论正文少于 N 字则隐藏（0=不启用；按去 @/表情后的码点计）
      minCmtLikes: 0,
      // 评论点赞低于 N 则隐藏（0=不启用；拿不到点赞数据时跳过）
      noPunctMinWords: 0,
      // 无标点且至少 N 字则隐藏（0=不启用；治无断句长评）
      maxCmtReplies: 0,
      // 评论回复数超过 N 则隐藏（0=不启用；拿不到回复数时跳过）
      onlySenior: false,
      // 只保留硬核会员评论（默认关；数据缺失时跳过，不误伤）
      hideNoFace: false,
      // 默认头像且非会员（小号/水军特征）
      hideEmojiOnly: false,
      // 纯表情/纯 @ 的空洞评论
      hideCallOnly: false,
      // 只含 @其他用户、无实质内容
      hideAd: false,
      // 带货/导流广告评论
      hideCallBot: false,
      // 召唤 AI 的评论
      hideBot: false,
      // AI 机器人发布的评论
      allowUp: true,
      // 白名单：UP 主本人的评论免过滤
      allowPin: true,
      // 白名单：置顶评论免过滤
      allowMe: true,
      // 白名单：自己发布/被 @ 的评论免过滤
      collapse: true
      // 命中后折叠为一行灰条（点击展开），而非直接隐藏
    },
    debug: false,
    blockedCount: 0,
    uidNames: {},
    // uid -> UP 名 缓存（仅用于面板按名称展示；拉黑仍用 uid）
    ruleStats: {},
    // 规则 -> 累计命中次数（规则体检：过宽 / 从未命中）
    ruleStatsSince: 0,
    // 首次记账的时间戳（0=尚未开始统计）
    onboarded: false,
    disabled: {},
    // 规则停用表（见 AppConfig.disabled / isRuleDisabled）
    // 规则订阅：每条 { url, name, enabled }。拉取到的规则数据另存于 SUB_STORE_KEY 缓存（不进 config，不外传）
    subscriptions: []
  };
  function deepMerge(base, override) {
    for (const k of Object.keys(override || {})) {
      if (UNSAFE_KEYS.has(k)) continue;
      const v = override[k];
      if (Array.isArray(v) && Array.isArray(base[k])) {
        base[k].length = 0;
        for (const x of v) base[k].push(x);
      } else if (v && typeof v === "object" && !Array.isArray(v) && typeof base[k] === "object") {
        deepMerge(base[k], v);
      } else {
        base[k] = v;
      }
    }
    return base;
  }
  var MIGRATIONS = {};
  function migrateConfig(parsed) {
    if (!parsed || typeof parsed !== "object") return parsed;
    let v = typeof parsed.schemaVersion === "number" ? parsed.schemaVersion : 0;
    while (v < SCHEMA_VERSION) {
      const step = MIGRATIONS[v];
      if (!step) break;
      try {
        step(parsed);
      } catch (e) {
        break;
      }
      v++;
    }
    parsed.schemaVersion = SCHEMA_VERSION;
    return parsed;
  }
  var configRescue = {
    corrupted: false,
    backupKey: STORE_BACKUP_KEY,
    raw: null
    // 原始内容，供报错时打进控制台（备份键在 GM 存储里，用户自己翻不到）
  };
  var STATS_FIELDS = ["blockedCount", "uidNames", "ruleStats", "ruleStatsSince"];
  function readJson(key) {
    const raw = GM_getValue(key, null);
    if (!raw) return null;
    try {
      return typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch (e) {
      return null;
    }
  }
  function isRecord(value) {
    return !!value && typeof value === "object" && !Array.isArray(value);
  }
  function validStoredConfig(data, defaults = DEFAULT_CONFIG) {
    if (!isRecord(data)) return false;
    for (const [key, value] of Object.entries(data)) {
      if (!Object.prototype.hasOwnProperty.call(defaults, key)) continue;
      const ref = defaults[key];
      if (key === "subscriptions") {
        if (!Array.isArray(value) || value.some((s) => !isRecord(s) || typeof s.url !== "string")) return false;
      } else if (Array.isArray(ref)) {
        if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) return false;
      } else if (isRecord(ref)) {
        if (!validStoredConfig(value, ref)) return false;
      } else if (typeof value !== typeof ref) return false;
    }
    return true;
  }
  function pickStats(src) {
    const out = {};
    if (!src || typeof src !== "object") return out;
    for (const k of STATS_FIELDS) {
      if (k === "ruleStats" || k === "uidNames") {
        if (isRecord(src[k])) out[k] = src[k];
      } else if (Number.isFinite(src[k])) out[k] = src[k];
    }
    return out;
  }
  function loadConfig() {
    const raw = GM_getValue(STORE_KEY, null);
    if (!raw) return deepMerge(structuredClone(DEFAULT_CONFIG), pickStats(readJson(STATS_KEY)));
    try {
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      const migrated = migrateConfig(parsed);
      if (!validStoredConfig(migrated)) throw new Error("存档字段类型异常");
      const cfg = deepMerge(structuredClone(DEFAULT_CONFIG), migrated);
      return deepMerge(cfg, pickStats(readJson(STATS_KEY)));
    } catch (e) {
      try {
        if (!GM_getValue(STORE_BACKUP_KEY, null)) GM_setValue(STORE_BACKUP_KEY, raw);
      } catch (_) {
      }
      configRescue.corrupted = true;
      configRescue.raw = raw;
      return deepMerge(structuredClone(DEFAULT_CONFIG), pickStats(readJson(STATS_KEY)));
    }
  }
  var CONFIG = loadConfig();
  var backupBlobKey = (ts) => BACKUP_KEY + ":" + ts;
  function countRules(cfg) {
    if (!cfg || typeof cfg !== "object") return 0;
    let n = 0;
    for (const scope of [cfg.block, cfg.allow, cfg.comment]) {
      if (!scope || typeof scope !== "object") continue;
      for (const v of Object.values(scope)) if (Array.isArray(v)) n += v.length;
    }
    return n;
  }
  function loadBackups() {
    const v = readJson(BACKUP_KEY);
    return Array.isArray(v) ? v : [];
  }
  function loadBackupRaw(b) {
    const v = GM_getValue(backupBlobKey(b.ts), null);
    return typeof v === "string" && v ? v : null;
  }
  function pushBackup(raw, reason, rules) {
    try {
      const list = loadBackups();
      let ts = Date.now();
      while (list.some((b) => b.ts === ts)) ts++;
      list.unshift({ ts, version: VERSION, reason, rules });
      const keep = list.slice(0, BACKUP_MAX);
      GM_setValue(backupBlobKey(ts), raw);
      GM_setValue(BACKUP_KEY, JSON.stringify(keep));
      for (const old of list.slice(BACKUP_MAX)) {
        if (typeof GM_deleteValue === "function") GM_deleteValue(backupBlobKey(old.ts));
        else GM_setValue(backupBlobKey(old.ts), "");
      }
    } catch (e) {
    }
  }
  function restoreBackup(b) {
    try {
      const raw = loadBackupRaw(b);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (!validStoredConfig(migrateConfig(parsed))) return false;
      const cur = GM_getValue(STORE_KEY, null);
      if (typeof cur === "string") pushBackup(cur, "restore", countRules(readJson(STORE_KEY)));
      GM_setValue(STORE_KEY, raw);
      onUidListSaved?.([]);
      CONFIG.disabled = {};
      deepMerge(CONFIG, stripStats(loadConfig()));
      baseSnapshot = snapshotConfig();
      return true;
    } catch (e) {
      return false;
    }
  }
  function snapshotOnUpgrade() {
    const raw = GM_getValue(STORE_KEY, null);
    if (typeof raw !== "string" || !raw) return;
    const list = loadBackups();
    if (list.some((b) => b.reason === "upgrade" && b.version === VERSION)) return;
    pushBackup(raw, "upgrade", countRules(readJson(STORE_KEY)));
  }
  snapshotOnUpgrade();
  var notify = () => {
  };
  function setConfigNotifier(fn) {
    notify = fn;
  }
  var baseSnapshot = {};
  function stripStats(src) {
    const out = src && typeof src === "object" ? { ...src } : {};
    for (const k of STATS_FIELDS) delete out[k];
    return out;
  }
  function snapshotConfig() {
    return stripStats(structuredClone(CONFIG));
  }
  function mergeList(base, mine, theirs) {
    if (base.length === theirs.length && base.every((x, i) => x === theirs[i]) && mine.every((x) => typeof x === "string"))
      return [...new Set(mine)];
    const keyOf = (x) => typeof x === "string" ? x : x && typeof x === "object" && x.url ? "u:" + String(x.url) : JSON.stringify(x);
    const baseMap = new Map(base.map((x) => [keyOf(x), x]));
    const mineMap = new Map(mine.map((x) => [keyOf(x), x]));
    const removed = new Set([...baseMap.keys()].filter((k) => !mineMap.has(k)));
    const out = [];
    const seen = /* @__PURE__ */ new Set();
    for (const x of theirs) {
      const k = keyOf(x);
      if (removed.has(k) || seen.has(k)) continue;
      seen.add(k);
      const m = mineMap.get(k);
      const b = baseMap.get(k);
      if (m !== void 0 && b !== void 0 && typeof m !== "string" && JSON.stringify(m) !== JSON.stringify(b)) out.push(m);
      else out.push(x);
    }
    for (const x of mine) {
      const k = keyOf(x);
      if (baseMap.has(k) || seen.has(k)) continue;
      seen.add(k);
      out.push(x);
    }
    return out;
  }
  function threeWayMerge(base, mine, theirs) {
    const out = {};
    for (const k of /* @__PURE__ */ new Set([...Object.keys(mine || {}), ...Object.keys(theirs || {})])) {
      if (UNSAFE_KEYS.has(k)) continue;
      const b = base ? base[k] : void 0;
      const m = mine ? mine[k] : void 0;
      const t = theirs ? theirs[k] : void 0;
      if (Array.isArray(m) && Array.isArray(t)) out[k] = mergeList(Array.isArray(b) ? b : [], m, t);
      else if (m && typeof m === "object" && !Array.isArray(m) && t && typeof t === "object" && !Array.isArray(t))
        out[k] = threeWayMerge(b, m, t);
      else if (m === void 0) {
        if (b === void 0) out[k] = t;
      } else if (t === void 0) {
        if (b === void 0 || JSON.stringify(m) !== JSON.stringify(b)) out[k] = m;
      } else {
        out[k] = m === b || JSON.stringify(m) === JSON.stringify(b) ? t : m;
      }
    }
    return out;
  }
  function saveConfig(expectedRemoval = 0) {
    timed("config.save", () => saveConfigInner(expectedRemoval));
  }
  var onUidListSaved;
  function setUidListListener(fn) {
    onUidListSaved = fn;
  }
  function saveConfigInner(expectedRemoval) {
    const raw = readJson(STORE_KEY);
    const stored = configRescue.corrupted && !validStoredConfig(raw) ? null : raw;
    const mine = snapshotConfig();
    const merged = stored ? threeWayMerge(baseSnapshot, mine, stripStats(migrateConfig(stored))) : mine;
    if (stored) {
      const before = countRules(stored);
      const after = countRules(merged);
      const drop = before - after;
      if (before > 0 && (after === 0 || drop >= SHRINK_ALERT_MIN)) {
        pushBackup(JSON.stringify(stored), "shrink", before);
        if (drop !== expectedRemoval) notify(`规则数从 ${before} 降到 ${after}。如有误，请在「工具 → 配置备份」恢复。`);
      }
    }
    CONFIG.disabled = {};
    deepMerge(CONFIG, merged);
    GM_setValue(STORE_KEY, JSON.stringify(merged));
    baseSnapshot = structuredClone(merged);
    onUidListSaved?.(CONFIG.block.uids);
    saveStats();
  }
  var statsBase = structuredClone(pickStats(CONFIG));
  var statsTimer = null;
  function saveStats(resetCount = false) {
    if (statsTimer) {
      clearTimeout(statsTimer);
      statsTimer = null;
    }
    const remote = pickStats(readJson(STATS_KEY));
    if (!resetCount && typeof remote.blockedCount === "number" && CONFIG.blockedCount >= statsBase.blockedCount) {
      CONFIG.blockedCount = remote.blockedCount + (CONFIG.blockedCount - statsBase.blockedCount);
    }
    for (const [key, count] of Object.entries(remote.ruleStats || {})) {
      if (typeof count !== "number" || UNSAFE_KEYS.has(key)) continue;
      const delta = (CONFIG.ruleStats[key] || 0) - (statsBase.ruleStats[key] || 0);
      if (delta >= 0) CONFIG.ruleStats[key] = count + delta;
    }
    if (remote.ruleStatsSince > 0 && (!CONFIG.ruleStatsSince || CONFIG.ruleStatsSince > remote.ruleStatsSince))
      CONFIG.ruleStatsSince = remote.ruleStatsSince;
    const out = pickStats(CONFIG);
    GM_setValue(STATS_KEY, JSON.stringify(out));
    statsBase = structuredClone(out);
  }
  function scheduleStatsSave() {
    if (statsTimer) clearTimeout(statsTimer);
    statsTimer = setTimeout(saveStats, SAVE_DEBOUNCE_MS);
  }
  baseSnapshot = snapshotConfig();
  var remoteRevision = 0;
  var syncPending = false;
  function watchConfigSync() {
    const ready2 = !syncPending;
    const revision = remoteRevision;
    return () => ready2 && revision === remoteRevision;
  }
  function watchConfig() {
    const synced = watchConfigSync();
    const raw = GM_getValue(STORE_KEY, null);
    return () => synced() && raw === GM_getValue(STORE_KEY, null);
  }
  function installConfigSync(onAdopt) {
    if (typeof GM_addValueChangeListener !== "function") return;
    let syncTimer = null;
    GM_addValueChangeListener(STORE_KEY, (_name, _old, _new, remote) => {
      if (!remote) return;
      remoteRevision++;
      syncPending = true;
      if (onUidListSaved) {
        try {
          const uids = JSON.parse(String(_new))?.block?.uids;
          onUidListSaved(Array.isArray(uids) ? uids : []);
        } catch {
          onUidListSaved([]);
        }
      }
      if (syncTimer) clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        syncTimer = null;
        if (statsTimer) saveStats();
        const fresh = loadConfig();
        CONFIG.disabled = {};
        deepMerge(CONFIG, fresh);
        statsBase = structuredClone(pickStats(fresh));
        baseSnapshot = snapshotConfig();
        syncPending = false;
        onAdopt();
      }, SYNC_COALESCE_MS);
    });
  }
  function isRuleDisabled(path, line) {
    const off = CONFIG.disabled[path];
    return Array.isArray(off) && off.indexOf(line) >= 0;
  }
  function subRulePath(url, dim) {
    return "sub:" + url + ":" + dim;
  }
  function setRuleDisabled(path, line, off) {
    const list = Array.isArray(CONFIG.disabled[path]) ? CONFIG.disabled[path] : CONFIG.disabled[path] = [];
    const i = list.indexOf(line);
    if (off && i < 0) list.push(line);
    else if (!off && i >= 0) list.splice(i, 1);
    if (!list.length) delete CONFIG.disabled[path];
  }
  var UID_NAMES_MAX = 5e3;
  function setUidName(uid, name) {
    const k = String(uid || "");
    if (!k || !name) return;
    if (CONFIG.uidNames[k] !== void 0 || Object.keys(CONFIG.uidNames).length < UID_NAMES_MAX) {
      CONFIG.uidNames[k] = name;
    }
  }
  var NON_PORTABLE = ["blockedCount", "uidNames", "enabled", "debug", "reviewMode", "subscriptions", "ruleStats", "ruleStatsSince", "disabled", "onboarded"];
  function exportSubscription(title) {
    const b = CONFIG.block;
    const rules = {};
    for (const dim of SUB_DIMS) {
      const arr = b[dim];
      if (!Array.isArray(arr)) continue;
      const muted = new Set(CONFIG.disabled["block." + dim]);
      const active2 = arr.filter((x) => typeof x === "string" && !muted.has(x));
      if (active2.length) rules[dim] = active2;
    }
    return JSON.stringify(
      {
        app: "biliHoyoFairy",
        format: 1,
        meta: {
          title: title || "我的名单",
          description: "由 biliHoyoFairy 导出。托管到公开 URL（GitHub raw / Gist raw）后，别人在「工具 → 规则订阅」填入即可。",
          version: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
          expires: "1d"
        },
        rules
      },
      null,
      2
    );
  }
  function exportConfig() {
    const c = structuredClone(CONFIG);
    NON_PORTABLE.forEach((k) => delete c[k]);
    return JSON.stringify({ app: "biliHoyoFairy", version: VERSION, config: c }, null, 2);
  }
  var IMPORT_ARRAY_CAP = 5e4;
  function sanitizeConfigInput(input, ref = DEFAULT_CONFIG) {
    const out = {};
    if (!input || typeof input !== "object" || Array.isArray(input)) return out;
    for (const k of Object.keys(ref)) {
      if (UNSAFE_KEYS.has(k)) continue;
      if (!Object.prototype.hasOwnProperty.call(input, k)) continue;
      const v = input[k];
      const r = ref[k];
      if (Array.isArray(r)) {
        if (Array.isArray(v)) out[k] = v.filter((x) => typeof x === "string");
      } else if (r && typeof r === "object") {
        const sub = sanitizeConfigInput(v, r);
        if (Object.keys(sub).length) out[k] = sub;
      } else if (typeof v === typeof r) {
        out[k] = v;
      }
    }
    return out;
  }
  function mergeImport(base, inc) {
    for (const k of Object.keys(inc || {})) {
      if (UNSAFE_KEYS.has(k)) continue;
      const v = inc[k];
      if (Array.isArray(v)) {
        if (!Array.isArray(base[k])) base[k] = [];
        const seen = new Set(base[k].map(String));
        for (const it of v) {
          const s = String(it);
          if (!seen.has(s)) {
            if (base[k].length >= IMPORT_ARRAY_CAP) throw new RangeError("合并后单项名单超过 50000 条，未导入");
            seen.add(s);
            base[k].push(it);
          }
        }
      } else if (v && typeof v === "object" && base[k] && typeof base[k] === "object") {
        mergeImport(base[k], v);
      } else {
        base[k] = v;
      }
    }
  }

  // src/logging.ts
  var BADGE = "color:#fff;background:#fb7299;padding:0 4px;border-radius:3px";
  function log(...args) {
    if (!CONFIG.debug) return;
    const out = args.length === 1 && typeof args[0] === "function" ? [args[0]()] : args;
    console.log("%c[biliHoyoFairy]%c", BADGE, "color:inherit", ...out);
  }
  function logErr(where, e) {
    try {
      console.warn(`%c[biliHoyoFairy]%c ${where}`, BADGE, "color:#e74c3c", e);
    } catch (_) {
    }
  }
  function safe(where, fn) {
    return function(...args) {
      try {
        return fn.apply(this, args);
      } catch (e) {
        logErr(where, e);
        return void 0;
      }
    };
  }

  // src/util.ts
  function getCookie(name) {
    const m = document.cookie.match(new RegExp("(^|;\\s*)" + name + "=([^;]*)"));
    if (!m) return "";
    try {
      return decodeURIComponent(m[2]);
    } catch {
      return "";
    }
  }
  function parseDuration(s) {
    if (!s) return null;
    const parts = s.trim().split(":").map((x) => parseInt(x, 10));
    if (parts.length < 2 || parts.some((n) => Number.isNaN(n))) return null;
    return parts.reduce((acc, n) => acc * 60 + n, 0);
  }
  function parseCount(s) {
    if (!s) return null;
    const t = s.trim().replace(/[,\s]/g, "");
    const m = t.match(/^([\d.]+)\s*(万|亿)?/);
    if (!m) return null;
    let n = parseFloat(m[1]);
    if (Number.isNaN(n)) return null;
    if (m[2] === "万") n *= 1e4;
    else if (m[2] === "亿") n *= 1e8;
    return Math.round(n);
  }
  function capMapSet(map, key, val, max) {
    map.set(key, val);
    while (map.size > max) {
      const oldest = map.keys().next().value;
      map.delete(oldest);
    }
  }
  var HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  function escapeHtml(s) {
    return (s || "").replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);
  }

  // src/cardinfo.ts
  var DYNAMIC_TYPE_LABELS = {
    DYNAMIC_TYPE_AV: "视频",
    DYNAMIC_TYPE_DRAW: "图文",
    DYNAMIC_TYPE_WORD: "纯文字",
    DYNAMIC_TYPE_FORWARD: "转发",
    DYNAMIC_TYPE_LIVE_RCMD: "直播推荐",
    DYNAMIC_TYPE_LIVE: "直播",
    DYNAMIC_TYPE_PGC: "番剧/影视",
    DYNAMIC_TYPE_COURSES: "课程",
    DYNAMIC_TYPE_ARTICLE: "专栏",
    DYNAMIC_TYPE_MUSIC: "音乐",
    DYNAMIC_TYPE_COMMON_SQUARE: "活动/通用",
    DYNAMIC_TYPE_NONE: "无内容"
  };
  var getDetect = () => ({ detectAd: false });
  function configureCardDetect(fn) {
    getDetect = fn;
  }
  function pickText(card, selectors) {
    for (const sel of selectors) {
      const el2 = card.querySelector(sel);
      if (el2) {
        const v = el2.getAttribute("title") || el2.textContent;
        if (v && v.trim()) return v.trim();
      }
    }
    return "";
  }
  function cacheCardInfo(card, info) {
    card._bfbInfo = info;
  }
  function cachedCardInfo(card) {
    return card._bfbInfo || null;
  }
  function videoIdOf(card) {
    const link2 = card.querySelector('a[href*="/video/"]');
    return link2?.getAttribute("href")?.match(/BV[0-9A-Za-z]+/)?.[0] || "";
  }
  function extractCardInfo(card, deepUid = true) {
    const info = { title: "", up: "", uid: "", partition: "", bvid: "", duration: null, views: null, likes: null, isLive: false, isAd: false };
    info.title = pickText(card, CARD_TITLE_SELECTORS);
    info.up = pickText(card, CARD_UP_SELECTORS);
    const upA = card.querySelector('a[href*="space.bilibili.com"]');
    if (upA) info.uid = ((upA.getAttribute("href") || "").match(/space\.bilibili\.com\/(\d+)/) || [])[1] || "";
    if (!info.uid) {
      const midEl = card.querySelector(CARD_MID_ATTR_SELECTOR);
      if (midEl) {
        for (const a of CARD_MID_ATTRS) {
          const v = midEl.getAttribute(a);
          if (v) {
            info.uid = v;
            break;
          }
        }
      }
    }
    info.partition = pickText(card, CARD_PARTITION_SELECTORS);
    info.bvid = videoIdOf(card);
    info.duration = parseDuration(pickText(card, CARD_DURATION_SELECTORS));
    for (const sel of CARD_VIEWS_SELECTORS) {
      const statEl = card.querySelector(sel);
      if (statEl) {
        info.views = parseCount(statEl.textContent);
        break;
      }
    }
    for (const sel of CARD_LIKES_SELECTORS) {
      const el2 = card.querySelector(sel);
      if (el2) {
        info.likes = parseCount(el2.textContent);
        break;
      }
    }
    const { detectAd } = getDetect();
    const text = card.textContent || "";
    info.isLive = !!(card.querySelector('a[href*="live.bilibili.com"]') || card.querySelector(LIVE_CARD_SELECTOR) || /直播中|正在直播/.test(text));
    if (!info.uid && deepUid && text.trim()) {
      const html = card.innerHTML;
      info.uid = (html.match(/space\.bilibili\.com\/(\d+)/) || [])[1] || "";
      if (!info.uid) info.uid = (html.match(/"(?:mid|owner_?id|up_?mid)"\s*:\s*"?(\d{2,})"?/) || [])[1] || "";
    }
    if (detectAd && !info.isLive) {
      const adBadge = () => Array.from(card.querySelectorAll("span,div")).some((el2) => {
        const tx = (el2.textContent || "").trim();
        return tx === "广告" || tx === "赞助" || tx === "推广";
      });
      info.isAd = !!card.querySelector(AD_CARD_SELECTOR) || adBadge();
    }
    info.isPgc = !!card.querySelector('a[href*="/bangumi/play/"]');
    info.isCourse = !!card.querySelector('a[href*="/cheese/play/"]');
    info.isArticle = !!card.querySelector('a[href*="/read/cv"]');
    info.searchText = text;
    return info;
  }
  function normDynamicItem(it) {
    if (!it || typeof it !== "object") return null;
    const mods = it.modules || {};
    const author = mods.module_author || {};
    const dyn = mods.module_dynamic || {};
    const major = dyn.major || {};
    const av = major.archive || major.pgc || {};
    const stat = av.stat || {};
    const title = av.title || dyn.desc && dyn.desc.text || "";
    const orig = it.orig ? normDynamicItem(it.orig) : null;
    return {
      title: String(title || "") + (orig && orig.title ? " " + orig.title : ""),
      up: author.name || "",
      uid: author.mid != null ? String(author.mid) : "",
      partition: "",
      // 动态接口不返回分区
      bvid: av.bvid || "",
      link: av.jump_url || "",
      duration: parseDuration(av.duration_text),
      // 动态里的播放数是「10.2万」这类展示串，不是数字
      views: parseCount(stat.play),
      likes: null,
      isLive: it.type === "DYNAMIC_TYPE_LIVE_RCMD" || !!major.live_rcmd,
      isAd: false,
      isPgc: !!major.pgc,
      isArticle: !!major.opus,
      dynamicType: typeof it.type === "string" ? it.type : "",
      pubdate: typeof author.pub_ts === "number" ? author.pub_ts : null
    };
  }
  function normFeedItem(it) {
    if (!it || typeof it !== "object") return null;
    const goto = it.goto || it.card_goto || "";
    const owner = it.owner || {};
    const stat = it.stat || {};
    const ad = it.ad_info || it.cm_info || it.cm || null;
    const adC = ad && (ad.creative_content || ad.creative) || {};
    const rawTitle = it.title || adC.title || adC.description || ad?.title || "";
    const link2 = String(it.uri || it.jump_url || adC.url || adC.jump_url || "");
    const cleanTitle = String(rawTitle || "").replace(/<[^>]*>/g, "");
    const description = String(it.description || adC.description || "");
    const tags = Array.isArray(it.tag) ? it.tag.map(String) : typeof it.tag === "string" ? it.tag.split(",") : [];
    const partition = it.tname || it.typename || "";
    const searchText = [cleanTitle, description, partition, ...tags].filter(Boolean).join(" ");
    const dim = it.dimension || {};
    const w = typeof dim.width === "number" ? dim.width : 0;
    const h = typeof dim.height === "number" ? dim.height : 0;
    return {
      title: cleanTitle,
      // String()：接口偶发非字符串 title 时不抛错
      up: owner.name || it.author || it.name || ad && ad.source_content && ad.source_content.name || "",
      uid: owner.mid != null ? String(owner.mid) : it.mid != null ? String(it.mid) : "",
      // 只认真正的分区字段。曾经兜底取过 rcmd_reason.content，但那是「已关注 / 高播放」这类**推荐理由**，
      // 不是分区；混进来会让 `分区:` 规则和 `part:` 关键词莫名其妙地匹配上推荐角标。
      // JSON 这一路本来就拿得到权威的 tname/typename，没有理由降级去用一个语义不同的字段。
      partition,
      bvid: it.bvid || "",
      link: link2,
      duration: typeof it.duration === "number" ? it.duration : it.duration ? parseDuration(it.duration) : null,
      views: stat.view != null ? stat.view : stat.play != null ? stat.play : it.play != null ? it.play : null,
      likes: stat.like != null ? stat.like : null,
      // 点赞数（feed JSON 才有；用于营销号低赞率识别）
      isLive: goto === "live",
      isAd: goto === "ad" || goto === "cm" || !!it.ad_info || !!it.is_ad,
      // 内容类型：goto 是 B 站接口的权威字段；链接路径作为兜底。dimension 只有部分接口返回。
      isPgc: goto === "bangumi" || goto === "pgc" || !!it.ogv_info || /\/bangumi\/play\//.test(link2),
      isCourse: goto === "cheese" || /\/cheese\/play\//.test(link2),
      isArticle: goto === "article" || /\/read\/cv/.test(link2),
      isVertical: goto === "vertical" || w > 0 && h > 0 && h > w,
      pubdate: typeof it.pubdate === "number" ? it.pubdate : null,
      searchText
    };
  }

  // src/match/t2s.ts
  var T2S_PAIRS = "丟丢並并乾干亂乱亙亘亞亚佇伫佈布佔占併并來来侖仑侶侣侷局俁俣係系俔伣俠侠俥伡俬私倀伥倆俩倈俫倉仓個个們们倖幸倫伦偉伟側侧偵侦偽伪傑杰傖伧傘伞備备傢家傭佣傯偬傳传傴伛債债傷伤傾倾僂偻僅仅僉佥僑侨僕仆僞伪僥侥僨偾僱雇價价儀仪儁俊儂侬億亿儈侩儉俭儎傤儐傧儔俦儕侪儘尽償偿優优儲储儷俪儺傩儻傥儼俨兇凶兌兑兒儿兗兖內内兩两冊册冑胄冪幂凈净凍冻凜凛凱凯別别刪删剄刭則则剋克剎刹剗刬剛刚剝剥剮剐剴剀創创剷铲劃划劄札劇剧劉刘劊刽劌刿劍剑劑剂勁劲動动務务勛勋勝胜勞劳勢势勩勚勱劢勳勋勵励勸劝勻匀匭匦匯汇匱匮區区協协卹恤卻却卽即厙厍厠厕厤历厭厌厲厉厴厣參参叄叁叢丛吒咤吳吴吶呐呂吕咼呙員员唄呗唸念問问啓启啞哑啟启啢唡喚唤喪丧喫吃喬乔單单喲哟嗆呛嗇啬嗊唝嗎吗嗚呜嗩唢嗶哔嘆叹嘍喽嘓啯嘔呕嘖啧嘗尝嘜唛嘩哗嘮唠嘯啸嘰叽嘵哓嘸呒嘽啴噁恶噓嘘噝咝噠哒噥哝噦哕噯嗳噲哙噴喷噸吨噹当嚀咛嚇吓嚌哜嚐尝嚕噜嚙啮嚥咽嚦呖嚨咙嚮向嚲亸嚳喾嚴严嚶嘤囀啭囁嗫囂嚣囅冁囈呓囉啰囌苏囑嘱囪囱圇囵國国圍围園园圓圆圖图團团垻坝埡垭埰采執执堅坚堊垩堖垴堝埚堯尧報报場场塊块塋茔塏垲塒埘塗涂塚冢塢坞塤埙塵尘塹堑墊垫墜坠墮堕墰坛墳坟墶垯墻墙墾垦壇坛壋垱壎埙壓压壘垒壙圹壚垆壜坛壞坏壟垄壠垅壢坜壩坝壪塆壯壮壺壶壼壸壽寿夠够夢梦夥伙夾夹奐奂奧奥奩奁奪夺奬奖奮奋奼姹妝妆姍姗姦奸娛娱婁娄婦妇婭娅媧娲媯妫媼媪媽妈嫋袅嫗妪嫵妩嫺娴嫻娴嫿婳嬀妫嬃媭嬈娆嬋婵嬌娇嬙嫱嬡嫒嬤嬷嬪嫔嬰婴嬸婶孃娘孌娈孫孙學学孿孪宮宫寀采寢寝實实寧宁審审寫写寬宽寵宠寶宝將将專专尋寻對对導导尷尴屆届屍尸屓屃屜屉屢屡層层屨屦屬属岡冈峯峰峴岘島岛峽峡崍崃崑昆崗岗崙仑崢峥崬岽嵐岚嵗岁嶁嵝嶄崭嶇岖嶔嵚嶗崂嶠峤嶢峣嶧峄嶨峃嶮崄嶸嵘嶺岭嶼屿嶽岳巋岿巒峦巔巅巖岩巰巯巹卺帥帅師师帳帐帶带幀帧幃帏幗帼幘帻幟帜幣币幫帮幬帱幷并幹干幾几庫库廁厕廂厢廄厩廈厦廎庼廕荫廚厨廝厮廟庙廠厂廡庑廢废廣广廩廪廬庐廳厅弒弑弔吊弳弪張张強强彆别彈弹彌弥彎弯彔录彙汇彠彟彥彦彫雕彲彨彿佛後后徑径從从徠徕復复徵征徹彻恆恒恥耻悅悦悞悮悵怅悶闷悽凄惡恶惱恼惲恽惻恻愛爱愜惬愨悫愴怆愷恺愾忾慄栗態态慍愠慘惨慚惭慟恸慣惯慤悫慪怄慫怂慮虑慳悭慶庆慼戚慾欲憂忧憊惫憐怜憑凭憒愦憖慭憚惮憤愤憫悯憮怃憲宪憶忆懇恳應应懌怿懍懔懞蒙懟怼懣懑懨恹懲惩懶懒懷怀懸悬懺忏懼惧懾慑戀恋戇戆戔戋戧戗戩戬戰战戱戯戲戏戶户扞捍拋抛拚拼挩捝挱挲挾挟捨舍捫扪捱挨捲卷掃扫掄抡掗挜掙挣掛挂採采揀拣揚扬換换揮挥揯搄損损搖摇搗捣搧扇搵揾搶抢摑掴摜掼摟搂摯挚摳抠摶抟摺折摻掺撈捞撏挦撐撑撓挠撟挢撣掸撥拨撫抚撲扑撳揿撻挞撾挝撿捡擁拥擄掳擇择擊击擋挡擔担據据擠挤擡抬擣捣擬拟擯摈擰拧擱搁擲掷擴扩擷撷擺摆擻擞擼撸擾扰攄摅攆撵攏拢攔拦攖撄攙搀攛撺攜携攝摄攢攒攣挛攤摊攪搅攬揽敎教敓敚敗败敘叙敵敌數数斂敛斃毙斆敩斕斓斬斩斷断於于旂旗旣既昇升時时晉晋晝昼暈晕暉晖暘旸暢畅暫暂曄晔曆历曇昙曉晓曏向曖暧曠旷曨昽曬晒書书會会朧胧朮术東东枴拐柵栅柺拐査查桿杆梔栀梘枧條条梟枭梲棁棄弃棊棋棖枨棗枣棟栋棧栈棲栖棶梾椏桠楊杨楓枫楨桢業业極极榘矩榦干榪杩榮荣榲榅榿桤構构槍枪槓杠槤梿槧椠槨椁槮椮槳桨槶椢槼椝樁桩樂乐樅枞樑梁樓楼標标樞枢樣样樧榝樳桪樸朴樹树樺桦樿椫橈桡橋桥機机橢椭橫横檁檩檉柽檔档檜桧檟槚檢检檣樯檮梼檯台檳槟檸柠檻槛櫃柜櫓橹櫚榈櫛栉櫝椟櫞橼櫟栎櫥橱櫧槠櫨栌櫪枥櫫橥櫬榇櫱蘖櫳栊櫸榉櫻樱欄栏欅榉權权欏椤欒栾欖榄欞棂欽钦歎叹歐欧歟欤歡欢歲岁歷历歸归歿殁殘残殞殒殤殇殫殚殭僵殮殓殯殡殲歼殺杀殻壳殼壳毀毁毆殴毿毵氂牦氈毡氌氇氣气氫氢氬氩氳氲氾泛汎泛汙污決决沒没沖冲況况泝溯洩泄洶汹浹浃涇泾涗涚涼凉淒凄淚泪淥渌淨净淩凌淪沦淵渊淶涞淺浅渙涣減减渢沨渦涡測测渾浑湊凑湞浈湧涌湯汤溈沩準准溝沟溫温溮浉溳涢溼湿滄沧滅灭滌涤滎荥滙汇滬沪滯滞滲渗滷卤滸浒滻浐滾滚滿满漁渔漊溇漚沤漢汉漣涟漬渍漲涨漵溆漸渐漿浆潁颍潑泼潔洁潙沩潛潜潤润潯浔潰溃潷滗潿涠澀涩澆浇澇涝澐沄澗涧澠渑澤泽澦滪澩泶澮浍澱淀濁浊濃浓濕湿濘泞濚溁濛蒙濜浕濟济濤涛濫滥濰潍濱滨濺溅濼泺濾滤瀂澛瀅滢瀆渎瀉泻瀋沈瀏浏瀕濒瀘泸瀝沥瀟潇瀠潆瀦潴瀧泷瀨濑瀰弥瀲潋瀾澜灃沣灄滠灑洒灕漓灘滩灝灏灣湾灤滦灧滟灩滟災灾為为烏乌烴烃無无煉炼煒炜煙烟煢茕煥焕煩烦煬炀熅煴熒荧熗炝熱热熲颎熾炽燁烨燈灯燉炖燒烧燙烫燜焖營营燦灿燬毁燭烛燴烩燻熏燼烬燾焘爍烁爐炉爛烂爭争爲为爺爷爾尔牀床牆墙牘牍牴抵牽牵犖荦犛牦犢犊犧牺狀状狹狭狽狈猙狰猶犹猻狲獁犸獃呆獄狱獅狮獎奖獨独獪狯獫猃獮狝獰狞獲获獵猎獷犷獸兽獺獭獻献獼猕玀猡現现琱雕琺珐琿珲瑋玮瑒玚瑣琐瑤瑶瑩莹瑪玛瑲玱璉琏璡琎璣玑璦瑷璫珰環环璵玙璸瑸璽玺璿璇瓊琼瓏珑瓔璎瓚瓒甌瓯甕瓮產产産产畝亩畢毕畫画異异畵画當当疇畴疊叠痙痉痠酸痾疴瘂痖瘋疯瘍疡瘓痪瘞瘗瘡疮瘧疟瘮瘆瘲疭瘺瘘瘻瘘療疗癆痨癇痫癉瘅癒愈癘疠癟瘪癡痴癢痒癤疖癥症癧疬癩癞癬癣癭瘿癮瘾癰痈癱瘫癲癫發发皁皂皚皑皰疱皸皲皺皱盃杯盜盗盞盏盡尽監监盤盘盧卢盪荡眞真眥眦眾众睏困睜睁睞睐瞘眍瞞瞒瞶瞆瞼睑矇蒙矓眬矚瞩矯矫硃朱硜硁硤硖硨砗硯砚碕埼碩硕碭砀碸砜確确碼码磑硙磚砖磠硵磣碜磧碛磯矶磽硗礄硚礎础礙碍礦矿礪砺礫砾礬矾礱砻祕秘祿禄禍祸禎祯禕祎禡祃禦御禪禅禮礼禰祢禱祷禿秃秈籼稅税稈秆稜棱稟禀種种稱称穀谷穌稣積积穎颖穠秾穡穑穢秽穩稳穫获穭穞窩窝窪洼窮穷窯窑窵窎窶窭窺窥竄窜竅窍竇窦竈灶竊窃竪竖競竞筆笔筍笋筧笕箇个箋笺箏筝箚札節节範范築筑篋箧篔筼篠筿篤笃篩筛篳筚簀箦簍篓簑蓑簞箪簡简簣篑簫箫簹筜簽签簾帘籃篮籌筹籙箓籛篯籜箨籟籁籠笼籤签籩笾籪簖籬篱籮箩籲吁粵粤糉粽糝糁糞粪糧粮糰团糲粝糴籴糶粜糹纟糾纠紀纪紂纣約约紅红紆纡紇纥紈纨紉纫紋纹納纳紐纽紓纾純纯紕纰紖纼紗纱紘纮紙纸級级紛纷紜纭紝纴紡纺紮扎細细紱绂紲绁紳绅紵纻紹绍紺绀紼绋紿绐絀绌終终絃弦組组絆绊絎绗結结絕绝絛绦絝绔絞绞絡络絢绚給给絨绒絰绖統统絲丝絳绛絶绝絹绢綁绑綃绡綆绠綈绨綉绣綌绤綏绥綑捆經经綜综綞缍綠绿綢绸綣绻綫线綬绶維维綯绹綰绾綱纲網网綳绷綴缀綵彩綸纶綹绺綺绮綻绽綽绰綾绫綿绵緄绲緇缁緊紧緋绯緑绿緒绪緓绬緔绱緗缃緘缄緙缂線线緝缉緞缎締缔緡缗緣缘緦缌編编緩缓緬缅緯纬緱缑緲缈練练緶缏緹缇緻致緼缊縈萦縉缙縊缢縋缒縐绉縑缣縕缊縗缞縛缚縝缜縞缟縟缛縣县縧绦縫缝縭缡縮缩縱纵縲缧縴纤縵缦縶絷縷缕縹缥總总績绩繃绷繅缫繆缪繒缯織织繕缮繚缭繞绕繡绣繢缋繩绳繪绘繫系繭茧繮缰繯缳繰缲繳缴繹绎繼继繽缤繾缱纇颣纈缬纊纩續续纍累纏缠纓缨纔才纖纤纘缵纜缆缽钵罈坛罌罂罎坛罰罚罵骂罷罢羅罗羆罴羈羁羋芈羣群羥羟羨羡義义羶膻習习翫玩翬翚翹翘翽翙耬耧耮耢聖圣聞闻聯联聰聪聲声聳耸聵聩聶聂職职聹聍聽听聾聋肅肃脅胁脈脉脛胫脣唇脩修脫脱脹胀腎肾腖胨腡脶腦脑腫肿腳脚腸肠膃腽膕腘膚肤膠胶膩腻膽胆膾脍膿脓臉脸臍脐臏膑臘腊臚胪臟脏臠脔臢臜臥卧臨临臺台與与興兴舉举舊旧舖铺舘馆艙舱艤舣艦舰艫舻艱艰艷艳芻刍苧苎茲兹荊荆莊庄莖茎莢荚莧苋華华菴庵菸烟萇苌萊莱萬万萴荝萵莴葉叶葒荭葤荮葦苇葯药葷荤蒐搜蒓莼蒔莳蒕蒀蒞莅蒼苍蓀荪蓆席蓋盖蓮莲蓯苁蓴莼蓽荜蔔卜蔘参蔞蒌蔣蒋蔥葱蔦茑蔭荫蕁荨蕆蒇蕎荞蕒荬蕓芸蕕莸蕘荛蕢蒉蕩荡蕪芜蕭萧蕷蓣薀蕰薈荟薊蓟薌芗薑姜薔蔷薘荙薟莶薦荐薩萨薴苧薹苔薺荠藍蓝藎荩藝艺藥药藪薮藴蕴藶苈藹蔼藺蔺蘀萚蘄蕲蘆芦蘇苏蘊蕴蘋苹蘚藓蘞蔹蘢茏蘭兰蘺蓠蘿萝虆蔂處处虛虚虜虏號号虧亏虯虬蛺蛱蛻蜕蜆蚬蝕蚀蝟猬蝦虾蝨虱蝸蜗螄蛳螞蚂螢萤螻蝼螿螀蟄蛰蟈蝈蟎螨蟣虮蟬蝉蟯蛲蟲虫蟶蛏蟻蚁蠁蚃蠅蝇蠆虿蠍蝎蠐蛴蠑蝾蠔蚝蠟蜡蠣蛎蠨蟏蠱蛊蠶蚕蠻蛮衆众衊蔑術术衕同衚胡衛卫衝冲袞衮袷夹裊袅裏里補补裝装裡里製制複复褌裈褘袆褲裤褳裢褸褛褻亵襇裥襉裥襏袯襖袄襝裣襠裆襤褴襪袜襬摆襯衬襲袭襴襕覈核見见覎觃規规覓觅視视覘觇覡觋覥觍覦觎親亲覬觊覯觏覲觐覷觑覺觉覽览覿觌觀观觴觞觶觯觸触訁讠訂订訃讣計计訊讯訌讧討讨訐讦訒讱訓训訕讪訖讫託托記记訛讹訝讶訟讼訣诀訥讷訩讻訪访設设許许訴诉訶诃診诊註注証证詁诂詆诋詎讵詐诈詒诒詔诏評评詖诐詗诇詘诎詛诅詞词詠咏詡诩詢询詣诣試试詩诗詫诧詬诟詭诡詮诠詰诘話话該该詳详詵诜詼诙詿诖誄诔誅诛誆诓誇夸誌志認认誑诳誒诶誕诞誘诱誚诮語语誠诚誡诫誣诬誤误誥诰誦诵誨诲說说説说誰谁課课誶谇誹诽誼谊誾訚調调諂谄諄谆談谈諉诿請请諍诤諏诹諑诼諒谅論论諗谂諛谀諜谍諝谞諞谝諡谥諢诨諤谔諦谛諧谐諫谏諭谕諮咨諱讳諳谙諶谌諷讽諸诸諺谚諼谖諾诺謀谋謁谒謂谓謄誊謅诌謊谎謎谜謐谧謔谑謖谡謗谤謙谦謚谥講讲謝谢謠谣謡谣謨谟謫谪謬谬謭谫謳讴謹谨謾谩譁哗證证譎谲譏讥譖谮識识譙谯譚谭譜谱譟噪譫谵譭毁譯译議议譴谴護护譸诪譽誉譾谫讀读讅谉變变讋詟讎雠讒谗讓让讕谰讖谶讚赞讜谠讞谳谿溪豈岂豎竖豐丰豔艳豬猪豶豮貍狸貓猫貝贝貞贞貟贠負负財财貢贡貧贫貨货販贩貪贪貫贯責责貯贮貰贳貲赀貳贰貴贵貶贬買买貸贷貺贶費费貼贴貽贻貿贸賀贺賁贲賂赂賃赁賄贿賅赅資资賈贾賊贼賑赈賒赊賓宾賕赇賙赒賚赉賜赐賞赏賠赔賡赓賢贤賣卖賤贱賦赋賧赕質质賫赍賬账賭赌賴赖賵赗賺赚賻赙購购賽赛賾赜贄贽贅赘贇赟贈赠贊赞贋赝贍赡贏赢贐赆贓赃贔赑贖赎贗赝贛赣贜赃赬赪趕赶趙赵趨趋趲趱跡迹踐践踰逾踴踊蹌跄蹕跸蹟迹蹠跖蹣蹒蹤踪蹺跷躂跶躉趸躊踌躋跻躍跃躑踯躒跞躓踬躕蹰躚跹躡蹑躥蹿躦躜躪躏軀躯車车軋轧軌轨軍军軑轪軒轩軔轫軛轭軟软軤轷軫轸軲轱軸轴軹轵軺轺軻轲軼轶軾轼較较輅辂輇辁輈辀載载輊轾輒辄輓挽輔辅輕轻輛辆輜辎輝辉輞辋輟辍輥辊輦辇輩辈輪轮輬辌輯辑輳辏輸输輻辐輼辒輾辗輿舆轀辒轂毂轄辖轅辕轆辘轉转轍辙轎轿轔辚轟轰轡辔轢轹轤轳辦办辭辞辮辫辯辩農农迴回逕径這这連连週周進进遊游運运過过達达違违遙遥遜逊遞递遠远遡溯適适遲迟遶绕遷迁選选遺遗遼辽邁迈還还邇迩邊边邏逻邐逦郟郏郵邮鄆郓鄉乡鄒邹鄔邬鄖郧鄧邓鄭郑鄰邻鄲郸鄴邺鄶郐鄺邝酇酂酈郦醃腌醖酝醜丑醞酝醟蒏醣糖醫医醬酱醱酦釀酿釁衅釃酾釅酽釋释釐厘釒钅釓钆釔钇釕钌釗钊釘钉釙钋針针釣钓釤钐釦扣釧钏釩钒釵钗釷钍釹钕釺钎鈀钯鈁钫鈃钘鈄钭鈅钥鈈钚鈉钠鈍钝鈎钩鈐钤鈑钣鈒钑鈔钞鈕钮鈞钧鈡钟鈣钙鈥钬鈦钛鈧钪鈮铌鈰铈鈳钶鈴铃鈷钴鈸钹鈹铍鈺钰鈽钸鈾铀鈿钿鉀钾鉅巨鉆钻鉈铊鉉铉鉋铇鉍铋鉑铂鉕钷鉗钳鉚铆鉛铅鉞钺鉢钵鉤钩鉦钲鉬钼鉭钽鉳锫鉶铏鉸铰鉺铒鉻铬鉿铪銀银銃铳銅铜銍铚銑铣銓铨銖铢銘铭銚铫銛铦銜衔銠铑銣铷銥铱銦铟銨铵銩铥銪铕銫铯銬铐銱铞銳锐銷销銹锈銻锑銼锉鋁铝鋃锒鋅锌鋇钡鋌铤鋏铗鋒锋鋙铻鋝锊鋟锓鋣铘鋤锄鋥锃鋦锔鋨锇鋩铓鋪铺鋭锐鋮铖鋯锆鋰锂鋱铽鋶锍鋸锯鋼钢錁锞錄录錆锖錇锫錈锩錏铔錐锥錒锕錕锟錘锤錙锱錚铮錛锛錟锬錠锭錡锜錢钱錦锦錨锚錩锠錫锡錮锢錯错録录錳锰錶表錸铼錼镎鍀锝鍁锨鍃锪鍅钫鍆钔鍇锴鍈锳鍊炼鍋锅鍍镀鍔锷鍘铡鍚钖鍛锻鍠锽鍤锸鍥锲鍩锘鍬锹鍰锾鍵键鍶锶鍺锗鍼针鍾钟鎂镁鎄锿鎇镅鎊镑鎌镰鎔镕鎖锁鎘镉鎚锤鎛镈鎡镃鎢钨鎣蓥鎦镏鎧铠鎩铩鎪锼鎬镐鎭镇鎮镇鎰镒鎲镋鎳镍鎵镓鎶鿔鎸镌鎿镎鏃镞鏇旋鏈链鏌镆鏍镙鏐镠鏑镝鏗铿鏘锵鏜镗鏝镘鏞镛鏟铲鏡镜鏢镖鏤镂鏨錾鏰镚鏵铧鏷镤鏹镪鏽锈鐃铙鐋铴鐐镣鐒铹鐓镦鐔镡鐘钟鐙镫鐝镢鐠镨鐦锎鐧锏鐨镄鐫镌鐮镰鐲镯鐳镭鐵铁鐶镮鐸铎鐺铛鐿镱鑄铸鑊镬鑌镔鑑鉴鑒鉴鑔镲鑕锧鑞镴鑠铄鑣镳鑥镥鑭镧鑰钥鑱镵鑲镶鑷镊鑹镩鑼锣鑽钻鑾銮鑿凿钁镢钂镋長长門门閂闩閃闪閆闫閈闬閉闭開开閌闶閎闳閏闰閑闲閒闲間间閔闵閘闸閡阂閣阁閤合閥阀閨闺閩闽閫阃閬阆閭闾閱阅閲阅閶阊閹阉閻阎閼阏閽阍閾阈閿阌闃阒闆板闇暗闈闱闊阔闋阕闌阑闍阇闐阗闒阘闓闿闔阖闕阙闖闯關关闞阚闠阓闡阐闢辟闤阛闥闼陘陉陝陕陞升陣阵陰阴陳陈陸陆陽阳隉陧隊队階阶隕陨際际隨随險险隯陦隱隐隴陇隸隶隻只雋隽雖虽雙双雛雏雜杂雞鸡離离難难雲云電电霑沾霢霡霧雾霽霁靂雳靄霭靆叇靈灵靉叆靚靓靜静靝靔靦腼靨靥鞏巩鞝绱鞦秋鞽鞒韁缰韃鞑韆千韉鞯韋韦韌韧韍韨韓韩韙韪韜韬韝鞲韞韫韻韵響响頁页頂顶頃顷項项順顺頇顸須须頊顼頌颂頎颀頏颃預预頑顽頒颁頓顿頗颇領领頜颌頡颉頤颐頦颏頭头頮颒頰颊頲颋頴颕頷颔頸颈頹颓頻频頽颓顆颗題题額额顎颚顏颜顒颙顓颛顔颜願愿顙颡顛颠類类顢颟顥颢顧顾顫颤顬颥顯显顰颦顱颅顳颞顴颧風风颭飐颮飑颯飒颱台颳刮颶飓颸飔颺飏颻飖颼飕飀飗飄飘飆飙飈飚飛飞飠饣飢饥飣饤飥饦飩饨飪饪飫饫飭饬飯饭飱飧飲饮飴饴飼饲飽饱飾饰飿饳餃饺餄饸餅饼餈糍餉饷養养餌饵餎饹餏饻餑饽餒馁餓饿餕馂餖饾餘余餚肴餛馄餜馃餞饯餡馅館馆餬糊餱糇餳饧餵喂餶馉餷馇餺馎餼饩餾馏餿馊饁馌饃馍饅馒饈馐饉馑饊馓饋馈饌馔饑饥饒饶饗飨饜餍饞馋饢馕馬马馭驭馮冯馱驮馳驰馴驯馹驲駁驳駐驻駑驽駒驹駔驵駕驾駘骀駙驸駛驶駝驼駟驷駡骂駢骈駭骇駰骃駱骆駸骎駿骏騁骋騂骍騅骓騌骔騍骒騎骑騏骐騖骛騙骗騤骙騫骞騭骘騮骝騰腾騶驺騷骚騸骟騾骡驀蓦驁骜驂骖驃骠驄骢驅驱驊骅驌骕驍骁驏骣驕骄驗验驚惊驛驿驟骤驢驴驤骧驥骥驦骦驪骊驫骉骯肮髏髅髒脏體体髕髌髖髋髮发鬆松鬍胡鬚须鬢鬓鬥斗鬧闹鬨哄鬩阋鬮阄鬱郁鬹鬶魎魉魘魇魚鱼魛鱽魢鱾魨鲀魯鲁魴鲂魷鱿魺鲄鮁鲅鮃鲆鮊鲌鮋鲉鮍鲏鮎鲇鮐鲐鮑鲍鮒鲋鮓鲊鮚鲒鮜鲘鮝鲞鮞鲕鮦鲖鮪鲔鮫鲛鮭鲑鮮鲜鮳鲓鮶鲪鮺鲝鯀鲧鯁鲠鯇鲩鯉鲤鯊鲨鯒鲬鯔鲻鯕鲯鯖鲭鯗鲞鯛鲷鯝鲴鯡鲱鯢鲵鯤鲲鯧鲳鯨鲸鯪鲮鯫鲰鯰鲶鯴鲺鯷鳀鯽鲫鯿鳊鰁鳈鰂鲗鰃鳂鰈鲽鰉鳇鰍鳅鰏鲾鰐鳄鰒鳆鰓鳃鰛鳁鰜鳒鰟鳑鰠鳋鰣鲥鰥鳏鰨鳎鰩鳐鰭鳍鰮鳁鰱鲢鰲鳌鰳鳓鰵鳘鰷鲦鰹鲣鰺鲹鰻鳗鰼鳛鰾鳔鱂鳉鱅鳙鱈鳕鱉鳖鱒鳟鱔鳝鱖鳜鱗鳞鱘鲟鱝鲼鱟鲎鱠鲙鱣鳣鱤鳡鱧鳢鱨鲿鱭鲚鱯鳠鱷鳄鱸鲈鱺鲡鳥鸟鳧凫鳩鸠鳬凫鳲鸤鳳凤鳴鸣鳶鸢鴆鸩鴇鸨鴉鸦鴒鸰鴕鸵鴛鸳鴝鸲鴞鸮鴟鸱鴣鸪鴦鸯鴨鸭鴯鸸鴰鸹鴴鸻鴻鸿鴿鸽鵂鸺鵃鸼鵐鹀鵑鹃鵒鹆鵓鹁鵜鹈鵝鹅鵠鹄鵡鹉鵪鹌鵬鹏鵮鹐鵯鹎鵰雕鵲鹊鵷鹓鵾鹍鶇鸫鶉鹑鶊鹒鶓鹋鶖鹙鶘鹕鶚鹗鶡鹖鶥鹛鶩鹜鶬鸧鶯莺鶲鹟鶴鹤鶹鹠鶺鹡鶻鹘鶼鹣鶿鹚鷀鹚鷁鹢鷂鹞鷄鸡鷊鹝鷓鹧鷖鹥鷗鸥鷙鸷鷚鹨鷥鸶鷦鹪鷫鹔鷯鹩鷲鹫鷳鹇鷴鹇鷸鹬鷹鹰鷺鹭鷽鸴鸇鹯鸌鹱鸏鹲鸕鸬鸘鹴鸚鹦鸛鹳鸝鹂鸞鸾鹵卤鹹咸鹺鹾鹼碱鹽盐麗丽麥麦麩麸麪面麫面麯曲麴曲麵面麼么麽么黃黄黌黉點点黨党黲黪黴霉黶黡黷黩黽黾黿鼋鼂鼌鼉鼍鼕冬鼴鼹齊齐齋斋齎赍齏齑齒齿齔龀齕龁齗龂齙龅齜龇齟龃齠龆齡龄齣出齦龈齧啮齪龊齬龉齲龋齶腭齷龌龍龙龎厐龐庞龔龚龕龛龜龟鿓鿒";

  // src/match/normalize.ts
  var lc = (s) => (s || "").toString().trim().toLowerCase();
  function toHalfWidth(s) {
    return (s || "").toString().replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/\u3000/g, " ");
  }
  var escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  var INVISIBLE_RE = /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\ufeff]/g;
  var stripInvisible = (s) => (s || "").toString().replace(INVISIBLE_RE, "");
  var SEP_RE = /[\s_.·・･﹒。,，、;；:：!！?？~～^*"'`|｜/\\()（）【】<>《》[\]—-]+/g;
  var getFuzzy = () => false;
  function configureFuzzy(fn) {
    getFuzzy = fn;
  }
  var getTrad = () => false;
  function configureTradNorm(fn) {
    getTrad = fn;
  }
  var t2sMap = null;
  var t2sRe = null;
  function buildT2S() {
    t2sMap = /* @__PURE__ */ new Map();
    let cls = "";
    for (let i = 0; i + 1 < T2S_PAIRS.length; i += 2) {
      t2sMap.set(T2S_PAIRS[i], T2S_PAIRS[i + 1]);
      cls += T2S_PAIRS[i];
    }
    t2sRe = new RegExp("[" + cls + "]", "g");
  }
  function toSimplified(s) {
    if (!t2sRe) buildT2S();
    return t2sRe.test(s) ? (t2sRe.lastIndex = 0, s.replace(t2sRe, (c) => t2sMap.get(c) || c)) : s;
  }
  var memoSrc;
  var memoFuzzy;
  var memoTrad;
  var memoOut = "";
  function normMatch(s) {
    const fuzzy = getFuzzy();
    const trad = getTrad();
    if (s === memoSrc && fuzzy === memoFuzzy && trad === memoTrad) return memoOut;
    let t = stripInvisible(toHalfWidth(s)).toLowerCase();
    if (trad) t = toSimplified(t);
    if (fuzzy) t = t.replace(SEP_RE, "");
    memoSrc = s;
    memoFuzzy = fuzzy;
    memoTrad = trad;
    memoOut = t;
    return t;
  }
  var MAX_REGEX_LEN = 1e3;
  function looksCatastrophic(src) {
    return /\((?:[^()]*[*+]|[^()]*\{\d+,\}?)[^()]*\)\s*(?:[*+]|\{\d+,\}?)/.test(src);
  }
  function regexRejectReason(body) {
    if (body.length > MAX_REGEX_LEN) return `模式体超过 ${MAX_REGEX_LEN} 字符`;
    if (looksCatastrophic(body)) return "疑似灾难性回溯（量词套在含无界量词的分组上，如 (a+)+），可能卡死页面";
    return null;
  }
  function ruleLines(lines) {
    if (!Array.isArray(lines)) return [];
    return lines.filter((x) => typeof x === "string");
  }
  function compileLines(lines) {
    const plainParts = [];
    const plainSrc = [];
    const plainNorm = [];
    const regexes = [];
    const regexSrc = [];
    for (const raw of ruleLines(lines)) {
      const line = raw.trim();
      if (!line) continue;
      const m = line.match(/^\/(.*)\/([a-z]*)$/);
      if (m) {
        if (regexRejectReason(m[1])) continue;
        try {
          const flags = (m[2] || "i").replace(/[gy]/g, "");
          regexes.push(new RegExp(m[1], flags.includes("i") ? flags : flags + "i"));
          regexSrc.push(line);
        } catch (e) {
        }
      } else {
        const w = normMatch(line);
        if (w) {
          plainParts.push(escapeRe(w));
          plainSrc.push(line);
          plainNorm.push(w);
        }
      }
    }
    let plain = null;
    if (plainParts.length) {
      try {
        plain = new RegExp(plainParts.join("|"), "i");
      } catch (e) {
      }
    }
    return { plain, regexes, empty: !plain && !regexes.length, plainSrc, plainNorm, regexSrc };
  }
  function regexText(text) {
    const clean = stripInvisible(text);
    return getTrad() ? toSimplified(clean) : clean;
  }
  function textHit(text, matcher) {
    if (!text || !matcher) return false;
    if (matcher.plain && matcher.plain.test(normMatch(text))) return true;
    if (matcher.regexes.length) {
      const t = regexText(text);
      for (const r of matcher.regexes) if (r.test(t)) return true;
    }
    return false;
  }
  function whichHit(text, matcher, exempt) {
    if (!text || !matcher) return null;
    if (matcher.plain) {
      const t = normMatch(text);
      for (let i = 0; i < matcher.plainNorm.length; i++) {
        if (!exempt?.has(matcher.plainNorm[i]) && t.includes(matcher.plainNorm[i])) return matcher.plainSrc[i];
      }
    }
    if (matcher.regexes.length) {
      const t = regexText(text);
      for (let i = 0; i < matcher.regexes.length; i++) {
        if (matcher.regexes[i].test(t)) return matcher.regexSrc[i];
      }
    }
    return null;
  }
  function compileScopedKeywords(lines) {
    const buckets = { all: [], title: [], up: [], part: [] };
    for (const raw of ruleLines(lines)) {
      const line = raw.trim();
      if (!line) continue;
      const m = !line.startsWith("/") && line.match(/^(title|up|part)\s*:\s*(.+)$/i);
      if (m) buckets[m[1].toLowerCase()].push(m[2].trim());
      else buckets.all.push(line);
    }
    return {
      all: compileLines(buckets.all),
      title: compileLines(buckets.title),
      up: compileLines(buckets.up),
      part: compileLines(buckets.part)
    };
  }
  function kwHit(scoped, field, text) {
    if (!scoped || !text) return false;
    return textHit(text, scoped.all) || textHit(text, scoped[field]);
  }
  function kwWhich(scoped, field, text) {
    if (!scoped || !text) return null;
    return whichHit(text, scoped.all) || whichHit(text, scoped[field]);
  }
  function splitRuleInput(raw) {
    const out = [];
    for (const ln of String(raw || "").split("\n")) {
      const s = ln.trim();
      if (!s) continue;
      if (s[0] === "/") {
        out.push(s);
        continue;
      }
      for (const x of s.split(/[,，;；]/)) {
        const v = x.trim();
        if (v) out.push(v);
      }
    }
    return out;
  }

  // src/search.ts
  function searchTerms(href = typeof location !== "undefined" ? location.href : "") {
    if (!href) return [];
    try {
      const u = new URL(href, "https://search.bilibili.com/");
      const kw = (u.searchParams.get("keyword") || "").trim();
      return kw ? kw.split(/\s+/).filter(Boolean) : [];
    } catch (e) {
      return [];
    }
  }
  function isSearchPage() {
    return typeof location !== "undefined" && pageType() === "搜索页";
  }
  function searchBluntReason(info, terms = searchTerms()) {
    if (!terms.length) return null;
    if (!info.searchText) return null;
    const hay = normMatch(info.searchText);
    for (const t of terms) {
      const needle = normMatch(t);
      if (needle && !hay.includes(needle)) return `搜索不相关:${t}`;
    }
    return null;
  }

  // src/subscriptions/store.ts
  var cached = null;
  function invalidateSubStore() {
    cached = null;
  }
  function loadSubStore(fresh = false) {
    if (!fresh && cached) return cached;
    try {
      const parsed = JSON.parse(GM_getValue(SUB_STORE_KEY, "") || "{}");
      cached = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (e) {
      cached = {};
    }
    return cached;
  }
  function saveSubStore(store) {
    try {
      GM_setValue(SUB_STORE_KEY, JSON.stringify(store));
      cached = store;
      return true;
    } catch {
      invalidateSubStore();
      return false;
    }
  }
  function collectSubRules() {
    const store = loadSubStore();
    const merged = {};
    for (const sub of CONFIG.subscriptions || []) {
      if (!sub || !sub.enabled || !sub.url) continue;
      const e = store[sub.url];
      if (!e || !e.ok || !e.rules) continue;
      for (const dim of SUB_DIMS) {
        const arr = e.rules[dim];
        if (!Array.isArray(arr) || !arr.length) continue;
        const path = subRulePath(sub.url, dim);
        const muted = CONFIG.disabled[path];
        if (muted && muted.length) {
          for (const line of arr) if (!isRuleDisabled(path, line)) (merged[dim] = merged[dim] || []).push(line);
        } else {
          (merged[dim] = merged[dim] || []).push(...arr);
        }
      }
    }
    return merged;
  }
  function collectSubRuleEntries() {
    const store = loadSubStore();
    const out = [];
    for (const sub of CONFIG.subscriptions || []) {
      if (!sub || !sub.enabled || !sub.url) continue;
      const e = store[sub.url];
      if (!e || !e.ok || !e.rules) continue;
      for (const dim of SUB_DIMS) {
        const arr = e.rules[dim];
        if (!Array.isArray(arr) || !arr.length) continue;
        for (const line of arr) out.push({ dim, line, url: sub.url });
      }
    }
    return out;
  }
  function installSubSync(onChange) {
    if (typeof GM_addValueChangeListener !== "function") return;
    GM_addValueChangeListener(SUB_STORE_KEY, (_n, _o, _v, remote) => {
      if (!remote) return;
      const previous = cached;
      const next2 = loadSubStore(true);
      const changed = !previous || CONFIG.subscriptions.some(
        ({ enabled, url }) => enabled && JSON.stringify(previous?.[url]?.rules) !== JSON.stringify(next2[url]?.rules)
      );
      onChange(changed);
    });
  }

  // src/rule-dims.ts
  var RULE_DIMS = [
    // —— 视频黑名单（顺序即规则体检/枚举顺序）——
    { key: "block.keywords", scope: "video", field: "keywords", label: "关键词", reasonDim: "关键词", subscribable: true },
    { key: "block.partitions", scope: "video", field: "partitions", label: "视频分区", reasonDim: "分区", subscribable: true },
    { key: "block.upNames", scope: "video", field: "upNames", label: "UP 主名", reasonDim: "UP主", subscribable: true },
    { key: "block.uids", scope: "video", field: "uids", label: "UID", reasonDim: "UID", subscribable: true },
    { key: "block.bvids", scope: "video", field: "bvids", label: "BV 号", reasonDim: "BV", subscribable: true },
    { key: "block.tags", scope: "video", field: "tags", label: "视频标签", reasonDim: "标签", subscribable: true, apiNeeds: "tag" },
    // 组合标签语义太重，不接受订阅下发（与 subscriptions/parse 的 SUB_DIMS 保持一致）
    { key: "block.dualTags", scope: "video", field: "dualTags", label: "组合标签", reasonDim: "双标签", subscribable: false, apiNeeds: "tag" },
    { key: "block.upBio", scope: "video", field: "upBio", label: "UP 主简介关键词", reasonDim: "UP简介", subscribable: true, apiNeeds: "card" },
    // —— 评论黑名单（评论规则不参与订阅）——
    { key: "comment.keywords", scope: "comment", field: "keywords", label: "评论关键词", reasonDim: "评论关键词", subscribable: false },
    { key: "comment.userNames", scope: "comment", field: "userNames", label: "评论者用户名", reasonDim: "评论用户", subscribable: false },
    { key: "comment.uids", scope: "comment", field: "uids", label: "评论者 UID", reasonDim: "评论UID", subscribable: false },
    { key: "comment.userNameKeywords", scope: "comment", field: "userNameKeywords", label: "用户名关键词", reasonDim: "评论昵称词", subscribable: false }
  ];
  var VIDEO_RULE_DIMS = RULE_DIMS.filter((d) => d.scope === "video");
  var COMMENT_RULE_DIMS = RULE_DIMS.filter((d) => d.scope === "comment");

  // src/match/engine.ts
  configureFuzzy(() => CONFIG.fuzzyMatch);
  configureTradNorm(() => CONFIG.tradNorm);
  var SUB_DIM_SET = new Set(SUB_DIMS);
  var isSubDim = (f) => SUB_DIM_SET.has(f);
  function userAndSubLines(dim, sub) {
    const own = activeLines("block." + dim, CONFIG.block[dim]);
    return isSubDim(dim) ? own.concat(ruleLines(sub[dim])) : own;
  }
  function activeLines(path, lines) {
    const arr = ruleLines(lines);
    return CONFIG.disabled[path] ? arr.filter((l) => !isRuleDisabled(path, l)) : arr;
  }
  function compileDualTags(lines) {
    const out = [];
    for (const src of ruleLines(lines)) {
      const parts = src.split("+").map((s) => lc(s.trim())).filter(Boolean);
      if (parts.length >= 2) out.push({ src, parts });
    }
    return out;
  }
  function buildMatchers() {
    const lcSet = (arr) => new Set(ruleLines(arr).map((x) => lc(x)).filter(Boolean));
    const strSet = (arr) => new Set(ruleLines(arr));
    const sub = collectSubRules();
    const u = (dim) => userAndSubLines(dim, sub);
    const blockUidSet = strSet(u("uids"));
    const allowUidSet = strSet(activeLines("allow.uids", CONFIG.allow.uids));
    const allowBvidSet = strSet(activeLines("allow.bvids", CONFIG.allow.bvids));
    const blockTag = compileLines(u("tags"));
    const allowTag = compileLines(activeLines("allow.tags", CONFIG.allow.tags));
    const allowPartition = compileLines(activeLines("allow.partitions", CONFIG.allow.partitions));
    const dualTags = compileDualTags(u("dualTags"));
    const upBio = compileLines(u("upBio"));
    return {
      blockKw: compileScopedKeywords(u("keywords")),
      blockPartition: compileLines(u("partitions")),
      allowKw: compileScopedKeywords(activeLines("allow.keywords", CONFIG.allow.keywords)),
      blockTag,
      dualTags,
      upBio,
      blockUidSet,
      blockBvidSet: new Set(u("bvids")),
      blockUpNameMap: new Map(ruleLines(u("upNames")).map((x) => [lc(x), x.trim()]).filter(([k]) => k)),
      allowUidSet,
      allowUpNameSet: lcSet(activeLines("allow.upNames", CONFIG.allow.upNames)),
      allowBvidSet,
      allowTag,
      allowPartition,
      // 评论区维度（独立编译）
      cmtKw: compileLines(activeLines("comment.keywords", CONFIG.comment.keywords)),
      cmtUserKw: compileLines(activeLines("comment.userNameKeywords", CONFIG.comment.userNameKeywords)),
      cmtUserMap: new Map(
        ruleLines(activeLines("comment.userNames", CONFIG.comment.userNames)).map((x) => [lc(x), x.trim()]).filter(([k]) => k)
      ),
      cmtUidSet: new Set(ruleLines(activeLines("comment.uids", CONFIG.comment.uids)).map((x) => x.trim()).filter(Boolean)),
      cmtAllowUidSet: new Set(ruleLines(activeLines("comment.allowUids", CONFIG.comment.allowUids)).map((x) => x.trim()).filter(Boolean)),
      cmtAllowNameSet: lcSet(activeLines("comment.allowNames", CONFIG.comment.allowNames)),
      // 是否存在 UID 规则：决定扫描时要不要为缺 UID 的卡做昂贵的 innerHTML 兜底解析
      needUid: blockUidSet.size > 0 || allowUidSet.size > 0,
      // API 维度是否需要拉取（含订阅并入的规则）：标签 = 仅当有专门的「视频标签」规则；简介 = 有简介词。
      // 注意：普通关键词只匹配 标题/UP名/分区（本地、免联网），不再隐式触发每张卡的标签请求。
      tagActive: !blockTag.empty || !allowTag.empty,
      upBioActive: !upBio.empty
    };
  }
  var M = buildMatchers();
  var ruleVersion = 0;
  function rebuildRules() {
    M = buildMatchers();
    ruleVersion++;
  }
  function isWhitelisted(info, tags) {
    if (kwHit(M.allowKw, "title", info.title || "")) return true;
    if (info.up && kwHit(M.allowKw, "up", info.up)) return true;
    if (info.partition && kwHit(M.allowKw, "part", info.partition)) return true;
    if (info.up && M.allowUpNameSet.has(lc(info.up))) return true;
    if (info.uid && M.allowUidSet.has(info.uid)) return true;
    if (info.bvid && M.allowBvidSet.has(info.bvid)) return true;
    if (info.partition && textHit(info.partition, M.allowPartition)) return true;
    if (tags && tags.length && tags.some((t) => textHit(t, M.allowTag))) return true;
    return false;
  }
  var SYNC_DIMS = [
    { match: (i) => CONFIG.hideAd && i.isAd ? "广告卡" : null },
    { match: (i) => CONFIG.hideLiveCard && i.isLive ? "直播卡" : null },
    // 内容类型：缺字段 = 不命中（DOM/部分接口没有这些信息）。
    { match: (i) => CONFIG.hidePgc && i.isPgc ? "番剧/影视" : null },
    { match: (i) => CONFIG.hideCourse && i.isCourse ? "课程" : null },
    { match: (i) => CONFIG.hideArticle && i.isArticle ? "专栏/文章" : null },
    { match: (i) => CONFIG.hideVertical && i.isVertical ? "竖屏" : null },
    // 严格搜索：默认关；只看 searchText，拿不到时跳过（DOM 版只剩可见文本，会漏）。
    { match: (i) => CONFIG.searchStrict && isSearchPage() ? searchBluntReason(i) : null },
    {
      match: (i) => {
        if (!i.dynamicType) return null;
        const list = Array.isArray(CONFIG.hideDynamicTypes) ? CONFIG.hideDynamicTypes : [];
        if (!list.includes(i.dynamicType)) return null;
        return "动态类型:" + (DYNAMIC_TYPE_LABELS[i.dynamicType] || i.dynamicType);
      }
    },
    // 数值阈值：每项独立，任一命中即拦（不是「同时满足」）。两端都填 = 区间外屏蔽。
    {
      match: (i) => {
        const b = CONFIG.block;
        if (i.views == null) return null;
        if (b.minViews > 0 && i.views < b.minViews * 1e4) return `播放<${b.minViews}万`;
        if (b.maxViews > 0 && i.views > b.maxViews * 1e4) return `播放>${b.maxViews}万`;
        return null;
      }
    },
    {
      match: (i) => {
        const b = CONFIG.block;
        if (i.likes == null) return null;
        if (b.minLikes > 0 && i.likes < b.minLikes) return `点赞<${b.minLikes}`;
        if (b.maxLikes > 0 && i.likes > b.maxLikes) return `点赞>${b.maxLikes}`;
        return null;
      }
    },
    // 发布时效：只依赖接口 pubdate；DOM 版通常没有该字段，缺字段跳过而不是判 0。
    {
      match: (i) => {
        const b = CONFIG.block;
        if (i.pubdate == null || i.pubdate <= 0) return null;
        const age = (Date.now() / 1e3 - i.pubdate) / 86400;
        if (b.maxAgeDays > 0 && age > b.maxAgeDays) return `发布>${b.maxAgeDays}天`;
        if (b.minAgeDays > 0 && age < b.minAgeDays) return `发布<${b.minAgeDays}天`;
        return null;
      }
    },
    // 营销号/搬运号：高播放却极低赞（点赞率异常）。仅在拿得到点赞数(feed 层)时判定。
    {
      match: (i) => {
        const b = CONFIG.block;
        if (b.spamLikeRatio <= 0 || i.likes == null || !i.views) return null;
        if (i.views < b.spamMinViews * 1e4) return null;
        return i.likes / i.views * 100 < b.spamLikeRatio ? `营销号(赞率<${b.spamLikeRatio}%)` : null;
      }
    },
    // 关键词：标题 / UP名 / 分区任一命中即拦（标签维度在 matchApi 里补判）
    // 关键词命中要说清是**哪一条**词命中的——关键词是规则最多、最容易误伤的维度，
    // 只报「关键词」等于让用户去上百条规则里自己猜。判定仍走 kwHit 的合并正则（热路径不变），
    // 仅在确定命中后再 kwWhich 回查一次（每次拦截一次，不是每张卡一次）。
    {
      match: (i) => {
        if (kwHit(M.blockKw, "title", i.title)) {
          const words = CONFIG.searchMode === "exempt" && isSearchPage() ? searchTerms() : [];
          const omit = words.length ? new Set([...words, words.join(" ")].map(normMatch)) : void 0;
          const hit = whichHit(i.title, M.blockKw.all, omit) || whichHit(i.title, M.blockKw.title, omit);
          if (hit) return "关键词:" + hit;
        }
        const field = i.up && kwHit(M.blockKw, "up", i.up) ? "up" : kwHit(M.blockKw, "part", i.partition) ? "part" : null;
        if (!field) return null;
        const text = field === "up" ? i.up : i.partition;
        const rule = kwWhich(M.blockKw, field, text);
        return rule ? "关键词:" + rule : "关键词";
      }
    },
    { match: (i) => i.partition && textHit(i.partition, M.blockPartition) ? "分区:" + (whichHit(i.partition, M.blockPartition) || i.partition) : null },
    { match: (i) => i.up && M.blockUpNameMap.has(lc(i.up)) ? "UP主:" + M.blockUpNameMap.get(lc(i.up)) : null },
    { match: (i) => i.uid && M.blockUidSet.has(i.uid) ? "UID:" + i.uid : null },
    { match: (i) => i.bvid && M.blockBvidSet.has(i.bvid) ? "BV:" + i.bvid : null },
    {
      match: (i) => {
        const b = CONFIG.block;
        if (i.duration == null) return null;
        if (b.minDuration > 0 && i.duration < b.minDuration) return `时长<${b.minDuration}s`;
        if (b.maxDuration > 0 && i.duration > b.maxDuration) return `时长>${b.maxDuration}s`;
        return null;
      }
    }
  ];
  var API_DIMS = [
    // 点赞数（以及缺失的播放量）：原生 B 站的卡片 DOM 上根本不显示点赞数，DOM 层永远拿到 null，
    // 于是「点赞数低于 N 屏蔽」在已渲染的卡片上毫无反应——用户只会觉得这个设置坏了。
    // 开了「精确过滤」时用视频详情接口把它补上，让这条规则在所有页面都真的生效。
    {
      source: "view",
      needs: "view",
      active: () => {
        const b = CONFIG.block;
        return b.minLikes > 0 || b.maxLikes > 0 || b.spamLikeRatio > 0;
      },
      match: (info, ctx) => {
        const st = ctx.view && ctx.view.stat;
        if (!st) return null;
        const b = CONFIG.block;
        const likes = typeof st.like === "number" ? st.like : null;
        const views = typeof st.view === "number" ? st.view : info.views;
        if (likes == null) return null;
        if (b.minLikes > 0 && likes < b.minLikes) return `点赞<${b.minLikes}`;
        if (b.maxLikes > 0 && likes > b.maxLikes) return `点赞>${b.maxLikes}`;
        if (b.spamLikeRatio > 0 && views && views >= b.spamMinViews * 1e4) {
          if (likes / views * 100 < b.spamLikeRatio) return `营销号(赞率<${b.spamLikeRatio}%)`;
        }
        return null;
      }
    },
    {
      source: "tag",
      needs: "tag",
      active: () => M.tagActive,
      // 含订阅并入的「视频标签」维度
      match: (_info, ctx) => {
        for (const t of ctx.tags) {
          if (!textHit(t, M.blockTag)) continue;
          return "标签:" + (whichHit(t, M.blockTag) || t);
        }
        return null;
      }
    },
    {
      source: "tag",
      needs: "tag",
      active: () => M.dualTags.length > 0,
      match: (_info, ctx) => {
        for (const rule of M.dualTags) {
          if (rule.parts.every((p) => ctx.tags.some((t) => lc(t).includes(p)))) return "双标签:" + rule.src;
        }
        return null;
      }
    },
    {
      source: "view",
      needs: "view",
      active: () => CONFIG.hideCharging,
      match: (_info, ctx) => CONFIG.hideCharging && ctx.view.is_upower_exclusive ? "充电专属" : null
    },
    {
      source: "card",
      needs: "card",
      active: () => CONFIG.block.minUpLevel > 0 || CONFIG.block.minUpFans > 0 || CONFIG.block.minUpAgeDays > 0,
      match: (_info, ctx) => {
        const b = CONFIG.block;
        const card = ctx.card || {};
        const level = card.level_info && typeof card.level_info.current_level === "number" ? card.level_info.current_level : null;
        const fans = typeof card.fans === "number" ? card.fans : null;
        const regtime = typeof card.regtime === "number" && card.regtime > 0 ? card.regtime : null;
        const hits = [];
        let configured = 0;
        let available = 0;
        if (b.minUpLevel > 0) {
          configured++;
          if (level != null) {
            available++;
            if (level < b.minUpLevel) hits.push(`等级${level}<${b.minUpLevel}`);
          }
        }
        if (b.minUpFans > 0) {
          configured++;
          if (fans != null) {
            available++;
            if (fans < b.minUpFans) hits.push(`粉丝${fmtFans(fans)}<${fmtFans(b.minUpFans)}`);
          }
        }
        if (b.minUpAgeDays > 0) {
          configured++;
          if (regtime != null) {
            available++;
            const ageDays = Math.floor(Date.now() / 1e3 - regtime) / 86400;
            if (ageDays < b.minUpAgeDays) hits.push(`注册${Math.max(0, Math.floor(ageDays))}天<${b.minUpAgeDays}`);
          }
        }
        if (!available) return null;
        if (b.upProfileMode !== "any" && available < configured) return null;
        const matched = b.upProfileMode === "any" ? hits.length > 0 : hits.length === configured;
        return matched ? `UP画像(${hits.join("、")})` : null;
      }
    },
    {
      source: "card",
      needs: "card",
      active: () => M.upBioActive,
      // 含订阅并入的简介词
      match: (_info, ctx) => {
        if (M.upBio.empty || !textHit(ctx.sign, M.upBio)) return null;
        const rule = whichHit(ctx.sign, M.upBio);
        return rule ? "UP简介:" + rule : "UP简介";
      }
    }
  ];
  function fmtFans(n) {
    if (n >= 1e4) return (n / 1e4).toFixed(1).replace(/\.0$/, "") + "万";
    return String(n);
  }
  var REASON_RULE_FIELD = {};
  for (const d of VIDEO_RULE_DIMS) REASON_RULE_FIELD[d.reasonDim] = d.field;
  var COMMENT_REASON_FIELD = {};
  for (const d of COMMENT_RULE_DIMS) COMMENT_REASON_FIELD[d.reasonDim] = d.field;
  var COMMENT_FIELD_REASON = {};
  for (const dim of Object.keys(COMMENT_REASON_FIELD)) COMMENT_FIELD_REASON[COMMENT_REASON_FIELD[dim]] = dim;
  function commentRuleKey(field, line) {
    const dim = COMMENT_FIELD_REASON[field];
    const v = line.trim();
    if (!dim || !v) return null;
    return dim + ":" + v;
  }
  function locateCommentRule(reason) {
    const i = reason.indexOf(":");
    if (i <= 0) return null;
    const field = COMMENT_REASON_FIELD[reason.slice(0, i)];
    if (!field) return null;
    const value = reason.slice(i + 1);
    for (const line of ruleLines(CONFIG.comment[field])) {
      if (line.trim() === value) return { field, line };
    }
    return null;
  }
  var locIndex = null;
  var locIndexVer = -1;
  function buildLocIndex() {
    const idx = /* @__PURE__ */ new Map();
    const sub = collectSubRules();
    for (const dim of VIDEO_RULE_DIMS) {
      const field = dim.field;
      for (const line of activeLines("block." + field, CONFIG.block[field])) {
        const key = ruleKeyOf(field, line);
        if (key) idx.set(key, idx.has(key) ? null : { field, line });
      }
      if (!isSubDim(field)) continue;
      for (const line of sub[field] || []) {
        const key = ruleKeyOf(field, line);
        if (key && idx.has(key)) idx.set(key, null);
      }
    }
    return idx;
  }
  function locateRule(reason) {
    const i = reason.indexOf(":");
    if (i <= 0) return null;
    if (!REASON_RULE_FIELD[reason.slice(0, i)]) return null;
    if (!locIndex || locIndexVer !== ruleVersion) {
      locIndex = buildLocIndex();
      locIndexVer = ruleVersion;
    }
    return locIndex.get(reason) || null;
  }
  var FIELD_REASON_DIM = {};
  for (const dim of Object.keys(REASON_RULE_FIELD)) FIELD_REASON_DIM[REASON_RULE_FIELD[dim]] = dim;
  var API_FIELDS = new Set(VIDEO_RULE_DIMS.filter((d) => d.apiNeeds).map((d) => d.field));
  function rulePathOf(ref) {
    if (ref.subUrl) return subRulePath(ref.subUrl, ref.field);
    return (ref.scope === "comment" ? "comment." : "block.") + ref.field;
  }
  function ruleListOf(ref) {
    if (ref.subUrl) return [];
    return ref.scope === "comment" ? CONFIG.comment[ref.field] : CONFIG.block[ref.field];
  }
  function ruleKeyOf(field, line) {
    const dim = FIELD_REASON_DIM[field];
    if (!dim) return null;
    if (field === "uids" || field === "bvids" || field === "dualTags") return line ? dim + ":" + line : null;
    let v = line.trim();
    if (!v) return null;
    if (field === "keywords") {
      const m = !v.startsWith("/") && v.match(/^(?:title|up|part)\s*:\s*(.+)$/i);
      if (m) v = m[1].trim();
      if (!v) return null;
    }
    return dim + ":" + v;
  }
  function enumerateRules() {
    const out = [];
    const subEntries = collectSubRuleEntries();
    const seen = /* @__PURE__ */ new Set();
    for (const field of Object.keys(REASON_RULE_FIELD).map((d) => REASON_RULE_FIELD[d])) {
      const dimOn = !API_FIELDS.has(field) || !!CONFIG.apiFilters;
      const path = "block." + field;
      for (const line of ruleLines(CONFIG.block[field])) {
        const key = ruleKeyOf(field, line);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const disabled = isRuleDisabled(path, line);
        out.push({ key, dim: FIELD_REASON_DIM[field], scope: "video", field, line, own: true, active: dimOn && !disabled, disabled });
      }
      for (const entry of subEntries) {
        if (entry.dim !== field) continue;
        const key = ruleKeyOf(field, entry.line);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const disabled = isRuleDisabled(subRulePath(entry.url, field), entry.line);
        out.push({
          key,
          dim: FIELD_REASON_DIM[field],
          scope: "video",
          field,
          line: entry.line,
          own: false,
          subUrl: entry.url,
          active: dimOn && !disabled,
          disabled
        });
      }
    }
    const cmtOn = !!CONFIG.comment.enabled;
    for (const dim of Object.keys(COMMENT_REASON_FIELD)) {
      const field = COMMENT_REASON_FIELD[dim];
      const path = "comment." + field;
      for (const line of ruleLines(CONFIG.comment[field])) {
        const key = commentRuleKey(field, line);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const disabled = isRuleDisabled(path, line);
        out.push({ key, dim, scope: "comment", field, line, own: true, active: cmtOn && !disabled, disabled });
      }
    }
    return out;
  }
  function matchRule(info) {
    if (CONFIG.searchMode === "off" && isSearchPage() || isWhitelisted(info)) return null;
    for (const d of SYNC_DIMS) {
      const r = d.match(info);
      if (r) return r;
    }
    return null;
  }
  function apiNeeds() {
    let needTag = false;
    let needView = false;
    let needCard = false;
    for (const d of API_DIMS) {
      if (!d.active()) continue;
      if (d.needs === "tag") needTag = true;
      else if (d.needs === "view") needView = true;
      else if (d.needs === "card") needCard = true;
    }
    return { needTag, needView, needCard };
  }
  function apiRulesActive() {
    if (!CONFIG.apiFilters || CONFIG.searchMode === "off" && isSearchPage()) return false;
    const n = apiNeeds();
    return n.needTag || n.needView || n.needCard;
  }
  function buildApiCtx(view2, tags, cardData) {
    const ctx = { tags: tags || [], view: view2 || {}, card: null };
    if (cardData) {
      const c = cardData.card || cardData;
      ctx.card = c;
      ctx.sign = c.sign || "";
    }
    return ctx;
  }
  function matchApi(info, view2, tags, cardData) {
    if (CONFIG.searchMode === "off" && isSearchPage()) return null;
    if (isWhitelisted(info, tags || [])) return null;
    if (view2?.owner && isWhitelisted({ uid: String(view2.owner.mid ?? ""), up: view2.owner.name })) return null;
    const ctx = buildApiCtx(view2, tags, cardData);
    for (const d of API_DIMS) {
      if (d.source === "tag" && !(tags && tags.length)) continue;
      if (d.source === "view" && !view2) continue;
      if (d.source === "card" && !cardData) continue;
      const r = d.match(info, ctx);
      if (r) return r;
    }
    return null;
  }

  // src/block-event.ts
  function makeBlockEvent(reason, info, source) {
    return {
      source,
      reason,
      title: String(info?.title ?? ""),
      up: String(info?.up ?? ""),
      uid: String(info?.uid ?? ""),
      bvid: String(info?.bvid ?? ""),
      link: String(info?.link ?? "")
    };
  }

  // src/stats.ts
  var blockedLog = [];
  var blockedTargets = /* @__PURE__ */ new Map();
  var page = "";
  function clearBlockedTargets() {
    blockedTargets.clear();
    page = location.href;
  }
  function networkCandidates() {
    if (page !== location.href) clearBlockedTargets();
    return Array.from(blockedTargets.values());
  }
  function rememberBlockedTarget(info) {
    if (page !== location.href) clearBlockedTargets();
    const key = info.bvid || (info.uid ? "u:" + info.uid + ":" + info.title : "");
    if (!key) return;
    blockedTargets.set(key, { ...info });
    if (blockedTargets.size > BLOCKED_TARGET_MAX) blockedTargets.delete(blockedTargets.keys().next().value);
  }
  var sessionBlocked = 0;
  function setSessionBlocked(n) {
    sessionBlocked = n;
  }
  var reasonDim = (reason) => {
    const i = reason.indexOf(":");
    return i > 0 ? reason.slice(0, i) : reason;
  };
  function tallyLog() {
    const t = {};
    for (const b of blockedLog) {
      const d = reasonDim(b.reason);
      t[d] = (t[d] || 0) + 1;
    }
    return t;
  }
  function bumpRuleStat(reason) {
    if (reason.indexOf(":") <= 0) return;
    if (!CONFIG.ruleStatsSince) CONFIG.ruleStatsSince = Date.now();
    CONFIG.ruleStats[reason] = (CONFIG.ruleStats[reason] || 0) + 1;
  }
  function logBlockedEvent(event) {
    blockedLog.unshift(event);
    if (blockedLog.length > BLOCKED_LOG_MAX) blockedLog.pop();
  }
  var onRecorded = () => {
  };
  function setStatsListener(fn) {
    onRecorded = fn;
  }
  var notifyQueued = false;
  function notifyBatched() {
    if (notifyQueued) return;
    notifyQueued = true;
    Promise.resolve().then(() => {
      notifyQueued = false;
      try {
        onRecorded();
      } catch (e) {
      }
      scheduleStatsSave();
    });
  }
  function recordBlock(reason, info, source) {
    const event = makeBlockEvent(reason, info, source);
    logBlockedEvent(event);
    if (event.source === "NET") rememberBlockedTarget(info);
    bumpRuleStat(reason);
    sessionBlocked++;
    CONFIG.blockedCount++;
    notifyBatched();
    log(() => `命中 ${reason} ${info && info.up ? info.up + " · " : ""}${info && info.title || "(无标题)"}`);
  }

  // src/net.ts
  var FEED_HOOKS = [
    { re: /\/x\/web-interface\/wbi\/index\/top\/feed\/rcmd/, get: (d) => d && Array.isArray(d.item) ? d.item : null },
    { re: /\/x\/web-interface\/index\/top\/feed\/rcmd/, get: (d) => d && Array.isArray(d.item) ? d.item : null },
    { re: /\/x\/web-interface\/ranking\/v2/, get: (d) => d && Array.isArray(d.list) ? d.list : null },
    { re: /\/x\/web-interface\/popular(\/|\?|$)/, get: (d) => d && Array.isArray(d.list) ? d.list : null },
    { re: /\/x\/web-interface\/archive\/related/, get: (d) => Array.isArray(d) ? d : null },
    // 搜索页：type=视频 时 data.result 直接是视频数组；综合(all/v2) 时 data.result 是分组，取 result_type==='video' 的 data
    {
      re: /\/x\/web-interface\/wbi\/search\/(type|all\/v2)/,
      get: (d) => {
        if (!d || !Array.isArray(d.result)) return null;
        if (d.result.length && d.result[0] && d.result[0].result_type) {
          const g = d.result.find((x) => x.result_type === "video");
          return g && Array.isArray(g.data) ? g.data : null;
        }
        return d.result;
      }
    },
    // 动态流（t.bilibili.com）。此前这是唯一一个完全靠 DOM 兜底的主要页面——DOM 层只能在卡片
    // 画出来之后再隐藏，且抠不到 UID 这类权威字段。接到拦截层后与首页同源同判。
    // 只删 data.items 里的项，不动 offset/has_more：分页游标由 B 站维护，改它会打乱后续加载。
    { re: /\/x\/polymer\/web-dynamic\/v1\/feed\/(all|space)/, get: (d) => d && Array.isArray(d.items) ? d.items : null, norm: normDynamicItem }
  ];
  var memoUrl = null;
  var memoHook = null;
  function findFeedHook(url) {
    if (!url) return null;
    if (url === memoUrl) return memoHook;
    let hit = null;
    for (const h of FEED_HOOKS) {
      if (h.re.test(url)) {
        hit = h;
        break;
      }
    }
    memoUrl = url;
    memoHook = hit;
    return hit;
  }
  var isFeedUrl = (url) => !!findFeedHook(url);
  function filterFeedJson(url, json) {
    if (!json || json.code !== 0 || !json.data) return 0;
    const hook = findFeedHook(url);
    if (!hook) return 0;
    const arr = hook.get(json.data);
    if (!arr || !arr.length) return 0;
    health.feedParsed++;
    health.feedItems += arr.length;
    if (!CONFIG.enabled || CONFIG.reviewMode) return 0;
    let removed = 0;
    for (let i = arr.length - 1; i >= 0; i--) {
      try {
        const info = (hook.norm || normFeedItem)(arr[i]);
        if (!info) continue;
        if (info.likes != null) health.feedLikes++;
        const reason = matchRule(info);
        if (reason) {
          recordBlock(reason, info, "NET");
          arr.splice(i, 1);
          removed++;
        }
      } catch (e) {
        log("拦截层 单项判定异常（已跳过）", e);
      }
    }
    if (removed) log(`拦截层 删除 ${removed} 项 @ ${url.split("?")[0]}`);
    return removed;
  }
  var SIGNED_RE = /[?&]w_rid=/;
  var NET = /* @__PURE__ */ (() => {
    const preFns = [];
    const postFns = [];
    return {
      addPre: (fn) => preFns.push(fn),
      addPost: (fn) => postFns.push(fn),
      hasPre: () => preFns.length > 0,
      rewriteUrl(url) {
        let u = url;
        for (const fn of preFns) {
          try {
            const r = fn(u);
            if (typeof r === "string" && r) u = r;
          } catch (e) {
            logErr("NET.pre", e);
          }
        }
        if (u !== url && SIGNED_RE.test(url)) {
          health.signedSkipped++;
          return url;
        }
        return u;
      },
      runJson(url, json) {
        let removed = 0;
        for (const fn of postFns) {
          try {
            removed += fn(url, json) || 0;
          } catch (e) {
            logErr("NET.post", e);
          }
        }
        return removed;
      }
    };
  })();
  function rewriteRequestUrl(url) {
    return NET.hasPre() ? NET.rewriteUrl(url) : url;
  }
  var RCMD_RE = /\/x\/web-interface\/(wbi\/)?index\/top\/feed\/rcmd/;
  NET.addPost(filterFeedJson);
  NET.addPre((url) => {
    if (!CONFIG.enabled || !CONFIG.boostFeedLoad) return;
    if (RCMD_RE.test(url) && /[?&]ps=\d+/.test(url)) {
      return url.replace(/([?&]ps=)\d+/, "$130");
    }
  });
  function computeFilteredText(url, raw) {
    try {
      const json = JSON.parse(raw);
      return NET.runJson(url, json) ? JSON.stringify(json) : raw;
    } catch (e) {
      return raw;
    }
  }
  function installNetworkHooks() {
    const W = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;
    const RespCtor = W.Response || Response;
    if (typeof W.fetch === "function" && !W.fetch.__bfb) {
      const origFetch = W.fetch;
      const wrapped = function(input, init) {
        let input2 = input;
        if (typeof input === "string") input2 = rewriteRequestUrl(input);
        const url = typeof input2 === "string" ? input2 : input2 && input2.url || "";
        const p = origFetch.call(this, input2, init);
        health.noteRequest(url);
        if (!isFeedUrl(url)) return p;
        const route = location.href;
        health.feedMatched++;
        return p.then(
          (resp) => resp.clone().json().then((json) => {
            if (route !== location.href || !NET.runJson(url, json)) return resp;
            const h = new Headers(resp.headers);
            h.delete("content-encoding");
            h.delete("content-length");
            return new RespCtor(JSON.stringify(json), { status: resp.status, statusText: resp.statusText, headers: h });
          }).catch(() => resp)
        );
      };
      wrapped.__bfb = true;
      try {
        W.fetch = wrapped;
      } catch (e) {
        logErr("installNetworkHooks.fetch", e);
      }
    }
    const XHR = W.XMLHttpRequest;
    if (XHR && XHR.prototype && !XHR.prototype.__bfb) {
      const origOpen = XHR.prototype.open;
      const dText = Object.getOwnPropertyDescriptor(XHR.prototype, "responseText");
      const dResp = Object.getOwnPropertyDescriptor(XHR.prototype, "response");
      XHR.prototype.open = function(method, url, async = true, user, password) {
        const self = this;
        if (self.__bfbHooked) {
          delete self.responseText;
          delete self.response;
          self.__bfbHooked = false;
        }
        self.__bfbText = void 0;
        self.__bfbResp = void 0;
        const url2 = typeof url === "string" ? rewriteRequestUrl(url) : url;
        health.noteRequest(url2);
        if (isFeedUrl(url2)) {
          const route = location.href;
          health.feedMatched++;
          const filteredText = (getRaw) => {
            if (self.__bfbText === void 0) self.__bfbText = route === location.href ? computeFilteredText(url2, getRaw()) : getRaw();
            return self.__bfbText;
          };
          if (dText && dText.get) {
            Object.defineProperty(self, "responseText", {
              configurable: true,
              get() {
                if (self.readyState !== 4) return dText.get.call(self);
                return filteredText(() => dText.get.call(self));
              }
            });
            self.__bfbHooked = true;
          }
          if (dResp && dResp.get) {
            Object.defineProperty(self, "response", {
              configurable: true,
              get() {
                if (self.readyState !== 4) return dResp.get.call(self);
                const rt = self.responseType;
                if (rt === "json") {
                  if (self.__bfbResp === void 0) {
                    const orig = dResp.get.call(self);
                    try {
                      if (route === location.href && orig && typeof orig === "object") NET.runJson(url2, orig);
                      self.__bfbResp = orig;
                    } catch (e) {
                      self.__bfbResp = orig;
                    }
                  }
                  return self.__bfbResp;
                }
                if (rt === "" || rt === "text") {
                  const orig = dResp.get.call(self);
                  return typeof orig === "string" ? filteredText(() => orig) : orig;
                }
                return dResp.get.call(self);
              }
            });
            self.__bfbHooked = true;
          }
        }
        return origOpen.call(this, method, url2, async, user, password);
      };
      XHR.prototype.__bfb = true;
    }
  }

  // src/shadow.ts
  var shadowRoots = /* @__PURE__ */ new Set();
  var commentRoots = /* @__PURE__ */ new Set();
  var onRoot = () => {
  };
  function setShadowRootHandler(fn) {
    onRoot = fn;
    for (const r of shadowRoots) fn(r);
  }
  function addShadowRoot(root) {
    if (!root || shadowRoots.has(root)) return;
    shadowRoots.add(root);
    if (root.host && isCommentTag(root.host.tagName)) commentRoots.add(root);
    onRoot(root);
  }
  function pruneShadowRoots() {
    for (const r of shadowRoots) {
      if (r.host && r.host.isConnected) continue;
      shadowRoots.delete(r);
      commentRoots.delete(r);
    }
  }
  function harvestShadowRoots(root) {
    if (!root || !root.querySelectorAll) return;
    try {
      for (const el2 of root.querySelectorAll("*")) {
        if (el2.shadowRoot && el2.id !== "bfb-overlay-host") addShadowRoot(el2.shadowRoot);
      }
    } catch (e) {
    }
  }

  // src/ui/icons.ts
  var paths = {
    plus: "M5 12h14M12 5v14",
    list: "M9 6h11M9 12h11M9 18h11M4 6h.4M4 12h.4M4 18h.4",
    video: "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M10 9l5 3-5 3Z",
    user: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21c0-8 16-8 16 0",
    check: "M4 12l5 5L20 6",
    arrow: "M9 5l7 7-7 7",
    chat: "M4 4h16q2 0 2 2v10q0 2-2 2H9l-6 3V6q0-2 1-2ZM8 9h8M8 13h5",
    ban: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M6 6l12 12",
    star: "M10 4l2.1 6L18 12l-5.9 2L10 20l-2-6-6-2 6-2ZM19 2v6m-3-3h6",
    shield: "M12 2 3.5 5.5v6C3.5 17 8 20.3 12 22c4-1.7 8.5-5 8.5-10.5v-6L12 2ZM8 11.5l2.8 2.8L16 9",
    search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
    close: "M6 6l12 12M18 6 6 18",
    external: "M13 4h7v7M20 4l-10 10M9 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4",
    sliders: "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0ZM13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0Z",
    grid: "M3 3h7v7H3zM14 3h7v7h-7ZM3 14h7v7H3zM14 14h7v7h-7Z",
    play: "M6 4v16l13-8Z",
    more: "M5 12h.6m6.1 0h.6m6.1 0h.6",
    batch: "M7 3h10q4 0 4 4v10q0 4-4 4H7q-4 0-4-4V7q0-4 4-4ZM7.5 12l3 3 6-6",
    trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
    pause: "M8 5v14M16 5v14",
    warning: "M12 3 2 21h20L12 3ZM12 10v4m0 3v.1"
  };
  function glyph(name) {
    return `<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${paths[name]}"/></svg>`;
  }

  // src/ui/hooks.ts
  var _refreshPanelIfOpen = () => {
  };
  var _openPanel = () => {
  };
  function setPanelHooks(h) {
    if (h.refreshPanelIfOpen) _refreshPanelIfOpen = h.refreshPanelIfOpen;
    if (h.openPanel) _openPanel = h.openPanel;
  }
  function refreshPanelIfOpen() {
    _refreshPanelIfOpen();
  }
  function openPanel(target) {
    _openPanel(target);
  }

  // src/ui/toast.ts
  function updateBadge() {
    let b = document.getElementById("bfb-badge");
    if (!b) {
      b = document.createElement("button");
      b.id = "bfb-badge";
      b.title = "点击打开设置";
      b.onclick = () => openPanel();
      document.body.appendChild(b);
    }
    b.classList.toggle("off", !CONFIG.enabled);
    const degraded = CONFIG.enabled && healthDegraded();
    b.classList.toggle("warn", degraded);
    const label = !CONFIG.enabled ? "已暂停" : degraded ? "请检查过滤状态" : CONFIG.reviewMode ? "审查中" : "过滤中";
    const count = "本次加载命中 " + sessionBlocked + " 次 · 累计 " + CONFIG.blockedCount + " 次";
    b.title = label + " · " + count + " · 打开设置";
    b.setAttribute("aria-label", b.title);
    b.classList.toggle("compact", CONFIG.badgeCompact);
    const icon = !CONFIG.enabled ? "pause" : degraded ? "warning" : "shield";
    if (b.dataset.icon !== icon) {
      b.dataset.icon = icon;
      b.innerHTML = glyph(icon);
      b.appendChild(document.createTextNode(""));
    }
    b.lastChild.nodeValue = CONFIG.badgeCompact ? String(sessionBlocked) : !CONFIG.enabled ? label : "命中 " + sessionBlocked + " · 共 " + CONFIG.blockedCount;
    const status = document.getElementById("bfb-total");
    if (status && status.textContent !== count) status.textContent = count;
    const state = document.getElementById("bfb-state");
    if (state && state.textContent !== label) state.textContent = label;
  }
  function toastContainer() {
    let c = document.getElementById("bfb-toasts");
    if (!c) {
      c = document.createElement("div");
      c.id = "bfb-toasts";
      c.setAttribute("aria-live", "polite");
      document.body.appendChild(c);
    }
    return c;
  }
  var PLAIN_MS = 4e3;
  var ACTION_MS = 8e3;
  var dismissArmed = false;
  function armDismissOnOutsideClick() {
    if (dismissArmed) return;
    dismissArmed = true;
    const onDown = (e) => {
      const c = document.getElementById("bfb-toasts");
      if (!c) return;
      if (e.target instanceof Node && c.contains(e.target)) return;
      c.innerHTML = "";
    };
    document.addEventListener("mousedown", onDown, true);
  }
  function toast(msg, kind = "info", action, ms) {
    const t = document.createElement("div");
    t.className = "bfb-toast" + (kind !== "info" ? " " + kind : "");
    t.title = "点击关闭";
    const span = document.createElement("span");
    span.className = "bfb-toast-msg";
    span.textContent = msg;
    t.appendChild(span);
    const timeout = ms ?? (action ? ACTION_MS : PLAIN_MS);
    const timer = setTimeout(() => t.remove(), timeout);
    const close = () => {
      clearTimeout(timer);
      t.remove();
    };
    t.onclick = close;
    if (action) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "bfb-toast-act";
      b.textContent = action.label;
      b.onclick = (e) => {
        e.stopPropagation();
        close();
        action.onClick();
      };
      t.appendChild(b);
    }
    toastContainer().appendChild(t);
    armDismissOnOutsideClick();
  }

  // src/gm.ts
  function gmRequest(opts) {
    if (typeof GM_xmlhttpRequest !== "function") return false;
    let finished = false;
    const timeout = opts.timeout || 15e3;
    function settle(cb) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      cb();
    }
    const timer = setTimeout(() => settle(() => opts.ontimeout?.()), timeout + 500);
    try {
      GM_xmlhttpRequest({
        ...opts,
        timeout,
        onload: (r) => settle(() => opts.onload?.call(r, r)),
        onerror: (r) => settle(() => opts.onerror?.call(r, r)),
        onabort: () => settle(() => (opts.onabort || opts.ontimeout)?.()),
        ontimeout: () => settle(() => opts.ontimeout?.())
      });
      return true;
    } catch (error) {
      clearTimeout(timer);
      if (finished) throw error;
      finished = true;
      return false;
    }
  }

  // src/events.ts
  var handler = () => {
  };
  function setRulesChangedHandler(fn) {
    handler = fn;
  }
  function emitRulesChanged() {
    handler();
  }

  // src/subscriptions/refresh.ts
  function metaGet(meta, key) {
    if (!meta) return void 0;
    if (meta[key] != null) return meta[key];
    const lk = key.toLowerCase();
    for (const k in meta) if (k.toLowerCase() === lk) return meta[k];
    return void 0;
  }
  function cmpVer(a, b) {
    const pa = String(a).split(".").map((n) => parseInt(n, 10) || 0);
    const pb = String(b).split(".").map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
      const d = (pa[i] || 0) - (pb[i] || 0);
      if (d) return d < 0 ? -1 : 1;
    }
    return 0;
  }
  var DAY_MS = 24 * 36e5;
  function parseExpires(s) {
    const m = String(s ?? "").trim().match(/^(\d+)\s*([hd])?/i);
    if (!m) return DAY_MS;
    const n = Math.max(1, parseInt(m[1], 10) || 1);
    return n * ((m[2] || "d").toLowerCase() === "h" ? 36e5 : DAY_MS);
  }
  var SUB_MAX_LEN = 2 * 1024 * 1024;
  function fetchSubText(url, cb) {
    const sent = gmRequest({
      method: "GET",
      url,
      timeout: 15e3,
      onload: (r) => {
        if (/^content-type:\s*(?:text\/html|application\/xhtml\+xml)\b/im.test(r.responseHeaders || ""))
          return cb(null, "收到网页，请检查订阅原文地址");
        if (!(r.status >= 200 && r.status < 300) || !r.responseText) return cb(null, "HTTP " + r.status);
        if (r.responseText.length > SUB_MAX_LEN) return cb(null, "订阅内容过大（>2MB）");
        cb(r.responseText, null);
      },
      onerror: () => cb(null, "网络错误"),
      ontimeout: () => cb(null, "超时")
    });
    if (!sent) cb(null, "脚本管理器无法发起联网请求，请检查权限");
  }
  function syncSubscription(url, cb) {
    const pending2 = crypto.randomUUID();
    const initial = loadSubStore(true);
    initial[url] = { ...initial[url], pending: pending2 };
    if (!saveSubStore(initial)) return cb?.(false, false);
    fetchSubText(url, (text, err) => {
      const store = loadSubStore(true);
      const prev = store[url];
      if (prev?.pending !== pending2) return cb?.(null, false);
      delete prev.pending;
      const raw = GM_getValue(STORE_KEY, "");
      let active2;
      try {
        const config = raw ? JSON.parse(raw) : CONFIG;
        active2 = config.subscriptions?.some((s) => s.url === url);
      } catch {
        return cb?.(false, false);
      }
      if (!active2) {
        delete store[url];
        saveSubStore(store);
        return cb?.(null, false);
      }
      let next2;
      try {
        if (err || !text) throw new Error(err || "空内容");
        const { meta, rules } = parseSubscription(text);
        const count = SUB_DIMS.reduce((n, d) => n + (rules[d]?.length || 0), 0);
        next2 = { meta, rules, lastSync: Date.now(), ok: true, count, error: null };
      } catch (e) {
        const error = e instanceof SyntaxError ? "JSON 格式错误" : e.message;
        store[url] = { ...prev, error, lastError: Date.now() };
        saveSubStore(store);
        return cb?.(false, false);
      }
      const changed = !prev.ok || JSON.stringify(prev.rules) !== JSON.stringify(next2.rules);
      store[url] = next2;
      if (!saveSubStore(store)) return cb?.(false, false);
      cb?.(true, changed);
      const minV = metaGet(next2.meta, "minScriptVersion");
      if (minV && cmpVer(VERSION, minV) < 0) toast("此订阅建议使用 " + minV + " 或更高版本，当前部分规则可能不生效");
    });
  }
  function refreshSubscriptions(force, done) {
    const store = loadSubStore(true);
    const urls = new Set((CONFIG.subscriptions || []).map((s) => s && s.url).filter(Boolean));
    let pruned = false;
    for (const k of Object.keys(store)) {
      if (!urls.has(k)) {
        delete store[k];
        pruned = true;
      }
    }
    if (pruned) saveSubStore(store);
    const due = (CONFIG.subscriptions || []).filter((s) => {
      if (!s || !s.enabled || !s.url) return false;
      if (force) return true;
      const e = store[s.url];
      if (!e || !e.ok) return true;
      return Date.now() - (e.lastSync || 0) >= parseExpires(metaGet(e.meta, "expires"));
    });
    if (!due.length) return done?.(0, 0);
    let pending2 = due.length;
    let changed = 0;
    let failed = 0;
    due.forEach(
      (s) => syncSubscription(s.url, (ok, updated) => {
        if (updated) changed++;
        if (ok === false) failed++;
        if (--pending2 === 0) {
          if (changed) emitRulesChanged();
          done?.(changed, failed);
        }
      })
    );
  }

  // src/hide.ts
  function hideEl(el2) {
    const h = el2;
    if (!h.__bfbDisp) {
      h.__bfbDisp = { value: h.style.getPropertyValue("display"), priority: h.style.getPropertyPriority("display") };
    }
    h.style.setProperty("display", "none", "important");
  }
  function showEl(el2) {
    const h = el2;
    const saved = h.__bfbDisp;
    h.__bfbDisp = null;
    if (!saved) return;
    if (saved.value) h.style.setProperty("display", saved.value, saved.priority);
    else h.style.removeProperty("display");
  }
  function isHidden(el2) {
    return el2.style.getPropertyValue("display") === "none";
  }

  // src/comments.ts
  function hostOf(root) {
    return root.host;
  }
  function asCommentHost(el2) {
    return el2 && el2.tagName && isCommentTag(el2.tagName) ? el2 : null;
  }
  function cmtCleanMsg(msg, isSub) {
    let s = (msg || "").toString();
    if (isSub) s = s.replace(/^回复\s?@[^@\s:：]+\s?[:：]/, "");
    return s.replace(/@[^@\s]+/g, " ").replace(/(\[[^[\]]+\])+/g, " ").trim();
  }
  var EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE00}-\u{FE0F}\u{1F1E6}-\u{1F1FF}\u200d\u{20E3}]/gu;
  var PUNCT_RE = /[，。！？；：、,.!?;:~～…—"'“”‘’（）()【】《》<>]/;
  function readCmt(host2) {
    const d = host2 && host2.__data || {};
    const member = d.member || {};
    const content = d.content || {};
    const lv = member.level_info && member.level_info.current_level;
    const vipStatus = member.vip && member.vip.vipStatus;
    return {
      uname: ((member.uname || "") + "").trim(),
      mid: d.mid,
      level: typeof lv === "number" ? lv : null,
      like: typeof d.like === "number" ? d.like : null,
      replies: typeof d.rcount === "number" ? d.rcount : null,
      senior: typeof member.is_senior_member === "number" ? !!member.is_senior_member : null,
      noface: (member.avatar || "").endsWith("noface.jpg") && (vipStatus === 0 || vipStatus == null),
      message: (content.message || "") + "",
      members: Array.isArray(content.members) ? content.members : [],
      isUpTop: !!(d.reply_control && d.reply_control.is_up_top),
      upMid: host2 ? host2.__upMid : void 0,
      // B 站组件挂的视频 UP mid（可能缺，缺则 isUp 白名单不生效）
      me: host2 && host2.__user ? host2.__user.uname : void 0
      // 当前登录用户名（可能缺）
    };
  }
  function matchComment(c, isSub) {
    const cc = CONFIG.comment;
    if (cc.allowUp && c.upMid != null && c.mid != null && String(c.mid) === String(c.upMid)) return null;
    if (c.mid != null && M.cmtAllowUidSet.has(String(c.mid))) return null;
    if (c.uname && M.cmtAllowNameSet.has(lc(c.uname))) return null;
    if (cc.allowPin && !isSub && c.isUpTop) return null;
    if (cc.allowMe && c.me && (c.uname === c.me || c.message.includes("@" + c.me))) return null;
    if (c.mid != null && M.cmtUidSet.has(String(c.mid))) return "评论UID:" + String(c.mid);
    if (c.uname) {
      const userRule = M.cmtUserMap.get(lc(c.uname));
      if (userRule) return "评论用户:" + userRule;
      if (textHit(c.uname, M.cmtUserKw)) {
        const rule = whichHit(c.uname, M.cmtUserKw);
        return rule ? "评论昵称词:" + rule : "评论昵称词";
      }
    }
    const clean = cmtCleanMsg(c.message, isSub);
    if (textHit(clean, M.cmtKw)) {
      const rule = whichHit(clean, M.cmtKw);
      return rule ? "评论关键词:" + rule : "评论关键词";
    }
    const len = Array.from(clean).length;
    if (cc.minWords > 0 && len < cc.minWords) return `评论字数<${cc.minWords}`;
    if (cc.minCmtLikes > 0 && c.like != null && c.like < cc.minCmtLikes) return `评论赞<${cc.minCmtLikes}`;
    if (cc.noPunctMinWords > 0 && len >= cc.noPunctMinWords && !PUNCT_RE.test(clean)) {
      return `评论无标点(≥${cc.noPunctMinWords}字)`;
    }
    if (cc.maxCmtReplies > 0 && c.replies != null && c.replies > cc.maxCmtReplies) {
      return `评论回复>${cc.maxCmtReplies}`;
    }
    if (cc.onlySenior && c.senior === false) return "非硬核会员";
    if (cc.minLevel > 0 && c.level != null && c.level < cc.minLevel) return `评论等级<${cc.minLevel}`;
    if (cc.hideNoFace && c.noface) return "默认头像非会员";
    if (cc.hideBot && c.uname && COMMENT_BOTS.has(c.uname)) return "AI机器人";
    if (cc.hideCallBot && c.members.some((m) => !!(m && m.uname && COMMENT_BOTS.has(m.uname)))) return "召唤AI";
    if (cc.hideAd && COMMENT_AD_RE.test(c.message)) return "带货评论";
    if (cc.hideCallOnly && c.message.replace(/@[^@\s]+/g, " ").trim() === "") return "纯@评论";
    if (cc.hideEmojiOnly && clean.replace(EMOJI_RE, "").trim() === "") return "纯表情评论";
    return null;
  }
  function repliesBoxOf(host2) {
    const sr = host2.shadowRoot;
    if (!sr) return null;
    return sr.querySelector("bili-comment-replies-renderer");
  }
  function setRepliesHidden(host2, hidden) {
    const box = repliesBoxOf(host2);
    if (!box) return;
    host2.__bfbCmtReplies = box;
    if (hidden) hideEl(box);
    else showEl(box);
  }
  function renderPlaceholder(ph, host2, reason) {
    const expanded = !!host2.__bfbCmtExpanded;
    const txt = ph.querySelector(".bfb-ph-txt");
    const act = ph.querySelector(".bfb-ph-act");
    if (txt) txt.textContent = (expanded ? "已展开 · " : "已折叠 · ") + displayReason(reason);
    if (act) act.textContent = expanded ? "收起" : "展开";
    ph.style.opacity = expanded ? ".6" : "";
    if (expanded) {
      showEl(host2);
      setRepliesHidden(host2, false);
    } else {
      hideEl(host2);
      setRepliesHidden(host2, true);
    }
  }
  function collapseComment(host2, reason) {
    if (host2.__bfbCmtPh && host2.__bfbCmtPh.isConnected) {
      renderPlaceholder(host2.__bfbCmtPh, host2, reason);
      return;
    }
    const parent = host2.parentNode;
    if (!parent) {
      hideEl(host2);
      setRepliesHidden(host2, true);
      return;
    }
    const ph = document.createElement("div");
    ph.className = "bfb-cmt-ph";
    ph.style.cssText = "display:flex;align-items:center;gap:8px;margin:4px 0;padding:6px 10px;border-radius:8px;background:rgba(251,114,153,.08);border:1px dashed rgba(251,114,153,.45);font-size:12px;color:#9499a0;cursor:pointer;user-select:none;line-height:1.5";
    ph.innerHTML = '<span class="bfb-ph-txt" style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"></span><span class="bfb-ph-act" style="color:#fb7299;flex:none"></span>';
    ph.addEventListener("click", function() {
      host2.__bfbCmtExpanded = !host2.__bfbCmtExpanded;
      renderPlaceholder(ph, host2, reason);
    });
    parent.insertBefore(ph, host2);
    host2.__bfbCmtPh = ph;
    renderPlaceholder(ph, host2, reason);
  }
  function markComment(host2, reason) {
    let mk = host2.__bfbCmtMk;
    if (mk && mk.isConnected) {
      const t = mk.querySelector(".tx");
      if (t) t.textContent = "审查模式 · " + displayReason(reason);
      return;
    }
    const parent = host2.parentNode;
    if (!parent) return;
    mk = document.createElement("div");
    mk.className = "bfb-cmt-mk";
    mk.style.cssText = "display:flex;align-items:center;gap:8px;margin:4px 0;padding:5px 10px;border-radius:8px;background:rgba(251,114,153,.14);border:1px solid rgba(251,114,153,.55);font-size:12px;color:#c2185b;line-height:1.5";
    const tx = document.createElement("span");
    tx.className = "tx";
    tx.style.cssText = "flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap";
    tx.textContent = "审查模式 · " + displayReason(reason);
    mk.appendChild(tx);
    parent.insertBefore(mk, host2);
    host2.__bfbCmtMk = mk;
  }
  function removeCmtMark(host2) {
    if (host2.__bfbCmtMk) {
      try {
        host2.__bfbCmtMk.remove();
      } catch (e) {
      }
      host2.__bfbCmtMk = null;
    }
  }
  function removeCmtPlaceholder(host2) {
    if (host2.__bfbCmtPh) {
      try {
        host2.__bfbCmtPh.remove();
      } catch (e) {
      }
      host2.__bfbCmtPh = null;
    }
  }
  var processComment = safe("processComment", function(host2, isSub) {
    if (host2.__bfbCmtV === ruleVersion) return;
    const c = readCmt(host2);
    if (!c.uname && !c.message) return;
    host2.__bfbCmtV = ruleVersion;
    const reason = matchComment(c, isSub);
    if (reason) {
      if (CONFIG.reviewMode) {
        removeCmtPlaceholder(host2);
        showEl(host2);
        setRepliesHidden(host2, false);
        markComment(host2, reason);
      } else if (CONFIG.comment.collapse) {
        removeCmtMark(host2);
        collapseComment(host2, reason);
      } else if (host2.__bfbCmtExpanded) {
        removeCmtPlaceholder(host2);
        removeCmtMark(host2);
        showEl(host2);
        setRepliesHidden(host2, false);
      } else {
        removeCmtPlaceholder(host2);
        removeCmtMark(host2);
        hideEl(host2);
        setRepliesHidden(host2, true);
      }
      if (!host2.__bfbCmtHit) {
        host2.__bfbCmtHit = true;
        recordBlock(reason, { up: c.uname, uid: c.mid != null ? String(c.mid) : "", title: cmtCleanMsg(c.message, isSub).slice(0, 40) }, "CMT");
      }
    } else {
      removeCmtPlaceholder(host2);
      removeCmtMark(host2);
      showEl(host2);
      setRepliesHidden(host2, false);
      host2.__bfbCmtHit = false;
      host2.__bfbCmtExpanded = false;
    }
  });
  function revertComments() {
    for (const root of shadowRoots) {
      const host2 = hostOf(root);
      if (!host2 || !isCommentTag(host2.tagName)) continue;
      if (host2.__bfbCmtHit || host2.__bfbCmtPh || host2.__bfbCmtMk || isHidden(host2)) {
        removeCmtPlaceholder(host2);
        removeCmtMark(host2);
        showEl(host2);
        setRepliesHidden(host2, false);
        host2.__bfbCmtHit = false;
        host2.__bfbCmtExpanded = false;
        host2.__bfbCmtV = void 0;
      }
    }
  }
  var lastCmtDiag = "";
  function scanComments() {
    health.commentRoots = commentRoots.size;
    health.commentHostSeen = !!document.querySelector("bili-comments");
    if (!CONFIG.enabled || !CONFIG.comment.enabled) {
      revertComments();
      return;
    }
    let cmtHosts = 0;
    for (const root of commentRoots) {
      const host2 = hostOf(root);
      if (!host2 || !host2.isConnected) continue;
      const isSub = COMMENT_TAGS[host2.tagName];
      if (isSub === void 0) continue;
      cmtHosts++;
      processComment(host2, isSub);
    }
    if (CONFIG.debug) {
      const tags = {};
      for (const r of shadowRoots) {
        const h = r && r.host;
        if (h && h.tagName) tags[h.tagName] = (tags[h.tagName] || 0) + 1;
      }
      const sig = JSON.stringify(tags);
      if (sig !== lastCmtDiag) {
        lastCmtDiag = sig;
        log(`评论诊断｜shadowRoot 总数=${shadowRoots.size}｜评论宿主=${cmtHosts}｜各标签计数=`, tags);
      }
    }
  }
  var cmtTimer = null;
  function scheduleCommentScan() {
    if (!CONFIG.comment.enabled) return;
    if (cmtTimer) return;
    cmtTimer = setTimeout(() => {
      cmtTimer = null;
      scanComments();
    }, 300);
  }

  // src/stylehide.ts
  var STYLE_HIDES = [
    {
      id: "bfb-hotsearch-style",
      configKey: "hideHotSearch",
      selector: HOTSEARCH_SELECTORS.join(",")
    },
    {
      id: "bfb-floorbadge-style",
      configKey: "hideFloorBadgeCard",
      selector: FLOOR_BADGE_CARD_SELECTOR
    }
  ];
  function styleHideEnabled(spec) {
    return !!CONFIG.enabled && !!CONFIG[spec.configKey];
  }
  function toggleStyle(doc, id, css, on) {
    let st = doc.getElementById(id);
    if (on) {
      if (!st) {
        if (!doc.head) return;
        st = doc.createElement("style");
        st.id = id;
        doc.head.appendChild(st);
      }
      st.textContent = css;
    } else if (st) {
      st.remove();
    }
  }
  function applyAllStyleHides(doc = document) {
    let applied = 0;
    let matched = 0;
    for (const spec of STYLE_HIDES) {
      const on = styleHideEnabled(spec);
      toggleStyle(doc, spec.id, spec.selector + "{display:none !important}", on);
      if (on) {
        applied++;
        try {
          matched += doc.querySelectorAll(spec.selector).length;
        } catch (e) {
        }
      }
    }
    health.styleHideApplied = applied;
    health.styleHideMatched = matched;
  }

  // src/api.ts
  var VIEW_CACHE_MAX = 800;
  var TAG_CACHE_MAX = 1200;
  var CARD_CACHE_MAX = 800;
  var riskGuard = {
    until: 0,
    strikes: 0,
    blocked() {
      return Date.now() < this.until;
    },
    remaining() {
      return Math.max(0, this.until - Date.now());
    },
    // 任何联网响应都喂进来：风控码→升级退避；正常码→冷却期过后清零。
    note(code) {
      if (code == null || !RISK_CODES.has(code)) {
        if (code === 0 && this.strikes && !this.blocked()) this.strikes = 0;
        return;
      }
      const wasBlocked = this.blocked();
      this.strikes = Math.min(this.strikes + 1, 6);
      const backoff = Math.min(6e4, 2e3 * 2 ** (this.strikes - 1));
      this.until = Date.now() + backoff;
      if (!wasBlocked) {
        logErr("风控熔断", `code ${code}，暂停联网 ${Math.round(backoff / 1e3)}s`);
        toast(`B 站请求受限，暂停相关请求 ${Math.round(backoff / 1e3)} 秒`, "error");
      }
    }
  };
  var API = {
    view: /* @__PURE__ */ new Map(),
    tag: /* @__PURE__ */ new Map(),
    card: /* @__PURE__ */ new Map(),
    queue: [],
    active: 0,
    waiting: false,
    CONCURRENCY: 3,
    DELAY: 120
  };
  function apiPump() {
    if (riskGuard.blocked()) {
      if (!API.waiting) {
        API.waiting = true;
        setTimeout(() => {
          API.waiting = false;
          apiPump();
        }, riskGuard.remaining() + 50);
      }
      return;
    }
    while (API.active < API.CONCURRENCY && API.queue.length) {
      const task = API.queue.shift();
      API.active++;
      task(() => {
        setTimeout(() => {
          API.active--;
          apiPump();
        }, API.DELAY);
      });
    }
  }
  function apiEnqueue(task) {
    API.queue.push(task);
    apiPump();
  }
  function gmGet(url, cb) {
    const sent = gmRequest({
      method: "GET",
      url,
      withCredentials: true,
      timeout: 12e3,
      onload: (r) => {
        try {
          const j = JSON.parse(r.responseText);
          riskGuard.note(j && j.code);
          cb(j);
        } catch (e) {
          cb(null);
        }
      },
      onerror: () => cb(null),
      ontimeout: () => cb(null)
    });
    if (!sent) cb(null);
  }
  var RETRY_AFTER_MS = 3e4;
  var COOLDOWN_MAX = 2e3;
  var cooldown = /* @__PURE__ */ new Map();
  function inCooldown(k) {
    const until = cooldown.get(k);
    if (until === void 0) return false;
    if (Date.now() < until) return true;
    cooldown.delete(k);
    return false;
  }
  var inflight = /* @__PURE__ */ new Map();
  function cachedGet(cache, cap, ns, key, url, pick, cb) {
    if (!key) return cb(null);
    if (cache.has(key)) return cb(cache.get(key));
    if (inCooldown(ns + key)) return cb(null);
    const flightKey = ns + key;
    const waiting = inflight.get(flightKey);
    if (waiting) {
      waiting.push(cb);
      return;
    }
    inflight.set(flightKey, [cb]);
    const settle = (d) => {
      const cbs = inflight.get(flightKey) || [];
      inflight.delete(flightKey);
      for (const f of cbs) {
        try {
          f(d);
        } catch (error) {
          logErr("API 回调", error);
        }
      }
    };
    apiEnqueue((done) => {
      gmGet(url, (j) => {
        const code = j && typeof j.code === "number" ? j.code : null;
        if (code === null || RISK_CODES.has(code)) {
          capMapSet(cooldown, ns + key, Date.now() + RETRY_AFTER_MS, COOLDOWN_MAX);
          settle(null);
        } else {
          const d = code === 0 ? pick(j) : null;
          capMapSet(cache, key, d, cap);
          settle(d);
        }
        done();
      });
    });
  }
  function fetchView(bvid, cb) {
    cachedGet(API.view, VIEW_CACHE_MAX, "v:", bvid, "https://api.bilibili.com/x/web-interface/view?bvid=" + encodeURIComponent(bvid), (j) => j.data, (d) => {
      if (d && d.owner && d.owner.mid && d.owner.name && CONFIG.uidNames[String(d.owner.mid)] === void 0) {
        setUidName(d.owner.mid, d.owner.name);
        scheduleStatsSave();
      }
      cb(d);
    });
  }
  function fetchTags(bvid, cb) {
    cachedGet(
      API.tag,
      TAG_CACHE_MAX,
      "t:",
      bvid,
      "https://api.bilibili.com/x/web-interface/view/detail/tag?bvid=" + encodeURIComponent(bvid),
      (j) => Array.isArray(j.data) ? j.data.map((x) => x.tag_name).filter(Boolean) : null,
      cb
    );
  }
  function fetchCard(mid, cb) {
    cachedGet(API.card, CARD_CACHE_MAX, "c:", mid, "https://api.bilibili.com/x/web-interface/card?mid=" + encodeURIComponent(mid), (j) => j.data, cb);
  }

  // src/rules.ts
  function addEntries(entries) {
    const byArr = /* @__PURE__ */ new Map();
    for (const e of entries) {
      const v = (e.value ? String(e.value) : "").trim();
      if (!v) continue;
      const list = byArr.get(e.arr);
      if (list) list.push(v);
      else byArr.set(e.arr, [v]);
    }
    let n = 0;
    for (const [arr, values] of byArr) n += pushUnique(arr, values);
    if (n) {
      saveConfig();
      emitRulesChanged();
    }
    return n;
  }
  function removeEntries(entries, undo = false) {
    const byArr = /* @__PURE__ */ new Map();
    for (const e of entries) {
      let set = byArr.get(e.arr);
      if (!set) byArr.set(e.arr, set = /* @__PURE__ */ new Set());
      set.add(String(e.value));
    }
    let n = 0;
    for (const [arr, kill] of byArr) {
      let w = 0;
      for (let r = 0; r < arr.length; r++) {
        if (kill.has(String(arr[r]))) n++;
        else arr[w++] = arr[r];
      }
      arr.length = w;
    }
    if (n) {
      saveConfig(undo ? n : 0);
      emitRulesChanged();
    }
    return n;
  }
  var addToList = (arr, value) => addEntries([{ arr, value }]) > 0;
  var removeFromList = (arr, value) => removeEntries([{ arr, value }]) > 0;
  function pushUnique(arr, values) {
    const seen = new Set(arr.map(String));
    let n = 0;
    for (const v of values) {
      const s = String(v);
      if (!seen.has(s)) {
        seen.add(s);
        arr.push(s);
        n++;
      }
    }
    return n;
  }
  function clearLists(...arrs) {
    let n = 0;
    for (const a of arrs) {
      n += a.length;
      a.length = 0;
    }
    if (n) {
      saveConfig();
      emitRulesChanged();
    }
    return n;
  }
  function restoreToList(arr, value, at) {
    const v = (value ? String(value) : "").trim();
    if (!v || arr.map(String).includes(v)) return;
    arr.splice(at >= 0 && at <= arr.length ? at : arr.length, 0, v);
    saveConfig();
    emitRulesChanged();
  }
  function toggleRuleDisabled(path, line) {
    const off = !isRuleDisabled(path, line);
    setRuleDisabled(path, line, off);
    saveConfig();
    emitRulesChanged();
    return off;
  }

  // src/ui/local-actions.ts
  function applyLocal(entries, message, network = false) {
    const added = entries.filter(({ arr, value }) => value && !arr.includes(value));
    if (!added.length || !addEntries(added)) {
      toast("名单中已有该规则，请检查是否已停用");
      return;
    }
    const version2 = ruleVersion;
    const current2 = watchConfig();
    const url = location.href;
    const note = !CONFIG.enabled ? "，恢复过滤后生效" : network ? "，下次加载生效" : "";
    toast(message + note, "success", {
      label: "撤销",
      onClick: () => {
        if (!current2() || ruleVersion !== version2 || location.href !== url || added.some(({ arr, value }) => !arr.includes(value))) {
          toast("页面或规则已变化，请在名单中核对", "warn");
          return;
        }
        removeEntries(added, true);
        refreshPanelIfOpen();
        toast("已撤销本次操作");
      }
    });
    refreshPanelIfOpen();
  }
  function authorAllowed(info) {
    return !!(info.uid && M.allowUidSet.has(info.uid) || info.up && M.allowUpNameSet.has(lc(info.up)));
  }
  function videoAction(info, action, network = false) {
    const video = action === "video" || action === "allowVideo";
    const allow = action === "allowVideo" || action === "allowUp";
    const field = video ? "bvids" : info.uid ? "uids" : "upNames";
    const value = (video ? info.bvid : info.uid || info.up)?.trim();
    if (!value) return toast("信息不足，未更改名单", "warn");
    const scope = allow ? "allow" : "block";
    if (!allow && (video ? isWhitelisted(info) : authorAllowed(info))) {
      return toast("放行规则优先，未添加屏蔽。可先取消放行。", "warn", {
        label: "查看白名单",
        onClick: () => openPanel("allow")
      });
    }
    if (isRuleDisabled(scope + "." + field, value)) {
      return toast("这条规则已停用，请在名单中重新启用", "warn");
    }
    const who = info.up || "UID " + value;
    const message = allow ? video ? "已加入视频白名单" : "已放行此 UP 主的视频 · " + who : video ? "已在本地屏蔽此视频" : "已在本地屏蔽 UP 主 · " + who + (isWhitelisted(info) ? "，本条仍受白名单保护" : "");
    applyLocal([{ arr: CONFIG[scope][field], value }], message, network);
  }
  function commentAction(uid, name, allow) {
    const field = allow ? uid ? "allowUids" : "allowNames" : uid ? "uids" : "userNames";
    if (!allow && (M.cmtAllowUidSet.has(uid) || M.cmtAllowNameSet.has(lc(name)))) {
      return toast("评论白名单优先，未添加屏蔽", "warn", {
        label: "查看评论规则",
        onClick: () => openPanel("comment")
      });
    }
    const value = (uid || name).trim();
    if (!value || isRuleDisabled("comment." + field, value)) return toast("请检查评论名单中的停用规则", "warn");
    applyLocal(
      [{ arr: CONFIG.comment[field], value }],
      (allow ? "已放行评论者 · " : "已屏蔽评论者 · ") + (name || uid)
    );
  }

  // src/dom.ts
  var countedEls = /* @__PURE__ */ new WeakSet();
  function clearVisual(card) {
    showEl(card);
    card.classList.remove("bfb-review");
    const t = card.querySelector(":scope > .bfb-tag");
    if (t) t.remove();
    card.removeAttribute(ATTR_BLOCKED);
    const cell = cellOf(card);
    if (cell !== card) showEl(cell);
  }
  function invalidateReusedCard(element) {
    const card = element.closest("[" + PROCESSED + "]");
    if (!card) return false;
    const previous = cachedCardInfo(card);
    if (!previous || previous.bvid === videoIdOf(card)) return false;
    countedEls.delete(card);
    card.removeAttribute(PROCESSED);
    card.removeAttribute(ATTR_API);
    clearVisual(card);
    return true;
  }
  function markCard(card, reason, info) {
    card.classList.add("bfb-review");
    if (card.querySelector(":scope > .bfb-tag")) return;
    const tag = document.createElement("div");
    tag.className = "bfb-tag";
    const rs = document.createElement("span");
    rs.className = "rs";
    rs.textContent = "审查模式 · " + displayReason(reason);
    tag.appendChild(rs);
    const addPass = (single) => {
      const pass = document.createElement("button");
      pass.textContent = single ? "只放行此视频" : "放行此 UP 主";
      pass.onclick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        videoAction(info, single ? "allowVideo" : "allowUp");
      };
      tag.appendChild(pass);
    };
    if (info.bvid) addPass(true);
    if (info.up || info.uid) addPass(false);
    card.appendChild(tag);
  }
  var gutterBoxes = /* @__PURE__ */ new Set();
  function applyGutterFix(box) {
    box.classList.remove("bfb-gutter-fix");
    box.style.removeProperty("column-gap");
    try {
      const cs = getComputedStyle(box);
      if (!cs.display.includes("flex") || cs.flexWrap !== "wrap") return;
      if (parseFloat(cs.columnGap) > 0) return;
      let gutter = 0;
      let sawZero = false;
      for (const ch of Array.from(box.children)) {
        const m = parseFloat(getComputedStyle(ch).marginRight) || 0;
        if (m > 0) gutter = gutter || m;
        else sawZero = true;
        if (gutter && sawZero) break;
      }
      if (!gutter || !sawZero) return;
      box.style.columnGap = gutter + "px";
      box.classList.add("bfb-gutter-fix");
      log(() => `列间距改由容器提供（${gutter}px），避免隐藏后 nth-child 奇偶错位`);
    } catch (e) {
    }
  }
  var gutterResizeArmed = false;
  function armGutterResize() {
    if (gutterResizeArmed) return;
    gutterResizeArmed = true;
    let t = null;
    window.addEventListener("resize", () => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        t = null;
        for (const box of gutterBoxes) {
          if (!box.isConnected) gutterBoxes.delete(box);
          else applyGutterFix(box);
        }
      }, GUTTER_RECALC_MS);
    });
  }
  function fixParityGutter(box) {
    if (!box || !(box instanceof HTMLElement)) return;
    if (gutterBoxes.has(box)) return;
    gutterBoxes.add(box);
    armGutterResize();
    applyGutterFix(box);
  }
  function hideOnce(card, info) {
    card.setAttribute(PROCESSED, "1");
    blockVideo(card, "手动", info);
    const version2 = ruleVersion;
    const url = location.href;
    return () => {
      if (ruleVersion !== version2 || url !== location.href || !card.isConnected || videoIdOf(card) !== info.bvid) return false;
      clearVisual(card);
      card.removeAttribute(PROCESSED);
      processCard(card);
      return true;
    };
  }
  function blockVideo(card, reason, info) {
    if (CONFIG.reviewMode) {
      markCard(card, reason, info);
    } else {
      const cell = cellOf(card);
      if (!isUnsafeHideTarget(cell)) hideEl(cell);
      hideEl(card);
      fixParityGutter(cell.parentElement);
    }
    card.setAttribute(ATTR_BLOCKED, "1");
    if (countedEls.has(card)) return;
    countedEls.add(card);
    recordBlock(reason, info, "DOM");
  }
  var processCard = safe("processCard", function(card) {
    if (!CONFIG.enabled) return;
    const info = extractCardInfo(card, M.needUid);
    if (!info.title && !info.up && !info.isLive) return;
    card.setAttribute(PROCESSED, "1");
    cacheCardInfo(card, info);
    const hit = matchRule(info);
    if (!hit) log(() => `放行 | 标题:${info.title || "(无)"} | UP:${info.up || "(无)"} | 标签:${info.partition || "(无)"}`);
    if (hit) {
      blockVideo(card, hit, info);
      return;
    }
    if (info.bvid && apiRulesActive() && !isWhitelisted(info)) evaluateApi(card, info);
  });
  function evaluateApi(card, info) {
    if (card.getAttribute(ATTR_API)) return;
    card.setAttribute(ATTR_API, "1");
    const version2 = ruleVersion;
    const route = location.href;
    const valid = () => CONFIG.enabled && CONFIG.apiFilters && version2 === ruleVersion && card.isConnected && route === location.href && cachedCardInfo(card) === info && videoIdOf(card) === info.bvid;
    const need = apiNeeds();
    const needView = need.needView || need.needCard && !info.uid;
    let view2 = null;
    let tags = null;
    let cardData = null;
    let pending2 = 1;
    const finish = () => {
      if (pending2 > 0) return;
      if (!valid() || isWhitelisted(info)) return;
      const hit = matchApi(info, view2, tags, cardData);
      if (hit) blockVideo(card, hit, info);
      else log(`API放行 | ${info.title || ""}`);
    };
    const afterView = () => {
      if (need.needCard && valid()) {
        const mid = info.uid || view2 && view2.owner && view2.owner.mid;
        if (mid) {
          pending2++;
          fetchCard(mid, (c) => {
            cardData = c;
            pending2--;
            finish();
          });
        }
      }
      finish();
    };
    if (needView) {
      pending2++;
      fetchView(info.bvid, (v) => {
        view2 = v;
        pending2--;
        afterView();
      });
    } else {
      afterView();
    }
    if (need.needTag) {
      pending2++;
      fetchTags(info.bvid, (t) => {
        tags = t;
        pending2--;
        finish();
      });
    }
    pending2--;
    finish();
  }
  function queryAllRoots(selector, skipCommentRoots = false) {
    const out = Array.from(document.querySelectorAll(selector));
    for (const r of shadowRoots) {
      if (!r.host || !r.host.isConnected) continue;
      if (skipCommentRoots && commentRoots.has(r)) continue;
      try {
        const found = r.querySelectorAll(selector);
        if (found.length) out.push(...found);
      } catch (e) {
        logErr("queryAllRoots", e);
      }
    }
    return out;
  }
  function scanAll() {
    if (!CONFIG.enabled) return;
    const cards = timed("scan.query", () => queryAllRoots(UNPROCESSED_CARD_SELECTOR, true));
    if (cards.length > health.cardsSeen) health.cardsSeen = cards.length;
    timed(
      "scan.cards",
      () => cards.forEach((card) => {
        if (card.closest && card.closest(SWIPE_BANNER)) return;
        processCard(card);
      })
    );
  }
  function rescanAfterRuleChange() {
    timed("rules.rebuild", rebuildRules);
    applyAllStyleHides();
    queryAllRoots("[" + PROCESSED + "]", true).forEach((el2) => {
      el2.removeAttribute(PROCESSED);
      el2.removeAttribute(ATTR_API);
      clearVisual(el2);
    });
    scanAll();
    scanComments();
  }

  // src/scanner.ts
  var STEADY_THROTTLE_MS = 250;
  var PRUNE_ROOTS_MS = 3e4;
  function createScanScheduler(deps) {
    let firstPaint = true;
    let queued = false;
    const run = () => {
      queued = false;
      deps.scan();
    };
    const request = () => {
      if (queued) return;
      queued = true;
      if (firstPaint) deps.raf(run);
      else deps.timeout(run, STEADY_THROTTLE_MS);
    };
    return {
      request,
      toSteadyState() {
        if (!firstPaint) return;
        firstPaint = false;
      }
    };
  }
  var installed = false;
  function startScanner(onCardRoot) {
    if (installed) return;
    installed = true;
    const scheduler = createScanScheduler({
      scan: scanAll,
      raf: (cb) => typeof requestAnimationFrame === "function" ? requestAnimationFrame(cb) : setTimeout(cb, 0),
      timeout: (cb, ms) => setTimeout(cb, ms)
    });
    const observer = new MutationObserver(
      safe("observer", (muts) => {
        let touched = false;
        for (const m of muts) {
          if (m.type === "attributes") {
            if (m.target instanceof HTMLAnchorElement && invalidateReusedCard(m.target)) touched = true;
            continue;
          }
          if (!m.addedNodes.length) continue;
          if (m.target instanceof Element && m.target.closest("#bfb-panel,#bfb-badge,#bfb-toasts,.bfb-modal-back")) continue;
          if (m.target instanceof Element && m.target !== document.body) invalidateReusedCard(m.target);
          touched = true;
          for (const n of m.addedNodes) {
            const el2 = n;
            if (n.nodeType === 1 && el2.shadowRoot && el2.id !== "bfb-overlay-host") addShadowRoot(el2.shadowRoot);
          }
        }
        if (!touched) return;
        scheduler.request();
      })
    );
    const options = { childList: true, subtree: true, attributeFilter: ["href"] };
    observer.observe(document, options);
    const cmtObserver = new MutationObserver(safe("cmtObserver", () => scheduleCommentScan()));
    setShadowRootHandler((root) => {
      const target = root.host && isCommentTag(root.host.tagName) ? cmtObserver : observer;
      try {
        if (target === observer && root.mode === "open" && root.host.id !== "bfb-overlay-host") onCardRoot?.(root);
        target.observe(root, target === cmtObserver ? { childList: true, subtree: true } : options);
      } catch (e) {
      }
    });
    setInterval(pruneShadowRoots, PRUNE_ROOTS_MS);
    scanAll();
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => scheduler.toSteadyState(), { once: true });
    } else {
      scheduler.toSteadyState();
    }
  }

  // src/ui/menu/locate.ts
  function elementOf(t) {
    return t instanceof Element ? t : null;
  }
  function findCard(e) {
    const path = e.composedPath && e.composedPath() || [];
    for (const node of path) {
      const el2 = elementOf(node);
      if (el2 && el2.matches(VIDEO_CARD_SELECTOR)) return el2;
    }
    const t = elementOf(e.target);
    return t ? t.closest(VIDEO_CARD_SELECTOR) : null;
  }
  function findVideoPageUp(e) {
    if (pageType() !== "播放页") return null;
    const path = e.composedPath && e.composedPath() || [];
    let link2 = null;
    for (const node of path) {
      const el2 = elementOf(node);
      if (!el2) continue;
      if (isCommentTag(el2.tagName) || el2.matches(PAGE_HEADER_SELECTOR)) return null;
      if (!link2 && el2.matches('a[href*="space.bilibili.com"]')) link2 = el2;
    }
    if (!link2) return null;
    const uid = ((link2.getAttribute("href") || "").match(/space\.bilibili\.com\/(\d+)/) || [])[1] || "";
    if (!uid) return null;
    let up = (link2.getAttribute("title") || link2.textContent || "").trim();
    if (!up) {
      const box = link2.closest(VIDEO_PAGE_UP_BOX);
      const nameEl = box && box.querySelector(VIDEO_PAGE_UP_NAME);
      up = (nameEl && (nameEl.getAttribute("title") || nameEl.textContent) || "").trim();
    }
    return { uid, up, bvid: (location.pathname.match(/(BV[0-9A-Za-z]+)/) || [])[1] || "" };
  }
  function findCommentHost(e) {
    const path = e.composedPath && e.composedPath() || [];
    for (const node of path) {
      const host2 = asCommentHost(elementOf(node));
      if (host2) return host2;
    }
    return null;
  }
  var CMT_HEADER_SEL = COMMENT_HEADER_SELECTORS.join(",");
  var CMT_BODY_SEL = COMMENT_BODY_SELECTORS.join(",");
  function commentTargetKind(path) {
    let header = false;
    for (const el2 of path) {
      try {
        if (el2.matches(CMT_BODY_SEL)) return "body";
        if (el2.matches(CMT_HEADER_SEL)) header = true;
      } catch (e) {
      }
    }
    return header ? "header" : "other";
  }
  function commentTargetKindOfEvent(e) {
    const path = e.composedPath && e.composedPath() || [];
    const els = [];
    for (const n of path) {
      const el2 = elementOf(n);
      if (el2) els.push(el2);
    }
    return commentTargetKind(els);
  }

  // src/targets.ts
  function view(bv, signal) {
    return new Promise((resolve) => {
      const cancel = () => resolve(null);
      signal?.addEventListener("abort", cancel, { once: true });
      fetchView(bv, (data) => {
        signal?.removeEventListener("abort", cancel);
        resolve(data);
      });
    });
  }
  async function resolveAccounts(items, current2, signal) {
    const accounts = /* @__PURE__ */ new Map();
    let skipped = 0;
    const checkName = M.allowUpNameSet.size > 0 || !M.allowKw.all.empty || !M.allowKw.up.empty;
    const add = (uid, name, source, automated) => {
      if (!/^[1-9]\d*$/.test(uid) || automated && (checkName && !name || isWhitelisted({ uid, up: name }))) {
        skipped++;
        return;
      }
      if (!accounts.has(uid)) accounts.set(uid, { uid, name, source });
    };
    for (const item of items) {
      if (!current2()) break;
      const automatic = item.source === "已拦截" || item.source === "页面卡片";
      if (automatic && (isWhitelisted(item) || item.current?.() === false || item.source === "已拦截" && !matchRule(item))) {
        skipped++;
        continue;
      }
      const collab = CONFIG.blacklistCollab && !!item.bvid && !item.dynamicType;
      const needName = automatic && checkName && !item.up;
      const data = item.bvid && (!item.uid || collab || needName) ? await view(item.bvid, signal) : null;
      if (!current2()) break;
      const uid = String(item.uid || data?.owner?.mid || "");
      const name = data?.owner?.name || item.up || "";
      if (!uid || needName && !name || data?.owner?.mid && uid !== String(data.owner.mid) || automatic && isWhitelisted({ ...item, uid, up: name })) {
        skipped++;
        continue;
      }
      add(uid, name, item.source, automatic);
      if (collab && Array.isArray(data?.staff)) {
        for (const member of data.staff) add(String(member?.mid || ""), member?.name || "", "合作者", true);
      }
    }
    return { targets: Array.from(accounts.values()), skipped };
  }

  // src/ui/confirm.ts
  var current = null;
  function baseModal(opts, fill) {
    return new Promise((resolve) => {
      if (current) current.close();
      const previous = document.activeElement;
      const back = document.createElement("div");
      back.className = "bfb-modal-back";
      const box = document.createElement("div");
      box.className = "bfb-modal" + (opts.danger ? " danger" : "");
      box.setAttribute("role", "dialog");
      box.setAttribute("aria-modal", "true");
      const title = document.createElement("div");
      title.className = "bfb-modal-title";
      title.textContent = opts.title || "确认操作";
      box.setAttribute("aria-label", title.textContent);
      box.appendChild(title);
      let done = false;
      const ctl = { close: () => settle(null) };
      const settle = (v) => {
        if (done) return;
        done = true;
        document.removeEventListener("keydown", onKey, true);
        back.remove();
        if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
        if (current === ctl) current = null;
        resolve(v);
      };
      let valueGetter = () => null;
      const submit = () => settle(valueGetter());
      const cancel = () => settle(null);
      const onKey = (e) => {
        if (e.isComposing) return;
        e.stopPropagation();
        if (e.key === "Tab") {
          const items = Array.from(box.querySelectorAll("input:enabled,button:enabled,select:enabled"));
          const i = items.indexOf(document.activeElement);
          e.preventDefault();
          items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
        } else if (e.key === "Escape") {
          e.preventDefault();
          cancel();
        } else if (e.key === "Enter") {
          e.preventDefault();
          const el2 = document.activeElement;
          if (el2 instanceof HTMLButtonElement && box.contains(el2)) el2.click();
          else if (!opts.danger && !(el2 instanceof HTMLSelectElement) && box.contains(el2)) submit();
        }
      };
      const filled = fill(box, submit, cancel);
      valueGetter = filled.value;
      back.appendChild(box);
      (document.body || document.documentElement).appendChild(back);
      current = ctl;
      back.onclick = (e) => {
        if (e.target === back) cancel();
      };
      document.addEventListener("keydown", onKey, true);
      if (opts.anchor) {
        back.classList.add("bfb-anchored");
        const r = opts.anchor.getBoundingClientRect();
        const gap = 6;
        const below = r.bottom + gap;
        const top = below + box.offsetHeight <= innerHeight - gap ? below : r.top - gap - box.offsetHeight;
        box.style.left = Math.max(gap, Math.min(r.left, innerWidth - box.offsetWidth - gap)) + "px";
        box.style.top = Math.max(gap, Math.min(top, innerHeight - box.offsetHeight - gap)) + "px";
      }
      (filled.focus || box).focus();
    });
  }
  function mkBtns(opts, submit, cancel) {
    const btns = document.createElement("div");
    btns.className = "bfb-modal-btns";
    const cancelBtn = document.createElement("button");
    cancelBtn.type = "button";
    cancelBtn.className = "bfb-modal-btn ghost";
    cancelBtn.textContent = opts.cancelText || "取消";
    cancelBtn.onclick = cancel;
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "bfb-modal-btn" + (opts.danger ? " danger" : "");
    ok.textContent = opts.okText || "确定";
    ok.onclick = submit;
    btns.append(cancelBtn, ok);
    return { btns, ok: opts.danger ? cancelBtn : ok };
  }
  function confirmModal(message, opts = {}) {
    return baseModal(opts, (box, submit, cancel) => {
      const msg = document.createElement("div");
      msg.className = "bfb-modal-msg";
      msg.textContent = message;
      box.appendChild(msg);
      const { btns, ok } = mkBtns(opts, submit, cancel);
      box.appendChild(btns);
      return { focus: ok, value: () => true };
    }).then((v) => v === true);
  }
  function promptModal(message, opts = {}) {
    return baseModal(opts, (box, submit, cancel) => {
      const msg = document.createElement("div");
      msg.className = "bfb-modal-msg";
      msg.textContent = message;
      box.appendChild(msg);
      const input = document.createElement("input");
      input.type = "text";
      input.className = "bfb-modal-input";
      if (opts.placeholder) input.placeholder = opts.placeholder;
      if (opts.value) input.value = opts.value;
      box.appendChild(input);
      const { btns } = mkBtns(opts, submit, cancel);
      box.appendChild(btns);
      return { focus: input, value: () => input.value };
    });
  }
  function chooseAccounts(targets, note) {
    return baseModal({ title: "确认账号拉黑", danger: true }, (box, submit, cancel) => {
      const msg = document.createElement("div");
      msg.className = "bfb-modal-msg";
      msg.textContent = note;
      const list = document.createElement("div");
      list.className = "bfb-targets";
      const boxes = targets.map((t) => {
        const row = document.createElement("label");
        const check = document.createElement("input");
        check.type = "checkbox";
        check.checked = true;
        row.append(check, " " + (t.name || "") + "  UID " + t.uid + " · " + t.source);
        list.append(row);
        return check;
      });
      const selected = () => targets.filter((_, i) => boxes[i].checked);
      const { btns, ok } = mkBtns({ danger: true }, submit, cancel);
      const apply = btns.lastElementChild;
      const update = () => {
        const count = selected().length;
        apply.disabled = !count;
        apply.textContent = "拉黑 " + count + " 人";
      };
      list.onchange = update;
      update();
      box.append(msg, list, btns);
      return { focus: ok, value: selected };
    });
  }
  function accountProgress(total, stop) {
    const message = document.createElement("div");
    message.className = "bfb-modal-msg";
    message.setAttribute("role", "status");
    const update = (done, paused) => {
      message.textContent = (paused ? "风控暂停" : "拉黑中") + " · " + done + " / " + total;
    };
    update(0, false);
    let finish = () => {
    };
    baseModal({ title: "联合投稿账号" }, (box, submit, cancel) => {
      finish = submit;
      const button = document.createElement("button");
      button.className = "bfb-modal-btn ghost";
      button.textContent = "停止后续请求";
      button.onclick = cancel;
      box.append(message, button);
      return { focus: button, value: () => true };
    }).then((completed) => {
      if (!completed) stop();
    });
    return { update, close: finish };
  }

  // src/blacklist.ts
  var REL_ERR = {
    "-101": "未登录或登录已过期",
    "-111": "登录校验失败，请刷新页面重试",
    "-352": "请求受限，请稍后再试",
    22120: "该用户已在你的黑名单中"
  };
  var relErr = (code) => code == null ? "" : REL_ERR[String(code)] || "";
  function relationModify(uid, act, done) {
    health.blacklistRequests++;
    const csrf = getCookie("bili_jct");
    if (!csrf || !/^[1-9]\d*$/.test(getCookie("DedeUserID"))) {
      health.blacklistFailed++;
      done({ code: -101, msg: "", outcome: "noauth" });
      return;
    }
    const sent = gmRequest({
      timeout: 12e3,
      method: "POST",
      url: "https://api.bilibili.com/x/relation/modify",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      // gaia_source=web_main 贴合当前官方 web 端行为，降低被风控/失败概率
      data: `fid=${encodeURIComponent(uid)}&act=${act}&re_src=11&gaia_source=web_main&csrf=${encodeURIComponent(csrf)}`,
      withCredentials: true,
      onload: (res) => {
        let code = null;
        let msg = "";
        try {
          const j = JSON.parse(res.responseText);
          code = typeof j.code === "number" ? j.code : null;
          msg = j.message || "";
        } catch (e) {
        }
        riskGuard.note(code);
        if (code !== 0 && code !== 22120) health.blacklistFailed++;
        done({ code, msg, outcome: "replied" });
      },
      onerror: failed,
      ontimeout: failed
    });
    function failed() {
      health.blacklistFailed++;
      done({ code: null, msg: "", outcome: "neterr" });
    }
    if (!sent) failed();
  }
  var undoable = /* @__PURE__ */ new Map();
  setUidListListener((uids) => {
    if (!undoable.size) return;
    const current2 = new Set(uids);
    for (const [uid, record] of undoable) {
      if (!current2.has(uid)) record.addedLocal = false;
    }
  });
  var serial = 0;
  var pending = /* @__PURE__ */ new Set();
  var runningBatch = false;
  function accountBusy() {
    return runningBatch || pending.size > 0;
  }
  function canUndo(uid, operation) {
    const record = undoable.get(uid);
    return !!record && record.operation === operation && record.account === getCookie("DedeUserID") && !accountBusy();
  }
  function doBlacklist(uid, upName, cb, quiet = false) {
    if (pending.has(uid) || !/^[1-9]\d*$/.test(uid)) return cb?.(false, null);
    pending.add(uid);
    undoable.delete(uid);
    const account = getCookie("DedeUserID");
    const operation = ++serial;
    relationModify(uid, 5, ({ code, msg, outcome }) => {
      pending.delete(uid);
      if (upName) setUidName(uid, upName);
      const addedLocal = !quiet && addToList(CONFIG.block.uids, uid);
      const result = code === 0 ? "added" : code === 22120 ? "already" : code === null ? "unknown" : "failed";
      const reason = { added: "新拉黑", already: "原已拉黑", failed: "账号拉黑失败", unknown: "账号结果未知" }[result];
      if (result === "added") {
        undoable.set(uid, { operation, addedLocal, account });
        if (undoable.size > BLOCKED_LOG_MAX) undoable.delete(undoable.keys().next().value);
      }
      logBlockedEvent({ ...makeBlockEvent(reason, { uid, up: upName || CONFIG.uidNames[uid] }, "BL"), operation, accountResult: result });
      if (!quiet) {
        const label = upName || uid;
        if (result === "added") toast(
          "已拉黑并在本地屏蔽 " + label,
          "success",
          { label: "撤销", onClick: () => confirmUnblock(uid, operation, upName, cb) }
        );
        else if (result === "already") toast(label + " 已在账号黑名单，已在本地屏蔽", "success");
        else toast((result === "unknown" ? "账号结果未知，请先核对账号黑名单" : outcome === "noauth" ? "未登录" : relErr(code) || msg || reason) + "，已在本地屏蔽 " + label, "warn");
      }
      cb?.(result === "added" || result === "already", code);
    });
  }
  async function confirmUnblock(uid, operation, upName, cb) {
    if (!canUndo(uid, operation)) return toast("此操作已失效或仍有账号操作在执行", "warn");
    const confirm = await confirmModal(
      "撤销对「" + (upName || uid) + "」的拉黑？将从账号黑名单移除，仅移除本次新增且未被删除过的视频 UID 屏蔽。保留原有规则和评论屏蔽。",
      { title: "撤销拉黑", okText: "撤销", danger: true }
    );
    if (confirm) unblockUp(uid, operation, upName, cb);
  }
  function unblockUp(uid, operation, upName, cb) {
    const saved = undoable.get(uid);
    if (!saved || !canUndo(uid, operation)) {
      toast("此操作已失效，请核对账号黑名单", "warn");
      return cb?.(false, null);
    }
    pending.add(uid);
    relationModify(uid, 6, ({ code }) => {
      pending.delete(uid);
      if (code === 0) {
        undoable.delete(uid);
        if (saved.addedLocal) removeFromList(CONFIG.block.uids, uid);
        toast("已撤销拉黑 " + (upName || uid) + (saved.addedLocal ? "" : "，本地规则未变"), "success");
      } else {
        if (code == null) undoable.delete(uid);
        toast((code == null ? "撤销结果未知，请核对账号黑名单" : "撤销失败：" + (relErr(code) || code)) + "，本地规则未变", "warn");
      }
      cb?.(code === 0, code);
    });
  }
  var BL_DELAY = 900;
  var BL_JITTER = 700;
  function doBlacklistMany(targets, cb, onProgress, valid = () => true) {
    const list = [];
    const seen = /* @__PURE__ */ new Set();
    for (const t of targets) {
      const uid = String(t && t.uid || "");
      if (/^[1-9]\d*$/.test(uid) && !seen.has(uid)) {
        seen.add(uid);
        list.push({ uid, name: t && t.name || "" });
      }
    }
    runningBatch = true;
    const startUrl = location.href;
    let added = 0;
    let already = 0;
    let done = 0;
    let i = 0;
    const addedUids = [];
    const alreadyUids = [];
    const failed = [];
    let cancelled = false;
    let finished = false;
    let timer = null;
    const noCsrf = !getCookie("bili_jct");
    const snapshot = (paused) => ({
      done,
      added,
      already,
      ok: added + already,
      fail: failed.length,
      total: list.length,
      paused: !!paused,
      wait: paused ? Math.ceil(riskGuard.remaining() / 1e3) : 0,
      cancelled
    });
    const report = (paused) => onProgress?.(snapshot(paused));
    const finish = () => {
      if (finished) return;
      finished = true;
      runningBatch = false;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (CONFIG.debug && failed.length) {
        const byCode = {};
        failed.forEach((f) => byCode[String(f.code)] = (byCode[String(f.code)] || 0) + 1);
        log("批量拉黑失败按 code 分布：", byCode, failed);
      }
      if (done) {
        const existing = new Set(CONFIG.block.uids);
        for (const { uid } of list.slice(0, done)) {
          if (existing.has(uid)) continue;
          CONFIG.block.uids.push(uid);
          const record = undoable.get(uid);
          if (record) record.addedLocal = true;
        }
        saveConfig();
        emitRulesChanged();
      }
      cb?.({ added, already, addedUids, alreadyUids, failed, total: list.length, done, cancelled });
    };
    const next2 = () => {
      if (location.href !== startUrl || !valid()) cancelled = true;
      if (cancelled || i >= list.length) return finish();
      if (riskGuard.blocked()) {
        report(true);
        timer = setTimeout(next2, riskGuard.remaining() + 50);
        return;
      }
      timer = null;
      const t = list[i++];
      doBlacklist(
        t.uid,
        t.name,
        (_ok, code) => {
          done++;
          if (code === 0) {
            added++;
            addedUids.push(t.uid);
          } else if (code === 22120) {
            already++;
            alreadyUids.push(t.uid);
          } else failed.push({ uid: t.uid, code });
          report(false);
          if (cancelled || i >= list.length) return finish();
          timer = setTimeout(next2, noCsrf ? 0 : BL_DELAY + Math.random() * BL_JITTER);
        },
        true
      );
    };
    if (!list.length) finish();
    else next2();
    return {
      cancel() {
        if (finished) return;
        cancelled = true;
        if (timer) finish();
      }
    };
  }
  var BLACKS_PAGE_SIZE = 50;
  var BLACKS_DELAY = 400;
  var BLACKS_JITTER = 300;
  var BLACKS_RETRY_MAX = 4;
  var BLACKS_MAX_PAGES = 400;
  function importAccountBlacklist(cb, onProgress) {
    const account = getCookie("DedeUserID");
    if (!/^[1-9]\d*$/.test(account)) return cb(null);
    const current2 = () => getCookie("DedeUserID") === account;
    const uids = [];
    const names = {};
    let total = 0;
    let retries = 0;
    const finish = (truncated) => {
      if (!current2()) return cb(null);
      const added = pushUnique(CONFIG.block.uids, uids);
      for (const uid of Object.keys(names)) setUidName(uid, names[uid]);
      if (added || Object.keys(names).length) {
        saveConfig();
        emitRulesChanged();
      }
      cb({ total, fetched: uids.length, added, truncated });
    };
    const page2 = (pn) => {
      if (!current2()) return cb(null);
      if (pn > BLACKS_MAX_PAGES) return finish(true);
      if (riskGuard.blocked()) {
        onProgress?.(uids.length, total, true);
        setTimeout(() => page2(pn), riskGuard.remaining() + 50);
        return;
      }
      const sent = gmRequest({
        method: "GET",
        url: `https://api.bilibili.com/x/relation/blacks?re_version=0&ps=${BLACKS_PAGE_SIZE}&pn=${pn}`,
        withCredentials: true,
        timeout: 12e3,
        onload: (r) => {
          if (!current2()) return cb(null);
          let j = null;
          try {
            j = JSON.parse(r.responseText);
          } catch (e) {
          }
          const code = j && typeof j.code === "number" ? j.code : null;
          riskGuard.note(code);
          if (code !== null && RISK_CODES.has(code)) {
            if (++retries > BLACKS_RETRY_MAX) return finish(true);
            onProgress?.(uids.length, total, true);
            setTimeout(() => page2(pn), riskGuard.remaining() + 50);
            return;
          }
          if (!j || code !== 0 || !j.data || !Array.isArray(j.data.list)) return cb(null);
          retries = 0;
          const list = j.data.list;
          total = typeof j.data.total === "number" ? j.data.total : total;
          for (const it of list) {
            if (!/^[1-9]\d*$/.test(String(it?.mid))) return cb(null);
            const uid = String(it.mid);
            uids.push(uid);
            if (it.uname) names[uid] = String(it.uname);
          }
          onProgress?.(uids.length, total, false);
          if (list.length >= BLACKS_PAGE_SIZE) setTimeout(() => page2(pn + 1), BLACKS_DELAY + Math.random() * BLACKS_JITTER);
          else finish(uids.length < total);
        },
        onerror: () => cb(null),
        ontimeout: () => cb(null)
      });
      if (!sent) cb(null);
    };
    page2(1);
  }

  // src/ui/account-result.ts
  function formatBlockResult(r) {
    const parts = [r.cancelled ? "已停止" : "已完成", "新增拉黑 " + r.added, "已在黑名单 " + r.already];
    let unknown = 0;
    const reasons = /* @__PURE__ */ new Map();
    for (const { code } of r.failed) {
      if (code == null) {
        unknown++;
        continue;
      }
      const reason = REL_ERR[code] || "账号请求失败（" + code + "）";
      reasons.set(reason, (reasons.get(reason) || 0) + 1);
    }
    if (reasons.size) {
      parts.push(
        "失败 " + (r.failed.length - unknown) + "（" + [...reasons].map(([reason, n]) => reason + " × " + n).join("、") + "）"
      );
    }
    if (unknown) parts.push("结果未知 " + unknown + "，请核对账号黑名单");
    if (r.total > r.done) parts.push("未处理 " + (r.total - r.done));
    if (r.failed.length) parts.push("已为处理过的用户添加本地屏蔽规则");
    return parts.join(" · ");
  }

  // src/ui/menu/shared.ts
  var preparing = false;
  async function prepareAccounts(items, note = "", signal) {
    if (preparing || accountBusy()) {
      toast("已有名单正在处理，请完成或停止后再试", "warn");
      return null;
    }
    const synced = watchConfigSync();
    if (!synced()) {
      toast("正在同步其他标签页的设置，请稍后重新核对名单", "warn");
      return null;
    }
    const current2 = watchConfig();
    const version2 = ruleVersion;
    const url = location.href;
    const account = getCookie("DedeUserID");
    const collab = CONFIG.blacklistCollab;
    const valid = () => !signal?.aborted && synced() && version2 === ruleVersion && url === location.href && account === getCookie("DedeUserID") && collab === CONFIG.blacklistCollab;
    preparing = true;
    try {
      const { targets, skipped } = await resolveAccounts(items, valid, signal);
      if (!valid()) return null;
      if (!targets.length) {
        toast("没有可拉黑的目标，已跳过放行、失效或信息不足的记录");
        return null;
      }
      const selected = await chooseAccounts(
        targets,
        "确认后将所选用户加入 B 站账号黑名单。未登录、拉黑失败或结果未知时，仍会在本地屏蔽已处理用户的视频。取消不会更改名单。" + (skipped ? " 已跳过 " + skipped + " 项。" : "") + note
      );
      if (!selected?.length) return null;
      if (!current2() || !valid() || items.some((i) => i.current && !i.current())) {
        toast("页面、账号或规则已变化，请重新核对名单", "warn");
        return null;
      }
      return { selected, valid };
    } finally {
      preparing = false;
    }
  }
  async function blacklistUp(info, refresh, comment = false, source = "手动选择") {
    const plan = await prepareAccounts(
      [{ ...info, source: comment ? "评论" : source }],
      comment ? " 同时屏蔽该用户的评论。撤销拉黑会保留评论屏蔽。" : ""
    );
    if (!plan || !plan.valid()) return;
    const { selected, valid } = plan;
    if (comment) addToList(CONFIG.comment.uids, selected[0].uid);
    if (selected.length === 1) {
      doBlacklist(selected[0].uid, selected[0].name || "", refresh);
    } else {
      const progress = accountProgress(selected.length, () => controller.cancel());
      const controller = doBlacklistMany(
        selected,
        (r) => {
          progress.close();
          toast(formatBlockResult(r), r.failed.length ? "warn" : "success");
          refresh();
        },
        (p) => progress.update(p.done, p.paused),
        valid
      );
    }
  }

  // src/ui/menu/context.ts
  var ctxMenuEl = null;
  function closeCtxMenu() {
    if (ctxMenuEl) {
      ctxMenuEl.remove();
      ctxMenuEl = null;
    }
  }
  function selectedText() {
    const s = window.getSelection && window.getSelection();
    const t = s && s.toString().trim() || "";
    return t.length <= 30 ? t : "";
  }
  function onContextMenu(e) {
    closeCtxMenu();
    if (!CONFIG.enabled || !CONFIG.rightClickBlock || CONFIG.rightClickPages[pageType()] === "off") return;
    if (CONFIG.comment.enabled) {
      const mode = CONFIG.rightClickCommentMode;
      const allowCommentMenu = e.altKey || mode === "any" || mode !== "alt" && commentTargetKindOfEvent(e) === "header";
      if (allowCommentMenu) {
        const cmtHost = findCommentHost(e);
        if (cmtHost) {
          const c = readCmt(cmtHost);
          const citems = [];
          const csel = selectedText();
          if (csel) {
            citems.push({
              label: `屏蔽评论关键词「${csel}」`,
              act: () => applyLocal([{ arr: CONFIG.comment.keywords, value: csel }], "已加入评论关键词")
            });
          }
          if (c.uname) {
            const uid = c.mid != null ? String(c.mid) : "";
            citems.push({
              label: `屏蔽评论用户「${c.uname}」${uid ? "（UID " + uid + "）" : "（按用户名）"}`,
              act: () => commentAction(uid, c.uname, false)
            });
          }
          if (citems.length) {
            e.preventDefault();
            e.stopPropagation();
            closeCtxMenu();
            renderCtxMenu(e, citems);
            return;
          }
        }
      }
    }
    const card = findCard(e);
    const info = card ? extractCardInfo(card, true) : findVideoPageUp(e);
    if (!info || !(info.up || info.uid || info.bvid)) return;
    e.preventDefault();
    e.stopPropagation();
    const items = [];
    const sel = selectedText();
    if (sel)
      items.push({
        label: `屏蔽关键词「${sel}」`,
        act: () => applyLocal([{ arr: CONFIG.block.keywords, value: sel }], "已加入关键词")
      });
    if (card)
      items.push({
        label: "仅隐藏这张",
        icon: "close",
        act: () => {
          const current2 = extractCardInfo(card, true);
          if (!card.isConnected || current2.bvid !== info.bvid || current2.uid !== info.uid || "title" in info && current2.title !== info.title)
            return toast("卡片已变化，请重新选择");
          const undo = hideOnce(card, current2);
          toast(CONFIG.reviewMode ? "仅标记这张卡片" : "已隐藏此卡片，未添加规则", "info", {
            label: "撤销",
            onClick: () => toast(undo() ? "已撤销本次操作" : "页面或规则已变化，请重新核对")
          });
        }
      });
    if (info.bvid)
      items.push({
        label: "屏蔽此视频",
        icon: "video",
        act: () => videoAction(info, "video")
      });
    if (info.up || info.uid) {
      const who = info.up || "UID " + info.uid;
      items.push(
        { label: `本地屏蔽 UP 主「${who}」`, icon: "user", act: () => videoAction(info, "up") },
        { label: "放行此 UP 主", icon: "check", act: () => videoAction(info, "allowUp") },
        { label: "拉黑到 B 站账号…", danger: true, act: () => void blacklistUp(info, refreshPanelIfOpen) }
      );
    }
    items.push({ label: "打开设置面板", icon: "sliders", act: openPanel });
    renderCtxMenu(e, items);
  }
  function renderCtxMenu(e, items) {
    const menu = document.createElement("div");
    menu.id = "bfb-ctxmenu";
    items.forEach((it) => {
      const row = document.createElement("button");
      row.className = "bfb-ctx-item";
      row.innerHTML = glyph(it.icon || "ban");
      row.append(it.label);
      if (it.danger) row.classList.add("danger");
      row.onclick = () => {
        closeCtxMenu();
        it.act();
      };
      menu.appendChild(row);
    });
    document.body.appendChild(menu);
    menu.style.left = Math.max(6, Math.min(e.clientX, window.innerWidth - menu.offsetWidth - 8)) + "px";
    menu.style.top = Math.max(6, Math.min(e.clientY, window.innerHeight - menu.offsetHeight - 10)) + "px";
    ctxMenuEl = menu;
    menu.querySelector("button")?.focus({ preventScroll: true });
  }

  // src/ui/menu/hover.ts
  var host;
  var bar;
  var active = null;
  var next = null;
  var frame = 0;
  function buildOverlay() {
    host = document.createElement("div");
    host.id = "bfb-overlay-host";
    host.style.cssText = "position:fixed;inset:0;z-index:100002;pointer-events:none";
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<style>
    section{position:fixed;pointer-events:auto;background:#20242bef;border:1px solid #ffffff38;color:white;
      border-radius:12px;padding:4px;box-shadow:0 5px 20px #0002;font:13px system-ui}
    section[hidden],div[hidden]{display:none}
    button{font:inherit;cursor:pointer;color:inherit;border:0;background:none;padding:6px 9px;border-radius:8px}
    button:hover,button:focus-visible{background:#ffffff25}
    div button{display:block;width:100%;text-align:left}
    .blk{color:#ffb8bc;border-top:1px solid #ffffff26;border-radius:0}
  </style>
  <section><button class="hidev">屏蔽此视频</button><button class="more" aria-label="更多操作" aria-expanded="false">•••</button>
    <div hidden><button class="local">本地屏蔽 UP 主</button><button class="allow">放行 UP 主</button>
    <button class="blk">拉黑到 B 站账号…</button></div></section>`;
    document.documentElement.appendChild(host);
    const box = root.querySelector("section");
    const more = box.querySelector("div");
    const toggle = box.querySelector("button.more");
    box.onkeydown = (e) => {
      if (e.key === "Escape") hideHoverBtn();
    };
    box.onclick = (e) => {
      e.stopPropagation();
      const btn = e.target;
      if (!active?.isConnected || !CONFIG.enabled || !CONFIG.cardHoverBtn) return hideHoverBtn();
      if (!(btn instanceof HTMLButtonElement)) return;
      if (btn === toggle) {
        more.hidden = !more.hidden;
        toggle.setAttribute("aria-expanded", String(!more.hidden));
        return;
      }
      const info = extractCardInfo(active, true);
      hideHoverBtn();
      if (btn.className === "blk") return void blacklistUp(info, refreshPanelIfOpen);
      videoAction(info, btn.className === "hidev" ? "video" : btn.className === "allow" ? "allowUp" : "up");
    };
    return box;
  }
  function hideHoverBtn() {
    next = active = null;
    if (bar) {
      bar.hidden = true;
      bar.querySelector("div").hidden = true;
      bar.querySelector(".more").setAttribute("aria-expanded", "false");
    }
  }
  function resolveHover() {
    frame = 0;
    const card = next;
    if (card === active) return;
    hideHoverBtn();
    if (!card?.isConnected || !CONFIG.enabled || !CONFIG.cardHoverBtn) return;
    const rect = card.getBoundingClientRect();
    if (rect.width < 80 || rect.height < 60) return;
    active = card;
    bar ||= buildOverlay();
    bar.style.left = Math.max(8, Math.min(innerWidth - 164, rect.left + 8)) + "px";
    bar.style.top = Math.max(8, Math.min(innerHeight - 168, rect.top + 8)) + "px";
    bar.hidden = false;
  }
  function onCardHover(e) {
    if (!CONFIG.enabled || !CONFIG.cardHoverBtn) return hideHoverBtn();
    if (host && e.target === host) return;
    next = findCard(e);
    if (!frame && next !== active) frame = requestAnimationFrame(resolveHover);
  }

  // src/ui/listfilter.ts
  function makeMatcher(query) {
    const q2 = (query || "").trim();
    if (!q2) return null;
    if (q2.length > 2 && q2.startsWith("/") && q2.endsWith("/")) {
      try {
        const re = new RegExp(q2.slice(1, -1), "i");
        return (t) => re.test(t);
      } catch (e) {
      }
    }
    const lc2 = q2.toLowerCase();
    return (t) => t.toLowerCase().indexOf(lc2) >= 0;
  }
  function filterBy(items, query, textsOf) {
    const m = makeMatcher(query);
    if (!m) return items;
    return items.filter((it) => textsOf(it).some((t) => !!t && m(t)));
  }

  // src/ui/field/models.ts
  var nameBudget = 0;
  function showAdded(added, total) {
    if (total === 1) toast(added ? "已添加规则" : "规则已存在");
    else toast(`新增 ${added} 条，跳过 ${total - added} 条`);
  }
  function resetNameBudget() {
    nameBudget = NAME_RESOLVE_MAX;
  }
  var nameFlushTimer = null;
  var NAME_FLUSH_MS = 400;
  function scheduleNameFlush(rerender) {
    if (nameFlushTimer) clearTimeout(nameFlushTimer);
    nameFlushTimer = setTimeout(() => {
      nameFlushTimer = null;
      saveConfig();
      rerender();
    }, NAME_FLUSH_MS);
  }
  function chipModel(arr, groupMode = false, path) {
    return {
      count: () => arr.length,
      entries: () => arr.map((v) => ({ key: v, value: v, arr, path })),
      clear: () => {
        clearLists(arr);
      },
      add: (raw) => {
        if (groupMode) {
          const parts2 = raw.split(/[+,，、\s]+/).map((s) => s.trim()).filter(Boolean);
          if (parts2.length < 2) {
            toast("请至少输入两个标签，例如「旅行 摄影」");
            return false;
          }
          if (addToList(arr, parts2.join("+"))) {
            toast(`已添加组合标签 · ${parts2.join("、")}`);
            return true;
          }
          toast("该规则已存在");
          return false;
        }
        const parts = splitRuleInput(raw);
        if (!parts.length) return false;
        const added = addEntries(parts.map((v) => ({ arr, value: v })));
        showAdded(added, parts.length);
        return true;
      },
      decorate: (entry, chip, txt) => {
        if (groupMode) chip.classList.add("group");
        txt.textContent = groupMode ? String(entry.value).split("+").join(" & ") : entry.value;
      },
      // 可搜文本 = 存的值 + 显示的值（组合标签存 `a+b`、显示 `a & b`，两种写法都得搜得到）。
      texts: (entry) => groupMode ? [String(entry.value), String(entry.value).split("+").join(" & ")] : [String(entry.value)]
    };
  }
  function upModel(names, uids, namePath, uidPath) {
    return {
      people: "mixed",
      count: () => names.length + uids.length,
      entries: () => names.map((v) => ({ key: "n:" + v, value: v, arr: names, uid: false, path: namePath })).concat(uids.map((v) => ({ key: "u:" + v, value: v, arr: uids, uid: true, path: uidPath }))),
      clear: () => {
        clearLists(names, uids);
      },
      add: (raw) => {
        const parts = splitRuleInput(raw);
        if (!parts.length) return false;
        const added = addEntries(parts.map((v) => ({ arr: /^\d+$/.test(v) ? uids : names, value: v })));
        showAdded(added, parts.length);
        return true;
      },
      // UID 条目按数字和解析出的 UP 名都能搜到——用户记得住的是名字，不是一串数字。
      texts: (entry) => entry.uid ? [String(entry.value), CONFIG.uidNames[String(entry.value)] || ""] : [String(entry.value)],
      decorate: (entry, chip, txt, rerender) => {
        if (!entry.uid) {
          txt.textContent = entry.value;
          return;
        }
        const nm = CONFIG.uidNames[String(entry.value)];
        txt.textContent = nm || "UID " + entry.value;
        chip.title = "UID " + entry.value + (nm || !CONFIG.apiFilters ? "" : nameBudget > 0 ? " · 正在查询名称" : " · 暂未查询名称");
        if (!nm && CONFIG.apiFilters && nameBudget > 0) {
          nameBudget--;
          fetchCard(entry.value, (d) => {
            const name = d && d.card && d.card.name;
            if (name) {
              setUidName(entry.value, name);
              scheduleNameFlush(rerender);
            }
          });
        }
      }
    };
  }
  function personModel(arr, path, uid) {
    return {
      ...chipModel(arr, false, path),
      people: uid ? "uid" : "name",
      texts: (entry) => uid ? [String(entry.value), CONFIG.uidNames[entry.value] || ""] : [String(entry.value)],
      decorate: (entry, chip, txt) => {
        txt.textContent = uid ? CONFIG.uidNames[entry.value] || "UID " + entry.value : entry.value;
        if (uid) chip.title = "UID " + entry.value;
      }
    };
  }

  // src/ui/field/actions.ts
  function chooseAction(anchor, label, detail, off, removable) {
    return baseModal({ title: label, anchor }, (box, submit, cancel) => {
      let result = null;
      const close = document.createElement("button");
      close.className = "chip-close";
      close.innerHTML = glyph("close");
      close.setAttribute("aria-label", "关闭");
      close.onclick = cancel;
      box.append(close);
      if (detail && detail !== label) {
        const sub = document.createElement("div");
        sub.className = "chip-detail";
        sub.textContent = detail;
        box.append(sub);
      }
      const action = (key, text, icon) => {
        const b = document.createElement("button");
        b.className = "chip-" + key;
        b.innerHTML = glyph(icon);
        b.append(text);
        b.onclick = () => {
          result = key;
          submit();
        };
        box.append(b);
      };
      if (off !== void 0) action("toggle", off ? "重新启用" : "停用", off ? "play" : "pause");
      if (removable) action("remove", "删除", "trash");
      return { focus: close, value: () => result };
    });
  }

  // src/ui/field/list.ts
  var collapseState = {};
  var fieldMatches = /* @__PURE__ */ new WeakMap();
  function el(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }
  function renderListField(host2, o) {
    const { model, subscription } = o;
    const sec = el("div", (subscription ? "sub-field" : "sec field") + (o.isAllow ? " allow" : ""));
    if (o.fieldKey) sec.dataset.field = o.fieldKey;
    const texts = (entry) => model.texts ? model.texts(entry) : [String(entry.value)];
    fieldMatches.set(sec, (query) => model.entries().some((entry) => texts(entry).some((v) => v.toLowerCase().includes(query))));
    const lab = el("button", "field-head");
    const sectionKey = host2.dataset.tab + ":" + o.label;
    const caret = el("span", "caret");
    caret.innerHTML = glyph("arrow");
    const cnt = el("span", "cnt");
    lab.append(caret, el("span", "lt", o.label), cnt);
    const body = el("div", "field-body");
    sec.append(lab, body);
    const expand = (open) => {
      body.hidden = !open;
      lab.setAttribute("aria-expanded", String(open));
    };
    expand(subscription || !collapseState[sectionKey]);
    lab.onclick = () => {
      expand(!!body.hidden);
      if (!subscription) collapseState[sectionKey] = !!body.hidden;
    };
    if (!subscription) {
      const row = el("div", "addrow");
      const input = el("textarea", "rule-input");
      input.rows = 1;
      input.placeholder = o.placeholder || "输入后点添加";
      input.setAttribute("aria-label", "添加" + o.label);
      if (o.inputTitle) input.title = o.inputTitle;
      const add = el("button", "", "添加");
      row.append(input, add);
      body.append(row);
      if (o.hint) body.append(el("div", "hint", o.hint));
      const resize = () => {
        input.rows = Math.min(4, input.value.split("\n").length);
      };
      input.oninput = resize;
      add.onclick = () => {
        if (!model.add(input.value)) return;
        input.value = "";
        resize();
        resetFilter();
        renderChips();
      };
      input.onkeydown = (e) => {
        if (e.key === "Enter" && !e.isComposing && !e.shiftKey) {
          e.preventDefault();
          add.click();
        }
      };
    }
    const tools = el("div", "chip-tools");
    const search = el("div", "chip-search");
    search.innerHTML = glyph("search");
    const sInput = el("input", "");
    sInput.type = subscription ? "search" : "text";
    sInput.setAttribute("aria-label", "搜索" + o.label);
    const scope = model.people === "name" ? "名称" : model.people ? "名称或 UID" : "本列表";
    sInput.placeholder = `搜索${scope}，支持 /正则/`;
    const clear = el("button", "chip-search-x");
    clear.innerHTML = glyph("close");
    clear.setAttribute("aria-label", "清除搜索");
    search.append(sInput, clear);
    const manageBtn = el("button", "chip-manage");
    tools.append(search);
    if (!subscription) tools.append(manageBtn);
    const bar2 = el("div", "chip-bar");
    const chips = el("div", "chips" + (model.people ? " people" : ""));
    body.append(tools);
    if (!subscription) body.append(bar2);
    body.append(chips);
    let manage = false;
    const selected = /* @__PURE__ */ new Set();
    let visible = [];
    const resetFilter = () => {
      sInput.value = "";
      selected.clear();
      chips.scrollTop = 0;
    };
    sInput.oninput = () => {
      selected.clear();
      chips.scrollTop = 0;
      renderChips();
    };
    clear.onclick = () => {
      resetFilter();
      renderChips();
      sInput.focus();
    };
    manageBtn.onclick = () => {
      manage = !manage;
      selected.clear();
      renderChips();
    };
    const all = el("button", "chip-act");
    const invert = el("button", "chip-act", "反选");
    const remove = el("button", "chip-act danger");
    const wipe = el("button", "chip-act danger");
    bar2.append(all, invert, remove, wipe);
    const updateCount = () => {
      remove.disabled = !selected.size;
      remove.textContent = `删除所选 (${selected.size})`;
    };
    const select = (chip, checked) => {
      chip.classList.toggle("sel", checked);
      chip.setAttribute("aria-checked", String(checked));
    };
    const selectMany = (reverse) => {
      for (const { key } of visible) {
        if (reverse && selected.has(key)) selected.delete(key);
        else selected.add(key);
      }
      chips.querySelectorAll(".chip").forEach((chip, i) => select(chip, selected.has(visible[i].key)));
      updateCount();
    };
    all.onclick = () => selectMany(false);
    invert.onclick = () => selectMany(true);
    const bulkRemove = async (whole) => {
      const rows = whole ? visible : visible.filter((e) => selected.has(e.key));
      if (!rows.length) return;
      const query = sInput.value.trim();
      const clearList = whole && !query;
      const title = clearList ? "清空列表" : whole ? "删除匹配项" : "删除所选";
      const target = clearList ? "全部" : whole ? `匹配「${query}」的` : "选中的";
      const valid = watchConfig();
      if (!await confirmModal(
        `确定删除「${o.label}」中${target} ${rows.length} 条规则？此操作不可撤销。`,
        { title, okText: clearList ? "清空" : "删除", danger: true }
      )) return;
      if (!valid() || !sec.isConnected) return toast("名单已更新，请重新选择", "warn");
      if (clearList) model.clear();
      else removeEntries(rows);
      selected.clear();
      renderChips();
      toast(`已删除 ${rows.length} 条`);
    };
    remove.onclick = () => bulkRemove(false);
    wipe.onclick = () => bulkRemove(true);
    const openActions = async (chip, entry, text, detail, off) => {
      const { arr, value, path } = entry;
      const action = await chooseAction(chip, text, detail, off, !subscription);
      if (!action) return;
      const at = arr.indexOf(value);
      if (!sec.isConnected || at < 0 || path && off !== isRuleDisabled(path, value))
        return toast("名单已更新，请重新选择", "warn");
      const index = Array.prototype.indexOf.call(chips.children, chip);
      if (action === "toggle" && path) toggleRuleDisabled(path, value);
      if (action === "remove" && !subscription && removeFromList(arr, value)) {
        toast(`已删除：${text}`, "info", {
          label: "撤销",
          onClick: () => {
            restoreToList(arr, value, at);
            renderChips();
          }
        });
      }
      renderChips();
      const next2 = chips.querySelectorAll(".chip");
      (next2[Math.min(index, next2.length - 1)] || lab).focus({ preventScroll: true });
    };
    function renderChips() {
      const total = model.count();
      if (!total) {
        manage = false;
        resetFilter();
      }
      const query = sInput.value.trim();
      visible = filterBy(model.entries(), query, texts);
      if (selected.size) {
        const keys = new Set(visible.map((e) => e.key));
        for (const key of selected) if (!keys.has(key)) selected.delete(key);
      }
      cnt.textContent = query ? `${visible.length}/${total}` : String(total || "");
      search.hidden = total <= LIST_SEARCH_MIN && !sInput.value;
      clear.hidden = !sInput.value;
      body.classList.toggle("compact-tools", !!total && search.hidden && !!o.hint);
      tools.hidden = !total || !!subscription && search.hidden;
      manageBtn.innerHTML = manage ? "完成" : glyph("batch") + "批量管理";
      manageBtn.setAttribute("aria-pressed", String(manage));
      bar2.hidden = !manage;
      if (manage) {
        all.textContent = query ? "全选匹配" : "全选";
        wipe.textContent = query ? "删除匹配" : "清空";
        all.disabled = invert.disabled = wipe.disabled = !visible.length;
        updateCount();
      }
      const fragment = document.createDocumentFragment();
      if (!visible.length) fragment.append(el("div", "empty", total ? "没有匹配的规则" : "暂无规则"));
      resetNameBudget();
      const shown = visible.slice(0, CHIP_RENDER_MAX);
      for (const entry of shown) {
        const chip = el("button", "chip");
        const txt = el("span", "chip-text");
        model.decorate(entry, chip, txt, renderChips);
        const text = txt.textContent || String(entry.value);
        const detail = chip.title || (model.people ? "按完整名称匹配" : "");
        const off = entry.path ? isRuleDisabled(entry.path, entry.value) : void 0;
        chip.title = [text, detail !== text && detail, off && "已停用"].filter(Boolean).join(" · ");
        chip.setAttribute("aria-label", chip.title);
        chip.append(txt);
        if (off) {
          chip.classList.add("off");
          chip.append(el("span", "chip-state", "已停用"));
        }
        if (manage) {
          const box = el("span", "chip-check");
          box.innerHTML = glyph("check");
          chip.prepend(box);
          chip.setAttribute("role", "checkbox");
          select(chip, selected.has(entry.key));
          chip.onclick = () => {
            if (!selected.delete(entry.key)) selected.add(entry.key);
            select(chip, selected.has(entry.key));
            updateCount();
          };
        } else {
          const more = el("span", "chip-more");
          more.innerHTML = glyph("more");
          chip.append(more);
          chip.setAttribute("aria-haspopup", "dialog");
          chip.onclick = () => openActions(chip, entry, text, detail, off);
        }
        fragment.append(chip);
      }
      if (visible.length > shown.length) {
        const note = subscription ? "可搜索其余规则。" : `批量操作会影响全部 ${visible.length} 条匹配结果。`;
        fragment.append(el("div", "empty", `仅显示前 ${shown.length} 条。${note}`));
      }
      chips.replaceChildren(fragment);
    }
    renderChips();
    host2.appendChild(sec);
  }

  // src/ui/panel/search.ts
  var aliasTitles = {
    "bfb-health-refresh": "运行状态",
    "bfb-rh-refresh": "规则分析",
    "bfb-spamratio": "低点赞率过滤",
    "bfb-log-toggle": "屏蔽记录",
    "bfb-presets": "预置规则库",
    "bfb-api": "联网过滤",
    "bfb-fuzzy": "模糊匹配",
    "bfb-search-strict": "严格搜索"
  };
  var aliases = {
    "bfb-hoverbtn": "不看这个 悬浮 快捷屏蔽",
    "bfb-log-toggle": "误伤 恢复 找回 撤销 屏蔽记录 放行",
    "bfb-search-mode": "搜不到 搜索豁免 搜索白名单",
    "bfb-presets": "预设 词库 预置",
    "bfb-api": "联网 精确过滤 标签不生效 作者资料 UP画像 作者条件",
    "bfb-fuzzy": "反绕过",
    "bfb-spamratio": "营销号识别",
    "bfb-health-refresh": "运行自检",
    "bfb-rh-refresh": "规则体检",
    "bfb-list-block": "批量拉黑 账号操作",
    "bfb-search-strict": "搜索页钝刀模式 钝刀模式"
  };
  var norm = (s) => toHalfWidth(s).toLowerCase().replace(/\s/g, "");
  function searchPanel(groups, names, query, host2, visit) {
    host2.replaceChildren();
    const word = norm(query);
    if (!word) return 0;
    const results = [];
    for (const [tab, group] of Object.entries(groups)) {
      for (const section of group.querySelectorAll(":scope > .sec")) {
        const title = (section.querySelector(":scope > .field-head .lt")?.textContent || section.querySelector("label, summary")?.textContent || section.querySelector("button")?.textContent || "").trim().replace(/刷新$/, "").trim();
        let hit;
        const add = (target, label, score, filter) => {
          if (!hit || hit.score < score) hit = { tab, title: label, target, score, filter };
        };
        if (section.querySelector("#bfb-api") && ["up画像", "作者条件"].includes(word))
          add(section.querySelector("#bfb-up-level"), "作者条件", 100);
        if (tab === "black" && title === "UP 主" && ["屏蔽up", "屏蔽up主", "屏蔽作者", "本地屏蔽up"].includes(word))
          add(section, "屏蔽 UP 主", 100);
        if (fieldMatches.get(section)?.(query.trim().toLowerCase())) add(section, title + " · " + query, 85, query);
        if (section.id === "bfb-help-syntax" && "使用帮助".includes(word)) add(section, "使用帮助 · 规则语法", 95);
        const plain = norm(title);
        if (plain.includes(word)) add(section, title, plain === word ? 100 : 70);
        for (const control of section.querySelectorAll("[id]")) {
          const alias = aliases[control.id];
          const row = control.closest(".switch,tr") || control;
          const label = (control.getAttribute("aria-label") || row.textContent || "").trim();
          if (alias?.split(" ").some((term) => norm(term) === word))
            add(control, aliasTitles[control.id] || label.slice(0, 32) || title, 95);
          else if (label && norm(label).includes(word)) {
            const parent = control.closest("#bfb-api-body[hidden],#bfb-cmt-body[hidden]");
            add(control, label.slice(0, 38) + (parent ? " · 需先启用" : ""), 60);
          }
        }
        if (!hit && norm(section.textContent || "").includes(word)) add(section, title || "相关设置", 10);
        if (hit) results.push(hit);
      }
    }
    for (const result of results.sort((a, b) => b.score - a.score)) {
      const b = document.createElement("button");
      b.innerHTML = `<small></small><span></span>${glyph("arrow")}`;
      b.querySelector("small").textContent = names.get(result.tab) || "";
      b.querySelector("span").textContent = result.title;
      b.onclick = () => visit(result);
      host2.append(b);
    }
    if (!results.length) host2.textContent = "没有找到结果。试试「误伤」「不看这个」或「搜不到」。";
    return results.length;
  }

  // src/ui/panel/ctx.ts
  function q(root, sel) {
    const el2 = root.querySelector(sel);
    if (!el2) throw new Error("[bfb] 面板模板缺少元素: " + sel);
    return el2;
  }
  var statsRefresh = null;
  function setStatsRefresh(fn) {
    statsRefresh = fn;
  }
  function runStatsRefresh() {
    if (statsRefresh) statsRefresh();
  }
  function hasStatsRefresh() {
    return !!statsRefresh;
  }

  // src/ui/panel/guides.ts
  function wireGuides(ctx) {
    const { groups, go } = ctx;
    function guide(tab, links) {
      const host2 = groups[tab];
      const nav = document.createElement("nav");
      nav.className = "bfb-guide";
      const status = document.createElement("div");
      status.setAttribute("aria-live", "polite");
      nav.append(status);
      for (const [title, selector] of links) {
        const jump = document.createElement("button");
        jump.textContent = title;
        jump.onclick = () => go(tab, selector);
        nav.append(jump);
      }
      host2.prepend(nav);
      return status;
    }
    const api = guide("api", [
      ["数值范围", ".numgrid"],
      ["发布时间", "#bfb-maxage"],
      ["低点赞率", "#bfb-spamratio"],
      ["加载", "#bfb-boost"],
      ["搜索", "#bfb-search-mode"],
      ["联网条件", "#bfb-api"],
      ["标签与简介", ".field"]
    ]);
    const comment = guide("comment", [
      ["过滤条件", "#bfb-cmt"],
      ["屏蔽名单", ".field"],
      ["放行名单", ".allow"]
    ]);
    const switchList = (tab, other, text) => {
      const b = document.createElement("button");
      b.className = "bfb-context";
      b.textContent = text;
      b.onclick = () => go(other);
      groups[tab].prepend(b);
    };
    switchList("black", "allow", "屏蔽未生效？检查白名单 ›");
    switchList("allow", "black", "放行优先于屏蔽 · 返回黑名单 ›");
    const table = q(groups.api, ".numgrid");
    table.querySelectorAll("tr").forEach((row) => {
      row.querySelectorAll("input").forEach((el2, i) => el2.setAttribute("aria-label", row.cells[0].textContent + (i === 0 ? "下限" : "上限")));
    });
    const rangeNote = document.createElement("div");
    rangeNote.className = "stat";
    rangeNote.setAttribute("role", "status");
    table.after(rangeNote);
    const apiNote = document.createElement("div");
    apiNote.className = "stat";
    q(groups.api, "#bfb-api-body").before(apiNote);
    const summary = () => {
      const b = CONFIG.block;
      const search = q(groups.api, "#bfb-search-mode").selectedOptions[0]?.textContent || "";
      const context = groups.base.querySelector("#bfb-search-context");
      if (context) context.textContent = "搜索页 · " + search + " ›";
      const invalid = [
        ["播放量", b.minViews, b.maxViews],
        ["点赞数", b.minLikes, b.maxLikes],
        ["时长", b.minDuration, b.maxDuration],
        ["发布日期", b.minAgeDays, b.maxAgeDays]
      ].filter(([, min, max]) => Number(max) > 0 && Number(min) > Number(max)).map(([title]) => title);
      rangeNote.classList.toggle("danger", invalid.length > 0);
      rangeNote.textContent = invalid.length ? invalid.join("、") + "下限大于上限，可能过滤全部结果，请调整。" : "";
      const ranges = [
        [b.minViews, b.maxViews, "播放量", "万"],
        [b.minLikes, b.maxLikes, "点赞数", ""],
        [b.minDuration, b.maxDuration, "时长", "秒"],
        [b.minAgeDays, b.maxAgeDays, "发布", "天"]
      ].flatMap(
        ([low, high, title, unit]) => low || high ? [String(title) + (low && high ? low + "–" + high : low ? " ≥ " + low : " ≤ " + high) + unit] : []
      );
      if (b.spamLikeRatio) ranges.push("低点赞率过滤");
      api.textContent = (CONFIG.enabled ? "" : "已暂停 · ") + "搜索 · " + search + (CONFIG.searchMode !== "off" && CONFIG.searchStrict ? "（严格）" : "") + (CONFIG.apiFilters ? "　联网过滤已开启" : "　联网过滤已关闭") + (ranges.length ? "\n" + ranges.join(" · ") : "");
      q(groups.api, ".bfb-guide").classList.toggle("invalid", invalid.length > 0);
      if (invalid.length) api.textContent += "\n请修正范围 · " + invalid.join("、");
      apiNote.textContent = CONFIG.apiFilters ? "" : "作者条件、充电专属、标签和简介规则暂不生效。";
      comment.textContent = !CONFIG.comment.enabled ? "评论过滤已关闭 · 已保留名单和条件" : (!CONFIG.enabled ? "全局过滤已暂停" : "评论过滤中") + " · 命中后" + (CONFIG.comment.collapse ? "折叠" : "隐藏");
    };
    groups.api.addEventListener("change", summary);
    groups.comment.addEventListener("change", summary);
    groups.base.addEventListener("change", summary);
    summary();
  }

  // src/ui/panel.styles.ts
  GM_addStyle(`
.bfb-gutter-fix > *{margin-right:0 !important}
.bfb-review{outline:2px solid #fb7299 !important;outline-offset:-2px;border-radius:8px;position:relative !important}
.bfb-tag{position:absolute;top:6px;left:6px;z-index:9;display:flex;align-items:center;gap:6px;background:rgba(251,114,153,.95);color:#fff;border-radius:8px;padding:3px 6px;font-size:11px;font-family:system-ui,Arial;box-shadow:0 2px 6px rgba(0,0,0,.25)}
.bfb-tag .rs{white-space:nowrap;max-width:160px;overflow:hidden;text-overflow:ellipsis}
.bfb-tag button{border:none;border-radius:6px;background:#fff;color:#1b7a3d;font-size:11px;padding:2px 6px;cursor:pointer;white-space:nowrap}
/* 变量限定在脚本自己的界面内，避免改变站点主题。 */
#bfb-panel,#bfb-badge,#bfb-ctxmenu,.bfb-toast,.bfb-modal {
  --bg:#f5f6fa; --card:#fff; --line:#e6e7ee; --fg:#202330; --muted:#626879;
  --accent:#c52b5e; --tint:#ffedf3; --brand:#c72d60; --track:#bdc3cf;
  --good:#08775f; --mint:#e4f7f0; --danger:#b62431;
  font:14px/1.55 system-ui,"PingFang SC","Microsoft YaHei",sans-serif;
  color:var(--fg); color-scheme:light; box-sizing:border-box; overflow-wrap:anywhere;
}
@media (prefers-color-scheme:dark) {
  #bfb-panel,#bfb-badge,#bfb-ctxmenu,.bfb-toast,.bfb-modal {
    --bg:#16171c; --card:#22242c; --line:#353844; --fg:#f0f1f6; --muted:#adb3c4;
    --accent:#ff8aaf; --tint:#452734; --track:#555b6b;
    --good:#6ee2bf; --mint:#163c36; --danger:#ff9c98; color-scheme:dark;
  }
}
:is(#bfb-panel,#bfb-ctxmenu,.bfb-toast,.bfb-modal) *{box-sizing:border-box}
:where(#bfb-panel,#bfb-ctxmenu,.bfb-toast,.bfb-modal) :is(button,input,select,textarea) {
  font:inherit; color:inherit; border:0; margin:0; padding:0; background:transparent; accent-color:var(--accent);
}
:is(#bfb-panel,#bfb-ctxmenu,.bfb-toast,.bfb-modal) :is(button,summary),#bfb-badge {cursor:pointer}
:is(#bfb-panel,#bfb-ctxmenu,.bfb-toast,.bfb-modal) :focus-visible,#bfb-badge:focus-visible {
  outline:2px solid var(--accent); outline-offset:2px;
}
#bfb-badge {
  position:fixed; right:18px; bottom:18px; z-index:99999; display:flex; align-items:center;
  gap:7px; padding:9px 14px; border-radius:24px; border:0; background:var(--brand);
  box-shadow:0 4px 18px #24243921; color:white; font-size:13px; font-weight:600;
}
#bfb-badge.off{background:#596076}
#bfb-badge.warn{background:#a3520a}
#bfb-badge.compact{padding:7px 10px; gap:4px}
#bfb-ctxmenu,.bfb-toast,.bfb-modal{border-radius:14px; background:var(--card); box-shadow:0 10px 44px #14172730; border:1px solid var(--line)}
#bfb-ctxmenu{position:fixed; z-index:100002; padding:6px; max-width:94vw; max-height:94vh; overflow:auto}
#bfb-ctxmenu .bfb-ctx-item{display:block; width:100%; text-align:left; padding:8px 12px; border-radius:8px}
#bfb-ctxmenu .bfb-ctx-item:hover{background:var(--bg); color:var(--accent)}
#bfb-toasts{position:fixed; bottom:72px; right:18px; z-index:100001; display:grid; gap:8px; max-width:min(380px,92vw); pointer-events:none}
@media(min-width:880px){body:has(#bfb-panel.open) #bfb-toasts{right:448px}}
.bfb-toast{display:flex; align-items:center; gap:10px; padding:12px 16px; font-size:13px; border-left:4px solid var(--accent)}
.bfb-toast .bfb-toast-act{pointer-events:auto; flex:none; color:var(--accent); font-weight:600}
.bfb-toast.success{border-left-color:var(--good)}
.bfb-toast.warn{border-left-color:#df8f38}
.bfb-toast.error{border-left-color:var(--danger)}
.bfb-modal-back{position:fixed; inset:0; z-index:100003; background:#11142170; display:grid; place-items:center}
.bfb-modal{width:min(412px,94vw); max-height:90vh; padding:22px; overflow:auto; overscroll-behavior:contain}
.bfb-modal-title{font-weight:700; font-size:17px}
.bfb-modal.danger .bfb-modal-title{color:var(--danger)}
.bfb-modal-msg{white-space:pre-wrap; margin:12px 0; line-height:1.7}
.bfb-modal-btns{display:flex; justify-content:flex-end; gap:10px; margin-top:20px}
.bfb-modal .bfb-modal-btn,#bfb-panel :is(button.act,.addrow button,button.ghost){
  background:var(--brand); color:white; border-radius:8px; font-size:13px; padding:7px 13px; font-weight:550;
}
.bfb-modal .bfb-modal-btn.ghost,#bfb-panel button.ghost{background:var(--bg); color:var(--fg); box-shadow:inset 0 0 0 1px var(--line)}
.bfb-modal .bfb-modal-btn.danger{background:#b52934}
#bfb-panel {
  position:fixed; inset:0 0 0 auto; z-index:100000; width:min(428px,100vw); background:var(--bg);
  overflow:auto; overscroll-behavior:contain; scrollbar-width:thin; padding:0 16px 22px;
  visibility:hidden; transform:translateX(100%); scroll-padding-top:148px; outline:none;
}
#bfb-panel.open{visibility:visible; transform:none; box-shadow:-8px 0 36px #11162a1a}
@media(prefers-reduced-motion:no-preference){
  #bfb-panel.open{transition:transform .18s ease-out}
  #bfb-panel .switch input::after{transition:transform .14s}
}
#bfb-panel .bfb-head{position:sticky; top:0; z-index:4; background:var(--card); margin:0 -16px 16px; padding:16px 18px 0; border-bottom:1px solid var(--line)}
#bfb-panel h2{display:flex; align-items:center; gap:8px; font:700 18px/1.3 system-ui; margin:0 0 14px; color:var(--fg)}
#bfb-panel .bfb-logo,#bfb-panel .status-icon{display:grid; place-items:center; width:32px; height:32px; border-radius:10px; color:white; background:linear-gradient(145deg,#fa759f,#cf275f)}
#bfb-panel .bfb-logo svg,#bfb-panel .status-icon svg{width:21px; height:21px}
#bfb-panel h2 small,#bfb-panel .bfb-finder small{font-size:11px; color:var(--muted); background:var(--bg); padding:3px 6px; border-radius:6px; font-weight:500}
#bfb-panel h2 a,#bfb-panel .x{display:flex; align-items:center; gap:3px; font-size:12px; color:var(--muted); text-decoration:none; font-weight:500}
#bfb-panel .bfb-brand{display:grid;gap:2px;margin-right:auto}
#bfb-panel .bfb-meta{display:flex;gap:8px;align-items:center}
#bfb-panel .bfb-meta small{padding:1px 5px}
#bfb-panel .bfb-meta a:hover{text-decoration:underline}
#bfb-panel h2 a svg{width:14px}
#bfb-panel .x{padding:6px; border-radius:8px; background:var(--bg)}
#bfb-panel .bfb-finder{display:flex; gap:8px; align-items:center; padding:0 12px; height:38px; background:var(--bg); border-radius:10px; color:var(--muted); font-size:13px}
#bfb-panel .bfb-finder small{border-left:1px solid var(--line); border-radius:0; padding:0 0 0 10px; font-size:12px}
#bfb-panel .bfb-finder input{flex:1; min-width:0; color:var(--fg); outline:none}
#bfb-panel .bfb-finder:focus-within{outline:2px solid var(--accent)}
#bfb-panel.finding .bfb-head{padding-bottom:15px}
#bfb-panel .tool-links{display:flex; flex-wrap:wrap; gap:6px}
#bfb-panel .tool-links button{flex:1 0 22%}
#bfb-panel .tool-links button:nth-child(-n+3){flex-basis:30%}
#bfb-panel .tool-links button{background:var(--card); border:1px solid var(--line); padding:7px 0; font-size:13px; border-radius:8px}
#bfb-panel .tool-links button:hover{color:var(--accent); border-color:currentColor}
#bfb-panel.finding :is(h3,.tool-links){display:none}
#bfb-panel #bfb-list-block,#bfb-panel #bfb-reset{color:var(--danger)}
#bfb-panel #bfb-log-toggle{margin-left:auto}
#bfb-panel .numgrid .u{margin-left:5px; color:var(--muted)}
.bfb-modal .bfb-targets{max-height:35vh; overflow:auto; overscroll-behavior:contain; background:var(--bg); border-radius:10px; padding:6px 12px}
.bfb-modal .bfb-targets label{display:flex; align-items:center; gap:10px; padding:9px 0; cursor:pointer}
.bfb-modal .bfb-targets input{flex:none; width:16px; height:16px}
.bfb-modal .bfb-modal-btn:disabled{cursor:default; opacity:.5}
.bfb-modal .bfb-modal-btn{min-width:76px}
#bfb-panel .switch input[type=checkbox]:focus-visible{outline:2px solid var(--accent)}
#bfb-panel .tabs{display:flex; margin-top:6px; justify-content:space-between}
#bfb-panel .tab{padding:11px 3px; font-size:14px; color:var(--muted); border-bottom:3px solid transparent}
#bfb-panel .tab.active{border-color:var(--accent); color:var(--accent); font-weight:650}
#bfb-panel .bfb-group{display:none}
#bfb-panel .bfb-group.active{display:block}
#bfb-panel h3{font-size:13px; font-weight:500; margin:20px 4px 8px; color:var(--muted)}
#bfb-panel .sec{background:var(--card); margin:12px 0; border-radius:14px; border:1px solid var(--line); padding:15px 17px}
#bfb-panel .sec>label:not(.switch){display:flex; align-items:center; gap:8px; font-size:15px; font-weight:650}
#bfb-panel .sec>label svg{color:var(--accent)}
#bfb-panel .switch{display:flex; align-items:center; flex-wrap:wrap; gap:8px; padding:8px 0; cursor:pointer; font-size:14px; font-weight:400}
#bfb-panel .switch small{font-size:12px; color:var(--muted)}
#bfb-panel .switch input[type=checkbox] {
  appearance:none; cursor:pointer; flex:none; border-radius:16px; width:36px; height:21px; background:var(--track); padding:3px;
}
#bfb-panel .switch input[type=checkbox]::after{content:''; display:block; width:15px; height:15px; border-radius:50%; background:white; box-shadow:0 1px 3px #0002}
#bfb-panel .switch input[type=checkbox]:checked{background:var(--brand)}
#bfb-panel .switch input[type=checkbox]:checked::after{transform:translateX(15px)}
#bfb-panel :is(.overview,.preferences,.type-grid) .switch{flex-wrap:nowrap; padding:11px 0}
#bfb-panel :is(.overview,.preferences,.type-grid) .switch :is(input,select){margin-left:auto}
#bfb-panel .preferences>label.switch{border-bottom:1px solid var(--line)}
#bfb-panel :is(.preferences,.content-types)>label:first-child{margin-bottom:6px}
#bfb-panel .type-grid{display:grid; grid-template-columns:1fr 1fr; gap:0 24px}
#bfb-panel .overview{background:var(--mint); color:var(--good); border-color:transparent}
#bfb-panel .overview .switch{gap:12px; padding:0}
#bfb-panel .status-icon{background:var(--card); color:inherit; width:40px; height:40px; border-radius:13px}
#bfb-panel .overview .switch input[type=checkbox]:checked{background:#118066}
#bfb-panel .overview:has(input:not(:checked)){background:var(--card); color:var(--muted)}
#bfb-panel .overview strong{display:block; font-size:16px}
#bfb-panel .overview small{color:inherit; font-variant-numeric:tabular-nums}
#bfb-panel .bfb-scope{margin:7px 0 4px}
#bfb-panel .bfb-scope[open]{background:var(--bg); border-radius:8px; padding:10px}
#bfb-panel :is(.hint,.stat,.grp-tip,.empty,.bfb-sub-status){font-size:12px; line-height:1.7; color:var(--muted); margin-top:7px}
#bfb-panel summary{color:var(--muted); font-size:12px}
#bfb-panel .bfb-dyn-types summary{font-size:14px; color:var(--fg); font-weight:600}
#bfb-panel .bfb-dyn-list{margin-top:8px}
#bfb-panel .bfb-sub-row{border-top:1px solid var(--line); margin-top:12px; padding-top:12px}
#bfb-panel .bfb-sub-url{font-size:13px}
#bfb-panel .bfb-listta{width:100%; resize:vertical; font-size:13px}
#bfb-panel a.manage{color:var(--accent)}
#bfb-panel :is(.toolbar,.chip-bar,.chips,.addrow,.log-row){display:flex; align-items:center; gap:7px; margin-top:10px; flex-wrap:wrap}
#bfb-panel :is(input:not([type=checkbox]):not(.bfb-finder input,.chip-search input),select,textarea),.bfb-modal .bfb-modal-input{
  min-width:0; max-width:100%; background:var(--bg); border:1px solid var(--line); padding:7px 9px; border-radius:8px; font-size:13px;
}
.bfb-modal .bfb-modal-input{width:100%}
#bfb-panel .addrow :is(input,textarea){flex:1}
#bfb-panel input[type=number]{width:84px}
#bfb-panel .numgrid{width:100%; font-size:12px}
#bfb-panel .numgrid :is(td,th){padding:3px 0; text-align:left}
#bfb-panel .numgrid input[type=number]{width:clamp(48px,16vw,70px)}
#bfb-panel .field-head{display:flex;align-items:center;gap:7px;width:100%;text-align:left;font-size:15px;font-weight:650}
#bfb-panel .field-head .lt{flex:1;min-width:0}
#bfb-panel .field-head .caret{display:flex;color:var(--muted)}
#bfb-panel .field-head .caret svg{width:15px;height:15px}
#bfb-panel .field-head[aria-expanded=true] .caret{transform:rotate(90deg)}
#bfb-panel .field-head .cnt{font-size:12px;border-radius:10px;padding:1px 8px;background:var(--tint);color:var(--accent)}
#bfb-panel .field-head .cnt:empty,#bfb-panel .chips:empty{display:none}
#bfb-panel .allow{--accent:var(--good);--tint:var(--mint);--brand:#08775f}
#bfb-panel .sub-field{margin-top:12px}
#bfb-panel .sub-field .field-head{font-size:13px}
#bfb-panel .field .addrow{align-items:flex-start;margin-top:12px}
#bfb-panel .addrow .rule-input{resize:none;line-height:20px;min-height:36px}
#bfb-panel .field .addrow button{min-height:36px}
#bfb-panel .field-body :is(input,textarea)::placeholder{color:var(--muted);opacity:.88}
#bfb-panel .chip-tools{display:flex;align-items:center;justify-content:flex-end;gap:10px;margin-top:12px}
#bfb-panel .field-body.compact-tools:not([hidden]){display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:8px;align-items:center}
#bfb-panel .compact-tools>:is(.addrow,.chips,.chip-bar){grid-column:1/-1}
#bfb-panel .compact-tools .chip-tools{margin-top:7px}
#bfb-panel .chip-search{display:flex;align-items:center;flex:1;min-width:0;gap:6px;height:33px;padding:0 8px;background:var(--bg);color:var(--muted);border:1px solid var(--line);border-radius:8px}
#bfb-panel .chip-search:focus-within{outline:2px solid var(--accent);outline-offset:1px}
#bfb-panel .chip-search input{min-width:0;flex:1;outline:none;font-size:12px;color:var(--fg)}
#bfb-panel .chip-search input::-webkit-search-cancel-button{display:none}
#bfb-panel .chip-search-x{display:flex;padding:3px}
#bfb-panel .chip-manage{display:flex;align-items:center;gap:5px;font-size:12px;font-weight:550;padding:5px 2px}
#bfb-panel .chip-tools svg{width:16px;height:16px;flex:none}
#bfb-panel .chip-tools button:hover,#bfb-panel .chip-manage[aria-pressed=true]{color:var(--accent)}
#bfb-panel .field .chip-bar{gap:5px}
#bfb-panel .chip-bar .chip-act.danger{color:var(--danger)}
#bfb-panel .chip-bar :not(.danger)+.danger{margin-left:auto}
#bfb-panel .chips{max-height:274px;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;gap:6px 8px}
#bfb-panel .chips.people{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
#bfb-panel .chips .empty{grid-column:1/-1;flex-basis:100%;margin-top:0;overflow-wrap:anywhere}
#bfb-panel .chip{display:flex;min-width:0;max-width:100%;align-items:center;gap:6px;background:var(--bg);border-radius:8px;padding:5px 8px 5px 10px;font-size:13px;text-align:left}
#bfb-panel .people .chip{height:34px;gap:7px;padding-inline:11px 9px}
#bfb-panel .chip-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bfb-panel .chip.group .chip-text{font-family:monospace}
#bfb-panel .chip.off,#bfb-panel .chip-more{color:var(--muted)}
#bfb-panel .chip-state{margin-left:auto;white-space:nowrap;font-size:11px;flex:none}
#bfb-panel .chip-more{display:flex;opacity:.78}
#bfb-panel .chip-text+.chip-more{margin-left:auto}
#bfb-panel .chip-more svg{width:16px;height:16px;stroke-width:3}
#bfb-panel .chip-check{display:grid;place-items:center;flex:none;width:15px;height:15px;border-radius:4px;box-shadow:inset 0 0 0 1.3px var(--track)}
#bfb-panel .chip-check svg{width:13px;height:13px;stroke-width:2.6;visibility:hidden}
#bfb-panel .chip:focus-visible{outline-offset:-2px}
#bfb-panel .chip:enabled:hover{filter:none;background:var(--line)}
#bfb-panel .chip:hover .chip-more{opacity:1;color:var(--accent)}
#bfb-panel .chip.sel,#bfb-panel .chip.sel:hover{background:var(--tint);color:var(--accent);box-shadow:inset 0 0 0 1px currentColor}
#bfb-panel .chip.sel .chip-check{background:var(--brand);color:white;box-shadow:none}
#bfb-panel .chip.sel .chip-check svg{visibility:visible}
.bfb-modal-back.bfb-anchored{background:transparent}
.bfb-anchored .bfb-modal{position:absolute;width:min(224px,94vw);padding:6px;border-radius:11px;box-shadow:0 8px 32px #0003}
.bfb-anchored .bfb-modal-title{font-size:13px;padding:6px 30px 5px 9px;overflow-wrap:anywhere;max-height:32vh;overflow:auto;white-space:pre-wrap}
.bfb-anchored .chip-detail{color:var(--muted);font-size:12px;padding:0 9px 6px;overflow-wrap:anywhere}
.bfb-anchored button{display:flex;align-items:center;gap:8px;width:100%;padding:8px 9px;border-radius:7px;font-size:13px}
.bfb-anchored .chip-close{position:absolute;right:7px;top:7px;width:auto;padding:6px;color:var(--muted)}
.bfb-anchored .chip-remove{color:var(--danger)}
.bfb-anchored button:hover{background:var(--bg)}
.bfb-anchored .chip-toggle{margin-top:3px}
@media(max-width:370px){
  #bfb-panel .people .chip{padding-inline:7px;gap:4px}
  #bfb-panel .field .chip-bar .chip-act{padding-inline:5px}
  #bfb-panel .chips.people{column-gap:5px}
}
@media(max-width:319px){#bfb-panel .chips.people{grid-template-columns:1fr}}
#bfb-panel :is(.chip-act,.log-blk,.log-undo,.log-pass){padding:5px 8px; border-radius:7px; background:var(--bg); color:var(--muted); font-size:12px}
#bfb-panel :is(.chip-act.primary,.log-rs){color:var(--accent)}
#bfb-panel :is(.log-blk,.danger){color:var(--danger)}
#bfb-panel :is(.log-pass,.log-undo){color:var(--good)}
#bfb-panel .log-row{font-size:12px; padding-bottom:8px; border-bottom:1px solid var(--line)}
#bfb-panel .log-tx{flex:1; min-width:80px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap}
#bfb-panel .log-link{color:inherit}
#bfb-panel .log-src{padding:2px 4px; margin-right:4px; border-radius:4px; font-size:10px; background:var(--mint); color:var(--good)}
#bfb-panel .log-src.dom{background:var(--bg); color:var(--muted)}
#bfb-panel :is(.tab,.field-head,a,summary):hover{color:var(--accent)}
#bfb-panel button:enabled:hover,.bfb-modal button:hover,#bfb-badge:hover{filter:brightness(.92)}
#bfb-panel :disabled{opacity:.55; cursor:default}
@media(max-width:410px){
  #bfb-panel .sec{padding:13px}
  #bfb-panel .type-grid{column-gap:12px}
  #bfb-panel .tab{font-size:13px; padding-inline:1px}
  #bfb-panel .switch{font-size:13px}
}
@media(max-width:350px){
  #bfb-panel .type-grid{grid-template-columns:1fr}
}
@media(max-height:380px){#bfb-panel .bfb-head{position:static} #bfb-panel{scroll-padding-top:6px}}

#bfb-panel .bfb-help-link{font-size:13px;color:var(--accent);margin-left:8px;text-decoration:underline}
#bfb-panel .bfb-help summary{font-size:14px;font-weight:600}
#bfb-panel .bfb-help p{margin:10px 0 0;line-height:1.65;font-size:13px;color:var(--muted)}
#bfb-panel .bfb-help[open]{border-color:var(--accent)}
#bfb-panel .bfb-help[open] summary{color:var(--accent)}
#bfb-panel .bfb-health-state{margin-top:10px;font-weight:600}
#bfb-panel .bfb-health-state.limited{color:var(--danger)}
/* 概览与导航 */
#bfb-panel [hidden]{display:none!important}
#bfb-panel .bfb-head{padding-top:14px}
#bfb-panel h2{margin-bottom:5px;gap:7px}
#bfb-panel h2 button{display:grid;place-items:center;width:30px;height:32px;border-radius:9px;color:var(--muted);flex:none}
#bfb-panel h2 button:hover,#bfb-panel h2 button[aria-expanded=true]{color:var(--accent);background:var(--tint)}
#bfb-panel .bfb-finder{margin-top:10px}
#bfb-panel.finding :is(.tabs,.bfb-group){display:none}
#bfb-panel .bfb-return{padding:7px;color:var(--accent);font-size:13px}
#bfb-panel #bfb-results{background:var(--card);border-radius:14px;overflow:hidden;padding:10px}
#bfb-results button{display:flex;align-items:center;gap:10px;text-align:left;width:100%;padding:11px 7px;border-radius:8px}
#bfb-results button:hover{background:var(--bg)}
#bfb-results button small{flex:none;color:var(--muted)}
#bfb-results button span{flex:1;min-width:0}
#bfb-panel .overview{padding-block:13px;background:var(--card);color:var(--fg);border-color:var(--line)}
#bfb-panel .overview .status-icon{background:var(--mint);color:var(--good)}
#bfb-panel .overview:has(input:not(:checked)) .status-icon{background:var(--bg);color:var(--muted)}
#bfb-panel .overview small{color:var(--muted);font-size:12px}
#bfb-panel .bfb-shortcuts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
#bfb-panel .bfb-shortcuts button,#bfb-panel .bfb-context{display:flex;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:550;background:var(--card);border:1px solid var(--line);border-radius:11px;padding:11px 2px}
#bfb-panel .bfb-shortcuts svg{color:var(--accent);width:16px}
#bfb-panel .bfb-context{width:100%;color:var(--accent);padding:9px;margin:10px 0}
#bfb-panel .bfb-shortcuts button:hover,#bfb-panel .tool-links button:hover{color:var(--accent);border-color:currentColor}
#bfb-panel .recent-head{font-size:16px;font-weight:650;margin:22px 2px 10px;display:flex;align-items:center;justify-content:space-between}
#bfb-panel .recent-head button{display:flex;align-items:center;color:var(--muted);font-size:13px;font-weight:450}
#bfb-panel #bfb-recent-list .empty{display:grid;justify-items:center;gap:6px;padding:18px;border-radius:14px;background:var(--card);border:1px solid var(--line);text-align:center}
#bfb-panel .empty strong{font-size:16px;color:var(--fg)}
#bfb-panel .empty svg{color:var(--accent);width:26px;height:26px}
#bfb-panel article.log-row{display:block;background:var(--card);padding:13px;border:1px solid var(--line);border-radius:14px;font-size:14px}
#bfb-panel .log-main{display:flex;align-items:center;gap:11px}
#bfb-panel .log-kind{display:grid;place-items:center;background:var(--bg);color:var(--muted);width:49px;height:43px;border-radius:10px;flex:none}
#bfb-panel .log-kind svg{width:21px;height:21px}
#bfb-panel .log-tx{white-space:normal;overflow-wrap:anywhere;min-width:0}
#bfb-panel .log-tx strong{font-size:14px;line-height:1.5;font-weight:600}
#bfb-panel .log-tx strong:not(:focus-within){display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
#bfb-panel .log-meta,#bfb-panel .log-reason{font-size:12px;color:var(--muted);margin-top:3px}
#bfb-panel .log-reason{margin:10px 0 0;max-height:6em;overflow:auto;white-space:pre-wrap}
#bfb-panel .log-current{display:block;color:var(--good);font-weight:550}
#bfb-panel .log-actions,#bfb-panel .log-extra{display:flex;align-items:center;gap:7px;margin-top:10px;flex-wrap:wrap}
#bfb-panel .log-actions button,#bfb-panel .log-extra button{background:var(--bg);border-radius:8px;padding:8px 9px;font-size:13px;font-weight:550;flex:auto;color:var(--fg)}
#bfb-panel .log-actions .primary{background:var(--tint);color:var(--accent)}
#bfb-panel .log-actions .log-more{flex:0 0 auto;color:var(--muted)}
#bfb-panel .log-extra button.log-blk,#bfb-panel #bfb-batch-block{color:var(--danger);background:var(--bg)}
#bfb-panel #bfb-log-list{margin:10px 0;max-height:55vh;overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}
#bfb-panel #bfb-log-list article{padding:12px 0;border:0;border-bottom:1px solid var(--line);border-radius:0}
#bfb-panel .log-next{margin:8px 0;width:100%}
#bfb-panel .bfb-guide{background:var(--card);padding:13px;border:1px solid var(--line);border-radius:13px;margin:0 0 12px;display:flex;flex-wrap:wrap;gap:7px}
#bfb-panel .bfb-guide.invalid div{color:var(--danger)}
#bfb-panel .bfb-guide div{white-space:pre-line;width:100%;font-size:13px;margin-bottom:2px;font-weight:550}
#bfb-panel .bfb-guide button,.bfb-quick .bfb-samples button{background:var(--bg);font-size:12px;border-radius:8px;padding:7px 10px;color:var(--fg);max-width:100%;overflow-wrap:anywhere}
#bfb-panel .bfb-guide button:hover,#bfb-panel .log-actions button:hover,.bfb-quick .bfb-samples button:hover{background:var(--tint);color:var(--accent)}
#bfb-panel .bfb-dyn-list .switch input{margin-left:auto}
#bfb-panel .numgrid{table-layout:fixed}
#bfb-panel .numgrid td:first-child,#bfb-panel .numgrid th:first-child{width:21%}
#bfb-panel .stat.danger{color:var(--danger)}
#bfb-panel .switch select{max-width:100%}
#bfb-panel .bfb-group[data-tab=comment] .switch,#bfb-panel .api .switch{gap:8px}
#bfb-panel div.switch{cursor:default}
#bfb-panel label.switch:has(input:disabled){cursor:default;opacity:.7}
#bfb-panel .log-reason,#bfb-results button span,.bfb-quick .bfb-samples button{overflow-wrap:anywhere}
#bfb-panel .bfb-return{padding-block:4px}
#bfb-panel .log-link:hover{text-decoration:underline;color:var(--accent)}
#bfb-ctxmenu button.bfb-ctx-item{display:flex;gap:9px;align-items:center;padding:10px 12px}
#bfb-ctxmenu .bfb-ctx-item svg{flex:none}
#bfb-ctxmenu .bfb-ctx-item.danger{color:var(--danger);border-top:1px solid var(--line);border-radius:0}
.bfb-quick select{width:100%;padding:9px;margin:14px 0 10px;background:var(--bg);border:1px solid var(--line);border-radius:9px}
.bfb-quick .bfb-samples{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.bfb-quick .bfb-modal-msg{color:var(--muted);font-size:13px}
.bfb-modal .bfb-modal-msg{max-height:45vh;overflow:auto}
.bfb-modal .bfb-modal-btns{flex-wrap:wrap}
#bfb-toasts{max-height:44vh;overflow:auto}
.bfb-toast .bfb-toast-msg{max-height:28vh;overflow:auto}
.bfb-tag{max-width:100%;flex-wrap:wrap}
@media(max-width:405px){#bfb-panel h2{gap:5px}#bfb-panel .log-actions button{padding:8px;font-size:12px}}
@media(max-width:355px){#bfb-panel .bfb-shortcuts button svg{display:none}#bfb-panel h2{font-size:16px}#bfb-panel .numgrid input[type=number]{width:48px}}
`);

  // src/ui/panel/quick-rule.ts
  function samples() {
    return queryAllRoots("[" + PROCESSED + "]", true).slice(0, 200).map(cachedCardInfo).filter((c) => c !== null);
  }
  function previewKeywords(lines, cards = samples()) {
    const matcher = compileScopedKeywords(lines);
    if (Object.values(matcher).every((m) => m.empty)) return "";
    const found = cards.filter(
      (c) => kwHit(matcher, "title", c.title) || kwHit(matcher, "up", c.up) || kwHit(matcher, "part", c.partition)
    );
    if (!cards.length) return "暂无可预览的卡片，后续加载时按规则匹配。";
    const titles = found.slice(0, 3).map((c) => "· " + (c.title || c.up).slice(0, 48));
    return [
      `已识别的 ${cards.length} 张卡片中，${found.length} 张匹配，${found.filter((c) => isWhitelisted(c)).length} 张受白名单保护。`,
      ...titles,
      "仅作预览，未计入搜索豁免和联网条件。"
    ].join("\n");
  }
  async function quickRule() {
    const version2 = ruleVersion;
    const current2 = watchConfig();
    const cards = samples();
    const result = await baseModal({ title: "添加本地规则" }, (box, submit, cancel) => {
      box.insertAdjacentHTML(
        "beforeend",
        `<div class="bfb-quick">
      <select aria-label="规则类型"><option value="title">屏蔽标题关键词</option>
      <option value="up">屏蔽 UP 主</option><option value="allowUp">放行 UP 主</option></select>
      <input aria-label="规则内容" class="bfb-modal-input" type="text" maxlength="120">
      <div class="bfb-samples"></div><div class="bfb-modal-msg" aria-live="polite"></div>
      <div class="bfb-modal-btns"><button class="bfb-modal-btn ghost">取消</button><button class="bfb-modal-btn">添加</button></div></div>`
      );
      const select = q(box, "select");
      const input = q(box, "input");
      const ok = q(box, ".bfb-modal-btn:last-child");
      const message = q(box, ".bfb-modal-msg");
      const suggestions = q(box, ".bfb-samples");
      const render = () => {
        const title = select.value === "title";
        const text2 = input.value.trim();
        input.placeholder = title ? "输入一个标题关键词" : "输入完整 UP 主名称或 UID";
        ok.disabled = !text2;
        if (!text2)
          message.textContent = title ? "只匹配标题。正则和多条规则可在黑名单中添加。" : "纯数字按 UID 识别。放行 UP 主会影响这位作者的所有视频。";
        else if (title) {
          const preview = text2.startsWith("/") ? "" : previewKeywords(["title:" + text2], cards);
          ok.disabled = !preview;
          message.textContent = preview || "请输入普通关键词。正则请在黑名单中添加。";
        } else {
          const n = cards.filter((c) => /^\d+$/.test(text2) ? c.uid === text2 : lc(c.up) === lc(text2)).length;
          message.textContent = `已识别的卡片中有 ${n} 张匹配该${/^\d+$/.test(text2) ? " UID" : "用户名"}。仅更改本地视频规则。`;
        }
      };
      select.onchange = () => {
        input.value = "";
        suggestions.replaceChildren();
        if (select.value !== "title") {
          for (const name of [...new Set(cards.map((c) => c.up).filter(Boolean))].slice(0, 5)) {
            const button = document.createElement("button");
            button.textContent = name;
            button.onclick = () => {
              input.value = name;
              render();
            };
            suggestions.append(button);
          }
        }
        render();
        input.focus();
      };
      input.oninput = render;
      q(box, ".ghost").onclick = cancel;
      ok.onclick = submit;
      render();
      return { focus: input, value: () => ok.disabled ? null : { type: select.value, text: input.value.trim() } };
    });
    if (!result) return;
    if (!current2() || version2 !== ruleVersion) return toast("规则已变化，请重新预览", "warn");
    const { type, text } = result;
    if (type === "title") {
      const value = "title:" + text;
      if (isRuleDisabled("block.keywords", value)) return toast("该词已停用，请在黑名单中重新启用");
      applyLocal([{ arr: CONFIG.block.keywords, value }], "已添加标题关键词 · " + text);
    } else {
      videoAction(/^\d+$/.test(text) ? { uid: text } : { up: text }, type === "up" ? "up" : "allowUp");
    }
  }

  // src/ui/field/controls.ts
  function bindControl(root, id, obj, key, opts = {}) {
    const el2 = root.querySelector("#" + id);
    if (!el2) return;
    if (!el2.hasAttribute("aria-label")) {
      const label = el2.closest(".switch")?.textContent?.trim() || el2.closest("tr")?.firstElementChild?.textContent;
      if (label) el2.setAttribute("aria-label", label);
    }
    const isCheck = el2 instanceof HTMLInputElement && el2.type === "checkbox";
    if (isCheck) el2.checked = !!obj[key];
    else el2.value = obj[key] != null ? String(obj[key]) : opts.number ? "0" : "";
    el2.onchange = () => {
      let v;
      if (isCheck) v = el2.checked;
      else if (opts.number) v = (opts.int ? parseInt(el2.value, 10) : parseFloat(el2.value)) || 0;
      else v = el2.value;
      obj[key] = v;
      saveConfig();
      if (opts.after) opts.after();
    };
  }
  function listOf(obj, key) {
    const v = key ? obj[key] : void 0;
    if (!Array.isArray(v)) throw new Error("[bfb] 字段描述表的 key 不是名单数组: " + key);
    return v;
  }
  function renderFields(host2, defs) {
    defs.forEach((f) => {
      if (f.kind === "up") {
        renderListField(host2, {
          label: f.label,
          hint: f.hint,
          placeholder: "输入 UP 主名称或 UID",
          inputTitle: "纯数字按 UID 识别，其他内容按 UP 主名称识别",
          model: upModel(CONFIG.block.upNames, CONFIG.block.uids, "block.upNames", "block.uids")
        });
        return;
      }
      const path = `${f.scope === "allow" ? "allow" : "block"}.${f.key}`;
      const arr = listOf(f.scope === "allow" ? CONFIG.allow : CONFIG.block, f.key);
      renderListField(host2, {
        label: f.label,
        hint: f.hint,
        placeholder: f.placeholder,
        fieldKey: f.key,
        isAllow: f.scope === "allow",
        inputTitle: f.groupMode ? "用空格或逗号分隔同一组内的标签" : "可一次粘贴多条，用逗号或换行分隔",
        model: f.key === "upNames" || f.key === "uids" ? personModel(arr, path, f.key === "uids") : chipModel(arr, f.groupMode, path)
      });
    });
  }

  // src/ui/panel/sections/base.ts
  var baseSection = {
    tab: "base",
    render(host2, ctx) {
      const status = document.createElement("section");
      status.className = "sec overview";
      status.innerHTML = `<label class="switch"><span class="status-icon">${glyph("shield")}</span>
      <span><strong id="bfb-state">启用过滤</strong><small id="bfb-total"></small></span>
      <input type="checkbox" id="bfb-enabled" aria-label="启用过滤"></label>`;
      host2.appendChild(status);
      const shortcuts = document.createElement("div");
      shortcuts.className = "bfb-shortcuts";
      shortcuts.innerHTML = `<button id="bfb-add">${glyph("plus")}添加规则</button>
      <button id="bfb-library">${glyph("grid")}浏览预置规则</button>
      <button id="bfb-manage">${glyph("list")}管理名单</button>`;
      q(shortcuts, "#bfb-add").onclick = () => void quickRule();
      q(shortcuts, "#bfb-library").onclick = () => ctx.go("tools", "#bfb-presets");
      q(shortcuts, "#bfb-manage").onclick = () => ctx.go("black");
      host2.appendChild(shortcuts);
      const search = document.createElement("button");
      search.className = "bfb-context";
      search.id = "bfb-search-context";
      search.onclick = () => ctx.go("api", "#bfb-search-mode");
      host2.appendChild(search);
      const recent = document.createElement("section");
      recent.id = "bfb-recent";
      recent.innerHTML = `<div class="recent-head">最近拦截<button>查看全部 ${glyph("arrow")}</button></div><div id="bfb-recent-list"></div>`;
      q(recent, "button").onclick = () => ctx.go("tools", "#bfb-log-toggle");
      host2.appendChild(recent);
      const sw = document.createElement("div");
      sw.className = "sec preferences";
      sw.innerHTML = `
      <label>${glyph("sliders")} 浏览与操作</label>
      <label class="switch">悬停快捷操作 <small>在卡片上直接屏蔽</small><input type="checkbox" id="bfb-hoverbtn"></label>
      <label class="switch">审查模式 <small>标记命中，不隐藏</small><input type="checkbox" id="bfb-review"></label>
      <label class="switch">右键菜单 <input type="checkbox" id="bfb-rclick"></label>

      <label class="switch">简洁角标 <small>仅显示图标和命中次数</small><input type="checkbox" id="bfb-compact"></label>
      <label class="switch">拉黑时包含联合投稿人 <input type="checkbox" id="bfb-collab"></label>
      <div class="hint">开启审查模式后，刷新页面可查看新加载的匹配内容。</div>`;
      host2.appendChild(sw);
      const options = document.createElement("div");
      options.className = "sec preferences";
      options.innerHTML = `<label>匹配与调试</label>
      <label class="switch">模糊匹配 <small>忽略空格和常见分隔符</small><input type="checkbox" id="bfb-fuzzy"></label>
      <label class="switch">繁简归一 <input type="checkbox" id="bfb-trad"></label>
      <label class="switch">调试模式 <small>记录判定与耗时</small><input type="checkbox" id="bfb-debug"></label>`;
      bindControl(sw, "bfb-compact", CONFIG, "badgeCompact", { after: updateBadge });
      bindControl(status, "bfb-enabled", CONFIG, "enabled", {
        after: () => {
          updateBadge();
          rescanAfterRuleChange();
        }
      });
      bindControl(sw, "bfb-review", CONFIG, "reviewMode", { after: () => {
        rescanAfterRuleChange();
        updateBadge();
      } });
      const scope = document.createElement("details");
      scope.className = "bfb-scope";
      const summary = document.createElement("summary");
      scope.append(summary);
      const syncPage = () => {
        const current2 = pageType();
        summary.textContent = "按页面设置 · 当前为" + current2;
        search.hidden = current2 !== "搜索页";
      };
      host2.addEventListener("bfb-route", syncPage);
      syncPage();
      sw.querySelector("#bfb-rclick").parentElement.after(scope);
      for (const page2 of PAGE_TYPES) {
        const row = document.createElement("label");
        row.className = "switch";
        const select = document.createElement("select");
        select.id = "bfb-right-" + page2;
        select.setAttribute("aria-label", page2 + "右键菜单");
        select.append(new Option("继承全局", "inherit"), new Option("启用", "on"), new Option("关闭", "off"));
        row.append(page2, select);
        scope.append(row);
        bindControl(scope, select.id, CONFIG.rightClickPages, page2);
      }
      const syncScope = () => {
        scope.hidden = !CONFIG.rightClickBlock;
      };
      bindControl(sw, "bfb-rclick", CONFIG, "rightClickBlock", { after: syncScope });
      syncScope();
      bindControl(sw, "bfb-hoverbtn", CONFIG, "cardHoverBtn", { after: hideHoverBtn });
      bindControl(sw, "bfb-collab", CONFIG, "blacklistCollab");
      bindControl(options, "bfb-fuzzy", CONFIG, "fuzzyMatch", { after: rescanAfterRuleChange });
      bindControl(options, "bfb-trad", CONFIG, "tradNorm", { after: rescanAfterRuleChange });
      bindControl(options, "bfb-debug", CONFIG, "debug", {
        after: () => {
          setTimingEnabled(CONFIG.debug);
          rescanAfterRuleChange();
        }
      });
      const ct = document.createElement("div");
      ct.className = "sec content-types";
      ct.innerHTML = `<label>${glyph("grid")} 内容过滤</label>
      <div class="type-grid">
        <label class="switch">广告与推广<input type="checkbox" id="bfb-ad"></label>
        <label class="switch">直播推荐<input type="checkbox" id="bfb-live"></label>
        <label class="switch">番剧与影视<input type="checkbox" id="bfb-pgc"></label>
        <label class="switch">课程<input type="checkbox" id="bfb-course"></label>
        <label class="switch">专栏文章<input type="checkbox" id="bfb-article"></label>
        <label class="switch">竖屏视频<input type="checkbox" id="bfb-vertical"></label>
        <label class="switch">整宽推广卡<input type="checkbox" id="bfb-floorbadge"></label>
        <label class="switch">搜索框热搜<input type="checkbox" id="bfb-hotsearch"></label>
      </div>
      <div class="hint">部分推广卡片只能整张隐藏。内容信息不完整时，可能无法识别视频类型。</div>`;
      host2.appendChild(ct);
      bindControl(ct, "bfb-ad", CONFIG, "hideAd", { after: rescanAfterRuleChange });
      bindControl(ct, "bfb-live", CONFIG, "hideLiveCard", { after: rescanAfterRuleChange });
      bindControl(ct, "bfb-pgc", CONFIG, "hidePgc", { after: rescanAfterRuleChange });
      bindControl(ct, "bfb-course", CONFIG, "hideCourse", { after: rescanAfterRuleChange });
      bindControl(ct, "bfb-article", CONFIG, "hideArticle", { after: rescanAfterRuleChange });
      bindControl(ct, "bfb-vertical", CONFIG, "hideVertical", { after: rescanAfterRuleChange });
      bindControl(ct, "bfb-floorbadge", CONFIG, "hideFloorBadgeCard", { after: applyAllStyleHides });
      bindControl(ct, "bfb-hotsearch", CONFIG, "hideHotSearch", { after: applyAllStyleHides });
      const dyn = document.createElement("details");
      dyn.className = "sec bfb-dyn-types";
      const dsum = document.createElement("summary");
      dsum.textContent = "动态类型过滤";
      dyn.appendChild(dsum);
      const dhint = document.createElement("div");
      dhint.className = "hint";
      dhint.textContent = "勾选要隐藏的动态类型，刷新动态页后生效。";
      dyn.appendChild(dhint);
      const dlist = document.createElement("div");
      dlist.className = "bfb-dyn-list";
      for (const [code, label] of Object.entries(DYNAMIC_TYPE_LABELS)) {
        const row = document.createElement("label");
        row.className = "switch";
        row.style.fontWeight = "400";
        const box = document.createElement("input");
        box.type = "checkbox";
        box.value = code;
        box.dataset.dtype = code;
        box.checked = (Array.isArray(CONFIG.hideDynamicTypes) ? CONFIG.hideDynamicTypes : []).includes(code);
        box.onchange = () => {
          const set = new Set(Array.isArray(CONFIG.hideDynamicTypes) ? CONFIG.hideDynamicTypes : []);
          if (box.checked) set.add(code);
          else set.delete(code);
          CONFIG.hideDynamicTypes = [...set];
          saveConfig();
          rescanAfterRuleChange();
        };
        row.title = code;
        row.append(label, box);
        dlist.appendChild(row);
      }
      dyn.appendChild(dlist);
      host2.append(dyn, options);
    }
  };

  // src/ui/panel/sections/lists.ts
  var BLACK_FIELDS = [
    { key: "keywords", label: "关键词", placeholder: "例如 旅行攻略", hint: "匹配标题、UP 主名或分区。仅匹配标题可用 title:旅行攻略。" },
    { kind: "up", label: "UP 主", hint: "名称需完整。多位 UP 主可用逗号或换行分隔。" },
    { key: "bvids", label: "BV 号", placeholder: "例如 BV1xx411c7XX", hint: "只屏蔽对应视频。" },
    { key: "partitions", label: "视频分区", placeholder: "例如 数码", hint: "匹配分区名称，支持正则表达式。" }
  ];
  var API_CHIP_FIELDS = [
    { key: "tags", label: "视频标签", placeholder: "例如 摄影", hint: "标签包含指定内容时屏蔽。需开启联网过滤。" },
    { key: "dualTags", label: "组合标签", placeholder: "例如 旅行 摄影", groupMode: true, hint: "同时匹配组内所有标签才会屏蔽。需开启联网过滤。" },
    { key: "upBio", label: "UP 主简介关键词", placeholder: "例如 商务合作", hint: "匹配作者简介。需开启联网过滤。" }
  ];
  var ALLOW_FIELDS = [
    { scope: "allow", key: "keywords", label: "关键词", placeholder: "例如 旅行攻略", hint: "匹配视频标题或 UP 主名，支持正则表达式。" },
    { scope: "allow", key: "upNames", label: "UP 主名", placeholder: "例如 示例作者", hint: "按完整名称放行该作者的视频。" },
    { scope: "allow", key: "uids", label: "UID", placeholder: "输入 UID", hint: "按 UID 放行该作者的视频，不受改名影响。" },
    { scope: "allow", key: "bvids", label: "BV 号", placeholder: "例如 BV1xx411c7XX", hint: "只放行对应视频。" },
    { scope: "allow", key: "tags", label: "视频标签", placeholder: "例如 摄影", hint: "需开启联网过滤。加载前已移除的视频无法按标签放行，请使用 BV 号。" },
    { scope: "allow", key: "partitions", label: "视频分区", placeholder: "例如 数码", hint: "按分区名称放行，支持正则表达式。" }
  ];
  var blackListsSection = {
    tab: "black",
    render: (host2) => renderFields(host2, BLACK_FIELDS)
  };
  var apiListsSection = {
    tab: "api",
    render: (host2) => renderFields(host2, API_CHIP_FIELDS)
  };
  var allowListsSection = {
    tab: "allow",
    render: (host2) => renderFields(host2, ALLOW_FIELDS)
  };

  // src/ui/panel/sections/advanced.ts
  var advancedSection = {
    tab: "api",
    render(host2) {
      const num = document.createElement("div");
      num.className = "sec";
      num.innerHTML = `<label>数值范围</label><div class="stat">0 表示不限。任一项超出范围就会屏蔽。</div>
      <table class="numgrid">
        <tr><th></th><th>低于则屏蔽</th><th>高于则屏蔽</th></tr>
        <tr>
          <td>播放量</td>
          <td><input type="number" id="bfb-minviews" min="0" step="0.1"><span class="u">万</span></td>
          <td><input type="number" id="bfb-maxviews" min="0" step="0.1"><span class="u">万</span></td>
        </tr>
        <tr>
          <td>点赞数</td>
          <td><input type="number" id="bfb-minlikes" min="0" step="1"><span class="u"></span></td>
          <td><input type="number" id="bfb-maxlikes" min="0" step="1"><span class="u"></span></td>
        </tr>
        <tr>
          <td>时长</td>
          <td><input type="number" id="bfb-dmin" min="0" step="1"><span class="u">秒</span></td>
          <td><input type="number" id="bfb-dmax" min="0" step="1"><span class="u">秒</span></td>
        </tr>
      </table>
      <div class="hint">缺少点赞数据时跳过点赞条件。可开启联网过滤补充数据。</div>`;
      host2.appendChild(num);
      const numOpts = { number: true, after: rescanAfterRuleChange };
      bindControl(num, "bfb-minviews", CONFIG.block, "minViews", numOpts);
      bindControl(num, "bfb-maxviews", CONFIG.block, "maxViews", numOpts);
      bindControl(num, "bfb-minlikes", CONFIG.block, "minLikes", { ...numOpts, int: true });
      bindControl(num, "bfb-maxlikes", CONFIG.block, "maxLikes", { ...numOpts, int: true });
      bindControl(num, "bfb-dmin", CONFIG.block, "minDuration", { ...numOpts, int: true });
      bindControl(num, "bfb-dmax", CONFIG.block, "maxDuration", { ...numOpts, int: true });
      const age = document.createElement("div");
      age.className = "sec";
      age.innerHTML = `<label>发布时间</label>
      <div class="switch" style="font-weight:400">发布超过 <input type="number" id="bfb-maxage" min="0" step="1" style="width:64px"> 天则屏蔽</div>
      <div class="switch" style="font-weight:400">发布不足 <input type="number" id="bfb-minage" min="0" step="1" style="width:64px"> 天则屏蔽</div>
      <div class="hint">填 0 表示不限。没有发布时间的视频会跳过此条件。</div>`;
      host2.appendChild(age);
      bindControl(age, "bfb-maxage", CONFIG.block, "maxAgeDays", { ...numOpts, int: true });
      bindControl(age, "bfb-minage", CONFIG.block, "minAgeDays", { ...numOpts, int: true });
      const spam = document.createElement("div");
      spam.className = "sec";
      spam.innerHTML = `<label>低点赞率过滤</label>
      <div class="switch" style="font-weight:400">点赞率低于 <input type="number" id="bfb-spamratio" min="0" max="100" step="0.1" style="width:56px"> %
        <b>且</b> 播放量 ≥ <input type="number" id="bfb-spamviews" min="0" step="1" style="width:56px"> 万</div>
      <div class="hint">同时满足两个条件才会屏蔽。点赞率填 0 表示关闭。</div>`;
      host2.appendChild(spam);
      bindControl(spam, "bfb-spamratio", CONFIG.block, "spamLikeRatio", numOpts);
      bindControl(spam, "bfb-spamviews", CONFIG.block, "spamMinViews", { ...numOpts, int: true });
      const feed = document.createElement("div");
      feed.className = "sec";
      feed.innerHTML = `<label>信息流加载</label>
      <label class="switch"><input type="checkbox" id="bfb-boost"> 增加首页每次加载的视频数量</label>
      <div class="hint">从下次加载开始生效。部分页面不支持调整加载数量。</div>`;
      host2.appendChild(feed);
      bindControl(feed, "bfb-boost", CONFIG, "boostFeedLoad");
      const search = document.createElement("div");
      search.className = "sec";
      search.innerHTML = `<label>搜索页</label>
      <div class="switch">结果过滤 <select id="bfb-search-mode" aria-label="搜索结果过滤">
        <option value="global">沿用全局规则</option>
        <option value="exempt">跳过与搜索词相同的标题关键词</option>
        <option value="off">关闭搜索结果过滤</option>
      </select></div>
      <div class="hint">同词豁免仅适用于普通标题关键词。其他规则仍生效。</div>
      <label class="switch"><input type="checkbox" id="bfb-search-strict"> 严格搜索 · 要求包含全部搜索词</label>
      <div class="hint">关闭搜索结果过滤时，严格搜索也会暂停。更改后请刷新搜索页。</div>`;
      host2.appendChild(search);
      const syncSearch = () => {
        q(search, "#bfb-search-strict").disabled = CONFIG.searchMode === "off";
      };
      bindControl(search, "bfb-search-mode", CONFIG, "searchMode", { after: () => {
        syncSearch();
        rescanAfterRuleChange();
      } });
      syncSearch();
      bindControl(search, "bfb-search-strict", CONFIG, "searchStrict", { after: rescanAfterRuleChange });
      const api = document.createElement("div");
      api.className = "sec api";
      api.innerHTML = `
      <label>联网过滤</label>
      <label class="switch"><input type="checkbox" id="bfb-api"> <b>启用联网过滤</b></label>
      <div class="hint">按需向 B 站查询视频和 UP 主资料。订阅、名单导入和账号操作可单独联网。</div>
      <div id="bfb-api-body" style="margin-top:6px">
        <label class="switch"><input type="checkbox" id="bfb-charging"> 屏蔽充电专属视频</label>
        <label style="margin-top:10px">作者条件</label>
        <div class="switch" style="font-weight:400">等级低于 <input type="number" id="bfb-up-level" min="0" max="6" style="width:48px"> 级</div>
        <div class="switch" style="font-weight:400">粉丝低于 <input type="number" id="bfb-up-fans" min="0" step="100" style="width:72px"> 人</div>
        <div class="switch" style="font-weight:400">注册不足 <input type="number" id="bfb-up-age" min="0" step="1" style="width:56px"> 天</div>
        <div class="switch" style="font-weight:400">屏蔽条件
          <select id="bfb-up-mode">
            <option value="all">满足所有已设置的条件</option>
            <option value="any">任一条件满足</option>
          </select>
        </div>
        <div class="hint">填 0 表示不限。要求满足所有条件时，资料不全的作者会跳过。</div>
      </div>`;
      host2.appendChild(api);
      const apiBody = q(api, "#bfb-api-body");
      const syncApiBody = () => {
        apiBody.hidden = !CONFIG.apiFilters;
      };
      bindControl(api, "bfb-api", CONFIG, "apiFilters", {
        after: () => {
          syncApiBody();
          rescanAfterRuleChange();
        }
      });
      bindControl(api, "bfb-charging", CONFIG, "hideCharging", { after: rescanAfterRuleChange });
      const upNum = { number: true, int: true, after: rescanAfterRuleChange };
      bindControl(apiBody, "bfb-up-level", CONFIG.block, "minUpLevel", upNum);
      bindControl(apiBody, "bfb-up-fans", CONFIG.block, "minUpFans", upNum);
      bindControl(apiBody, "bfb-up-age", CONFIG.block, "minUpAgeDays", upNum);
      bindControl(apiBody, "bfb-up-mode", CONFIG.block, "upProfileMode", { after: rescanAfterRuleChange });
      syncApiBody();
    }
  };

  // src/ui/panel/sections/comment.ts
  var commentSection = {
    tab: "comment",
    render(host2) {
      const cmt = document.createElement("div");
      cmt.className = "sec";
      cmt.innerHTML = `
      <label>评论区过滤</label>
      <label class="switch"><input type="checkbox" id="bfb-cmt"> <b>启用评论区过滤</b></label>
      <div class="hint">评论与视频使用独立的过滤规则。</div>
      <div class="switch" style="margin-top:6px;font-weight:400">右键菜单
        <select id="bfb-cmt-rclick">
          <option value="header">仅用户名、头像或时间</option>
          <option value="alt">按住 Alt + 右键</option>
          <option value="any">评论区任意位置</option>
        </select>
      </div>
      <div class="hint">按住 Alt 键点击右键可临时打开评论菜单。</div>
      <div id="bfb-cmt-body" style="margin-top:6px">
        <div class="stat">匹配任一条件即过滤。填 0 或缺少数据时跳过该条件。</div>
        <div class="switch" style="font-weight:400">评论者等级低于 <input type="number" id="bfb-cmt-level" min="0" max="6" style="width:56px"> 级</div>
        <div class="switch" style="font-weight:400">评论正文少于 <input type="number" id="bfb-cmt-minwords" min="0" style="width:56px"> 字</div>
        <div class="switch" style="font-weight:400">评论点赞低于 <input type="number" id="bfb-cmt-minlikes" min="0" style="width:56px"> 次</div>
        <div class="switch" style="font-weight:400">无标点且至少 <input type="number" id="bfb-cmt-nopunct" min="0" style="width:56px"> 字</div>
        <div class="switch" style="font-weight:400">评论回复数超过 <input type="number" id="bfb-cmt-replies" min="0" style="width:56px"> 条</div>
        <label class="switch"><input type="checkbox" id="bfb-cmt-senior"> 仅保留硬核会员评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-noface"> 过滤使用默认头像的非会员评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-bot"> 过滤 AI 机器人发布的评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-callbot"> 过滤召唤 AI 的评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-ad"> 过滤带货和导流广告</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-callonly"> 过滤仅含 @ 提及的评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-emoji"> 过滤纯表情评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-collapse"> 折叠匹配的评论，点击可展开</label>
        <label style="margin-top:10px">优先放行</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-up"> UP 主的评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-pin"> 置顶评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-me"> 我发布的或提到我的评论</label>
      </div>`;
      host2.appendChild(cmt);
      const cmtBody = q(cmt, "#bfb-cmt-body");
      const syncCmtBody = () => {
        cmtBody.hidden = !CONFIG.comment.enabled;
      };
      bindControl(cmt, "bfb-cmt", CONFIG.comment, "enabled", {
        after: () => {
          syncCmtBody();
          rescanAfterRuleChange();
        }
      });
      bindControl(cmt, "bfb-cmt-rclick", CONFIG, "rightClickCommentMode");
      bindControl(cmt, "bfb-cmt-level", CONFIG.comment, "minLevel", { number: true, int: true, after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-minwords", CONFIG.comment, "minWords", { number: true, int: true, after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-minlikes", CONFIG.comment, "minCmtLikes", { number: true, int: true, after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-nopunct", CONFIG.comment, "noPunctMinWords", { number: true, int: true, after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-replies", CONFIG.comment, "maxCmtReplies", { number: true, int: true, after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-senior", CONFIG.comment, "onlySenior", { after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-noface", CONFIG.comment, "hideNoFace", { after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-bot", CONFIG.comment, "hideBot", { after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-callbot", CONFIG.comment, "hideCallBot", { after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-ad", CONFIG.comment, "hideAd", { after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-callonly", CONFIG.comment, "hideCallOnly", { after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-emoji", CONFIG.comment, "hideEmojiOnly", { after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-collapse", CONFIG.comment, "collapse", { after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-up", CONFIG.comment, "allowUp", { after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-pin", CONFIG.comment, "allowPin", { after: rescanAfterRuleChange });
      bindControl(cmt, "bfb-cmt-me", CONFIG.comment, "allowMe", { after: rescanAfterRuleChange });
      syncCmtBody();
      renderListField(host2, {
        label: "评论关键词",
        placeholder: "例如 领取优惠券",
        hint: "匹配评论正文，支持正则表达式。",
        model: chipModel(CONFIG.comment.keywords, false, "comment.keywords")
      });
      renderListField(host2, {
        label: "评论者用户名",
        placeholder: "精确用户名",
        hint: "匹配完整用户名。改名后可能失效。",
        model: personModel(CONFIG.comment.userNames, "comment.userNames", false)
      });
      renderListField(host2, {
        label: "评论者 UID",
        placeholder: "纯数字 UID",
        hint: "按 UID 匹配，不受改名影响。",
        model: personModel(CONFIG.comment.uids, "comment.uids", true)
      });
      renderListField(host2, {
        label: "用户名关键词",
        placeholder: "例如 领券",
        hint: "匹配用户名中的文字，支持正则表达式。",
        model: chipModel(CONFIG.comment.userNameKeywords, false, "comment.userNameKeywords")
      });
      renderListField(host2, {
        label: "评论者 UID 白名单",
        fieldKey: "allowUids",
        isAllow: true,
        placeholder: "纯数字 UID",
        hint: "优先放行此用户的评论。",
        model: personModel(CONFIG.comment.allowUids, "comment.allowUids", true)
      });
      renderListField(host2, {
        label: "评论者用户名白名单",
        fieldKey: "allowNames",
        isAllow: true,
        placeholder: "精确用户名",
        hint: "按完整用户名放行。建议优先使用 UID。",
        model: personModel(CONFIG.comment.allowNames, "comment.allowNames", false)
      });
    }
  };

  // src/presets.ts
  var PRESET_LIBRARY = [
    {
      cat: "标题夸张与诱导",
      name: "夸张标题",
      desc: "仅匹配标题。引用这些话的视频也可能匹配。",
      rules: { keywords: ["title:震惊全网", "title:看完惊呆了", "title:不看后悔一辈子"] }
    },
    {
      cat: "广告与推广",
      name: "优惠推广",
      desc: "仅匹配标题中的推广用语，也可能屏蔽优惠信息汇总。",
      rules: { keywords: ["title:点击链接领券", "title:专属优惠码", "title:下单立减"] }
    },
    {
      cat: "广告与推广",
      name: "推广标签",
      desc: "匹配含以下文字的视频标签。讨论商业推广的视频也可能匹配。",
      rules: { tags: ["商业推广", "品牌推广"] }
    },
    {
      cat: "营销话术",
      name: "收益承诺",
      desc: "仅匹配标题中的收益承诺，也可能屏蔽反诈提醒。",
      rules: { keywords: ["title:零成本月入过万", "title:保底日赚", "title:躺赚过万"] }
    }
  ];

  // src/ui/panel/sections/presets.ts
  var API_DIM_KEYS = ["tags", "dualTags", "upBio"];
  var presetsSection = {
    tab: "tools",
    render(host2) {
      const preset = document.createElement("div");
      preset.className = "sec";
      preset.innerHTML = '<label>预置规则库</label><div class="hint">添加前可预览。已有规则会跳过，停用状态保持不变。</div><div id="bfb-presets"></div>';
      host2.appendChild(preset);
      const presetBox = q(preset, "#bfb-presets");
      const applyPreset = async (group) => {
        const version2 = ruleVersion;
        const current2 = watchConfig();
        const all = Object.entries(group.rules).flatMap(([dim, lines]) => {
          const arr = CONFIG.block[dim];
          return Array.isArray(arr) ? lines.map((value) => ({ arr, value })) : [];
        });
        const fresh = all.filter(({ arr, value }) => !arr.includes(value));
        if (!fresh.length) return toast("这些规则已在名单中");
        const needsApi = Object.keys(group.rules).some((d) => API_DIM_KEYS.includes(d));
        const preview = group.rules.keywords ? previewKeywords(fresh.filter((item) => item.arr === CONFIG.block.keywords).map((item) => item.value)) : "标签需联网读取，无法提前统计。";
        const consent = needsApi && !CONFIG.apiFilters;
        const ok = await confirmModal(
          [
            group.desc,
            `新增 ${fresh.length} 条，跳过 ${all.length - fresh.length} 条。`,
            ...fresh.map((item) => "· " + item.value),
            "",
            preview,
            consent ? "下一步需确认开启联网过滤。" : ""
          ].join("\n"),
          { title: "预览 · " + group.name, okText: consent ? "下一步" : "添加规则" }
        );
        if (!ok) return;
        if (consent && !await confirmModal(
          "开启后会按需查询 B 站视频和作者资料，已配置的联网条件也会生效。撤销新增规则不会关闭此开关。",
          {
            title: "开启联网过滤并添加规则？",
            okText: "开启并添加"
          }
        ))
          return;
        if (!current2() || version2 !== ruleVersion) return toast("规则已变化，请重新预览", "warn");
        if (consent) CONFIG.apiFilters = true;
        applyLocal(fresh, `已添加「${group.name}」${fresh.length} 条规则`);
      };
      const byCat = {};
      PRESET_LIBRARY.forEach((pp) => (byCat[pp.cat] = byCat[pp.cat] || []).push(pp));
      Object.keys(byCat).forEach((cat) => {
        const cl = document.createElement("div");
        cl.style.cssText = "font-size:12px;color:var(--muted);margin:8px 0 4px";
        cl.textContent = cat;
        presetBox.appendChild(cl);
        const bar2 = document.createElement("div");
        bar2.className = "toolbar";
        byCat[cat].forEach((pp) => {
          const btn = document.createElement("button");
          btn.className = "act ghost";
          btn.textContent = pp.name + (Object.keys(pp.rules).some((d) => API_DIM_KEYS.includes(d)) ? " · 联网" : "") + " ›";
          if (pp.desc) btn.title = pp.desc;
          btn.onclick = () => void applyPreset(pp);
          bar2.appendChild(btn);
        });
        presetBox.appendChild(bar2);
      });
    }
  };

  // src/ui/panel/sections/regex-tester.ts
  var regexTesterSection = {
    tab: "tools",
    render(host2) {
      const retest = document.createElement("div");
      retest.className = "sec";
      retest.innerHTML = `<label>正则测试器</label>
      <div class="addrow"><input type="text" id="bfb-re-pat" placeholder="输入关键词或正则，例如 /旅行|摄影/"></div>
      <div class="addrow" style="margin-top:6px"><input type="text" id="bfb-re-txt" placeholder="输入测试文本"></div>
      <div class="hint" id="bfb-re-out" style="margin-top:6px">测试不会修改现有规则。</div>`;
      host2.appendChild(retest);
      const rePat = q(retest, "#bfb-re-pat");
      const reTxt = q(retest, "#bfb-re-txt");
      const reOut = q(retest, "#bfb-re-out");
      const runReTest = () => {
        const pat = (rePat.value || "").trim();
        const txt = reTxt.value || "";
        if (!pat) {
          reOut.textContent = "测试不会修改现有规则。";
          reOut.style.color = "";
          return;
        }
        const m = pat.match(/^\/(.*)\/([a-z]*)$/);
        const reject = m && regexRejectReason(m[1]);
        if (reject) {
          reOut.textContent = `无法使用此正则，请修改后重试（${reject}）`;
          reOut.style.color = "#e67e22";
          return;
        }
        const matcher = compileLines([pat]);
        if (matcher.empty) {
          reOut.textContent = m ? "正则语法错误，请检查表达式和标志。" : "归一后关键词为空，请更换关键词。";
          reOut.style.color = "#e74c3c";
          return;
        }
        if (!txt) {
          reOut.textContent = "请输入测试文本。";
          reOut.style.color = "";
          return;
        }
        const hit = textHit(txt, matcher);
        reOut.textContent = hit ? "命中" : "未命中";
        reOut.style.color = hit ? "#1b7a3d" : "#6e6e6e";
      };
      rePat.oninput = runReTest;
      reTxt.oninput = runReTest;
    }
  };

  // src/ui/panel/sections/io.ts
  var ioSection = {
    tab: "tools",
    render(host2, ctx) {
      const io = document.createElement("div");
      io.className = "sec";
      io.innerHTML = `<label>导入与导出</label>
      <div class="toolbar"><button class="act" id="bfb-export">导出为文件</button><button class="act ghost" id="bfb-import">从文件导入</button><button class="act ghost" id="bfb-export-sub">导出为订阅名单</button></div>
      <div class="hint">导入会合并规则，按文件更新开关。导出不含统计和个人偏好。分享前请检查名单中的个人信息。</div>`;
      host2.appendChild(io);
      q(io, "#bfb-export").onclick = () => {
        const blob = new Blob([exportConfig()], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `biliHoyoFairy-rules-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2e3);
        toast("已导出规则配置文件");
      };
      q(io, "#bfb-export-sub").onclick = () => {
        promptModal("仅导出本地视频黑名单中已启用的订阅规则。请输入名单标题。", { title: "导出为订阅名单", placeholder: "例如 旅行视频规则", okText: "导出" }).then((input) => {
          const title = (input || "").trim();
          if (input === null) return;
          const blob = new Blob([exportSubscription(title)], { type: "application/json" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = `biliHoyoFairy-blocklist-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 2e3);
          toast("已导出订阅名单，分享前请检查内容", "success");
        });
      };
      q(io, "#bfb-import").onclick = () => {
        const inp = document.createElement("input");
        inp.type = "file";
        inp.accept = "application/json,.json";
        inp.onchange = () => {
          const f = inp.files && inp.files[0];
          if (!f) return;
          const r = new FileReader();
          r.onload = () => {
            try {
              const parsed = JSON.parse(String(r.result || ""));
              if (parsed?.rules && !parsed.config)
                return toast("这是订阅名单，请使用「规则订阅」或「批量处理名单」", "warn");
              const raw = parsed?.config ?? parsed;
              if (!raw || typeof raw !== "object") throw new Error("bad");
              const incoming = sanitizeConfigInput(migrateConfig(raw));
              NON_PORTABLE.forEach((k) => delete incoming[k]);
              delete incoming.schemaVersion;
              if (!Object.keys(incoming).length) return toast("未找到可导入的规则配置", "warn");
              const draft = structuredClone(CONFIG);
              mergeImport(draft, incoming);
              const okObj = (o) => o && typeof o === "object" && !Array.isArray(o);
              if (!okObj(draft.block) || !okObj(draft.allow)) throw new Error("bad");
              Object.assign(CONFIG, draft);
              saveConfig();
              rescanAfterRuleChange();
              ctx.rerender();
              toast("已导入并合并规则配置");
            } catch (e) {
              if (e instanceof RangeError) return toast(e.message, "warn");
              toast("无法读取文件，请选择有效的 JSON 配置文件", "error");
            }
          };
          r.readAsText(f);
        };
        inp.click();
      };
    }
  };

  // src/ui/panel/sections/backups.ts
  var REASON_TEXT = {
    upgrade: "脚本升级前",
    shrink: "规则大量减少前",
    restore: "恢复操作前"
  };
  var backupsSection = {
    tab: "tools",
    render(host2, ctx) {
      const sec = document.createElement("div");
      sec.className = "sec";
      sec.innerHTML = `<label>配置备份</label>
      <div class="hint">升级、恢复配置或规则大量减少前，自动在脚本内保留最近 5 份备份。</div>
      <div id="bfb-bk-list" style="margin-top:6px"></div>`;
      host2.appendChild(sec);
      const listEl = q(sec, "#bfb-bk-list");
      const render = () => {
        const list = loadBackups();
        listEl.innerHTML = "";
        if (!list.length) {
          const e = document.createElement("div");
          e.className = "empty";
          e.textContent = "暂无备份";
          listEl.appendChild(e);
          return;
        }
        list.forEach((b) => {
          const row = document.createElement("div");
          row.className = "log-row";
          const tx = document.createElement("span");
          tx.className = "log-tx";
          const when = new Date(b.ts).toLocaleString();
          tx.innerHTML = `<span class="log-rs">[${escapeHtml(REASON_TEXT[b.reason] || b.reason)}]</span> ${escapeHtml(when)} · v${escapeHtml(b.version)} · <b>${b.rules} 条规则</b>`;
          tx.title = `备份于 ${when}，脚本版本 v${b.version}，含 ${b.rules} 条规则`;
          row.appendChild(tx);
          const btn = document.createElement("button");
          btn.className = "log-undo";
          btn.textContent = "恢复";
          btn.title = "用这份备份覆盖当前配置（覆盖前会先把当前状态也备份一次）";
          btn.onclick = () => {
            confirmModal(
              `用这份备份覆盖当前配置？

备份时间：${when}
含规则：${b.rules} 条

恢复前会自动备份当前配置。`,
              { title: "恢复配置备份", okText: "恢复", danger: true }
            ).then((ok) => {
              if (!ok) return;
              if (!restoreBackup(b)) return toast("备份不可用，请选择其他备份", "error");
              rescanAfterRuleChange();
              updateBadge();
              ctx.rerender();
              toast(`已恢复到 ${when} 的备份（${b.rules} 条规则）`, "success");
            });
          };
          row.appendChild(btn);
          listEl.appendChild(row);
        });
      };
      render();
    }
  };

  // src/batch.ts
  function parseNameList(raw) {
    const text = raw.trim();
    const uids = /* @__PURE__ */ new Set();
    const names = [];
    const addUid = (uid) => {
      if (!/^[1-9]\d*$/.test(uid)) throw new Error("UID 应为不带前导零的正整数");
      uids.add(uid);
    };
    if (/^[{[]/.test(text)) {
      let obj;
      try {
        obj = JSON.parse(text);
      } catch {
        throw new Error("无法解析名单，请检查 JSON 格式");
      }
      if (obj.config || obj.block) throw new Error("规则配置请用「导入与导出 → 从文件导入」");
      const rules = obj.rules;
      if (!rules || !Array.isArray(rules.uids) && !Array.isArray(rules.upNames) || Object.keys(rules).some((key) => key !== "uids" && key !== "upNames")) {
        throw new Error("仅支持含 UID 或 UP 主名称的名单。完整订阅请用「规则订阅」");
      }
      for (const dim of ["uids", "upNames"]) {
        const entries = rules[dim];
        if (entries === void 0) continue;
        if (!Array.isArray(entries)) throw new Error("名单字段应为字符串数组");
        for (const value of entries) {
          if (typeof value !== "string" || !value.trim()) throw new Error("名单条目应为非空字符串");
          if (dim === "uids") addUid(value.trim());
          else names.push(value.trim());
        }
      }
    } else {
      for (const rawLine of text.split(/[\r\n]+/)) {
        const line = rawLine.trim().replace(/(?:^|[\s,，;；、])[!#].*$/, "").trim();
        if (!line) continue;
        if (/^[<{[]|^(?:kw|tag|bv|part|bio|title)\s*:/i.test(line))
          throw new Error("请载入纯文本名单，完整订阅请用「规则订阅」");
        for (const token of line.split(/[\s,，;；、]+/)) {
          if (!token) continue;
          if (/^uid:/i.test(token)) addUid(token.slice(4));
          else if (/^up:/i.test(token)) {
            if (token.length === 3) throw new Error("请在 up: 后紧接名称");
            names.push(token.slice(3));
          } else if (/^\d{3,}$/.test(token)) addUid(token);
          else names.push(token);
        }
      }
    }
    return { uids: [...uids], names };
  }

  // src/ui/panel/sections/name-list.ts
  var nameListSection = {
    tab: "tools",
    render(host2, ctx) {
      const listSec = document.createElement("div");
      listSec.className = "sec";
      listSec.innerHTML = `<label>批量处理名单</label>
      <textarea id="bfb-list-input" class="bfb-listta" rows="4" placeholder="输入 UID 或 UP 主名称，用空格、逗号、分号或换行分隔。&#10;至少 3 位纯数字视为 UID。短 UID 请加 uid:，数字名称请加 up:。"></textarea>
      <div class="toolbar" style="margin-top:6px">
        <button class="act ghost" id="bfb-list-file">从文件载入</button>
        <button class="act ghost" id="bfb-list-url">从网址载入</button>
        <button class="act ghost" id="bfb-list-account">从账号黑名单导入</button>
      </div>
      <div class="toolbar" style="margin-top:6px">
        <button class="act" id="bfb-list-hide">仅屏蔽（本地）</button>
        <button class="act ghost" id="bfb-list-block">预览账号拉黑名单</button>
        <button class="act ghost" id="bfb-list-stop" style="display:none;color:#e67e22">停止</button>
      </div>
      <div class="hint">支持纯文本和只含 rules.uids、rules.upNames 的 JSON。以 # 或 ! 开头的行会跳过。从账号导入只追加本地 UID。拉黑会写入账号黑名单，无法批量撤销。仅有名称时只在本地屏蔽。</div>
      <div id="bfb-list-status" class="stat" style="margin-top:6px;min-height:1.2em"></div>`;
      host2.appendChild(listSec);
      const listTa = q(listSec, "#bfb-list-input");
      const listStatus = q(listSec, "#bfb-list-status");
      const parseList = () => {
        try {
          const { uids, names } = parseNameList(listTa.value);
          return { uids, names: [...new Set(names)] };
        } catch (err) {
          summary.textContent = String(err.message);
          return null;
        }
      };
      const summary = document.createElement("div");
      summary.className = "stat";
      summary.id = "bfb-list-summary";
      summary.setAttribute("aria-live", "polite");
      listTa.after(summary);
      const preview = () => {
        const parsed = parseList();
        if (!parsed) return;
        const { uids, names } = parsed;
        summary.textContent = listTa.value.trim() ? `去重后 ${uids.length} 个 UID · ${names.length} 个名称。仅含名称的条目只在本地处理。` : "可粘贴名单，或从文件、网址载入。";
      };
      const append = (text) => {
        const combined = listTa.value ? listTa.value + "\n" + text : text;
        try {
          const { uids, names } = parseNameList(text);
          if (!uids.length && !names.length) throw new Error("未找到可载入的 UID 或名称");
          parseNameList(combined);
        } catch (err) {
          return toast(err.message, "warn");
        }
        listTa.value = combined;
        preview();
        toast("已载入名单，请核对后操作");
      };
      listTa.oninput = preview;
      preview();
      const addLocalMany = (uids, names) => {
        const n = pushUnique(CONFIG.block.uids, uids) + pushUnique(CONFIG.block.upNames, names);
        if (n) {
          saveConfig();
          rescanAfterRuleChange();
        }
        return n;
      };
      q(listSec, "#bfb-list-file").onclick = () => {
        const inp = document.createElement("input");
        inp.type = "file";
        inp.accept = ".txt,.csv,.json,text/plain,application/json";
        inp.onchange = () => {
          const f = inp.files && inp.files[0];
          if (!f) return;
          const r = new FileReader();
          r.onload = () => append(String(r.result || ""));
          r.readAsText(f);
        };
        inp.click();
      };
      q(listSec, "#bfb-list-url").onclick = () => {
        promptModal("输入纯文本名单的网址，每行一个 UID 或 UP 主名称。", { title: "从网址载入", placeholder: "https://…", okText: "载入" }).then((input) => {
          const url = (input || "").trim();
          if (!url) return;
          if (!/^https?:\/\//i.test(url)) return toast("请输入有效的 HTTP 或 HTTPS 网址", "warn");
          toast("载入中…");
          const sent = gmRequest({
            method: "GET",
            url,
            timeout: 15e3,
            onload: (r) => {
              if (r.status >= 200 && r.status < 300 && r.responseText) {
                append(r.responseText);
              } else toast("载入失败：HTTP " + r.status, "error");
            },
            onerror: () => toast("网络错误，载入失败", "error"),
            ontimeout: () => toast("载入超时", "error")
          });
          if (!sent) toast("当前环境不支持联网载入", "warn");
        });
      };
      q(listSec, "#bfb-list-account").onclick = () => {
        const controls = listSec.querySelectorAll("button");
        listSec.dataset.busy = "1";
        controls.forEach((el2) => el2.disabled = true);
        listStatus.textContent = "正在读取账号黑名单…";
        importAccountBlacklist(
          (r) => {
            delete listSec.dataset.busy;
            controls.forEach((el2) => el2.disabled = false);
            if (!r) {
              listStatus.textContent = "未导入。请确认登录账号未变化，并检查网络后重试。";
              return;
            }
            const dup = r.fetched - r.added;
            listStatus.textContent = `账号黑名单共 ${r.total} 人，本次读到 ${r.fetched} 条，本地新增 ${r.added} 条` + (dup > 0 ? `（${dup} 条本地已有）` : "") + (r.truncated ? "。未能读完，请稍后重试。" : "");
            const result = listStatus.textContent;
            toast(result, r.truncated ? "warn" : "success");
            ctx.rerender();
          },
          (done, total, paused) => {
            listStatus.textContent = paused ? `请求受限，约  ${Math.ceil(riskGuard.remaining() / 1e3)}s 后自动继续 · 已读 ${done}${total ? "/" + total : ""}` : `读取中 ${done}${total ? "/" + total : ""}…`;
          }
        );
      };
      q(listSec, "#bfb-list-hide").onclick = () => {
        const parsed = parseList();
        if (!parsed) return toast(summary.textContent || "名单格式有误", "warn");
        const { uids, names } = parsed;
        if (!uids.length && !names.length) return toast("请输入 UID 或 UP 主名称");
        const n = addLocalMany(uids, names);
        toast(`本地屏蔽新增 ${n} 条，跳过 ${uids.length + names.length - n} 条`);
        ctx.rerender();
      };
      q(listSec, "#bfb-list-block").onclick = async () => {
        const parsed = parseList();
        if (!parsed) return toast(summary.textContent || "名单格式有误", "warn");
        const { uids, names } = parsed;
        if (!uids.length && !names.length) return toast("请输入 UID 或 UP 主名称");
        const nameTip = names.length ? ` 另有 ${names.length} 个名称仅在本地屏蔽。` : "";
        const limitTip = uids.length > 200 ? " 批量操作可能受限，建议分批处理。" : "";
        const run = (uids2, valid) => {
          const nLocal = uids2.length ? pushUnique(CONFIG.block.upNames, names) : addLocalMany([], names);
          if (uids2.length && nLocal) saveConfig();
          if (!uids2.length) {
            toast(`本地屏蔽新增 ${nLocal} 条，跳过 ${names.length - nLocal} 条`);
            ctx.rerender();
            return;
          }
          listStatus.textContent = `准备拉黑 ${uids2.length} 个…`;
          const stopBtn = q(listSec, "#bfb-list-stop");
          const controls = listSec.querySelectorAll("button:not(#bfb-list-stop), textarea");
          const resetButtons = () => {
            delete listSec.dataset.busy;
            stopBtn.style.display = "none";
            stopBtn.disabled = false;
            stopBtn.textContent = "停止";
            controls.forEach((el2) => el2.disabled = false);
          };
          listSec.dataset.busy = "1";
          controls.forEach((el2) => el2.disabled = true);
          stopBtn.style.display = "";
          const ctl = doBlacklistMany(
            uids2.map((u) => ({ uid: u, name: "" })),
            (r) => {
              resetButtons();
              const failUids = r.failed.filter((f) => f.code != null).map((f) => f.uid);
              listStatus.textContent = formatBlockResult(r) + (nLocal ? ` · 本地新增 ${nLocal} 个名称` : "") + (failUids.length || r.done < r.total ? "。已回填失败和未处理的 UID。" : "");
              const remain = r.cancelled ? uids2.slice(r.done) : [];
              const refill = failUids.concat(remain);
              listTa.value = refill.map((uid) => uid.length < 3 ? "uid:" + uid : uid).join("\n");
              preview();
              toast(formatBlockResult(r), r.failed.length ? "warn" : "success");
              ctx.rerender();
            },
            (pg) => {
              listStatus.textContent = pg.paused ? `请求受限，约 ${pg.wait} 秒后继续 · 已处理 ${pg.done}/${pg.total}` : `拉黑中 ${pg.done}/${pg.total} · 新增 ${pg.added} · 已在黑名单 ${pg.already} · 失败或未知 ${pg.fail}`;
              ctx.refreshStats();
            },
            valid
          );
          stopBtn.onclick = () => {
            stopBtn.disabled = true;
            stopBtn.textContent = "停止中…";
            listStatus.textContent = "正在等待当前请求完成…";
            ctl.cancel();
          };
        };
        if (!uids.length) {
          const current2 = watchConfig();
          const confirmed = await confirmModal(
            `这份名单只有 ${names.length} 个名称，没有可写入账号的 UID。要把这些名称加入本地视频黑名单吗？`,
            { title: "仅含 UP 主名称", okText: "仅在本地屏蔽" }
          );
          if (!confirmed) return;
          if (!current2()) return toast("规则已变化，请重新预览", "warn");
          return run([], () => true);
        }
        const plan = await prepareAccounts(uids.map((uid) => ({ uid, source: "导入名单" })), nameTip + limitTip);
        if (plan && plan.valid()) run(plan.selected.map((t) => t.uid), plan.valid);
      };
    }
  };

  // src/ui/panel/sections/subscriptions.ts
  var SUB_DIM_LABEL = {
    uids: "UID",
    upNames: "UP 主名称",
    keywords: "关键词",
    partitions: "分区",
    tags: "视频标签",
    upBio: "UP 主简介",
    bvids: "BV 号"
  };
  function refreshSubscriptionList() {
    document.querySelector("#bfb-sub-list")?.dispatchEvent(new Event("bfb-sub-sync"));
  }
  var subscriptionsSection = {
    tab: "tools",
    render(host2) {
      const subSec = document.createElement("div");
      subSec.className = "sec";
      subSec.innerHTML = `<label>规则订阅</label>
      <div class="addrow"><input type="text" id="bfb-sub-url" placeholder="订阅网址（JSON 或纯文本）"></div>
      <div class="addrow" style="margin-top:6px"><input type="text" id="bfb-sub-name" placeholder="备注名（可选）"><button id="bfb-sub-add">添加</button></div>
      <div class="hint">定期访问订阅网址，更新屏蔽规则。白名单和开关保持不变。请只添加可信来源。</div>
      <div class="toolbar" style="margin-top:8px"><button class="act ghost" id="bfb-sub-refresh">刷新全部订阅</button></div>
      <div id="bfb-sub-list" style="margin-top:8px"></div>`;
      host2.appendChild(subSec);
      const subListEl = q(subSec, "#bfb-sub-list");
      const fmtSubTime = (t) => t ? new Date(t).toLocaleString() : "从未";
      const renderSubList = () => {
        subListEl.innerHTML = "";
        const store = loadSubStore();
        const subs = CONFIG.subscriptions || [];
        if (!subs.length) {
          const e = document.createElement("div");
          e.className = "empty";
          e.textContent = "暂无订阅";
          subListEl.appendChild(e);
          return;
        }
        const findSub = (url) => (CONFIG.subscriptions || []).find((s) => s.url === url);
        subs.forEach((sub) => {
          const e = store[sub.url] || {};
          const status = e.ok ? `${e.error ? "更新失败，沿用缓存（" + e.error + "）" : "已同步"} · ${e.count || 0} 条 · 上次成功 ${fmtSubTime(e.lastSync)}` : e.error ? `${e.error}` : "未同步";
          const row = document.createElement("div");
          row.className = "bfb-sub-row";
          row.innerHTML = `
          <label class="switch" style="margin:0"><input type="checkbox" class="sub-en" ${sub.enabled ? "checked" : ""}> <b>${escapeHtml(sub.name || metaGet(e.meta, "title") || "订阅")}</b></label>
          <div class="bfb-sub-url">${escapeHtml(sub.url)}</div>
          <div class="bfb-sub-status">${escapeHtml(status)}</div>
          <div class="chip-bar"><button class="chip-act sub-refresh">刷新</button><button class="chip-act sub-del">删除</button></div>`;
          q(row, ".sub-en").onchange = (ev) => {
            const cur = findSub(sub.url);
            if (!cur) return renderSubList();
            cur.enabled = ev.target.checked;
            saveConfig();
            rescanAfterRuleChange();
          };
          q(row, ".sub-refresh").onclick = () => {
            toast("刷新中…");
            syncSubscription(sub.url, (ok, changed) => {
              if (ok === null) return;
              if (changed) rescanAfterRuleChange();
              refreshSubscriptionList();
              toast(ok ? "已刷新" : "刷新失败");
            });
          };
          q(row, ".sub-del").onclick = () => {
            confirmModal("删除该订阅？其规则将立即移除。", { title: "删除订阅", okText: "删除", danger: true }).then((ok) => {
              if (!ok) return;
              const i = (CONFIG.subscriptions || []).findIndex((s) => s.url === sub.url);
              if (i >= 0) CONFIG.subscriptions.splice(i, 1);
              const st = loadSubStore(true);
              delete st[sub.url];
              saveSubStore(st);
              saveConfig();
              rescanAfterRuleChange();
              renderSubList();
            });
          };
          if (e.ok && e.rules) {
            const det = document.createElement("details");
            det.className = "bfb-sub-rules";
            const sum = document.createElement("summary");
            sum.textContent = "查看规则 / 单独停用";
            det.appendChild(sum);
            const box = document.createElement("div");
            det.appendChild(box);
            let built = false;
            const buildRules = () => {
              if (built) return;
              built = true;
              box.innerHTML = "";
              for (const dim of SUB_DIMS) {
                const arr = e.rules && e.rules[dim];
                if (!Array.isArray(arr) || !arr.length) continue;
                const path = subRulePath(sub.url, dim);
                renderListField(box, {
                  subscription: true,
                  label: SUB_DIM_LABEL[dim] || dim,
                  model: dim === "uids" || dim === "upNames" ? personModel(arr, path, dim === "uids") : chipModel(arr, false, path)
                });
              }
            };
            det.addEventListener("toggle", () => {
              if (det.open) buildRules();
            });
            row.appendChild(det);
          }
          subListEl.appendChild(row);
        });
      };
      subListEl.addEventListener("bfb-sub-sync", renderSubList);
      renderSubList();
      q(subSec, "#bfb-sub-add").onclick = () => {
        const urlEl = q(subSec, "#bfb-sub-url");
        const nameEl = q(subSec, "#bfb-sub-name");
        const url = (urlEl.value || "").trim();
        const name = (nameEl.value || "").trim();
        if (!/^https?:\/\//i.test(url)) return toast("请输入有效的 HTTP 或 HTTPS 网址");
        if ((CONFIG.subscriptions || []).some((s) => s.url === url)) return toast("该订阅已存在");
        CONFIG.subscriptions = CONFIG.subscriptions || [];
        CONFIG.subscriptions.push({ url, name, enabled: true });
        saveConfig();
        urlEl.value = "";
        nameEl.value = "";
        renderSubList();
        toast("已添加，正在更新…");
        syncSubscription(url, (ok, changed) => {
          if (ok === null) return;
          if (changed) rescanAfterRuleChange();
          refreshSubscriptionList();
          toast(ok ? "订阅已同步" : "更新失败，请检查订阅网址");
        });
      };
      q(subSec, "#bfb-sub-refresh").onclick = () => {
        toast("刷新全部订阅…");
        refreshSubscriptions(true, (n, failed) => {
          refreshSubscriptionList();
          toast("刷新完成，" + n + " 个来源规则有变动，" + failed + " 个失败", failed ? "warn" : "success");
        });
      };
    }
  };

  // src/ui/panel/sections/batch-block.ts
  var batchBlockSection = {
    tab: "tools",
    render(host2, ctx) {
      const batch = document.createElement("div");
      batch.className = "sec";
      batch.innerHTML = `<label>批量拉黑</label>
      <button class="act" id="bfb-batch-block" style="width:100%">预览当前页已屏蔽的 UP 主</button>
      <button class="act ghost" id="bfb-batch-stop" style="display:none;width:100%;margin-top:6px;color:#e67e22">停止</button>
      <div class="hint">按当前规则核对本页拦截记录，跳过已放行的视频。缺少 UID 时会联网查询。确认后写入账号黑名单，可停止后续请求。</div>
      <div id="bfb-batch-result" class="stat" style="margin-top:6px;min-height:1.2em"></div>`;
      host2.appendChild(batch);
      const btn = q(batch, "#bfb-batch-block");
      const stopBtn = q(batch, "#bfb-batch-stop");
      const resultEl = q(batch, "#bfb-batch-result");
      const showResult = (r) => {
        resultEl.textContent = formatBlockResult(r);
        if (r.addedUids.length) {
          const exp = document.createElement("button");
          exp.className = "chip-act";
          exp.style.marginLeft = "8px";
          exp.textContent = `导出新增 ${r.addedUids.length} 个 UID`;
          exp.title = "导出本次新拉黑的 UID，便于日后手动撤销或核对";
          exp.onclick = () => {
            const blob = new Blob([r.addedUids.join("\n") + "\n"], { type: "text/plain" });
            const a = document.createElement("a");
            a.href = URL.createObjectURL(blob);
            a.download = `biliHoyoFairy-blacklisted-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.txt`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 2e3);
          };
          resultEl.appendChild(exp);
        }
      };
      const runBlacklist = (all, valid) => {
        const origLabel = btn.textContent || "";
        btn.disabled = true;
        stopBtn.style.display = "";
        stopBtn.disabled = false;
        stopBtn.textContent = "停止";
        resultEl.textContent = "";
        let ctl = null;
        stopBtn.onclick = () => {
          if (!ctl) return;
          stopBtn.disabled = true;
          stopBtn.textContent = "停止中…";
          ctl.cancel();
        };
        ctl = doBlacklistMany(
          all,
          (r) => {
            delete batch.dataset.busy;
            btn.disabled = false;
            btn.textContent = origLabel;
            stopBtn.style.display = "none";
            showResult(r);
            toast(formatBlockResult(r), r.failed.length ? "warn" : "success");
            ctx.rerender();
          },
          (pg) => {
            btn.textContent = pg.paused ? `请求受限，暂停 ${pg.wait}s · ${pg.done}/${pg.total}` : `拉黑中 ${pg.done}/${pg.total}…`;
          },
          valid
        );
      };
      btn.onclick = async () => {
        if (!CONFIG.enabled || CONFIG.reviewMode) {
          toast("请恢复拦截并退出审查模式后再操作", "warn");
          return;
        }
        const items = networkCandidates().map((info) => ({ ...info, source: "已拦截" }));
        for (const card of queryAllRoots("[" + ATTR_BLOCKED + "]", true)) {
          const info = extractCardInfo(card, true);
          const cached2 = cachedCardInfo(card);
          if (!cached2 || cached2.bvid !== info.bvid || cached2.uid && cached2.uid !== info.uid) continue;
          items.push({ ...info, source: "页面卡片", current: () => {
            if (!card.isConnected || !card.hasAttribute(ATTR_BLOCKED)) return false;
            const now = extractCardInfo(card, true);
            return now.bvid === info.bvid && now.uid === info.uid;
          } });
        }
        const controller = new AbortController();
        batch.dataset.busy = "1";
        btn.disabled = true;
        stopBtn.disabled = false;
        stopBtn.style.display = "";
        stopBtn.textContent = "取消解析";
        const reset = () => {
          delete batch.dataset.busy;
          btn.disabled = false;
          stopBtn.style.display = "none";
          resultEl.textContent = "";
        };
        stopBtn.onclick = () => {
          controller.abort();
          reset();
        };
        resultEl.textContent = "正在核对作者和白名单…";
        const plan = await prepareAccounts(items, "", controller.signal);
        if (controller.signal.aborted) return;
        if (!plan || !plan.valid()) return reset();
        runBlacklist(plan.selected, plan.valid);
      };
    }
  };

  // src/ui/panel/sections/reset.ts
  var resetSection = {
    tab: "tools",
    render(host2, ctx) {
      const tool = document.createElement("div");
      tool.className = "sec toolbar";
      tool.innerHTML = `<button class="act ghost" id="bfb-clearcount">清空计数 / 记录</button><button class="act ghost" id="bfb-reset">恢复默认</button>`;
      host2.appendChild(tool);
      q(tool, "#bfb-clearcount").onclick = () => {
        CONFIG.blockedCount = 0;
        saveStats(true);
        setSessionBlocked(0);
        blockedLog.length = 0;
        clearBlockedTargets();
        saveConfig();
        updateBadge();
        ctx.rerender();
        toast("已清空计数与本次记录");
      };
      q(tool, "#bfb-reset").onclick = () => {
        confirmModal("将清空本地规则和订阅，并重置所有设置。此操作不会更改 B 站账号黑名单，无法直接撤销。", { title: "恢复默认", okText: "恢复默认", danger: true }).then((ok) => {
          if (!ok) return;
          Object.assign(CONFIG, structuredClone(DEFAULT_CONFIG));
          saveConfig();
          rescanAfterRuleChange();
          ctx.rerender();
        });
      };
    }
  };

  // src/ui/panel/sections/help.ts
  var topics = [
    [
      "syntax",
      "规则语法",
      [
        "普通关键词匹配包含该词的内容。多条规则可用换行或逗号分隔。",
        "视频黑名单中的关键词默认匹配标题、UP 主名和分区。可用前缀限定范围，例如 title:旅行攻略、up:示例作者、part:数码。",
        "正则表达式用斜线包围，例如 /旅行|摄影/。可在「工具 → 正则测试器」试用。含逗号的正则请单独写一行。",
        "组合标签用空格分隔，例如「旅行 摄影」。同一视频需同时匹配组内全部标签。"
      ]
    ],
    [
      "priority",
      "匹配优先级",
      [
        "视频白名单优先于视频屏蔽规则。只想放行一条视频时，使用 BV 号。放行 UP 主会影响该作者的全部视频。",
        "评论有独立的名单和过滤条件。放行视频作者不会同时放行其评论。",
        "严格搜索要求包含所有搜索词。同词豁免只跳过与搜索词相同的普通标题关键词，其他条件仍生效。"
      ]
    ],
    [
      "network",
      "联网说明",
      [
        "联网过滤按需查询 B 站的视频标签、点赞数和作者资料，也可补全 UID 对应的名称。缺少数据时会跳过相关条件。",
        "视频标签需要加载后才能获取。若视频已在加载前被移除，标签白名单无法恢复该条结果，请使用 BV 号放行。",
        "订阅会定期访问已添加的地址。从网址载入名单、查询投稿人和账号操作也会联网，不受联网过滤开关控制。"
      ]
    ],
    [
      "account",
      "账号操作",
      [
        "本地屏蔽仅修改脚本名单。确认拉黑后会写入 B 站账号黑名单，并添加本地视频屏蔽。评论入口还会添加本地评论屏蔽。",
        "未登录、请求失败或结果未知时，仍会在本地屏蔽已处理用户的视频。无法确认结果时请先核对账号黑名单。停止只取消未开始的请求。",
        "本页仅可用同一账号逐人撤销近期新增的拉黑，刷新后请到 B 站管理。撤销会保留原有、删后重加的规则和评论屏蔽。",
        "从账号黑名单导入只追加本地 UID，不会删除本地规则或更改账号。"
      ]
    ],
    [
      "faq",
      "常见问题",
      [
        "视频为什么还在？请检查是否开启了审查模式、命中白名单，或在搜索页关闭了过滤。",
        "如何找回视频？在「最近拦截」点击标题，或选择放行。加载前移除的视频下次加载时才会重新判断，不保证再次推荐。",
        "如何临时隐藏？右键选择「仅隐藏这张」，不会添加规则。要持续屏蔽，请选择「屏蔽此视频」。",
        "如何排查问题？在「工具 → 运行状态」刷新检查。反馈时可附上脚本版本和复现步骤，请勿附带私人名单或账号信息。"
      ]
    ]
  ];
  var helpSection = {
    tab: "tools",
    render(host2, ctx) {
      for (const [key, title, paragraphs] of topics) {
        const item = document.createElement("details");
        item.id = "bfb-help-" + key;
        item.className = "sec bfb-help";
        const heading = document.createElement("summary");
        heading.textContent = title;
        item.append(heading);
        for (const text of paragraphs) {
          const p = document.createElement("p");
          p.textContent = text;
          item.append(p);
        }
        host2.append(item);
      }
      for (const [tab, key, title] of [
        ["black", "syntax", "规则语法"],
        ["allow", "priority", "匹配优先级"],
        ["api", "network", "联网说明"],
        ["comment", "priority", "匹配优先级"]
      ]) {
        const button = document.createElement("button");
        button.textContent = title;
        button.className = "bfb-help-link";
        button.onclick = () => ctx.go("tools", "#bfb-help-" + key);
        const group = ctx.groups[tab];
        (group.querySelector(".grp-tip") || group).append(button);
      }
    }
  };

  // src/ui/panel/sections/health.ts
  var healthSection = {
    tab: "tools",
    render(host2) {
      const sec = document.createElement("div");
      sec.className = "sec";
      sec.innerHTML = `<label>运行状态 <button class="act ghost" id="bfb-health-refresh" style="float:right">刷新</button></label>
      <div id="bfb-health-sum" class="bfb-health-state" role="status"></div>
      <div id="bfb-health-warn" class="hint"></div>
      <details><summary>详细信息</summary><div id="bfb-health-timing" class="stat"></div></details>`;
      host2.appendChild(sec);
      const sum = q(sec, "#bfb-health-sum");
      const refresh = () => {
        const b = CONFIG.block;
        const needsLikes = !CONFIG.apiFilters && (b.minLikes > 0 || b.maxLikes > 0 || b.spamLikeRatio > 0);
        const { title, tips } = filterStatus(CONFIG.enabled, needsLikes);
        sum.textContent = title;
        sum.classList.toggle("limited", title === "部分功能受限");
        q(sec, "#bfb-health-warn").textContent = tips.join(" ");
        const times = timingReport();
        const lines = [healthSummary(), ...healthNotes(), ...times.length ? ["调试耗时", ...times] : []];
        q(sec, "#bfb-health-timing").replaceChildren(
          ...lines.map((text) => {
            const row = document.createElement("p");
            row.textContent = text;
            return row;
          })
        );
      };
      host2.addEventListener("bfb-show", refresh);
      host2.addEventListener("bfb-route", refresh);
      q(sec, "#bfb-health-refresh").onclick = refresh;
      refresh();
    }
  };

  // src/rulehealth.ts
  var OBSERVE_DAYS = 7;
  var DAY = 864e5;
  function ruleHealth() {
    const refs = enumerateRules();
    const stats = CONFIG.ruleStats || {};
    const byKey = new Map(refs.map((r) => [r.key, r]));
    const since = CONFIG.ruleStatsSince || 0;
    const days = since ? Math.floor((Date.now() - since) / DAY) : 0;
    const ready2 = !!since && days >= OBSERVE_DAYS;
    const hot = Object.keys(stats).map((key) => ({ key, n: stats[key], ref: byKey.get(key) || null })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
    const dead = [];
    const inactive = [];
    const disabled = [];
    for (const r of refs) {
      if (stats[r.key]) continue;
      if (r.disabled) disabled.push(r);
      else if (!r.active) inactive.push(r);
      else if (ready2) dead.push(r);
    }
    return { days, ready: ready2, hot, dead, inactive, disabled };
  }
  function pruneRuleStats() {
    const stats = CONFIG.ruleStats;
    if (!stats) return 0;
    const live = new Set(enumerateRules().map((r) => r.key));
    let n = 0;
    for (const k of Object.keys(stats)) {
      if (!live.has(k)) {
        delete stats[k];
        n++;
      }
    }
    if (n) scheduleStatsSave();
    return n;
  }

  // src/ui/panel/sections/rule-health.ts
  var HOT_N = 5;
  var DEAD_N = 50;
  var ruleHealthSection = {
    tab: "tools",
    render(host2, ctx) {
      const sec = document.createElement("div");
      sec.className = "sec";
      sec.innerHTML = `<label>规则分析 <button class="act ghost" id="bfb-rh-refresh" style="float:right">刷新</button></label>
      <div class="stat" id="bfb-rh-since"></div>
      <div class="stat" id="bfb-rh-hot" style="margin-top:4px"></div>
      <div id="bfb-rh-dead" style="margin-top:6px"></div>`;
      host2.appendChild(sec);
      const sinceEl = q(sec, "#bfb-rh-since");
      const hotEl = q(sec, "#bfb-rh-hot");
      const deadEl = q(sec, "#bfb-rh-dead");
      const render = () => {
        pruneRuleStats();
        const h = ruleHealth();
        sinceEl.textContent = h.days ? `已统计 ${h.days} 天。仅记录实际命中的原因，同一规则的命中合并计算。` : "暂无命中数据。首次命中后开始统计。";
        hotEl.innerHTML = h.hot.length ? "常见命中原因　" + h.hot.slice(0, HOT_N).map((x) => `<span title="累计命中次数">${escapeHtml(displayReason(x.key))}×${x.n}</span>`).join("  ") : "";
        hotEl.style.display = h.hot.length ? "" : "none";
        deadEl.innerHTML = "";
        if (h.disabled.length) {
          const n = document.createElement("div");
          n.className = "hint";
          n.textContent = `已停用 ${h.disabled.length} 条规则 · ${h.disabled.map((r) => r.line).join("、")}`;
          deadEl.appendChild(n);
        }
        if (h.inactive.length) {
          const n = document.createElement("div");
          n.className = "hint";
          n.textContent = `${h.inactive.length} 条规则需要开启联网过滤或评论过滤，暂不计入分析。`;
          deadEl.appendChild(n);
        }
        if (!h.ready) {
          const n = document.createElement("div");
          n.className = "hint";
          n.textContent = h.days ? `再过 ${OBSERVE_DAYS - h.days} 天显示未命中的规则。` : `统计满 ${OBSERVE_DAYS} 天后显示未命中的规则。`;
          deadEl.appendChild(n);
          return;
        }
        if (!h.dead.length) {
          const n = document.createElement("div");
          n.className = "hint";
          n.style.color = "var(--muted)";
          n.textContent = "当前没有需要检查的未命中规则。";
          deadEl.appendChild(n);
          return;
        }
        const title = document.createElement("div");
        title.className = "hint";
        title.textContent = `${h.dead.length} 条规则尚未记录到命中。新增规则的统计时间可能较短。`;
        deadEl.appendChild(title);
        const list = document.createElement("div");
        list.style.cssText = "max-height:180px;overflow:auto;overscroll-behavior:contain;margin-top:4px;font-size:12px";
        h.dead.slice(0, DEAD_N).forEach((r) => {
          const row = document.createElement("div");
          row.className = "log-row";
          const tx = document.createElement("span");
          tx.className = "log-tx";
          tx.innerHTML = `<span class="log-rs">[${escapeHtml(r.dim)}]</span> ${escapeHtml(r.line)}`;
          tx.title = r.line;
          row.appendChild(tx);
          if (r.subUrl) {
            const sub = document.createElement("span");
            sub.className = "log-src";
            sub.textContent = "订阅";
            sub.title = "可单独停用。请在规则订阅中管理来源。";
            row.appendChild(sub);
          }
          const off = document.createElement("button");
          off.className = "log-pass";
          off.textContent = "停用";
          off.title = r.subUrl ? "停用此订阅规则" : "停用此规则";
          off.onclick = () => {
            toggleRuleDisabled(rulePathOf(r), r.line);
            toast(`已停用规则 · ${r.line}`);
            ctx.rerender();
          };
          row.appendChild(off);
          if (!r.subUrl) {
            const del = document.createElement("button");
            del.className = "log-pass";
            del.textContent = "删除";
            del.title = "从名单中删除这条规则";
            del.onclick = () => {
              const current2 = watchConfig();
              confirmModal(`将从「${r.dim}」名单中删除这条规则：
${r.line}`, {
                title: "删除规则",
                okText: "删除",
                danger: true
              }).then((ok) => {
                if (!ok) return;
                const arr = ruleListOf(r);
                const at = arr.indexOf(r.line);
                if (!current2() || at < 0 || !removeFromList(arr, r.line)) return toast("规则已变化，请重新核对");
                const stillRemoved = watchConfig();
                toast(`已删除规则：${r.line}`, "info", {
                  label: "撤销",
                  onClick: () => {
                    if (!stillRemoved()) return toast("规则已变化，请重新核对");
                    restoreToList(arr, r.line, at);
                    ctx.rerender();
                  }
                });
                ctx.rerender();
              });
            };
            row.appendChild(del);
          }
          list.appendChild(row);
        });
        if (h.dead.length > DEAD_N) {
          const more = document.createElement("div");
          more.className = "hint";
          more.textContent = `仅显示前 ${DEAD_N} 条，共 ${h.dead.length} 条。`;
          list.appendChild(more);
        }
        deadEl.appendChild(list);
      };
      q(sec, "#bfb-rh-refresh").onclick = render;
      render();
    }
  };

  // src/ui/panel/sections/log.ts
  function link(text, href) {
    if (!href) return document.createTextNode(text);
    const a = document.createElement("a");
    a.textContent = text;
    a.href = href;
    a.className = "log-link";
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  }
  function rowFor(b, ctx) {
    const row = document.createElement("article");
    row.className = "log-row";
    const comment = b.source === "CMT";
    const account = b.source === "BL";
    const net = b.source === "NET";
    const source = comment ? "评论" : account ? "账号" : net ? "加载前拦截" : "页面匹配";
    const title = b.title || b.link || b.bvid || b.up || b.uid && "UID " + b.uid || source;
    const url = b.bvid ? "https://www.bilibili.com/video/" + encodeURIComponent(b.bvid) : /^https?:\/\//i.test(b.link) ? b.link : "";
    const author = b.uid ? "https://space.bilibili.com/" + encodeURIComponent(b.uid) : "";
    const up = b.up || b.uid && "UID " + b.uid;
    const icon = comment ? "chat" : account ? "user" : "video";
    row.innerHTML = `<div class="log-main"><span class="log-kind">${glyph(icon)}</span>
    <div class="log-tx"><strong></strong><div class="log-meta"></div></div></div>
    <div class="log-reason"></div><div class="log-actions"></div>`;
    q(row, "strong").append(link(title, url));
    q(row, "strong").title = title;
    const meta = q(row, ".log-meta");
    if (up && up !== title) meta.append(link(up, author), " · ");
    if (up === title && author) q(row, "strong").replaceChildren(link(title, author));
    meta.append(source);
    meta.title = [b.up, b.uid, b.bvid].filter(Boolean).join(" · ");
    const allowedUp = comment ? M.cmtAllowUidSet.has(b.uid) || M.cmtAllowNameSet.has(lc(b.up)) : authorAllowed(b);
    const allowedVideo = !!b.bvid && M.allowBvidSet.has(b.bvid);
    const status = allowedUp ? comment ? "已放行评论者" : "已放行此 UP 主" : allowedVideo ? "已放行此视频" : "";
    const reason = q(row, ".log-reason");
    reason.textContent = displayReason(b.reason);
    if (!account && status) {
      const mark = document.createElement("span");
      mark.className = "log-current";
      mark.textContent = status + (net ? " · 下次加载生效" : "");
      reason.prepend(mark);
    }
    const actions = q(row, ".log-actions");
    function button(parent, label, cls, action) {
      const el2 = document.createElement("button");
      el2.className = cls;
      el2.textContent = label;
      el2.onclick = action;
      parent.append(el2);
      return el2;
    }
    if (!account && !comment && b.bvid && !allowedVideo && !allowedUp) {
      button(actions, "只放行此视频", "log-pass primary", () => videoAction(b, "allowVideo", net)).title = "加入视频白名单，不影响同一 UP 主的其他视频";
    }
    if (!account && up && !allowedUp) {
      if (comment && /^评论(?:用户|UID|昵称词):/.test(b.reason)) {
        button(actions, "放行评论者", "log-pass", () => commentAction(b.uid, b.up, true));
      } else if (!comment) {
        button(actions, "放行此 UP 主", "log-pass", () => videoAction(b, "allowUp", net)).title = "加入 UP 主白名单，放行这位作者的全部视频";
      }
    }
    if (!account && status)
      button(actions, "查看放行规则", "log-pass", () => {
        const uid = (comment ? M.cmtAllowUidSet : M.allowUidSet).has(b.uid);
        const key = comment ? uid ? "allowUids" : "allowNames" : !allowedUp ? "bvids" : uid ? "uids" : "upNames";
        ctx.go(
          comment ? "comment" : "allow",
          '[data-field="' + key + '"]',
          !allowedUp ? b.bvid : uid ? b.uid : b.up
        );
      });
    if (account && b.accountResult === "added" && canUndo(b.uid, b.operation)) {
      button(
        actions,
        "撤销账号拉黑",
        "log-undo",
        () => void confirmUnblock(b.uid, b.operation, b.up, refreshPanelIfOpen)
      );
    }
    const extra = document.createElement("div");
    extra.className = "log-extra";
    extra.hidden = true;
    const loc = account ? null : comment ? locateCommentRule(b.reason) : locateRule(b.reason);
    if (loc) {
      const arr = comment ? CONFIG.comment : CONFIG.block;
      const list = arr[loc.field];
      button(extra, "删除这条规则", "log-delete", async () => {
        const version2 = ruleVersion;
        const current2 = watchConfig();
        const ok = await confirmModal(`删除「${loc.line}」后，该规则将不再过滤任何${comment ? "评论" : "视频"}。`, {
          title: "删除规则",
          okText: "删除",
          danger: true
        });
        if (!ok) return;
        const at = list.indexOf(loc.line);
        if (at < 0 || !current2() || ruleVersion !== version2) return toast("规则已变化，请重新核对");
        removeFromList(list, loc.line);
        const stillRemoved = watchConfig();
        toast("已删除规则 · " + loc.line, "info", {
          label: "撤销",
          onClick: () => {
            if (!stillRemoved()) return toast("规则已变化，请重新核对");
            restoreToList(list, loc.line, at);
            refreshPanelIfOpen();
          }
        });
        refreshPanelIfOpen();
      });
    } else if (!account && !comment && REASON_RULE_FIELD[b.reason.split(":")[0]]) {
      if (b.reason.startsWith("关键词:")) {
        button(
          extra,
          "核对本地关键词",
          "log-source",
          () => ctx.go("black", '[data-field="keywords"]', b.reason.slice("关键词:".length))
        );
      }
      button(extra, "检查订阅规则", "log-source", () => ctx.go("tools", "#bfb-sub-url"));
    }
    if (!account && (comment ? b.uid : up || b.bvid)) {
      button(
        extra,
        "拉黑到 B 站账号…",
        "log-blk",
        () => void blacklistUp(b, refreshPanelIfOpen, comment, "屏蔽记录")
      );
    }
    if (extra.childElementCount) {
      const more = button(actions, "更多", "log-more", () => {
        extra.hidden = !extra.hidden;
        more.setAttribute("aria-expanded", String(!extra.hidden));
      });
      more.setAttribute("aria-expanded", "false");
      row.append(extra);
    }
    if (!actions.childElementCount) actions.remove();
    return row;
  }
  var logSection = {
    tab: "tools",
    render(host2, ctx) {
      const sec = document.createElement("div");
      sec.className = "sec";
      sec.innerHTML = `<label>屏蔽记录 <span id="bfb-log-count"></span><button class="act ghost" id="bfb-log-toggle">展开记录</button></label>
      <div class="stat" id="bfb-log-tally"></div><div id="bfb-log-list" style="display:none"></div>
      <div class="stat">本次加载命中 <span id="bfb-foot-session"></span> 次 · 累计 <span id="bfb-foot-total"></span> 次</div>
      <div class="stat">本页保留最近 ${BLOCKED_LOG_MAX} 条记录，刷新后清空。加载前移除的视频可点标题查看，放行后下次加载生效。</div>
      <a class="manage" href="${BLACKLIST_MANAGE_URL}" target="_blank" rel="noopener noreferrer">管理 B 站账号黑名单 ${glyph("external")}</a>`;
      host2.appendChild(sec);
      const list = q(sec, "#bfb-log-list");
      const toggle = q(sec, "#bfb-log-toggle");
      const recent = q(ctx.groups.base, "#bfb-recent-list");
      const full = /* @__PURE__ */ new Map();
      const latest = /* @__PURE__ */ new Map();
      let limit = 20;
      let version2 = ruleVersion;
      function display(target, rows, n) {
        const entries = blockedLog.slice(0, n);
        const keep = new Set(entries);
        for (const [entry, row] of rows) {
          if (!keep.has(entry)) {
            row.remove();
            rows.delete(entry);
          }
        }
        if (!entries.length) return;
        target.querySelector(".empty")?.remove();
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          const row = rows.get(entry) || rowFor(entry, ctx);
          rows.set(entry, row);
          if (target.children[i] !== row) target.insertBefore(row, target.children[i] || null);
        }
      }
      const refresh = () => {
        if (ruleVersion !== version2) {
          version2 = ruleVersion;
          full.clear();
          latest.clear();
          recent.replaceChildren();
          list.replaceChildren();
        }
        q(sec, "#bfb-log-count").textContent = String(blockedLog.length);
        q(sec, "#bfb-log-tally").textContent = Object.entries(tallyLog()).map(([k, v]) => displayReason(k) + " × " + v).join(" · ");
        q(sec, "#bfb-foot-total").textContent = String(CONFIG.blockedCount);
        q(sec, "#bfb-foot-session").textContent = String(sessionBlocked);
        display(recent, latest, 3);
        if (!blockedLog.length) {
          recent.innerHTML = Object.values(CONFIG.block).some((v) => Array.isArray(v) && v.length) || CONFIG.subscriptions.length || CONFIG.comment.enabled || CONFIG.searchStrict || Object.entries(CONFIG).some(([k, v]) => k.startsWith("hide") && (Array.isArray(v) ? v.length : v)) || Object.entries(CONFIG.block).some(([k, v]) => typeof v === "number" && v && k !== "spamMinViews") ? '<div class="empty">暂无拦截记录</div>' : `<div class="empty">${glyph("star")}<strong>暂无屏蔽规则</strong>添加规则后，将自动过滤匹配的视频。</div>`;
        }
        const expanded = list.style.display === "block";
        toggle.textContent = expanded ? "收起记录" : "展开记录";
        toggle.setAttribute("aria-expanded", String(expanded));
        if (!expanded) return;
        list.querySelector(".log-next")?.remove();
        display(list, full, limit);
        if (!blockedLog.length) list.innerHTML = '<div class="empty">暂无拦截记录</div>';
        if (blockedLog.length > limit) buttonMore();
      };
      function buttonMore() {
        const next2 = document.createElement("button");
        next2.className = "log-next act ghost";
        next2.textContent = "再显示 20 条";
        next2.onclick = () => {
          limit += 20;
          refresh();
        };
        list.append(next2);
      }
      toggle.onclick = () => {
        list.style.display = list.style.display === "block" ? "none" : "block";
        refresh();
      };
      ctx.setStatsRefresh(refresh);
      refresh();
    }
  };

  // src/ui/panel/index.ts
  var PANEL_TABS = [
    ["base", "基础", ""],
    ["black", "黑名单", "匹配任一规则时屏蔽视频。"],
    ["api", "进阶", "标签和作者条件需要联网过滤。"],
    ["comment", "评论", "评论名单与视频名单相互独立。"],
    ["allow", "白名单", "优先放行符合条件的视频。"],
    ["tools", "工具", ""]
  ];
  var SECTIONS = [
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
    resetSection
  ];
  var activeTab = "base";
  var finderQuery = "";
  var lastSearch = "";
  var navigate;
  var lastFocus = null;
  function panelEl() {
    return document.getElementById("bfb-panel");
  }
  function isPanelOpen() {
    const p = panelEl();
    return !!(p && p.classList.contains("open"));
  }
  function buildPanel() {
    const exist = panelEl();
    if (exist) return exist;
    const p = document.createElement("div");
    p.id = "bfb-panel";
    p.tabIndex = -1;
    p.setAttribute("role", "dialog");
    p.setAttribute("aria-label", "biliHoyoFairy 设置");
    ["keydown", "keypress", "keyup", "input"].forEach((ev) => {
      p.addEventListener(ev, (e) => {
        e.stopPropagation();
      });
    });
    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key !== "Escape" || !p.classList.contains("open")) return;
        if (document.querySelector(".bfb-modal-back")) return;
        e.stopPropagation();
        closePanel();
      },
      true
    );
    document.body.appendChild(p);
    return p;
  }
  function renderPanel(p) {
    if (p.querySelector("[data-busy]")) return;
    const scroll = p.scrollTop;
    const batchResults = Array.from(p.querySelectorAll("#bfb-list-status, #bfb-batch-result"));
    const inputs = "input[type=text]:not(.bfb-finder input),textarea";
    const drafts = Array.from(p.querySelectorAll(inputs), (el2) => el2.value);
    const expanded = Array.from(
      p.querySelectorAll("details:not(.bfb-sub-rules)"),
      (d) => d.open
    );
    const logOpen = p.querySelector("#bfb-log-list")?.style.display === "block";
    p.innerHTML = "";
    setStatsRefresh(null);
    const head = document.createElement("div");
    head.className = "bfb-head";
    head.innerHTML = `<h2><span class="bfb-logo">${glyph("shield")}</span>
    <span class="bfb-brand">biliHoyoFairy
      <span class="bfb-meta"><small>v${escapeHtml(VERSION)}</small>
        <a href="${REPO_URL}" target="_blank" rel="noopener noreferrer" aria-label="打开 GitHub 仓库">GitHub ${glyph("external")}</a>
      </span>
    </span>
    <button id="bfb-find-open" aria-label="搜索设置与规则" title="搜索设置与规则">${glyph("search")}</button>
    <button id="bfb-settings" aria-label="浏览偏好" title="浏览偏好">${glyph("sliders")}</button>
    <button class="x" aria-label="关闭设置面板">${glyph("close")}</button></h2>`;
    p.appendChild(head);
    q(head, ".x").onclick = closePanel;
    const tabBar = document.createElement("div");
    tabBar.className = "tabs";
    head.appendChild(tabBar);
    if (!PANEL_TABS.some(([id]) => id === activeTab)) activeTab = "base";
    const groups = {};
    PANEL_TABS.forEach(([id, label, tip]) => {
      const tb = document.createElement("button");
      tb.className = "tab" + (id === activeTab ? " active" : "");
      tb.textContent = label;
      tb.setAttribute("aria-pressed", String(id === activeTab));
      tabBar.appendChild(tb);
      const g = document.createElement("div");
      g.className = "bfb-group" + (id === activeTab ? " active" : "");
      const tipEl = document.createElement("div");
      tipEl.className = "grp-tip";
      tipEl.textContent = tip;
      if (tip) g.appendChild(tipEl);
      g.dataset.tab = id;
      p.appendChild(g);
      groups[id] = g;
      tb.onclick = () => {
        if (finderQuery) {
          finderQuery = "";
          fInput.value = "";
        }
        hideFinder();
        if (id === "base" || id === "tools") runStatsRefresh();
        activeTab = id;
        tabBar.querySelectorAll(".tab").forEach((x) => {
          x.classList.remove("active");
          x.setAttribute("aria-pressed", String(x === tb));
        });
        tb.classList.add("active");
        Object.values(groups).forEach((x) => x.classList.remove("active"));
        g.classList.add("active");
        g.dispatchEvent(new Event("bfb-show"));
        p.scrollTop = 0;
      };
    });
    const names = new Map(PANEL_TABS.map(([id, name]) => [id, name]));
    const results = document.createElement("div");
    results.id = "bfb-results";
    p.append(results);
    const finder = document.createElement("div");
    finder.className = "bfb-finder";
    finder.innerHTML = `${glyph("search")}<input type="text" aria-label="搜索设置与规则" placeholder="搜索设置与规则">
    <span class="fst"></span><button aria-label="关闭搜索">${glyph("close")}</button>`;
    const fInput = q(finder, "input");
    const fStat = q(finder, ".fst");
    const searchButton = q(head, "#bfb-find-open");
    const back = document.createElement("button");
    back.className = "bfb-return";
    back.textContent = "‹ 返回搜索结果";
    back.hidden = !lastSearch;
    head.insertBefore(finder, tabBar);
    head.append(back);
    const hideFinder = () => {
      p.classList.remove("finding");
      finder.hidden = results.hidden = true;
      searchButton.setAttribute("aria-expanded", "false");
      back.hidden = !lastSearch;
    };
    const jump = (tab, target, filter) => {
      const index = PANEL_TABS.findIndex(([id]) => id === tab);
      tabBar.children[index]?.dispatchEvent(new Event("click"));
      if (!target) return;
      if (target.id === "bfb-search-strict" && target.matches(":disabled"))
        target = q(groups.api, "#bfb-search-mode");
      if (target.closest(".bfb-scope[hidden]")) target = q(groups.base, "#bfb-rclick");
      if (target.closest("#bfb-api-body[hidden]")) target = q(groups.api, "#bfb-api");
      if (target.closest("#bfb-cmt-body[hidden]")) target = q(groups.comment, "#bfb-cmt");
      const details = target.closest("details");
      if (details) details.open = true;
      if (target.id === "bfb-log-toggle" && target.getAttribute("aria-expanded") === "false") target.click();
      const sec = target.closest(".sec") || target;
      if (sec instanceof HTMLDetailsElement) sec.open = true;
      sec.querySelector(":scope > .field-head[aria-expanded=false]")?.click();
      const input = sec.querySelector(".chip-search input");
      if (input && filter) {
        input.value = filter;
        input.dispatchEvent(new Event("input"));
      }
      const focus = target.matches("button,input,select") && !target.matches(":disabled") ? target : sec;
      if (focus === sec) sec.tabIndex = -1;
      const anchor = target.closest(".switch") || sec;
      anchor.scrollIntoView({ block: "start" });
      focus.focus({ preventScroll: true });
    };
    navigate = (tab, selector, filter) => jump(tab, selector ? groups[tab].querySelector(selector) : null, filter);
    q(head, "#bfb-settings").onclick = () => navigate("base", ".preferences");
    const runFinder = () => {
      finder.hidden = false;
      searchButton.setAttribute("aria-expanded", "true");
      back.hidden = true;
      finderQuery = fInput.value;
      const kw = finderQuery.trim();
      p.classList.toggle("finding", !!kw);
      results.hidden = !kw;
      const total = searchPanel(groups, names, kw, results, (result) => {
        lastSearch = finderQuery;
        jump(result.tab, result.target, result.filter);
      });
      fStat.textContent = kw ? total + " 项" : "";
      p.scrollTop = 0;
    };
    const closeSearch = () => {
      fInput.value = finderQuery = lastSearch = "";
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
    q(finder, "button").onclick = closeSearch;
    fInput.oninput = runFinder;
    fInput.value = finderQuery;
    hideFinder();
    const ctx = {
      panel: p,
      go: navigate,
      groups,
      // 重渲整个面板并保持打开状态（分区改了会影响别处展示时用）
      rerender: () => renderPanel(p),
      refreshStats: () => runStatsRefresh(),
      setStatsRefresh
    };
    const groupsBySection = /* @__PURE__ */ new Map([
      [logSection, "拦截与账号"],
      [presetsSection, "规则来源"],
      [nameListSection, "名单管理"],
      [ioSection, "导入与备份"],
      [healthSection, "诊断"],
      [helpSection, "使用帮助"],
      [resetSection, "重置"]
    ]);
    const jumps = document.createElement("nav");
    jumps.className = "tool-links";
    jumps.setAttribute("aria-label", "工具分组");
    groups.tools.appendChild(jumps);
    for (const sec of SECTIONS) {
      const host2 = groups[sec.tab];
      if (!host2) continue;
      const heading = groupsBySection.get(sec);
      if (heading) {
        const h = document.createElement("h3");
        h.textContent = heading;
        h.tabIndex = -1;
        host2.appendChild(h);
        const jump2 = document.createElement("button");
        jump2.textContent = heading;
        jump2.onclick = () => {
          h.scrollIntoView({ block: "start" });
          h.focus({ preventScroll: true });
        };
        jumps.appendChild(jump2);
      }
      sec.render(host2, ctx);
    }
    for (const result of batchResults) q(p, "#" + result.id).replaceChildren(...result.childNodes);
    wireGuides(ctx);
    p.querySelectorAll(inputs).forEach((el2, i) => {
      if (!drafts[i] || el2.value) return;
      el2.value = drafts[i];
      if (el2.matches(".rule-input, .chip-search input") || el2.id === "bfb-list-input") el2.dispatchEvent(new Event("input"));
    });
    p.querySelectorAll("details:not(.bfb-sub-rules)").forEach((el2, i) => {
      if (expanded[i]) el2.open = true;
    });
    if (logOpen) q(p, "#bfb-log-toggle").click();
    updateBadge();
    if (finderQuery) runFinder();
    p.scrollTop = scroll;
  }
  function openPanel2(destination) {
    lastFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const p = buildPanel();
    renderPanel(p);
    p.classList.add("open");
    p.removeAttribute("inert");
    if (destination === "presets") return navigate("tools", "#bfb-presets");
    if (destination === "log") return navigate("tools", "#bfb-log-toggle");
    if (destination) return navigate(destination, destination === "comment" ? ".allow" : void 0);
    try {
      p.focus();
    } catch (e) {
    }
  }
  function closePanel() {
    const p = panelEl();
    if (p) {
      p.classList.remove("open");
      p.setAttribute("inert", "");
    }
    if (lastFocus) {
      try {
        lastFocus.focus();
      } catch (e) {
      }
    }
    lastFocus = null;
  }
  function refreshPageContext() {
    const panel = panelEl();
    if (!panel?.classList.contains("open")) return;
    panel.querySelectorAll(".bfb-group").forEach((group) => group.dispatchEvent(new Event("bfb-route")));
  }
  function refreshPanelIfOpen2() {
    const p = panelEl();
    if (!p || !p.classList.contains("open")) return;
    renderPanel(p);
  }
  function refreshStatsIfOpen() {
    if (hasStatsRefresh() && isPanelOpen()) runStatsRefresh();
  }

  // src/main.ts
  (function() {
    "use strict";
    configureCardDetect(() => ({ detectAd: CONFIG.hideAd }));
    setTimingEnabled(CONFIG.debug);
    setPanelHooks({
      refreshPanelIfOpen: () => refreshPanelIfOpen2(),
      openPanel: openPanel2
    });
    setStatsListener(() => {
      if (document.body) updateBadge();
      refreshStatsIfOpen();
    });
    setRulesChangedHandler(() => rescanAfterRuleChange());
    setConfigNotifier((msg) => {
      logErr("配置告警", msg);
      if (document.body) toast(msg, "warn", void 0, 12e3);
    });
    installSubSync((changed) => {
      if (changed) rescanAfterRuleChange();
      refreshSubscriptionList();
    });
    installConfigSync(() => {
      rescanAfterRuleChange();
      if (document.body) updateBadge();
      const ae = document.activeElement;
      const typing = !!(ae && ae.closest("#bfb-panel") && ae.matches("input, textarea, select"));
      if (!typing) refreshPanelIfOpen2();
      toast("已同步其他标签页的设置");
    });
    function installShadowHook() {
      const orig = Element.prototype.attachShadow;
      if (orig.__bfb) return;
      const wrapped = function(init) {
        const root = orig.call(this, init);
        try {
          addShadowRoot(root);
          if (isCommentTag(this.tagName)) scheduleCommentScan();
        } catch (e) {
          logErr("attachShadow.hook", e);
        }
        return root;
      };
      wrapped.__bfb = true;
      try {
        Element.prototype.attachShadow = wrapped;
      } catch (e) {
        logErr("installShadowHook", e);
      }
    }
    function start() {
      console.log(
        `%c[biliHoyoFairy]%c v${VERSION} 已启动 | 页面:${pageType()} | 拦截:${CONFIG.enabled ? "开" : "关"}${CONFIG.debug ? " | 调试" : ""}`,
        BADGE + ";font-weight:bold",
        "color:#fb7299"
      );
      if (configRescue.corrupted) {
        logErr("配置存档损坏", `已回落到默认配置；原始内容存于 GM 存储键 ${configRescue.backupKey}`);
        toast("配置读取失败，已使用默认设置。请先检查备份。", "error");
      }
      updateBadge();
      applyAllStyleHides();
      harvestShadowRoots(document);
      scanAll();
      scanComments();
      refreshSubscriptions(false, refreshSubscriptionList);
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
      const navigation = window.navigation;
      navigation?.addEventListener("currententrychange", onRoute);
      window.addEventListener("popstate", onRoute);
      window.addEventListener("hashchange", onRoute);
      if (!navigation) setInterval(onRoute, 500);
      document.addEventListener("contextmenu", safe("onContextMenu", onContextMenu), true);
      document.addEventListener("mouseover", hoverHandler, true);
      document.addEventListener("scroll", scrollHandler, true);
      document.addEventListener("click", safe("closeCtxMenu", closeCtxMenu), true);
      document.addEventListener("scroll", safe("closeCtxMenu", closeCtxMenu), true);
      document.addEventListener(
        "keydown",
        safe("closeCtxMenu", (e) => {
          if (e.key === "Escape") closeCtxMenu();
        }),
        true
      );
      setTimeout(() => {
        markHealthReady();
        updateBadge();
        if (!CONFIG.enabled) return;
        for (const w of healthReport()) logErr("运行状态", w);
        if (sessionBlocked <= 0) return;
        const top = Object.entries(tallyLog()).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${displayReason(k)} × ${v}`).join("、");
        toast(`本次加载命中 ${sessionBlocked} 次 · ${top}`);
      }, STARTUP_SUMMARY_MS);
      if (!CONFIG.onboarded) {
        CONFIG.onboarded = true;
        saveConfig();
        toast("可添加规则，或右键点击视频进行屏蔽。", "success", { label: "挑选规则", onClick: () => openPanel2("presets") }, 15e3);
      }
      GM_registerMenuCommand("打开设置面板", () => openPanel2());
      GM_registerMenuCommand("暂停/启用拦截", () => {
        CONFIG.enabled = !CONFIG.enabled;
        saveConfig();
        updateBadge();
        rescanAfterRuleChange();
      });
      GM_registerMenuCommand("打开官方黑名单管理页", () => window.open(BLACKLIST_MANAGE_URL, "_blank"));
    }
    installNetworkHooks();
    installShadowHook();
    const hoverHandler = safe("onCardHover", onCardHover);
    const scrollHandler = safe("hideHoverBtn", hideHoverBtn);
    startScanner((root) => {
      root.addEventListener("mouseover", hoverHandler, true);
      root.addEventListener("scroll", scrollHandler, true);
    });
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", start);
    } else {
      start();
    }
  })();
})();
/*!
MIT License

Copyright (c) 2026 gendu

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Open Chinese Convert (OpenCC) Dictionary
Source: https://github.com/BYVoid/OpenCC/blob/master/data/dictionary/TSCharacters.txt
License: Apache-2.0 (https://github.com/BYVoid/OpenCC/blob/master/LICENSE)

biliHoyoFairy modified TSCharacters.txt for src/match/t2s.ts by selecting
single-character mappings, using the first candidate, excluding unchanged
characters and packing the result as adjacent character pairs.

                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Portions Copyright (c) Microsoft Corporation.
   Portions Copyright 2017 Google Inc.

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
*/
