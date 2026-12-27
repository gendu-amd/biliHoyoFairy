// 订阅刷新（运行时，联网）：按 expires 拉取远程订阅文本 → 解析 → 写缓存；有变更则通过 events 触发重建+重扫。
import { CONFIG } from '../config';
import { gmRequest } from '../gm';
import { STORE_KEY, VERSION } from '../constants';
import { toast } from '../ui/toast';
import { emitRulesChanged } from '../events';
import { loadSubStore, saveSubStore, type SubStoreEntry } from './store';
import { parseSubscription, SUB_DIMS } from './parse';

// 元数据大小写不敏感读取（JSON 用 camelCase，文本头可能用任意大小写）。
export function metaGet(meta: any, key: string): any {
  if (!meta) return undefined;
  if (meta[key] != null) return meta[key];
  const lk = key.toLowerCase();
  for (const k in meta) if (k.toLowerCase() === lk) return meta[k];
  return undefined;
}

export function cmpVer(a: string, b: string): number {
  const pa = String(a).split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

const DAY_MS = 24 * 3600e3;
export function parseExpires(s: unknown): number {
  const m = String(s ?? '').trim().match(/^(\d+)\s*([hd])?/i);
  if (!m) return DAY_MS; // 默认 1 天
  const n = Math.max(1, parseInt(m[1], 10) || 1);
  return n * ((m[2] || 'd').toLowerCase() === 'h' ? 3600e3 : DAY_MS);
}

const SUB_MAX_LEN = 2 * 1024 * 1024; // 订阅文本硬上限 2MB：超大/恶意内容在解析前就拒，避免内存峰值/卡顿

function fetchSubText(url: string, cb: (text: string | null, err: string | null) => void): void {
  const sent = gmRequest({
    method: 'GET',
    url,
    timeout: 15000,
    onload: (r) => {
      if (/^content-type:\s*(?:text\/html|application\/xhtml\+xml)\b/im.test(r.responseHeaders || ''))
        return cb(null, '收到网页，请检查订阅原文地址');
      if (!(r.status >= 200 && r.status < 300) || !r.responseText) return cb(null, 'HTTP ' + r.status);
      if (r.responseText.length > SUB_MAX_LEN) return cb(null, '订阅内容过大（>2MB）');
      cb(r.responseText, null);
    },
    onerror: () => cb(null, '网络错误'),
    ontimeout: () => cb(null, '超时'),
  });
  if (!sent) cb(null, '脚本管理器无法发起联网请求，请检查权限');
}

// 同一地址只接受最后发起的请求。编号与缓存一起保存，跨页刷新和删除也会使旧请求失效。
export function syncSubscription(url: string, cb?: (ok: boolean | null, changed: boolean) => void): void {
  const pending = crypto.randomUUID();
  const initial = loadSubStore(true);
  initial[url] = { ...initial[url], pending };
  if (!saveSubStore(initial)) return cb?.(false, false);
  fetchSubText(url, (text, err) => {
    const store = loadSubStore(true);
    const prev = store[url];
    if (prev?.pending !== pending) return cb?.(null, false);
    delete prev.pending;
    // config 的跨页采纳有延时。检查存储本身，以免恢复默认或删订阅后写回。
    const raw = GM_getValue(STORE_KEY, '');
    let active: boolean;
    try {
      const config = raw ? JSON.parse(raw) : CONFIG;
      active = config.subscriptions?.some((s: { url: string }) => s.url === url);
    } catch {
      return cb?.(false, false);
    }
    if (!active) {
      delete store[url];
      saveSubStore(store);
      return cb?.(null, false);
    }

    let next: SubStoreEntry;
    try {
      if (err || !text) throw new Error(err || '空内容');
      const { meta, rules } = parseSubscription(text);
      const count = SUB_DIMS.reduce((n, d) => n + (rules[d]?.length || 0), 0);
      next = { meta, rules, lastSync: Date.now(), ok: true, count, error: null };
    } catch (e) {
      // 保留上次成功的规则和时间。避免把解析异常当作合法的空名单。
      const error = e instanceof SyntaxError ? 'JSON 格式错误' : (e as Error).message;
      store[url] = { ...prev, error, lastError: Date.now() };
      saveSubStore(store);
      return cb?.(false, false);
    }
    const changed = !prev.ok || JSON.stringify(prev.rules) !== JSON.stringify(next.rules);
    store[url] = next;
    if (!saveSubStore(store)) return cb?.(false, false);
    cb?.(true, changed);
    const minV = metaGet(next.meta, 'minScriptVersion');
    if (minV && cmpVer(VERSION, minV) < 0) toast('此订阅建议使用 ' + minV + ' 或更高版本，当前部分规则可能不生效');
  });
}

// 刷新启用中的订阅；force=true 忽略 expires 间隔。完成后若有变更则触发规则重建 + 重扫。
export function refreshSubscriptions(force: boolean, done?: (n: number, failed: number) => void): void {
  const store = loadSubStore(true);
  // GC：清掉已不在订阅列表里的缓存条目（删订阅/恢复默认后残留），避免缓存 blob 随历史 URL 累积。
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
    return Date.now() - (e.lastSync || 0) >= parseExpires(metaGet(e.meta, 'expires'));
  });
  if (!due.length) return done?.(0, 0);
  let pending = due.length;
  let changed = 0;
  let failed = 0;
  due.forEach((s) =>
    syncSubscription(s.url, (ok, updated) => {
      if (updated) changed++;
      if (ok === false) failed++;
      if (--pending === 0) {
        if (changed) emitRulesChanged();
        done?.(changed, failed);
      }
    })
  );
}
