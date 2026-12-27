// 名单共用添加、筛选和操作逻辑。作者按两列排列，其他规则按内容宽度排列。
import { isRuleDisabled, watchConfig } from '../../config';
import { removeEntries, removeFromList, restoreToList, toggleRuleDisabled } from '../../rules';
import { glyph } from '../icons';
import { toast } from '../toast';
import { confirmModal } from '../confirm';
import { filterBy } from '../listfilter';
import { CHIP_RENDER_MAX, LIST_SEARCH_MIN } from '../../constants';
import { resetNameBudget } from './models';
import { chooseAction } from './actions';
import type { FieldEntry, ListFieldOpts } from './types';

const collapseState: Record<string, boolean> = {};
export const fieldMatches = new WeakMap<HTMLElement, (query: string) => boolean>();

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

export function renderListField(host: HTMLElement, o: ListFieldOpts): void {
  const { model, subscription } = o;
  const sec = el('div', (subscription ? 'sub-field' : 'sec field') + (o.isAllow ? ' allow' : ''));
  if (o.fieldKey) sec.dataset.field = o.fieldKey;
  const texts = (entry: FieldEntry) => model.texts ? model.texts(entry) : [String(entry.value)];
  // 全局搜索要能定位到渲染上限以外的条目。
  fieldMatches.set(sec, query => model.entries().some(entry => texts(entry).some(v => v.toLowerCase().includes(query))));
  const lab = el('button', 'field-head');
  const sectionKey = host.dataset.tab + ':' + o.label;
  const caret = el('span', 'caret');
  caret.innerHTML = glyph('arrow');
  const cnt = el('span', 'cnt');
  lab.append(caret, el('span', 'lt', o.label), cnt);
  const body = el('div', 'field-body');
  sec.append(lab, body);
  const expand = (open: boolean) => {
    body.hidden = !open;
    lab.setAttribute('aria-expanded', String(open));
  };
  expand(subscription || !collapseState[sectionKey]);
  lab.onclick = () => {
    expand(!!body.hidden);
    if (!subscription) collapseState[sectionKey] = !!body.hidden;
  };

  if (!subscription) {
    const row = el('div', 'addrow');
    // 单行 input 会在粘贴时丢失换行，导致多个 UID 连在一起，并破坏独占一行的正则。
    const input = el('textarea', 'rule-input');
    input.rows = 1;
    input.placeholder = o.placeholder || '输入后点添加';
    input.setAttribute('aria-label', '添加' + o.label);
    if (o.inputTitle) input.title = o.inputTitle;
    const add = el('button', '', '添加');
    row.append(input, add);
    body.append(row);
    if (o.hint) body.append(el('div', 'hint', o.hint));
    const resize = () => { input.rows = Math.min(4, input.value.split('\n').length); };
    input.oninput = resize;
    add.onclick = () => {
      if (!model.add(input.value)) return;
      input.value = '';
      resize();
      resetFilter();
      renderChips();
    };
    input.onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing && !e.shiftKey) {
        e.preventDefault();
        add.click();
      }
    };
  }

  const tools = el('div', 'chip-tools');
  const search = el('div', 'chip-search');
  search.innerHTML = glyph('search');
  const sInput = el('input', '');
  // 懒加载的订阅预览不占用本地名单的草稿位置。
  sInput.type = subscription ? 'search' : 'text';
  sInput.setAttribute('aria-label', '搜索' + o.label);
  const scope = model.people === 'name' ? '名称' : model.people ? '名称或 UID' : '本列表';
  sInput.placeholder = `搜索${scope}，支持 /正则/`;
  const clear = el('button', 'chip-search-x');
  clear.innerHTML = glyph('close');
  clear.setAttribute('aria-label', '清除搜索');
  search.append(sInput, clear);
  const manageBtn = el('button', 'chip-manage');
  tools.append(search);
  if (!subscription) tools.append(manageBtn);
  const bar = el('div', 'chip-bar');
  const chips = el('div', 'chips' + (model.people ? ' people' : ''));
  body.append(tools);
  if (!subscription) body.append(bar);
  body.append(chips);

  let manage = false;
  const selected = new Set<string>();
  // 只截断渲染，不截断批量操作范围。对筛选结果取交集，避免删除已不匹配的规则。
  let visible: FieldEntry[] = [];
  const resetFilter = () => {
    sInput.value = '';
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

  const all = el('button', 'chip-act');
  const invert = el('button', 'chip-act', '反选');
  const remove = el('button', 'chip-act danger');
  const wipe = el('button', 'chip-act danger');
  bar.append(all, invert, remove, wipe);
  const updateCount = () => {
    remove.disabled = !selected.size;
    remove.textContent = `删除所选 (${selected.size})`;
  };
  const select = (chip: HTMLElement, checked: boolean) => {
    chip.classList.toggle('sel', checked);
    chip.setAttribute('aria-checked', String(checked));
  };
  const selectMany = (reverse: boolean) => {
    for (const { key } of visible) {
      if (reverse && selected.has(key)) selected.delete(key);
      else selected.add(key);
    }
    chips.querySelectorAll<HTMLElement>('.chip').forEach((chip, i) => select(chip, selected.has(visible[i].key)));
    updateCount();
  };
  all.onclick = () => selectMany(false);
  invert.onclick = () => selectMany(true);
  const bulkRemove = async (whole: boolean) => {
    const rows = whole ? visible : visible.filter(e => selected.has(e.key));
    if (!rows.length) return;
    const query = sInput.value.trim();
    const clearList = whole && !query;
    const title = clearList ? '清空列表' : whole ? '删除匹配项' : '删除所选';
    const target = clearList ? '全部' : whole ? `匹配「${query}」的` : '选中的';
    const valid = watchConfig();
    if (!await confirmModal(`确定删除「${o.label}」中${target} ${rows.length} 条规则？此操作不可撤销。`,
      { title, okText: clearList ? '清空' : '删除', danger: true })) return;
    if (!valid() || !sec.isConnected) return toast('名单已更新，请重新选择', 'warn');
    if (clearList) model.clear();
    else removeEntries(rows);
    selected.clear();
    renderChips();
    toast(`已删除 ${rows.length} 条`);
  };
  remove.onclick = () => bulkRemove(false);
  wipe.onclick = () => bulkRemove(true);

  const openActions = async (chip: HTMLButtonElement, entry: FieldEntry, text: string, detail: string, off?: boolean) => {
    const { arr, value, path } = entry;
    const action = await chooseAction(chip, text, detail, off, !subscription);
    if (!action) return;
    const at = arr.indexOf(value);
    if (!sec.isConnected || at < 0 || (path && off !== isRuleDisabled(path, value)))
      return toast('名单已更新，请重新选择', 'warn');
    const index = Array.prototype.indexOf.call(chips.children, chip);
    if (action === 'toggle' && path) toggleRuleDisabled(path, value);
    if (action === 'remove' && !subscription && removeFromList(arr, value)) {
      toast(`已删除：${text}`, 'info', {
        label: '撤销',
        onClick: () => {
          restoreToList(arr, value, at);
          renderChips();
        },
      });
    }
    renderChips();
    const next = chips.querySelectorAll<HTMLButtonElement>('.chip');
    (next[Math.min(index, next.length - 1)] || lab).focus({ preventScroll: true });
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
      const keys = new Set(visible.map(e => e.key));
      for (const key of selected) if (!keys.has(key)) selected.delete(key);
    }
    cnt.textContent = query ? `${visible.length}/${total}` : String(total || '');
    search.hidden = total <= LIST_SEARCH_MIN && !sInput.value;
    clear.hidden = !sInput.value;
    body.classList.toggle('compact-tools', !!total && search.hidden && !!o.hint);
    tools.hidden = !total || (!!subscription && search.hidden);
    manageBtn.innerHTML = manage ? '完成' : glyph('batch') + '批量管理';
    manageBtn.setAttribute('aria-pressed', String(manage));
    bar.hidden = !manage;
    if (manage) {
      all.textContent = query ? '全选匹配' : '全选';
      wipe.textContent = query ? '删除匹配' : '清空';
      all.disabled = invert.disabled = wipe.disabled = !visible.length;
      updateCount();
    }

    const fragment = document.createDocumentFragment();
    if (!visible.length) fragment.append(el('div', 'empty', total ? '没有匹配的规则' : '暂无规则'));
    resetNameBudget();
    const shown = visible.slice(0, CHIP_RENDER_MAX);
    for (const entry of shown) {
      const chip = el('button', 'chip');
      const txt = el('span', 'chip-text');
      model.decorate(entry, chip, txt, renderChips);
      const text = txt.textContent || String(entry.value);
      const detail = chip.title || (model.people ? '按完整名称匹配' : '');
      const off = entry.path ? isRuleDisabled(entry.path, entry.value) : undefined;
      chip.title = [text, detail !== text && detail, off && '已停用'].filter(Boolean).join(' · ');
      chip.setAttribute('aria-label', chip.title);
      chip.append(txt);
      if (off) {
        chip.classList.add('off');
        chip.append(el('span', 'chip-state', '已停用'));
      }
      if (manage) {
        const box = el('span', 'chip-check');
        box.innerHTML = glyph('check');
        chip.prepend(box);
        chip.setAttribute('role', 'checkbox');
        select(chip, selected.has(entry.key));
        chip.onclick = () => {
          if (!selected.delete(entry.key)) selected.add(entry.key);
          select(chip, selected.has(entry.key));
          updateCount();
        };
      } else {
        const more = el('span', 'chip-more');
        more.innerHTML = glyph('more');
        chip.append(more);
        chip.setAttribute('aria-haspopup', 'dialog');
        chip.onclick = () => openActions(chip, entry, text, detail, off);
      }
      fragment.append(chip);
    }
    if (visible.length > shown.length) {
      const note = subscription ? '可搜索其余规则。' : `批量操作会影响全部 ${visible.length} 条匹配结果。`;
      fragment.append(el('div', 'empty', `仅显示前 ${shown.length} 条。${note}`));
    }
    chips.replaceChildren(fragment);
  }
  renderChips();
  host.appendChild(sec);
}
