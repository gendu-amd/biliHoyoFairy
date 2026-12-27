// 订阅解析（纯逻辑，无 GM / 无 CONFIG）：把订阅文本（JSON 或 uBlock 风格纯文本）解析为 { meta, rules }。

// 订阅可携带的黑名单维度（白名单/开关/统计一律不接受）；未知维度忽略（向前兼容）。
export const SUB_DIMS = ['uids', 'upNames', 'keywords', 'partitions', 'tags', 'upBio', 'bvids'] as const;
export type SubDim = (typeof SUB_DIMS)[number];
export type SubRules = Partial<Record<SubDim, string[]>>;

// 纯文本行前缀 → 维度；无前缀=关键词；保留 title: 等关键词限定符。行匹配正则由前缀表派生（单一来源，避免两处重复）。
const SUB_LINE_PREFIX: Record<string, SubDim> = { uid: 'uids', up: 'upNames', kw: 'keywords', part: 'partitions', tag: 'tags', bio: 'upBio', bv: 'bvids' };
const SUB_PREFIX_RE = new RegExp('^(' + Object.keys(SUB_LINE_PREFIX).join('|') + ')\\s*:\\s*(.+)$', 'i');

// 清洗规则维度 → {dim: string[]}：未知维度忽略、去空去重、限量（防超大列表）。
// 上限按维度区分：Set 精确维度(uid/UP名/bv)查找 O(1)，可承载大名单；正则维度合并成单条正则，保守些。
const SUB_CAP: Partial<Record<SubDim, number>> = { uids: 50000, upNames: 50000, bvids: 50000 };
const SUB_CAP_DEFAULT = 5000;

export function sanitizeSubRules(rawRules: any): SubRules {
  const out: SubRules = {};
  for (const dim of SUB_DIMS) {
    const arr = rawRules && rawRules[dim];
    if (!Array.isArray(arr)) continue;
    const max = SUB_CAP[dim] || SUB_CAP_DEFAULT;
    const seen = new Set<string>();
    const clean: string[] = [];
    for (const x of arr) {
      if (typeof x !== 'string') continue;
      const v = x.trim();
      if (!v || seen.has(v)) continue;
      seen.add(v);
      clean.push(v);
      if (clean.length > max) throw new Error(dim + ' 超过 ' + max + ' 条上限');
    }
    if (clean.length) out[dim] = clean;
  }
  return out;
}

export interface ParsedSub {
  meta: Record<string, any>;
  rules: SubRules;
}

// 解析订阅文本 → { meta, rules }；以 { 开头按 JSON，否则按 uBlock 风格纯文本行。
export function parseSubscription(text: string): ParsedSub {
  const t = (text || '').trim();
  if (!t) throw new Error('空内容');
  if (/^\s*<|^\[\s*(?:[\]{"\d]|$)/im.test(t) || /^(?:[45]\d\d[: ]+)?(?:bad gateway|service unavailable|not found|forbidden|gateway timeout|internal server error)$/i.test(t))
    throw new Error('需要 JSON 对象或纯文本名单');
  if (t[0] === '{') {
    const obj = JSON.parse(t);
    const meta = obj.meta && typeof obj.meta === 'object' ? obj.meta : {};
    const raw = 'rules' in obj ? obj.rules : obj.config?.block;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('缺少规则对象');
    // 空 rules 是维护者明确清空名单。仅有未知字段、错误类型不能被解释为清空。
    if (Object.keys(raw).length && !SUB_DIMS.some(dim => dim in raw)) throw new Error('未识别订阅规则');
    for (const dim of SUB_DIMS) {
      if (!(dim in raw)) continue;
      if (!Array.isArray(raw[dim]) || raw[dim].some((x: unknown) => typeof x !== 'string' || !x.trim()))
        throw new Error(dim + ' 需要非空字符串数组');
    }
    return { meta, rules: sanitizeSubRules(raw) };
  }
  const meta: Record<string, any> = {};
  const buckets: Record<string, string[]> = {};
  for (let line of t.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line[0] === '#') continue;
    if (line[0] === '!') {
      const m = line.slice(1).match(/^\s*([a-zA-Z][\w-]*)\s*:\s*(.+)$/);
      if (m) meta[m[1]] = m[2].trim();
      continue; // 其余 ! 行=注释
    }
    line = line.replace(/\s+#.*$/, '').trim(); // 行内 # 注释（前有空白）
    if (!line) continue;
    const pm = !line.startsWith('/') && line.match(SUB_PREFIX_RE);
    const dim = pm ? SUB_LINE_PREFIX[pm[1].toLowerCase()] : 'keywords';
    const val = pm ? pm[2].trim() : line;
    (buckets[dim] = buckets[dim] || []).push(val);
  }
  if (!Object.keys(buckets).length) throw new Error('未找到订阅规则');
  return { meta, rules: sanitizeSubRules(buckets) };
}
