// 右键菜单：视频卡 / 评论 / 播放页 UP 三种上下文，共用同一个菜单渲染。
import { pageType } from '../../page';
import { CONFIG } from '../../config';
import { glyph } from '../icons';
import { extractCardInfo } from '../../cardinfo';
import { readCmt } from '../../comments';
import { hideOnce } from '../../dom';
import { applyLocal, videoAction, commentAction } from '../local-actions';
import { toast } from '../toast';
import { refreshPanelIfOpen, openPanel } from '../hooks';
import { findCard, findCommentHost, findVideoPageUp, commentTargetKindOfEvent } from './locate';
import { blacklistUp } from './shared';

interface CtxItem {
  label: string;
  icon?: Parameters<typeof glyph>[0];
  danger?: boolean;
  act: () => void;
}

let ctxMenuEl: HTMLElement | null = null;
export function closeCtxMenu(): void {
  if (ctxMenuEl) {
    ctxMenuEl.remove();
    ctxMenuEl = null;
  }
}

// 选中文本：过长（多半是误拖选）不作为规则候选。
function selectedText(): string {
  const s = window.getSelection && window.getSelection();
  const t = (s && s.toString().trim()) || '';
  return t.length <= 30 ? t : '';
}

export function onContextMenu(e: MouseEvent): void {
  // 先关掉上一个菜单：下面几条分支都可能直接 return（右键在空白处、拿不到任何信息的卡…），
  // 不先关的话旧菜单会一直挂在屏幕上。
  closeCtxMenu();
  if (!CONFIG.enabled || !CONFIG.rightClickBlock || CONFIG.rightClickPages[pageType()] === 'off') return;

  // 评论区右键（优先于视频卡）：在评论上右键 → 屏蔽该评论用户 / 选中文本加评论关键词。
  // 默认只接管头部（用户名/头像/时间），正文右键保留浏览器原生菜单（复制/翻译/搜索）；
  // Alt+右键是任意位置强制脚本菜单的逃生口，可在面板切回旧行为。
  if (CONFIG.comment.enabled) {
    const mode = CONFIG.rightClickCommentMode;
    const allowCommentMenu =
      e.altKey || mode === 'any' || (mode !== 'alt' && commentTargetKindOfEvent(e) === 'header');
    if (allowCommentMenu) {
      const cmtHost = findCommentHost(e);
      if (cmtHost) {
        const c = readCmt(cmtHost);
        const citems: CtxItem[] = [];
        const csel = selectedText();
        if (csel) {
          citems.push({
            label: `屏蔽评论关键词「${csel}」`,
            act: () => applyLocal([{ arr: CONFIG.comment.keywords, value: csel }], '已加入评论关键词'),
          });
        }
        if (c.uname) {
          const uid = c.mid != null ? String(c.mid) : '';
          citems.push({
            label: `屏蔽评论用户「${c.uname}」${uid ? '（UID ' + uid + '）' : '（按用户名）'}`,
            act: () => commentAction(uid, c.uname, false),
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
  const items: CtxItem[] = [];
  const sel = selectedText();
  if (sel)
    items.push({
      label: `屏蔽关键词「${sel}」`,
      act: () => applyLocal([{ arr: CONFIG.block.keywords, value: sel }], '已加入关键词'),
    });
  if (card)
    items.push({
      label: '仅隐藏这张',
      icon: 'close',
      act: () => {
        const current = extractCardInfo(card, true);
        if (
          !card.isConnected ||
          current.bvid !== info.bvid ||
          current.uid !== info.uid ||
          ('title' in info && current.title !== info.title)
        )
          return toast('卡片已变化，请重新选择');
        const undo = hideOnce(card, current);
        toast(CONFIG.reviewMode ? '仅标记这张卡片' : '已隐藏此卡片，未添加规则', 'info', {
          label: '撤销',
          onClick: () => toast(undo() ? '已撤销本次操作' : '页面或规则已变化，请重新核对'),
        });
      },
    });
  if (info.bvid)
    items.push({
      label: '屏蔽此视频',
      icon: 'video',
      act: () => videoAction(info, 'video'),
    });
  if (info.up || info.uid) {
    const who = info.up || 'UID ' + info.uid;
    items.push(
      { label: `本地屏蔽 UP 主「${who}」`, icon: 'user', act: () => videoAction(info, 'up') },
      { label: '放行此 UP 主', icon: 'check', act: () => videoAction(info, 'allowUp') },
      { label: '拉黑到 B 站账号…', danger: true, act: () => void blacklistUp(info, refreshPanelIfOpen) }
    );
  }
  items.push({ label: '打开设置面板', icon: 'sliders', act: openPanel });
  renderCtxMenu(e, items);
}

// 在鼠标处弹出自定义菜单（视频卡 / 评论 共用）。
function renderCtxMenu(e: MouseEvent, items: CtxItem[]) {
  const menu = document.createElement('div');
  menu.id = 'bfb-ctxmenu';
  items.forEach((it) => {
    const row = document.createElement('button');
    row.className = 'bfb-ctx-item';
    row.innerHTML = glyph(it.icon || 'ban');
    row.append(it.label);
    if (it.danger) row.classList.add('danger');
    row.onclick = () => {
      closeCtxMenu();
      it.act();
    };
    menu.appendChild(row);
  });
  document.body.appendChild(menu);
  menu.style.left = Math.max(6, Math.min(e.clientX, window.innerWidth - menu.offsetWidth - 8)) + 'px';
  menu.style.top = Math.max(6, Math.min(e.clientY, window.innerHeight - menu.offsetHeight - 10)) + 'px';
  ctxMenuEl = menu;
  menu.querySelector('button')?.focus({ preventScroll: true });
}
