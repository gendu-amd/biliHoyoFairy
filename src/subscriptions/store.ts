// 订阅缓存存取 + 汇总（数据层）：把拉取到的订阅规则缓存于 GM（不进 config、不外传），
// 并把所有【启用】订阅的规则汇总成 {dim: string[]} 供 buildMatchers 并入黑名单。
import { SUB_STORE_KEY } from '../constants';
import { CONFIG, isRuleDisabled, subRulePath } from '../config';
import { SUB_DIMS, type SubDim, type SubRules } from './parse';

// 单条订阅缓存项。
export interface SubStoreEntry {
  pending?: string;
  lastError?: number;
  meta?: Record<string, any>;
  rules?: SubRules;
  lastSync?: number;
  ok?: boolean;
  count?: number;
  error?: string | null;
}
export type SubStore = Record<string, SubStoreEntry>;

// 解析结果缓存。
//
// 这份缓存只在同步订阅 / 删订阅时才变，但 collectSubRules 每次被调用都要读它一遍，
// 而 collectSubRules 挂在 buildMatchers 与 enumerateRules 上——也就是**每次规则变更、
// 每次开面板的规则体检**都会把整份订阅缓存重新 JSON.parse 一遍。
// 订阅的 uids/upNames/bvids 各自上限 5 万条（parse.ts 的 SUB_CAP），多订几个源就是数 MB。
let cached: SubStore | null = null;

function invalidateSubStore(): void {
  cached = null;
}

export function loadSubStore(fresh = false): SubStore {
  if (!fresh && cached) return cached;
  try {
    const parsed = JSON.parse(GM_getValue(SUB_STORE_KEY, '') || '{}');
    cached = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (e) {
    cached = {};
  }
  return cached as SubStore;
}

export function saveSubStore(store: SubStore): boolean {
  try {
    GM_setValue(SUB_STORE_KEY, JSON.stringify(store));
    cached = store;
    return true;
  } catch {
    invalidateSubStore();
    return false;
  }
}

// 汇总所有【启用】订阅的规则 → {dim: string[]}，供 buildMatchers 并入黑名单。
export function collectSubRules(): SubRules {
  const store = loadSubStore();
  const merged: SubRules = {};
  for (const sub of CONFIG.subscriptions || []) {
    if (!sub || !sub.enabled || !sub.url) continue;
    const e = store[sub.url];
    if (!e || !e.ok || !e.rules) continue;
    for (const dim of SUB_DIMS) {
      const arr = e.rules[dim];
      if (!Array.isArray(arr) || !arr.length) continue;
      // 单条订阅规则可单独停用：路径按订阅 URL 隔离，同一条规则来自两个订阅时互不误伤。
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

// 单条订阅规则（含来源 URL）。规则体检用它把订阅规则也列出来，并把“停用”落到正确的 sub 路径。
// 与 collectSubRules 的差异：这里**不**过滤已停用项——体检要能展示并重新启用它们。
export interface SubRuleEntry {
  dim: SubDim;
  line: string;
  url: string;
}

export function collectSubRuleEntries(): SubRuleEntry[] {
  const store = loadSubStore();
  const out: SubRuleEntry[] = [];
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

// 更新缓存与重新匹配要一同完成。只有时间戳、错误或请求编号变化时只更新订阅面板。
export function installSubSync(onChange: (rulesChanged: boolean) => void) {
  if (typeof GM_addValueChangeListener !== 'function') return;
  GM_addValueChangeListener(SUB_STORE_KEY, (_n, _o, _v, remote) => {
    if (!remote) return;
    const previous = cached;
    const next = loadSubStore(true);
    const changed = !previous || CONFIG.subscriptions.some(({ enabled, url }) =>
      enabled && JSON.stringify(previous?.[url]?.rules) !== JSON.stringify(next[url]?.rules)
    );
    onChange(changed);
  });
}
