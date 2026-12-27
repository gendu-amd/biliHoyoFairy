import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { riskGuard } from '../src/api';
import { resolveAccounts } from '../src/targets';
import { rebuildRules } from '../src/match/engine';
import { addToList, removeFromList } from '../src/rules';
import { CONFIG, DEFAULT_CONFIG, installConfigSync, saveStats } from '../src/config';
import { canUndo, doBlacklist, doBlacklistMany, importAccountBlacklist, unblockUp } from '../src/blacklist';
import { STATS_KEY, STORE_KEY } from '../src/constants';
import { blockedLog, clearBlockedTargets, networkCandidates, recordBlock } from '../src/stats';

vi.mock('../src/ui/toast', () => ({ toast: vi.fn() }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('document', { cookie: 'bili_jct=mock; DedeUserID=999' });
  Object.assign(CONFIG, structuredClone(DEFAULT_CONFIG));
  (globalThis as any).__gmClear();
  blockedLog.length = 0;
  riskGuard.until = 0;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
it.each(['missing', 'throw', 'late', 'abort'])('批量关系请求 %s 只结算一次', async (kind) => {
  let opts: any;
  vi.stubGlobal(
    'GM_xmlhttpRequest',
    kind === 'missing'
      ? undefined
      : (o: any) => {
          opts = o;
          if (kind === 'throw') throw new Error('unavailable');
          if (kind === 'abort') o.onabort();
        }
  );
  const end = vi.fn();
  const ctl = doBlacklistMany([{ uid: '32' }, { uid: '33' }], end);
  ctl.cancel();
  await vi.advanceTimersByTimeAsync(60000);
  expect(end).toHaveBeenCalledOnce();
  opts?.onload({ responseText: '{"code":0}' });
  expect(end).toHaveBeenCalledOnce();
  expect(end.mock.calls[0][0]).toMatchObject({ done: 1, added: 0, cancelled: true });
  expect(CONFIG.block.uids).toEqual(['32']);
});
it('风控等待中停止后不再派发', async () => {
  const request = vi.fn();
  vi.stubGlobal('GM_xmlhttpRequest', request);
  riskGuard.until = Date.now() + 2000;
  const end = vi.fn();
  doBlacklistMany([{ uid: '77' }], end).cancel();
  await vi.advanceTimersByTimeAsync(5000);
  expect(request).not.toHaveBeenCalled();
  expect(end).toHaveBeenCalledOnce();
});

function respond(...codes: number[]) {
  const request = vi.fn((o) => o.onload({ responseText: JSON.stringify({ code: codes.shift() }) }));
  vi.stubGlobal('GM_xmlhttpRequest', request);
  return request;
}

it('撤销只影响本次新增，保留原本的视频、评论名单，拦截重复操作', () => {
  const req = respond(0, 0);
  CONFIG.block.uids.push('92');
  CONFIG.comment.uids.push('92');
  doBlacklist('92', 'A');
  const op = blockedLog[0].operation!;
  expect(canUndo('92', op)).toBe(true);
  unblockUp('92', op);
  unblockUp('92', op);
  expect(CONFIG.block.uids).toContain('92');
  expect(CONFIG.comment.uids).toContain('92');
  expect(req).toHaveBeenCalledTimes(2);
});

it('旧操作失效，账号撤销失败保留本地，成功撤销同步移除', () => {
  const req = respond(0, -101, 0, 0);
  doBlacklist('83', 'B');
  const first = blockedLog[0].operation!;
  unblockUp('83', first);
  expect(CONFIG.block.uids).toContain('83');
  unblockUp('83', first);
  expect(CONFIG.block.uids).not.toContain('83');
  doBlacklist('83', 'B');
  unblockUp('83', first);
  expect(req).toHaveBeenCalledTimes(4);
  expect(CONFIG.block.uids).toContain('83');
});

it('未登录仅本地降级，已在账号黑名单不支持撤销', () => {
  const req = respond(22120);
  doBlacklist('88', 'B');
  expect(canUndo('88', blockedLog[0].operation)).toBe(false);
  vi.stubGlobal('document', { cookie: '' });
  doBlacklist('89', 'C');
  expect(req).toHaveBeenCalledOnce();
  expect(CONFIG.block.uids).toEqual(['88', '89']);
  expect(blockedLog[0].accountResult).toBe('failed');
});

it('保留同一 UP 的不同 BV，放行一个后仍有另一条，删除规则和换页均不会沿用旧目标', async () => {
  clearBlockedTargets();
  CONFIG.block.keywords = ['Demo'];
  for (const bvid of ['BV1', 'BV2']) recordBlock('关键词:Demo', { title: 'Demo', up: 'X', uid: '75', bvid }, 'NET');
  async function targets() {
    rebuildRules();
    return (
      await resolveAccounts(
        networkCandidates().map((i) => ({ ...i, source: '已拦截' })),
        () => true
      )
    ).targets;
  }
  CONFIG.allow.bvids = ['BV1'];
  expect(await targets()).toHaveLength(1);
  CONFIG.allow.upNames = ['x'];
  expect(await targets()).toHaveLength(0);
  CONFIG.allow.upNames = [];
  CONFIG.block.keywords = [];
  expect(await targets()).toHaveLength(0);
  vi.stubGlobal('location', { href: 'https://www.bilibili.com/video/BV9' });
  expect(networkCandidates()).toHaveLength(0);
});

it('其他标签页存盘后只合入本页统计增量，重复保存不重复计数', () => {
  saveStats();
  CONFIG.blockedCount++;
  CONFIG.ruleStats['关键词:X'] = 1;
  GM_setValue(STATS_KEY, JSON.stringify({ blockedCount: 3, ruleStats: { '关键词:X': 2 } }));
  saveStats();
  saveStats();
  expect(CONFIG.blockedCount).toBe(4);
  expect(CONFIG.ruleStats['关键词:X']).toBe(3);
});

it('切换账号后，旧记录不再允许解黑', () => {
  const req = respond(0);
  vi.stubGlobal('document', { cookie: 'bili_jct=mock; DedeUserID=123' });
  doBlacklist('84', 'Name');
  const operation = blockedLog[0].operation!;
  vi.stubGlobal('document', { cookie: 'bili_jct=mock; DedeUserID=456' });
  expect(canUndo('84', operation)).toBe(false);
  unblockUp('84', operation);
  expect(req).toHaveBeenCalledOnce();
});

it('有作者白名单而未取得作者名时，不以 UID 猜测目标', async () => {
  CONFIG.block.keywords = ['Demo'];
  CONFIG.allow.upNames = ['X'];
  rebuildRules();
  const item = {
    title: 'Demo',
    uid: '75',
    up: '',
    bvid: '',
    partition: '',
    views: null,
    duration: null,
    likes: null,
    isAd: false,
    isLive: false,
  };
  const r = await resolveAccounts([{ ...item, source: '已拦截' }], () => true);
  expect(r).toEqual({ targets: [], skipped: 1 });
});

it.each([false, true])('撤销保留重新添加的本地 UID（撤销请求在途 %s）', (inFlight) => {
  respond(0);
  doBlacklist('456', '示例');
  const op = blockedLog[0].operation!;
  const req = vi.fn();
  vi.stubGlobal('GM_xmlhttpRequest', req);
  if (inFlight) unblockUp('456', op);
  removeFromList(CONFIG.block.uids, '456');
  addToList(CONFIG.block.uids, '456');
  if (!inFlight) unblockUp('456', op);
  req.mock.calls[0][0].onload({ responseText: '{"code":0}' });
  expect(CONFIG.block.uids).toEqual(['456']);
  expect(canUndo('456', op)).toBe(false);
});

it.each(['开始前', '等待翻页', '请求在途', '最终写入'])('账号导入在%s丢失身份，放弃整次结果', async (stage) => {
  const logout = () => { document.cookie = ''; };
  const req = vi.fn();
  vi.stubGlobal('GM_xmlhttpRequest', req);
  const done = vi.fn();
  if (stage === '开始前') logout();
  importAccountBlacklist(done, n => {
    if (stage === '最终写入' && n === 51) logout();
  });
  if (stage !== '开始前') {
    const reply = (i: number, count: number) => req.mock.calls[i][0].onload({
      responseText: JSON.stringify({ code: 0, data: {
        total: 51, list: Array.from({ length: count }, (_, k) => ({ mid: 100 + 50 * i + k, uname: '示例' })),
      } }),
    });
    reply(0, 50);
    if (stage === '等待翻页') document.cookie = 'DedeUserID=888';
    await vi.advanceTimersByTimeAsync(1000);
    if (stage === '请求在途') logout();
    if (stage !== '等待翻页') reply(1, 1);
  }
  expect(done).toHaveBeenCalledExactlyOnceWith(null);
  expect(CONFIG.block.uids).toEqual([]);
  expect(CONFIG.uidNames).toEqual({});
});

it('只有登录令牌，缺少可核对的账号时只做本地屏蔽', () => {
  document.cookie = 'bili_jct=mock';
  const req = respond(0);
  doBlacklist('987', '');
  expect(req).not.toHaveBeenCalled();
  expect(CONFIG.block.uids).toEqual(['987']);
});

it('跨页删除后立即重加，合并通知也不能让旧撤销删掉新规则', async () => {
  installConfigSync(() => {});
  respond(0, 0);
  doBlacklist('641', '示例');
  const op = blockedLog[0].operation!;
  const stored = JSON.parse(GM_getValue(STORE_KEY, ''));
  for (const uids of [[], ['641']]) {
    stored.block.uids = uids;
    GM_setValue(STORE_KEY, JSON.stringify(stored));
    (globalThis as any).__gmFireValueChange(STORE_KEY, true);
  }
  await vi.advanceTimersByTimeAsync(500);
  unblockUp('641', op);
  expect(CONFIG.block.uids).toEqual(['641']);
  expect(canUndo('641', op)).toBe(false);
});
