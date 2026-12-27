// 批量与单条共用目标解析。自动候选依据完整卡片重判，手动名单按明确选择处理。
import { CONFIG } from './config';
import { fetchView } from './api';
import { M, isWhitelisted, matchRule } from './match/engine';
import type { CardInfo } from './cardinfo';
import type { BlockTarget } from './blacklist';

export type Candidate = (
  | (CardInfo & { source: '已拦截' | '页面卡片' })
  | (Partial<CardInfo> & { source: '手动选择' | '屏蔽记录' | '评论' | '导入名单' })
) & { current?: () => boolean };
type Account = BlockTarget & { uid: string; source: string };
type Owner = { mid?: string | number; name?: string };
type View = { owner?: Owner; staff?: Owner[] };
// 只取消本次预览的等待，保留对同一 BV 共享查询的其他调用者。
function view(bv: string, signal?: AbortSignal) {
  return new Promise<View | null>((resolve) => {
    const cancel = () => resolve(null);
    signal?.addEventListener('abort', cancel, { once: true });
    fetchView(bv, (data) => {
      signal?.removeEventListener('abort', cancel);
      resolve(data);
    });
  });
}

export async function resolveAccounts(
  items: Candidate[],
  current: () => boolean,
  signal?: AbortSignal
): Promise<{ targets: Account[]; skipped: number }> {
  const accounts = new Map<string, Account>();
  let skipped = 0;
  const checkName = M.allowUpNameSet.size > 0 || !M.allowKw.all.empty || !M.allowKw.up.empty;
  const add = (uid: string, name: string, source: string, automated: boolean) => {
    if (!/^[1-9]\d*$/.test(uid) || (automated && ((checkName && !name) || isWhitelisted({ uid, up: name })))) {
      skipped++;
      return;
    }
    if (!accounts.has(uid)) accounts.set(uid, { uid, name, source });
  };
  for (const item of items) {
    if (!current()) break;
    const automatic = item.source === '已拦截' || item.source === '页面卡片';
    if (
      automatic &&
      (isWhitelisted(item) || item.current?.() === false || (item.source === '已拦截' && !matchRule(item)))
    ) {
      skipped++;
      continue;
    }
    const collab = CONFIG.blacklistCollab && !!item.bvid && !item.dynamicType;
    const needName = automatic && checkName && !item.up;
    const data = item.bvid && (!item.uid || collab || needName) ? await view(item.bvid, signal) : null;
    if (!current()) break;
    const uid = String(item.uid || data?.owner?.mid || '');
    const name = data?.owner?.name || item.up || '';
    // 播放卡和接口给出的作者不一致时，不猜测账号归属。
    if (
      !uid ||
      (needName && !name) ||
      (data?.owner?.mid && uid !== String(data.owner.mid)) ||
      (automatic && isWhitelisted({ ...item, uid, up: name }))
    ) {
      skipped++;
      continue;
    }
    add(uid, name, item.source, automatic);
    if (collab && Array.isArray(data?.staff)) {
      for (const member of data.staff) add(String(member?.mid || ''), member?.name || '', '合作者', true);
    }
  }
  return { targets: Array.from(accounts.values()), skipped };
}
