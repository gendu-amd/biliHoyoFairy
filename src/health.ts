// 运行自检（失败可见性）。
//
// 这类脚本最典型的故障不是崩溃，是**静默失效**：B 站换个接口路径或改个类名，脚本照常跑、
// 角标照常显示，只是什么都不再拦，用户几周后才发现。这里在关键位置埋轻量计数器，
// 由 healthReport() 推导出「拦截层/DOM 层是否还活着」，在控制台与面板里显式报警。
//
// 纯计数 + 纯推导，只依赖 page（L0），不产生任何副作用。
import { pageType } from './page';

// 只统计 B 站数据接口，排除静态资源/埋点，避免 apiSeen 被无关请求灌水。
const API_RE = /api\.bilibili\.com\/x\/|\/x\/web-interface\//;

// 「看起来像推荐流」的接口特征。用途是把「本页压根没发过 feed 请求」和「发了但我们没接住」
// 区分开——只有后者才说明路径变更。比 FEED_HOOKS 宽松（不含具体前缀），B 站给路径加
// wbi/ v2/ 之类的前缀时这里仍能命中，于是能报警；反之首屏 SSR 场景一次都不会命中，不误报。
const FEED_LIKE_RE = /\/(feed\/rcmd|ranking\/v\d|popular|archive\/related|search\/type|search\/all)/;

export const health = {
  apiSeen: 0, // 见到的 B 站数据接口请求数（含未被 hook 的）
  feedLike: 0, // 其中「疑似推荐」的请求数（判断该不该报警的前提）
  feedMatched: 0, // 命中 FEED_HOOKS 的响应数
  feedParsed: 0, // 命中后又成功取出可过滤列表的响应数
  feedItems: 0, // 累计经过拦截层判定的列表项数
  feedLikes: 0, // 其中**带到了点赞数**的条数。点赞类规则的命根子：接口不给这个字段，
  // 那些规则在信息流上就是死的，而这种失效完全无声——正是要靠计数器才看得出来。
  cardsSeen: 0, // DOM 兜底层识别到的视频卡数
  commentRoots: 0, // 当前收集到的评论 shadow root 数（评论选择器是否还认得出组件的旁证）
  commentHostSeen: false, // 页面上是否看到了 <bili-comments>（组件在但 shadow root 抓不到 = 钩子/标签可能变了）
  styleHideApplied: 0, // 当前生效的「整段样式隐藏」条数（热搜/角标卡等）
  styleHideMatched: 0, // 这些选择器在当前页实际命中的元素数（0 可能只是本页没有该元素）
  blacklistRequests: 0, // 账号黑名单写入/撤销请求数
  blacklistFailed: 0, // 其中未成功（网络错误/非 0/非 22120）的请求数
  signedSkipped: 0, // 因携带 WBI 签名(w_rid)而放弃改写的请求数（见 net.ts SIGNED_RE）
  noteRequest(url: string): void {
    if (!url || !API_RE.test(url)) return;
    this.apiSeen++;
    if (FEED_LIKE_RE.test(url)) this.feedLike++;
  },
};

// 首屏稳定前各计数天然是 0，任何判断都是误报。由 main 在启动汇总那一刻置位。
let ready = false;
export function markHealthReady(): void {
  ready = true;
}

// 「拦截管线是不是断了」——供角标变色用。控制台报警只有会排查的人看得到，而变色是零打断的提示。
// 只认管线断了这几类，不含 signedSkipped（那是某个开关不生效，不是脚本坏了）。
export function healthDegraded(): boolean {
  if (!ready) return false;
  if (health.feedLike > 0 && health.feedMatched === 0) return true;
  if (health.feedMatched > 0 && health.feedParsed === 0) return true;
  return false;
}

// —— 耗时采样（仅 debug 模式）——
// 上面那组计数回答「还活着吗」，这组回答「花了多少」：性能问题几乎都是写放大与二次复杂度，
// 读代码能推断量级，但改完快了多少只能测。关时零开销——它埋在热路径上。
export interface TimingStat {
  n: number;
  ms: number;
  max: number;
}
const timings = new Map<string, TimingStat>();
let timingOn = false;
export function setTimingEnabled(on: boolean): void {
  timingOn = on;
  if (!on) timings.clear();
}

/** 给一段同步操作计时。debug 关时零开销（直接执行，不取时钟、不写表）。 */
export function timed<T>(label: string, fn: () => T): T {
  if (!timingOn || typeof performance === 'undefined') return fn();
  const t0 = performance.now();
  try {
    return fn();
  } finally {
    const dt = performance.now() - t0;
    let e = timings.get(label);
    if (!e) timings.set(label, (e = { n: 0, ms: 0, max: 0 }));
    e.n++;
    e.ms += dt;
    if (dt > e.max) e.max = dt;
  }
}

/** 面板/控制台用的耗时摘要，按总耗时降序。空数组 = 没开 debug 或还没采到。 */
export function timingReport(): string[] {
  return [...timings.entries()]
    .sort((a, b) => b[1].ms - a[1].ms)
    .map(([k, v]) => `${k}: ${v.n} 次 · 共 ${v.ms.toFixed(1)}ms · 均 ${(v.ms / v.n).toFixed(2)}ms · 峰 ${v.max.toFixed(1)}ms`);
}

/** 选择器 canary：卡片/评论组件是否还认得出。comments=null 表示本页没有评论组件。 */
export function selectorCanary(): { cards: boolean; comments: boolean | null } {
  return {
    cards: health.cardsSeen > 0,
    comments: health.commentHostSeen ? health.commentRoots > 0 : null,
  };
}

// 返回人类可读的**警告**列表（空数组=没发现异常）。调用时机应在首屏稳定之后，否则会误报。
export function healthReport(): string[] {
  const w: string[] = [];
  // 只在「确实发生过疑似推荐的请求，却一个都没被 hook 接住」时才断言路径变更。
  // 不能用「apiSeen>0 && feedMatched===0」——B 站首页首屏是 SSR（HTML 里直接带 10 张卡），
  // 推荐接口要滚动/换一换才发；那时导航、未读数等几十个无关接口早把 apiSeen 拉起来了，
  // 按旧判据会在每个刚打开的首页上无脑报警。
  if (health.feedLike > 0 && health.feedMatched === 0) {
    w.push('未识别推荐请求，接口路径可能已变更。请加载更多视频后刷新状态。');
  } else if (health.feedMatched > 0 && health.feedParsed === 0) {
    w.push('无法读取推荐列表，接口返回结构可能已变更。请刷新页面后重试。');
  }
  if (health.signedSkipped > 0) {
    w.push('部分请求带有签名，无法调整首页加载数量。其他过滤规则仍可使用。');
  }
  return w;
}

// 单独区分证据不足和有明确异常的情况。零命中可能只是没有匹配的内容。
export function filterStatus(enabled: boolean, needsLikes: boolean) {
  if (!enabled) return { title: '已暂停', tips: ['在「基础」中开启过滤后，再刷新运行状态。'] };
  const tips = healthReport();
  const likes = likesDataWarning(needsLikes);
  if (likes) tips.push(likes);
  if (tips.length) return { title: '部分功能受限', tips };
  if (!health.cardsSeen && !health.feedItems && !health.commentRoots && !health.styleHideMatched)
    return { title: '暂无数据', tips: ['请加载视频或评论后刷新运行状态。'] };
  return { title: '未发现异常', tips: [] };
}

// 点赞类规则设了、却一条数据都没拿到 —— 由调用方传入「有没有设这类规则」，
// 因为 health 不能反过来依赖 config（config 已经为了 timed 依赖了 health）。
export function likesDataWarning(hasLikeRule: boolean): string | null {
  if (!hasLikeRule || health.feedItems === 0 || health.feedLikes > 0) return null;
  return '当前列表未提供点赞数。可在「进阶」开启联网过滤，按需查询点赞数。';
}

export function healthNotes(): string[] {
  const notes: string[] = [];
  if (!health.feedMatched && !health.feedLike) notes.push('尚未收到推荐请求，可滚动加载更多视频后再查看。');
  if (pageType() !== '其他' && !health.cardsSeen && health.feedParsed)
    notes.push('尚未识别到页面视频卡片。若页面已有视频，请刷新后重试。');
  if (health.commentHostSeen && !health.commentRoots) notes.push('评论区尚未就绪，请在评论加载后再查看。');
  return notes;
}

// 面板「运行自检」用的一行摘要。
export function healthSummary(): string {
  return (
    `页面 ${pageType()} · 接口请求 ${health.apiSeen}（疑似推荐 ${health.feedLike}）· 命中推荐接口 ${health.feedMatched} · 解析出列表 ${health.feedParsed}（${health.feedItems} 项）· 识别卡片 ${health.cardsSeen}` +
    // 常态是 0，只有开了改写类功能且撞上已签名接口才非 0——恒显示只会变成没人看的噪音。
    ` · 其中带点赞数 ${health.feedLikes}` +
    (health.commentRoots ? ` · 评论树 ${health.commentRoots}` : '') +
    (health.blacklistRequests ? ` · 黑名单请求 ${health.blacklistRequests}（失败 ${health.blacklistFailed}）` : '') +
    (health.styleHideApplied ? ` · 样式隐藏 ${health.styleHideApplied} 条（当前页命中 ${health.styleHideMatched}）` : '') +
    (health.signedSkipped ? ` · 已跳过签名请求 ${health.signedSkipped}` : '')
  );
}
