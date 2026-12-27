import { displayReason } from '../../reason';
// 概览和完整记录共用渲染器。历史命中不代表当前仍隐藏，更不能作为自动拉黑名单。
import { watchConfig, CONFIG } from '../../../config';
import { BLACKLIST_MANAGE_URL, BLOCKED_LOG_MAX } from '../../../constants';
import { blockedLog, tallyLog, sessionBlocked } from '../../../stats';
import type { BlockEvent } from '../../../block-event';
import { canUndo, confirmUnblock } from '../../../blacklist';
import { removeFromList, restoreToList } from '../../../rules';
import { REASON_RULE_FIELD, locateRule, locateCommentRule, M, ruleVersion } from '../../../match/engine';
import { lc } from '../../../match/normalize';
import { blacklistUp } from '../../menu/shared';
import { authorAllowed, commentAction, videoAction } from '../../local-actions';
import { glyph } from '../../icons';
import { toast } from '../../toast';
import { confirmModal } from '../../confirm';
import { refreshPanelIfOpen } from '../../hooks';
import { q, type PanelSection, type PanelCtx } from '../ctx';

function link(text: string, href: string) {
  if (!href) return document.createTextNode(text);
  const a = document.createElement('a');
  a.textContent = text;
  a.href = href;
  a.className = 'log-link';
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
}

function rowFor(b: BlockEvent, ctx: PanelCtx) {
  const row = document.createElement('article');
  row.className = 'log-row';
  const comment = b.source === 'CMT';
  const account = b.source === 'BL';
  const net = b.source === 'NET';
  const source = comment ? '评论' : account ? '账号' : net ? '加载前拦截' : '页面匹配';
  const title = b.title || b.link || b.bvid || b.up || (b.uid && 'UID ' + b.uid) || source;
  const url = b.bvid
    ? 'https://www.bilibili.com/video/' + encodeURIComponent(b.bvid)
    : /^https?:\/\//i.test(b.link)
      ? b.link
      : '';
  const author = b.uid ? 'https://space.bilibili.com/' + encodeURIComponent(b.uid) : '';
  const up = b.up || (b.uid && 'UID ' + b.uid);
  const icon = comment ? 'chat' : account ? 'user' : 'video';
  row.innerHTML = `<div class="log-main"><span class="log-kind">${glyph(icon)}</span>
    <div class="log-tx"><strong></strong><div class="log-meta"></div></div></div>
    <div class="log-reason"></div><div class="log-actions"></div>`;
  q(row, 'strong').append(link(title, url));
  q(row, 'strong').title = title;
  const meta = q(row, '.log-meta');
  if (up && up !== title) meta.append(link(up, author), ' · ');
  if (up === title && author) q(row, 'strong').replaceChildren(link(title, author));
  meta.append(source);
  meta.title = [b.up, b.uid, b.bvid].filter(Boolean).join(' · ');
  const allowedUp = comment ? M.cmtAllowUidSet.has(b.uid) || M.cmtAllowNameSet.has(lc(b.up)) : authorAllowed(b);
  const allowedVideo = !!b.bvid && M.allowBvidSet.has(b.bvid);
  const status = allowedUp ? (comment ? '已放行评论者' : '已放行此 UP 主') : allowedVideo ? '已放行此视频' : '';
  const reason = q(row, '.log-reason');
  reason.textContent = displayReason(b.reason);
  if (!account && status) {
    const mark = document.createElement('span');
    mark.className = 'log-current';
    mark.textContent = status + (net ? ' · 下次加载生效' : '');
    reason.prepend(mark);
  }
  const actions = q(row, '.log-actions');
  function button(parent: HTMLElement, label: string, cls: string, action: () => void) {
    const el = document.createElement('button');
    el.className = cls;
    el.textContent = label;
    el.onclick = action;
    parent.append(el);
    return el;
  }
  if (!account && !comment && b.bvid && !allowedVideo && !allowedUp) {
    button(actions, '只放行此视频', 'log-pass primary', () => videoAction(b, 'allowVideo', net)).title =
      '加入视频白名单，不影响同一 UP 主的其他视频';
  }
  if (!account && up && !allowedUp) {
    if (comment && /^评论(?:用户|UID|昵称词):/.test(b.reason)) {
      button(actions, '放行评论者', 'log-pass', () => commentAction(b.uid, b.up, true));
    } else if (!comment) {
      button(actions, '放行此 UP 主', 'log-pass', () => videoAction(b, 'allowUp', net)).title =
        '加入 UP 主白名单，放行这位作者的全部视频';
    }
  }
  if (!account && status)
    button(actions, '查看放行规则', 'log-pass', () => {
      const uid = (comment ? M.cmtAllowUidSet : M.allowUidSet).has(b.uid);
      const key = comment ? (uid ? 'allowUids' : 'allowNames') : !allowedUp ? 'bvids' : uid ? 'uids' : 'upNames';
      ctx.go(
        comment ? 'comment' : 'allow',
        '[data-field="' + key + '"]',
        !allowedUp ? b.bvid : uid ? b.uid : b.up
      );
    });
  if (account && b.accountResult === 'added' && canUndo(b.uid, b.operation)) {
    button(
      actions,
      '撤销账号拉黑',
      'log-undo',
      () => void confirmUnblock(b.uid, b.operation!, b.up, refreshPanelIfOpen)
    );
  }
  const extra = document.createElement('div');
  extra.className = 'log-extra';
  extra.hidden = true;
  const loc = account ? null : comment ? locateCommentRule(b.reason) : locateRule(b.reason);
  if (loc) {
    const arr = (comment ? CONFIG.comment : CONFIG.block) as unknown as Record<string, string[]>;
    const list = arr[loc.field];
    button(extra, '删除这条规则', 'log-delete', async () => {
      const version = ruleVersion;
      const current = watchConfig();
      const ok = await confirmModal(`删除「${loc.line}」后，该规则将不再过滤任何${comment ? '评论' : '视频'}。`, {
        title: '删除规则',
        okText: '删除',
        danger: true,
      });
      if (!ok) return;
      const at = list.indexOf(loc.line);
      if (at < 0 || !current() || ruleVersion !== version) return toast('规则已变化，请重新核对');
      removeFromList(list, loc.line);
      const stillRemoved = watchConfig();
      toast('已删除规则 · ' + loc.line, 'info', {
        label: '撤销',
        onClick: () => {
          if (!stillRemoved()) return toast('规则已变化，请重新核对');
          restoreToList(list, loc.line, at);
          refreshPanelIfOpen();
        },
      });
      refreshPanelIfOpen();
    });
  } else if (!account && !comment && REASON_RULE_FIELD[b.reason.split(':')[0]]) {
    if (b.reason.startsWith('关键词:')) {
      button(extra, '核对本地关键词', 'log-source', () =>
        ctx.go('black', '[data-field="keywords"]', b.reason.slice('关键词:'.length))
      );
    }
    button(extra, '检查订阅规则', 'log-source', () => ctx.go('tools', '#bfb-sub-url'));
  }
  if (!account && (comment ? b.uid : up || b.bvid)) {
    button(
      extra,
      '拉黑到 B 站账号…',
      'log-blk',
      () => void blacklistUp(b, refreshPanelIfOpen, comment, '屏蔽记录')
    );
  }
  if (extra.childElementCount) {
    const more = button(actions, '更多', 'log-more', () => {
      extra.hidden = !extra.hidden;
      more.setAttribute('aria-expanded', String(!extra.hidden));
    });
    more.setAttribute('aria-expanded', 'false');
    row.append(extra);
  }
  if (!actions.childElementCount) actions.remove();
  return row;
}

export const logSection: PanelSection = {
  tab: 'tools',
  render(host, ctx) {
    const sec = document.createElement('div');
    sec.className = 'sec';
    sec.innerHTML = `<label>屏蔽记录 <span id="bfb-log-count"></span><button class="act ghost" id="bfb-log-toggle">展开记录</button></label>
      <div class="stat" id="bfb-log-tally"></div><div id="bfb-log-list" style="display:none"></div>
      <div class="stat">本次加载命中 <span id="bfb-foot-session"></span> 次 · 累计 <span id="bfb-foot-total"></span> 次</div>
      <div class="stat">本页保留最近 ${BLOCKED_LOG_MAX} 条记录，刷新后清空。加载前移除的视频可点标题查看，放行后下次加载生效。</div>
      <a class="manage" href="${BLACKLIST_MANAGE_URL}" target="_blank" rel="noopener noreferrer">管理 B 站账号黑名单 ${glyph('external')}</a>`;
    host.appendChild(sec);
    const list = q(sec, '#bfb-log-list');
    const toggle = q(sec, '#bfb-log-toggle');
    const recent = q(ctx.groups.base, '#bfb-recent-list');
    const full = new Map<BlockEvent, HTMLElement>();
    const latest = new Map<BlockEvent, HTMLElement>();
    let limit = 20;
    let version = ruleVersion;
    // 增量插入，保留用户已展开的更多操作以及键盘焦点。
    function display(target: HTMLElement, rows: Map<BlockEvent, HTMLElement>, n: number) {
      const entries = blockedLog.slice(0, n);
      const keep = new Set(entries);
      for (const [entry, row] of rows) {
        if (!keep.has(entry)) {
          row.remove();
          rows.delete(entry);
        }
      }
      if (!entries.length) return;
      target.querySelector('.empty')?.remove();
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const row = rows.get(entry) || rowFor(entry, ctx);
        rows.set(entry, row);
        if (target.children[i] !== row) target.insertBefore(row, target.children[i] || null);
      }
    }
    const refresh = () => {
      if (ruleVersion !== version) {
        version = ruleVersion;
        full.clear();
        latest.clear();
        recent.replaceChildren();
        list.replaceChildren();
      }
      q(sec, '#bfb-log-count').textContent = String(blockedLog.length);
      q(sec, '#bfb-log-tally').textContent = Object.entries(tallyLog())
        .map(([k, v]) => displayReason(k) + ' × ' + v)
        .join(' · ');
      q(sec, '#bfb-foot-total').textContent = String(CONFIG.blockedCount);
      q(sec, '#bfb-foot-session').textContent = String(sessionBlocked);
      display(recent, latest, 3);
      if (!blockedLog.length) {
        recent.innerHTML =
          Object.values(CONFIG.block).some(v => Array.isArray(v) && v.length) || CONFIG.subscriptions.length || CONFIG.comment.enabled || CONFIG.searchStrict ||
          Object.entries(CONFIG).some(([k,v])=>k.startsWith('hide') && (Array.isArray(v) ? v.length : v)) ||
          Object.entries(CONFIG.block).some(([k,v])=>typeof v === 'number' && v && k !== 'spamMinViews')
            ? '<div class="empty">暂无拦截记录</div>'
            : `<div class="empty">${glyph('star')}<strong>暂无屏蔽规则</strong>添加规则后，将自动过滤匹配的视频。</div>`;
      }
      const expanded = list.style.display === 'block';
      toggle.textContent = expanded ? '收起记录' : '展开记录';
      toggle.setAttribute('aria-expanded', String(expanded));
      if (!expanded) return;
      list.querySelector('.log-next')?.remove();
      display(list, full, limit);
      if (!blockedLog.length) list.innerHTML = '<div class="empty">暂无拦截记录</div>';
      if (blockedLog.length > limit) buttonMore();
    };
    function buttonMore() {
      const next = document.createElement('button');
      next.className = 'log-next act ghost';
      next.textContent = '再显示 20 条';
      next.onclick = () => {
        limit += 20;
        refresh();
      };
      list.append(next);
    }
    toggle.onclick = () => {
      list.style.display = list.style.display === 'block' ? 'none' : 'block';
      refresh();
    };
    ctx.setStatsRefresh(refresh);
    refresh();
  },
};
