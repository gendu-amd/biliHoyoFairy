import { fieldMatches } from '../field/list';
import type { PanelGroups } from './ctx';
import { glyph } from '../icons';
import { toHalfWidth } from '../../match/normalize';

const aliasTitles: Record<string, string> = {
  'bfb-health-refresh': '运行状态',
  'bfb-rh-refresh': '规则分析',
  'bfb-spamratio': '低点赞率过滤',
  'bfb-log-toggle': '屏蔽记录',
  'bfb-presets': '预置规则库',
  'bfb-api': '联网过滤',
  'bfb-fuzzy': '模糊匹配',
  'bfb-search-strict': '严格搜索',
};
const aliases: Record<string, string> = {
  'bfb-hoverbtn': '不看这个 悬浮 快捷屏蔽',
  'bfb-log-toggle': '误伤 恢复 找回 撤销 屏蔽记录 放行',
  'bfb-search-mode': '搜不到 搜索豁免 搜索白名单',
  'bfb-presets': '预设 词库 预置',
  'bfb-api': '联网 精确过滤 标签不生效 作者资料 UP画像 作者条件',
  'bfb-fuzzy': '反绕过',
  'bfb-spamratio': '营销号识别',
  'bfb-health-refresh': '运行自检',
  'bfb-rh-refresh': '规则体检',
  'bfb-list-block': '批量拉黑 账号操作',
  'bfb-search-strict': '搜索页钝刀模式 钝刀模式',
};
const norm = (s: string) => toHalfWidth(s).toLowerCase().replace(/\s/g, '');
type Result = { tab: string; title: string; target: HTMLElement; score: number; filter?: string };

// 标题和输入项从当前控件提取，不维护第二套配置表。长名单在模型中搜索。
export function searchPanel(
  groups: PanelGroups,
  names: Map<string, string>,
  query: string,
  host: HTMLElement,
  visit: (result: Result) => void
) {
  host.replaceChildren();
  const word = norm(query);
  if (!word) return 0;
  const results: Result[] = [];
  for (const [tab, group] of Object.entries(groups)) {
    for (const section of group.querySelectorAll<HTMLElement>(':scope > .sec')) {
      const title = (
        section.querySelector(':scope > .field-head .lt')?.textContent ||
        section.querySelector('label, summary')?.textContent ||
        section.querySelector('button')?.textContent ||
        ''
      )
        .trim()
        .replace(/刷新$/, '')
        .trim();
      let hit: Result | undefined;
      const add = (target: HTMLElement, label: string, score: number, filter?: string) => {
        if (!hit || hit.score < score) hit = { tab, title: label, target, score, filter };
      };
      if (section.querySelector('#bfb-api') && ['up画像', '作者条件'].includes(word))
        add(section.querySelector<HTMLElement>('#bfb-up-level')!, '作者条件', 100);
      if (tab === 'black' && title === 'UP 主' && ['屏蔽up', '屏蔽up主', '屏蔽作者', '本地屏蔽up'].includes(word))
        add(section, '屏蔽 UP 主', 100);
      if (fieldMatches.get(section)?.(query.trim().toLowerCase())) add(section, title + ' · ' + query, 85, query);
      if (section.id === 'bfb-help-syntax' && '使用帮助'.includes(word)) add(section, '使用帮助 · 规则语法', 95);
      const plain = norm(title);
      if (plain.includes(word)) add(section, title, plain === word ? 100 : 70);
      for (const control of section.querySelectorAll<HTMLElement>('[id]')) {
        const alias = aliases[control.id];
        const row = control.closest('.switch,tr') || control;
        const label = (control.getAttribute('aria-label') || row.textContent || '').trim();
        if (alias?.split(' ').some((term) => norm(term) === word))
          add(control, aliasTitles[control.id] || label.slice(0, 32) || title, 95);
        else if (label && norm(label).includes(word)) {
          const parent = control.closest('#bfb-api-body[hidden],#bfb-cmt-body[hidden]');
          add(control, label.slice(0, 38) + (parent ? ' · 需先启用' : ''), 60);
        }
      }
      if (!hit && norm(section.textContent || '').includes(word)) add(section, title || '相关设置', 10);
      if (hit) results.push(hit);
    }
  }
  for (const result of results.sort((a, b) => b.score - a.score)) {
    const b = document.createElement('button');
    b.innerHTML = `<small></small><span></span>${glyph('arrow')}`;
    b.querySelector('small')!.textContent = names.get(result.tab) || '';
    b.querySelector('span')!.textContent = result.title;
    b.onclick = () => visit(result);
    host.append(b);
  }
  if (!results.length) host.textContent = '没有找到结果。试试「误伤」「不看这个」或「搜不到」。';
  return results.length;
}
