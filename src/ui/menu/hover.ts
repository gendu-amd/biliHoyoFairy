// 页面外的单例浮层。只保存卡片，派发结束后事件的 composedPath() 已经为空。
import { CONFIG } from '../../config';
import { extractCardInfo } from '../../cardinfo';
import { videoAction } from '../local-actions';
import { refreshPanelIfOpen } from '../hooks';
import { findCard } from './locate';
import { blacklistUp } from './shared';

let host: HTMLElement | undefined;
let bar: HTMLElement | undefined;
let active: HTMLElement | null = null;
let next: HTMLElement | null = null;
let frame = 0;

function buildOverlay() {
  host = document.createElement('div');
  host.id = 'bfb-overlay-host';
  host.style.cssText = 'position:fixed;inset:0;z-index:100002;pointer-events:none';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    section{position:fixed;pointer-events:auto;background:#20242bef;border:1px solid #ffffff38;color:white;
      border-radius:12px;padding:4px;box-shadow:0 5px 20px #0002;font:13px system-ui}
    section[hidden],div[hidden]{display:none}
    button{font:inherit;cursor:pointer;color:inherit;border:0;background:none;padding:6px 9px;border-radius:8px}
    button:hover,button:focus-visible{background:#ffffff25}
    div button{display:block;width:100%;text-align:left}
    .blk{color:#ffb8bc;border-top:1px solid #ffffff26;border-radius:0}
  </style>
  <section><button class="hidev">屏蔽此视频</button><button class="more" aria-label="更多操作" aria-expanded="false">•••</button>
    <div hidden><button class="local">本地屏蔽 UP 主</button><button class="allow">放行 UP 主</button>
    <button class="blk">拉黑到 B 站账号…</button></div></section>`;
  document.documentElement.appendChild(host);
  const box = root.querySelector('section')!;
  const more = box.querySelector('div')!;
  const toggle = box.querySelector('button.more')!;
  box.onkeydown = (e) => {
    if (e.key === 'Escape') hideHoverBtn();
  };
  box.onclick = (e) => {
    e.stopPropagation();
    const btn = e.target;
    if (!active?.isConnected || !CONFIG.enabled || !CONFIG.cardHoverBtn) return hideHoverBtn();
    if (!(btn instanceof HTMLButtonElement)) return;
    if (btn === toggle) {
      more.hidden = !more.hidden;
      toggle.setAttribute('aria-expanded', String(!more.hidden));
      return;
    }
    const info = extractCardInfo(active, true);
    hideHoverBtn();
    if (btn.className === 'blk') return void blacklistUp(info, refreshPanelIfOpen);
    videoAction(info, btn.className === 'hidev' ? 'video' : btn.className === 'allow' ? 'allowUp' : 'up');
  };
  return box;
}

export function hideHoverBtn(): void {
  next = active = null;
  if (bar) {
    bar.hidden = true;
    bar.querySelector('div')!.hidden = true;
    bar.querySelector('.more')!.setAttribute('aria-expanded', 'false');
  }
}
function resolveHover() {
  frame = 0;
  const card = next;
  if (card === active) return;
  hideHoverBtn();
  if (!card?.isConnected || !CONFIG.enabled || !CONFIG.cardHoverBtn) return;
  const rect = card.getBoundingClientRect();
  if (rect.width < 80 || rect.height < 60) return;
  active = card;
  bar ||= buildOverlay();
  bar.style.left = Math.max(8, Math.min(innerWidth - 164, rect.left + 8)) + 'px';
  bar.style.top = Math.max(8, Math.min(innerHeight - 168, rect.top + 8)) + 'px';
  bar.hidden = false;
}

export function onCardHover(e: MouseEvent): void {
  if (!CONFIG.enabled || !CONFIG.cardHoverBtn) return hideHoverBtn();
  if (host && e.target === host) return;
  next = findCard(e);
  if (!frame && next !== active) frame = requestAnimationFrame(resolveHover);
}
