import { REL_ERR, type BlockResult } from '../blacklist';

export function formatBlockResult(r: BlockResult): string {
  const parts = [r.cancelled ? '已停止' : '已完成', '新增拉黑 ' + r.added, '已在黑名单 ' + r.already];
  let unknown = 0;
  const reasons = new Map<string, number>();
  for (const { code } of r.failed) {
    if (code == null) {
      unknown++;
      continue;
    }
    const reason = REL_ERR[code] || '账号请求失败（' + code + '）';
    reasons.set(reason, (reasons.get(reason) || 0) + 1);
  }
  if (reasons.size) {
    parts.push(
      '失败 ' +
        (r.failed.length - unknown) +
        '（' +
        [...reasons].map(([reason, n]) => reason + ' × ' + n).join('、') +
        '）'
    );
  }
  if (unknown) parts.push('结果未知 ' + unknown + '，请核对账号黑名单');
  if (r.total > r.done) parts.push('未处理 ' + (r.total - r.done));
  if (r.failed.length) parts.push('已为处理过的用户添加本地屏蔽规则');
  return parts.join(' · ');
}
