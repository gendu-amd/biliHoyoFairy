// 所有写账号的入口共用：解析作者 → 去重 → 确认最终集合 → 仅执行勾选项。
import { getCookie } from '../../util';
import { CONFIG, watchConfig, watchConfigSync } from '../../config';
import { resolveAccounts, type Candidate } from '../../targets';
import { accountBusy, doBlacklist, doBlacklistMany } from '../../blacklist';
import type { CardInfo } from '../../cardinfo';
import { ruleVersion } from '../../match/engine';
import { addToList } from '../../rules';
import { chooseAccounts, accountProgress } from '../confirm';
import { formatBlockResult } from '../account-result';
import { toast } from '../toast';

let preparing = false;
export async function prepareAccounts(items: Candidate[], note = '', signal?: AbortSignal) {
  if (preparing || accountBusy()) {
    toast('已有名单正在处理，请完成或停止后再试', 'warn');
    return null;
  }
  const synced = watchConfigSync();
  if (!synced()) {
    toast('正在同步其他标签页的设置，请稍后重新核对名单', 'warn');
    return null;
  }
  const current = watchConfig();
  const version = ruleVersion;
  const url = location.href;
  const account = getCookie('DedeUserID');
  const collab = CONFIG.blacklistCollab;
  const valid = () =>
    !signal?.aborted &&
    synced() &&
    version === ruleVersion &&
    url === location.href &&
    account === getCookie('DedeUserID') &&
    collab === CONFIG.blacklistCollab;
  preparing = true;
  try {
    const { targets, skipped } = await resolveAccounts(items, valid, signal);
    if (!valid()) return null;
    if (!targets.length) {
      toast('没有可拉黑的目标，已跳过放行、失效或信息不足的记录');
      return null;
    }
    const selected = await chooseAccounts(
      targets,
      '确认后将所选用户加入 B 站账号黑名单。未登录、拉黑失败或结果未知时，仍会在本地屏蔽已处理用户的视频。取消不会更改名单。' +
        (skipped ? ' 已跳过 ' + skipped + ' 项。' : '') +
        note
    );
    if (!selected?.length) return null;
    if (!current() || !valid() || items.some((i) => i.current && !i.current())) {
      toast('页面、账号或规则已变化，请重新核对名单', 'warn');
      return null;
    }
    return { selected, valid };
  } finally {
    preparing = false;
  }
}

export async function blacklistUp(info: Partial<CardInfo>, refresh: () => void, comment = false, source: '手动选择' | '屏蔽记录' = '手动选择') {
  const plan = await prepareAccounts(
    [{ ...info, source: comment ? '评论' : source }],
    comment ? ' 同时屏蔽该用户的评论。撤销拉黑会保留评论屏蔽。' : ''
  );
  if (!plan || !plan.valid()) return;
  const { selected, valid } = plan;
  if (comment) addToList(CONFIG.comment.uids, selected[0].uid);
  if (selected.length === 1) {
    doBlacklist(selected[0].uid, selected[0].name || '', refresh);
  } else {
    const progress = accountProgress(selected.length, () => controller.cancel());
    const controller = doBlacklistMany(
      selected,
      (r) => {
        progress.close();
        toast(formatBlockResult(r), r.failed.length ? 'warn' : 'success');
        refresh();
      },
      (p) => progress.update(p.done, p.paused),
      valid
    );
  }
}
