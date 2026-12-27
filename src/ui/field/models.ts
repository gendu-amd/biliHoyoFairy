// 名单适配器：把不同形状的名单（普通词 / 组合标签 / UP名+UID 合一）适配成 FieldModel。
import { CONFIG, saveConfig, setUidName } from '../../config';
import { addEntries, addToList, clearLists } from '../../rules';
import { splitRuleInput } from '../../match/normalize';
import { fetchCard } from '../../api';
import { toast } from '../toast';
import { NAME_RESOLVE_MAX } from '../../constants';
import type { FieldModel } from './types';

// 本次渲染还能为多少个缺名字的 UID 发请求。放模块级而非穿参：decorate 的签名是公共契约。
let nameBudget = 0;
function showAdded(added: number, total: number): void {
  if (total === 1) toast(added ? '已添加规则' : '规则已存在');
  else toast(`新增 ${added} 条，跳过 ${total - added} 条`);
}
export function resetNameBudget(): void {
  nameBudget = NAME_RESOLVE_MAX;
}

// 解析出的 UP 名攒批落盘 + 攒批重渲：逐个落盘的话，重渲会把 nameBudget 重置成满额，
// 为还在飞行中的 UID 再发一轮——一批解析能放大成数百个请求 + 数十次全量存盘。
let nameFlushTimer: ReturnType<typeof setTimeout> | null = null;
const NAME_FLUSH_MS = 400;
function scheduleNameFlush(rerender: () => void): void {
  if (nameFlushTimer) clearTimeout(nameFlushTimer);
  nameFlushTimer = setTimeout(() => {
    nameFlushTimer = null;
    saveConfig();
    rerender();
  }, NAME_FLUSH_MS);
}

// 普通 chip 列表（关键词 / BV / 标签 / 白名单…）；groupMode=组合标签。
export function chipModel(arr: string[], groupMode = false, path?: string): FieldModel {
  return {
    count: () => arr.length,
    entries: () => arr.map((v) => ({ key: v, value: v, arr, path })),
    clear: () => {
      clearLists(arr);
    },
    add: (raw: string) => {
      if (groupMode) {
        const parts = raw.split(/[+,，、\s]+/).map((s: string) => s.trim()).filter(Boolean);
        if (parts.length < 2) {
          toast('请至少输入两个标签，例如「旅行 摄影」');
          return false;
        }
        if (addToList(arr, parts.join('+'))) {
          toast(`已添加组合标签 · ${parts.join('、')}`);
          return true;
        }
        toast('该规则已存在');
        return false;
      }
      const parts = splitRuleInput(raw);
      if (!parts.length) return false;
      const added = addEntries(parts.map((v) => ({ arr, value: v })));
      showAdded(added, parts.length);
      return true;
    },
    decorate: (entry, chip, txt) => {
      if (groupMode) chip.classList.add('group');
      txt.textContent = groupMode ? String(entry.value).split('+').join(' & ') : entry.value;
    },
    // 可搜文本 = 存的值 + 显示的值（组合标签存 `a+b`、显示 `a & b`，两种写法都得搜得到）。
    texts: (entry) => (groupMode ? [String(entry.value), String(entry.value).split('+').join(' & ')] : [String(entry.value)]),
  };
}

// 「UP 名 + UID」合一：纯数字→uids，否则→names；UID chip 异步解析显示名。
export function upModel(names: string[], uids: string[], namePath?: string, uidPath?: string): FieldModel {
  return {
    people: 'mixed',
    count: () => names.length + uids.length,
    entries: () =>
      names
        .map((v) => ({ key: 'n:' + v, value: v, arr: names, uid: false, path: namePath }))
        .concat(uids.map((v) => ({ key: 'u:' + v, value: v, arr: uids, uid: true, path: uidPath }))),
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
    texts: (entry) => (entry.uid ? [String(entry.value), CONFIG.uidNames[String(entry.value)] || ''] : [String(entry.value)]),
    decorate: (entry, chip, txt, rerender) => {
      if (!entry.uid) {
        txt.textContent = entry.value;
        return;
      }
      const nm = CONFIG.uidNames[String(entry.value)];
      txt.textContent = nm || 'UID ' + entry.value;
      chip.title = 'UID ' + entry.value + (nm || !CONFIG.apiFilters ? '' : nameBudget > 0 ? ' · 正在查询名称' : ' · 暂未查询名称');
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
    },
  };
}

// 独立的姓名和 UID 名单保留各自的输入语义。只读已有名称缓存，不额外联网。
export function personModel(arr: string[], path: string, uid: boolean): FieldModel {
  return {
    ...chipModel(arr, false, path),
    people: uid ? 'uid' : 'name',
    texts: (entry) => uid ? [String(entry.value), CONFIG.uidNames[entry.value] || ''] : [String(entry.value)],
    decorate: (entry, chip, txt) => {
      txt.textContent = uid ? CONFIG.uidNames[entry.value] || 'UID ' + entry.value : entry.value;
      if (uid) chip.title = 'UID ' + entry.value;
    },
  };
}
