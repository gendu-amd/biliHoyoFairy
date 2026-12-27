// 存档、统计和撤销定位沿用旧键。显示时只转换原因前缀，原样保留用户规则。
const labels = new Map(
  Object.entries({
    UP主: 'UP 主',
    BV: 'BV 号',
    UP简介: 'UP 主简介',
    双标签: '组合标签',
    评论用户: '评论者用户名',
    评论UID: '评论者 UID',
    评论昵称词: '用户名关键词',
    AI机器人: 'AI 机器人',
    召唤AI: '提及 AI 机器人',
    '纯@评论': '仅含 @ 提及',
    新拉黑: '已拉黑',
    原已拉黑: '已在账号黑名单',
    账号结果未知: '拉黑结果未知',
  })
);

export function displayReason(reason: string): string {
  const i = reason.indexOf(':');
  if (i >= 0) {
    const key = reason.slice(0, i);
    return (labels.get(key) || key) + ' · ' + reason.slice(i + 1);
  }
  return (
    labels.get(reason) ||
    reason
      .replace(/^营销号\(赞率<([\d.]+%)\)$/, '点赞率低于 $1')
      .replace(/^UP画像\((.*)\)$/, '作者条件 · $1')
      .replace(/^评论赞</, '评论点赞数低于 ')
      .replace(/^评论回复>/, '回复数超过 ')
  );
}
