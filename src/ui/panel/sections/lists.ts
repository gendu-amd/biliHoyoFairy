// 纯「列表型字段」分区：黑名单、进阶标签、白名单。
// 字段描述表即扩展点——新增一类列表过滤只要往对应数组加一行。
import { renderFields } from '../../field';
import type { FieldDef } from '../../field';
import type { PanelSection } from '../ctx';

const BLACK_FIELDS: FieldDef[] = [
  { key: 'keywords', label: '关键词', placeholder: '例如 旅行攻略', hint: '匹配标题、UP 主名或分区。仅匹配标题可用 title:旅行攻略。' },
  { kind: 'up', label: 'UP 主', hint: '名称需完整。多位 UP 主可用逗号或换行分隔。' },
  { key: 'bvids', label: 'BV 号', placeholder: '例如 BV1xx411c7XX', hint: '只屏蔽对应视频。' },
  { key: 'partitions', label: '视频分区', placeholder: '例如 数码', hint: '匹配分区名称，支持正则表达式。' },
];

const API_CHIP_FIELDS: FieldDef[] = [
  { key: 'tags', label: '视频标签', placeholder: '例如 摄影', hint: '标签包含指定内容时屏蔽。需开启联网过滤。' },
  { key: 'dualTags', label: '组合标签', placeholder: '例如 旅行 摄影', groupMode: true, hint: '同时匹配组内所有标签才会屏蔽。需开启联网过滤。' },
  { key: 'upBio', label: 'UP 主简介关键词', placeholder: '例如 商务合作', hint: '匹配作者简介。需开启联网过滤。' },
];

const ALLOW_FIELDS: FieldDef[] = [
  { scope: 'allow', key: 'keywords', label: '关键词', placeholder: '例如 旅行攻略', hint: '匹配视频标题或 UP 主名，支持正则表达式。' },
  { scope: 'allow', key: 'upNames', label: 'UP 主名', placeholder: '例如 示例作者', hint: '按完整名称放行该作者的视频。' },
  { scope: 'allow', key: 'uids', label: 'UID', placeholder: '输入 UID', hint: '按 UID 放行该作者的视频，不受改名影响。' },
  { scope: 'allow', key: 'bvids', label: 'BV 号', placeholder: '例如 BV1xx411c7XX', hint: '只放行对应视频。' },
  { scope: 'allow', key: 'tags', label: '视频标签', placeholder: '例如 摄影', hint: '需开启联网过滤。加载前已移除的视频无法按标签放行，请使用 BV 号。' },
  { scope: 'allow', key: 'partitions', label: '视频分区', placeholder: '例如 数码', hint: '按分区名称放行，支持正则表达式。' },
];

export const blackListsSection: PanelSection = {
  tab: 'black',
  render: (host) => renderFields(host, BLACK_FIELDS),
};

// 进阶页的标签类字段：排在数值/开关分区之后（注册顺序即渲染顺序）。
export const apiListsSection: PanelSection = {
  tab: 'api',
  render: (host) => renderFields(host, API_CHIP_FIELDS),
};

export const allowListsSection: PanelSection = {
  tab: 'allow',
  render: (host) => renderFields(host, ALLOW_FIELDS),
};
