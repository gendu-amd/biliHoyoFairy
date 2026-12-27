// 规则维度元数据（单一来源）：视频/评论的“可定位规则”各自住在哪个 CONFIG 字段、
// 命中原因串用什么维度名、是否允许订阅、需要哪个联网接口。
//
// 这里只放元数据，不放匹配逻辑；engine 由它派生 REASON_RULE_FIELD / FIELD_REASON_DIM / API_FIELDS，
// subscriptions/parse 的 SUB_DIMS 仍单独维护（它是“允许订阅”的封闭白名单），测试会核对两边不漂移。
export type RuleDimScope = 'video' | 'comment';
export type RuleDimApiNeed = 'tag' | 'view' | 'card';

export interface RuleDimSpec {
  key: string; // 存档路径：block.keywords / comment.uids
  scope: RuleDimScope;
  field: string; // CONFIG.block[field] / CONFIG.comment[field]
  label: string; // 用户可读名称（面板/文档用）
  reasonDim: string; // 命中原因串前缀
  subscribable: boolean;
  apiNeeds?: RuleDimApiNeed;
}

export const RULE_DIMS: RuleDimSpec[] = [
  // —— 视频黑名单（顺序即规则体检/枚举顺序）——
  { key: 'block.keywords', scope: 'video', field: 'keywords', label: '关键词', reasonDim: '关键词', subscribable: true },
  { key: 'block.partitions', scope: 'video', field: 'partitions', label: '视频分区', reasonDim: '分区', subscribable: true },
  { key: 'block.upNames', scope: 'video', field: 'upNames', label: 'UP 主名', reasonDim: 'UP主', subscribable: true },
  { key: 'block.uids', scope: 'video', field: 'uids', label: 'UID', reasonDim: 'UID', subscribable: true },
  { key: 'block.bvids', scope: 'video', field: 'bvids', label: 'BV 号', reasonDim: 'BV', subscribable: true },
  { key: 'block.tags', scope: 'video', field: 'tags', label: '视频标签', reasonDim: '标签', subscribable: true, apiNeeds: 'tag' },
  // 组合标签语义太重，不接受订阅下发（与 subscriptions/parse 的 SUB_DIMS 保持一致）
  { key: 'block.dualTags', scope: 'video', field: 'dualTags', label: '组合标签', reasonDim: '双标签', subscribable: false, apiNeeds: 'tag' },
  { key: 'block.upBio', scope: 'video', field: 'upBio', label: 'UP 主简介关键词', reasonDim: 'UP简介', subscribable: true, apiNeeds: 'card' },
  // —— 评论黑名单（评论规则不参与订阅）——
  { key: 'comment.keywords', scope: 'comment', field: 'keywords', label: '评论关键词', reasonDim: '评论关键词', subscribable: false },
  { key: 'comment.userNames', scope: 'comment', field: 'userNames', label: '评论者用户名', reasonDim: '评论用户', subscribable: false },
  { key: 'comment.uids', scope: 'comment', field: 'uids', label: '评论者 UID', reasonDim: '评论UID', subscribable: false },
  { key: 'comment.userNameKeywords', scope: 'comment', field: 'userNameKeywords', label: '用户名关键词', reasonDim: '评论昵称词', subscribable: false },
];

export const VIDEO_RULE_DIMS = RULE_DIMS.filter((d) => d.scope === 'video');
export const COMMENT_RULE_DIMS = RULE_DIMS.filter((d) => d.scope === 'comment');
