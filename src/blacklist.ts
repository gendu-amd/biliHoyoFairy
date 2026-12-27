// 确认后调用 relation/modify (act=5) 写入账号黑名单，同时添加本地视频规则（未登录则仅本地屏蔽）。
// 复用接口层的 view 缓存/限速队列与风控熔断；支持联合投稿连带拉黑与顺序批量拉黑。
//
// 本模块的返回值形状是**跨层契约**（面板的批量拉黑 / 名单批量处理都按它渲染进度与结果），
// 所以下面的 interface 是导出的：调用方不该再各自猜一遍形状——猜错了不报错，只是进度条数字不对。
import { riskGuard } from './api';
import { BLOCKED_LOG_MAX, RISK_CODES } from './constants';
import { getCookie } from './util';
import { gmRequest } from './gm';
import { CONFIG, saveConfig, setUidListListener, setUidName } from './config';
import { health } from './health';
import { addToList, pushUnique, removeFromList } from './rules';
import { emitRulesChanged } from './events';
import { toast } from './ui/toast';
import { confirmModal } from './ui/confirm';

import { logBlockedEvent } from './stats';
import { makeBlockEvent } from './block-event';
import { log } from './logging';

/** 待拉黑目标。uid 允许数字：联合投稿名单里的 mid 就是数字。 */
export interface BlockTarget {
  uid: string | number;
  name?: string;
  source?: string;
}

/** 没拉成的一条。code 为 null 表示网络层就失败了（压根没拿到业务码）。 */
export interface BlockFail {
  uid: string;
  code: number | null;
}

/** 批量拉黑的最终结果。added/already/failed 三者互斥，如实分类——不把失败算进成功。 */
export interface BlockResult {
  added: number; // code 0：本次新写入账号黑名单
  already: number; // 22120：此前已在黑名单
  addedUids: string[]; // 本次新增的 UID（供导出/撤销；顺序同执行顺序）
  alreadyUids: string[]; // 此前已在黑名单的 UID
  failed: BlockFail[];
  total: number;
  done: number;
  cancelled: boolean;
}

/** 批量拉黑的实时进度。paused=风控退避中，wait=预计还要等的秒数。 */
export interface BlockProgress {
  done: number;
  added: number;
  already: number;
  ok: number;
  fail: number;
  total: number;
  paused: boolean;
  wait: number;
  cancelled: boolean;
}

/** 批量拉黑的控制器：cancel() 中断后续（在途请求会先正常收尾）。 */
export interface BlockController {
  cancel(): void;
}

/** 单次拉黑/撤销的回调：(是否成功, 业务码)。code 为 null 表示网络错误。 */
export type BlockCb = (ok: boolean, code: number | null) => void;

// relation/modify 常见错误码 → 友好文案。
export const REL_ERR: Record<string, string> = {
  '-101': '未登录或登录已过期',
  '-111': '登录校验失败，请刷新页面重试',
  '-352': '请求受限，请稍后再试',
  22120: '该用户已在你的黑名单中',
};

// 业务码 → 文案。code 可能是 null（网络错误），查表统一走这里，省得每处都判一次空。
const relErr = (code: number | null): string => (code == null ? '' : REL_ERR[String(code)] || '');

/** 一次 relation/modify 的归一结果。
 *  outcome 三态是必需的：未登录（压根没发）、网络错误、拿到了响应，三种情况 code 都可能不是正常业务码，
 *  但对用户要说的话完全不同（「未登录」/「网络错误」/「账号侧失败(code X)」）——只看 code 分不开。 */
type RelationOutcome = 'noauth' | 'neterr' | 'replied';
interface RelationRes {
  code: number | null; // null = 网络层失败或响应不是 JSON，没拿到业务码
  msg: string;
  outcome: RelationOutcome;
}

// 拉黑与撤销拉黑打的是同一个接口，只差一个 act：把「发请求 + 取 csrf + 解析响应 + 喂熔断器」
// 收成这一个函数。至于本地名单怎么改、弹什么文案、成功怎么算，两个动作本就不同，留给调用方——
// 硬塞进来只会换成一堆回调参数，不比重复两遍好。
function relationModify(uid: string, act: 5 | 6, done: (r: RelationRes) => void): void {
  health.blacklistRequests++;
  const csrf = getCookie('bili_jct');
  if (!csrf || !/^[1-9]\d*$/.test(getCookie('DedeUserID'))) {
    health.blacklistFailed++;
    done({ code: -101, msg: '', outcome: 'noauth' });
    return;
  }
  const sent = gmRequest({
    timeout: 12000,
    method: 'POST',
    url: 'https://api.bilibili.com/x/relation/modify',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    // gaia_source=web_main 贴合当前官方 web 端行为，降低被风控/失败概率
    data: `fid=${encodeURIComponent(uid)}&act=${act}&re_src=11&gaia_source=web_main&csrf=${encodeURIComponent(csrf)}`,
    withCredentials: true,
    onload: (res) => {
      let code: number | null = null;
      let msg = '';
      try {
        const j = JSON.parse(res.responseText);
        code = typeof j.code === 'number' ? j.code : null;
        msg = j.message || '';
      } catch (e) {
        /* 响应不是 JSON（风控页/网关错误）：code 保持 null，调用方按「未知失败」处理 */
      }
      riskGuard.note(code); // 两个方向的响应都喂给熔断器（批量拉黑触发风控时全局退避）
      if (code !== 0 && code !== 22120) health.blacklistFailed++;
      done({ code, msg, outcome: 'replied' });
    },
    onerror: failed,
    ontimeout: failed,
  });
  function failed() {
    health.blacklistFailed++;
    done({ code: null, msg: '', outcome: 'neterr' });
  }
  if (!sent) failed();
}

// 一次撤销仅对应一次成功新增。保留用户在操作之前已有的本地规则。
const undoable = new Map<string, { operation: number; addedLocal: boolean; account: string }>();
setUidListListener((uids) => {
  if (!undoable.size) return;
  const current = new Set(uids);
  for (const [uid, record] of undoable) {
    if (!current.has(uid)) record.addedLocal = false;
  }
});
let serial = 0;
const pending = new Set<string>();
let runningBatch = false;
export function accountBusy(): boolean {
  return runningBatch || pending.size > 0;
}
export function canUndo(uid: string, operation?: number): boolean {
  const record = undoable.get(uid);
  return !!record && record.operation === operation && record.account === getCookie('DedeUserID') && !accountBusy();
}

export function doBlacklist(uid: string, upName: string, cb?: BlockCb, quiet = false): void {
  if (pending.has(uid) || !/^[1-9]\d*$/.test(uid)) return cb?.(false, null);
  pending.add(uid);
  undoable.delete(uid);
  const account = getCookie('DedeUserID');
  const operation = ++serial;
  relationModify(uid, 5, ({ code, msg, outcome }) => {
    pending.delete(uid);
    if (upName) setUidName(uid, upName);
    const addedLocal = !quiet && addToList(CONFIG.block.uids, uid);
    const result = code === 0 ? 'added' : code === 22120 ? 'already' : code === null ? 'unknown' : 'failed';
    const reason = { added:'新拉黑', already:'原已拉黑', failed:'账号拉黑失败', unknown:'账号结果未知' }[result];
    if (result === 'added') {
      undoable.set(uid, {operation, addedLocal, account});
      if (undoable.size > BLOCKED_LOG_MAX) undoable.delete(undoable.keys().next().value!);
    }
    logBlockedEvent({ ...makeBlockEvent(reason, { uid, up: upName || CONFIG.uidNames[uid] }, 'BL'), operation, accountResult:result });
    if (!quiet) {
      const label = upName || uid;
      if (result === 'added') toast('已拉黑并在本地屏蔽 ' + label, 'success',
        { label:'撤销', onClick: () => confirmUnblock(uid, operation, upName, cb) });
      else if (result === 'already') toast(label + ' 已在账号黑名单，已在本地屏蔽', 'success');
      else toast((result === 'unknown' ? '账号结果未知，请先核对账号黑名单' :
        (outcome === 'noauth' ? '未登录' : relErr(code) || msg || reason)) + '，已在本地屏蔽 ' + label, 'warn');
    }
    cb?.(result === 'added' || result === 'already', code);
  });
}

export async function confirmUnblock(uid: string, operation: number, upName?: string, cb?: BlockCb) {
  if (!canUndo(uid, operation)) return toast('此操作已失效或仍有账号操作在执行', 'warn');
  const confirm = await confirmModal(
    '撤销对「' + (upName || uid) + '」的拉黑？将从账号黑名单移除，仅移除本次新增且未被删除过的视频 UID 屏蔽。保留原有规则和评论屏蔽。',
    {title:'撤销拉黑', okText:'撤销', danger:true}
  );
  if (confirm) unblockUp(uid, operation, upName, cb);
}

export function unblockUp(uid: string, operation: number, upName?: string, cb?: BlockCb): void {
  const saved = undoable.get(uid);
  if (!saved || !canUndo(uid, operation)) {
    toast('此操作已失效，请核对账号黑名单', 'warn');
    return cb?.(false, null);
  }
  pending.add(uid);
  // 请求在途时继续追踪本地删除。pending 阻挡重复撤销。
  relationModify(uid, 6, ({ code }) => {
    pending.delete(uid);
    if (code === 0) {
      undoable.delete(uid);
      if (saved.addedLocal) removeFromList(CONFIG.block.uids, uid);
      toast('已撤销拉黑 ' + (upName || uid) + (saved.addedLocal ? '' : '，本地规则未变'), 'success');
    } else {
      if (code == null) undoable.delete(uid);
      toast((code == null ? '撤销结果未知，请核对账号黑名单' : '撤销失败：' + (relErr(code) || code)) + '，本地规则未变', 'warn');
    }
    cb?.(code === 0, code);
  });
}

// 顺序拉黑多个 UP。targets:[{uid,name}]。按真实返回码如实分类，避免把失败误报为成功。
//   cb({ added, already, failed:[{uid,code}], total })  —— 完成回调
//   onProgress({done,added,already,ok,fail,total,paused,wait}) —— 实时进度（可选）
// 限速 + 抖动：批量比单发更保守，降低被风控概率；触发风控由 riskGuard 自动指数退避并在此暂停等待。
const BL_DELAY = 900; // 每次之间基础间隔(ms)
const BL_JITTER = 700; // 叠加随机抖动(ms)，降低规律性
export function doBlacklistMany(targets: BlockTarget[], cb?: (r: BlockResult) => void, onProgress?: (p: BlockProgress) => void, valid: () => boolean = () => true): BlockController {
  const list: { uid: string; name: string }[] = [];
  const seen = new Set();
  for (const t of targets) {
    const uid = String((t && t.uid) || '');
    if (/^[1-9]\d*$/.test(uid) && !seen.has(uid)) {
      seen.add(uid);
      list.push({ uid, name: (t && t.name) || '' });
    }
  }
  runningBatch = true;
  const startUrl = location.href;
  let added = 0; // code 0：本次新写入账号黑名单
  let already = 0; // 22120：此前已在黑名单
  let done = 0;
  let i = 0;
  const addedUids: string[] = [];
  const alreadyUids: string[] = [];
  const failed: BlockFail[] = []; // 真正没拉成的
  let cancelled = false; // 用户点「停止」
  let finished = false; // 防止「取消」与在途回调重复收尾
  let timer: ReturnType<typeof setTimeout> | null = null; // 当前等待中的定时器（限速/退避），取消时清掉
  const noCsrf = !getCookie('bili_jct'); // 未登录：每条都只走本地降级、不发请求，无需限速空转
  const snapshot = (paused: boolean): BlockProgress => ({
    done,
    added,
    already,
    ok: added + already,
    fail: failed.length,
    total: list.length,
    paused: !!paused,
    wait: paused ? Math.ceil(riskGuard.remaining() / 1000) : 0,
    cancelled,
  });
  const report = (paused: boolean) => onProgress?.(snapshot(paused));
  const finish = () => {
    if (finished) return;
    finished = true;
    runningBatch = false;
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (CONFIG.debug && failed.length) {
      const byCode: Record<string, number> = {};
      failed.forEach((f) => (byCode[String(f.code)] = (byCode[String(f.code)] || 0) + 1));
      log('批量拉黑失败按 code 分布：', byCode, failed);
    }
    // 统一在结束时追加已处理的 UID。期间用户或其他标签页添加的规则归用户所有。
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
  const next = () => {
    if (location.href !== startUrl || !valid()) cancelled = true;
    if (cancelled || i >= list.length) return finish();
    // 熔断中：等退避窗口结束再继续，并把“暂停中 + 已完成进度”实时告知调用方（避免界面看起来无响应）
    if (riskGuard.blocked()) {
      report(true);
      timer = setTimeout(next, riskGuard.remaining() + 50);
      return;
    }
    timer = null; // 进入「在途请求」阶段：清掉已触发的旧间隔句柄，使 cancel() 必然延后到本次回调收尾（而非立即 finish）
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
        timer = setTimeout(next, noCsrf ? 0 : BL_DELAY + Math.random() * BL_JITTER);
      },
      true
    );
  };
  if (!list.length) finish();
  else next();
  // 返回控制器：cancel() 中断后续拉黑（在途请求会先正常完成；等待中则立即收尾）。
  return {
    cancel() {
      if (finished) return;
      cancelled = true;
      if (timer) finish();
    },
  };
}

// —— 从账号黑名单导回本地 ——
// 「拉黑」写两处：账号黑名单（服务端，权威）与本地 block.uids（镜像，只为让 DOM 层也能拦）。
// 镜像会丢而权威那份还在，所以要有一条从权威源重建的路。顺带回填 UP 名——
// 光有一串数字，用户在面板里认不出自己拉黑过谁。
export interface ImportBlacksResult {
  total: number; // 账号黑名单里的总人数（接口自报）
  fetched: number; // 实际读到的条数
  added: number; // 本地新增的条数（已存在的不重复计）
  truncated: boolean; // 撞上页数上限提前停了——必须如实告诉用户，否则少导一半也看不出来
}

const BLACKS_PAGE_SIZE = 50;
// 翻页节奏：只读 GET，比批量拉黑（写账号）宽松，但仍要留抖动。3000 人 = 60 页，
// 按下面的节奏约 35 秒——慢一点换不触发风控，划算得多。
const BLACKS_DELAY = 400;
const BLACKS_JITTER = 300;
// 同一页因风控最多重试几次。超了就带着已读到的部分收工，而不是无限转下去。
const BLACKS_RETRY_MAX = 4;
// 页数上限：纯粹防「接口一直返回满页」时死循环，不是业务限制，所以要开得比任何真实名单都大。
// 上一版设成 40（= 2000 人）并把停下来报成 cancelled——名单上千的人会被静默截断，
// 而界面上只显示「共 N 人，新增 M 条」，看不出少了一半。宁可多转几圈也不能悄悄少导。
const BLACKS_MAX_PAGES = 400;

export function importAccountBlacklist(
  cb: (r: ImportBlacksResult | null) => void,
  onProgress?: (done: number, total: number, paused: boolean) => void
): void {
  const account = getCookie('DedeUserID');
  if (!/^[1-9]\d*$/.test(account)) return cb(null);
  const current = () => getCookie('DedeUserID') === account;
  const uids: string[] = [];
  const names: Record<string, string> = {};
  let total = 0;
  let retries = 0;

  const finish = (truncated: boolean) => {
    if (!current()) return cb(null);
    // 一次性写入 + 一次重扫：逐页写会让大名单期间页面反复重扫。
    const added = pushUnique(CONFIG.block.uids, uids);
    for (const uid of Object.keys(names)) setUidName(uid, names[uid]);
    if (added || Object.keys(names).length) {
      saveConfig();
      emitRulesChanged();
    }
    cb({ total, fetched: uids.length, added, truncated });
  };

  const page = (pn: number) => {
    if (!current()) return cb(null);
    if (pn > BLACKS_MAX_PAGES) return finish(true);
    // 熔断中先等：不然第 5 页触发风控后，第 6…60 页会照旧撞上去，把退避窗口撑得更长。
    if (riskGuard.blocked()) {
      onProgress?.(uids.length, total, true);
      setTimeout(() => page(pn), riskGuard.remaining() + 50);
      return;
    }
    const sent = gmRequest({
      method: 'GET',
      url: `https://api.bilibili.com/x/relation/blacks?re_version=0&ps=${BLACKS_PAGE_SIZE}&pn=${pn}`,
      withCredentials: true,
      timeout: 12000,
      onload: (r) => {
        if (!current()) return cb(null);
        let j: any = null;
        try {
          j = JSON.parse(r.responseText);
        } catch (e) {
          /* 不是 JSON（风控页/网关错误）：按失败处理 */
        }
        const code = j && typeof j.code === 'number' ? j.code : null;
        riskGuard.note(code);
        // 风控码是可重试的，不是「这次导入失败了」：等退避结束重试同一页，别把已读到的几十页扔掉。
        if (code !== null && RISK_CODES.has(code)) {
          if (++retries > BLACKS_RETRY_MAX) return finish(true); // 反复撞墙：带着已读到的部分收工
          onProgress?.(uids.length, total, true);
          setTimeout(() => page(pn), riskGuard.remaining() + 50);
          return;
        }
        // 未登录（-101）这类是确定性失败，重试没意义；如实返回 null 让调用方说人话，
        // 而不是把空名单当成「你的黑名单是空的」——那会让用户以为账号那边也没了。
        if (!j || code !== 0 || !j.data || !Array.isArray(j.data.list)) return cb(null);
        retries = 0;
        const list: any[] = j.data.list;
        total = typeof j.data.total === 'number' ? j.data.total : total;
        for (const it of list) {
          if (!/^[1-9]\d*$/.test(String(it?.mid))) return cb(null);
          const uid = String(it.mid);
          uids.push(uid);
          if (it.uname) names[uid] = String(it.uname);
        }
        onProgress?.(uids.length, total, false);
        // 拿满一页就还有下一页；不足一页说明到底了。不看 has_more——各接口对它的语义并不一致。
        if (list.length >= BLACKS_PAGE_SIZE) setTimeout(() => page(pn + 1), BLACKS_DELAY + Math.random() * BLACKS_JITTER);
        else finish(uids.length < total);
      },
      onerror: () => cb(null),
      ontimeout: () => cb(null),
    });
    if (!sent) cb(null);
  };
  page(1);
}
