// 所有本地快捷操作共享同一套范围、优先级与撤销语义。账号操作另走确认流程。
import { CONFIG, isRuleDisabled, watchConfig } from '../config';
import { M, isWhitelisted, ruleVersion } from '../match/engine';
import { lc } from '../match/normalize';
import { addEntries, removeEntries } from '../rules';
import { refreshPanelIfOpen, openPanel } from './hooks';
import { toast } from './toast';
import type { CardInfo } from '../cardinfo';

type Entry = { arr: string[]; value: string };

export function applyLocal(entries: Entry[], message: string, network = false) {
  const added = entries.filter(({ arr, value }) => value && !arr.includes(value));
  if (!added.length || !addEntries(added)) {
    toast('名单中已有该规则，请检查是否已停用');
    return;
  }
  const version = ruleVersion;
  const current = watchConfig();
  const url = location.href;
  const note = !CONFIG.enabled ? '，恢复过滤后生效' : network ? '，下次加载生效' : '';
  toast(message + note, 'success', {
    label: '撤销',
    onClick: () => {
      // 不凭旧数组引用删除另一标签页重新添加的同名规则。
      if (
        !current() ||
        ruleVersion !== version ||
        location.href !== url ||
        added.some(({ arr, value }) => !arr.includes(value))
      ) {
        toast('页面或规则已变化，请在名单中核对', 'warn');
        return;
      }
      removeEntries(added, true);
      refreshPanelIfOpen();
      toast('已撤销本次操作');
    },
  });
  refreshPanelIfOpen();
}

export function authorAllowed(info: Partial<CardInfo>) {
  return !!((info.uid && M.allowUidSet.has(info.uid)) || (info.up && M.allowUpNameSet.has(lc(info.up))));
}

export function videoAction(
  info: Partial<CardInfo>,
  action: 'video' | 'up' | 'allowVideo' | 'allowUp',
  network = false
) {
  const video = action === 'video' || action === 'allowVideo';
  const allow = action === 'allowVideo' || action === 'allowUp';
  const field = video ? 'bvids' : info.uid ? 'uids' : 'upNames';
  const value = (video ? info.bvid : info.uid || info.up)?.trim();
  if (!value) return toast('信息不足，未更改名单', 'warn');
  const scope = allow ? 'allow' : 'block';
  if (!allow && (video ? isWhitelisted(info) : authorAllowed(info))) {
    return toast('放行规则优先，未添加屏蔽。可先取消放行。', 'warn', {
      label: '查看白名单',
      onClick: () => openPanel('allow'),
    });
  }
  if (isRuleDisabled(scope + '.' + field, value)) {
    return toast('这条规则已停用，请在名单中重新启用', 'warn');
  }
  const who = info.up || 'UID ' + value;
  const message = allow
    ? video
      ? '已加入视频白名单'
      : '已放行此 UP 主的视频 · ' + who
    : video
      ? '已在本地屏蔽此视频'
      : '已在本地屏蔽 UP 主 · ' + who + (isWhitelisted(info) ? '，本条仍受白名单保护' : '');
  applyLocal([{ arr: CONFIG[scope][field], value }], message, network);
}

export function commentAction(uid: string, name: string, allow: boolean) {
  const field = allow ? (uid ? 'allowUids' : 'allowNames') : uid ? 'uids' : 'userNames';
  if (!allow && (M.cmtAllowUidSet.has(uid) || M.cmtAllowNameSet.has(lc(name)))) {
    return toast('评论白名单优先，未添加屏蔽', 'warn', {
      label: '查看评论规则',
      onClick: () => openPanel('comment'),
    });
  }
  const value = (uid || name).trim();
  if (!value || isRuleDisabled('comment.' + field, value)) return toast('请检查评论名单中的停用规则', 'warn');
  applyLocal(
    [{ arr: CONFIG.comment[field], value }],
    (allow ? '已放行评论者 · ' : '已屏蔽评论者 · ') + (name || uid)
  );
}
