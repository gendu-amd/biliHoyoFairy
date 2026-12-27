import type { PanelSection } from '../ctx';

// 帮助随脚本分发，既可从设置项直达，也可用面板搜索定位。
const topics = [
  [
    'syntax',
    '规则语法',
    [
      '普通关键词匹配包含该词的内容。多条规则可用换行或逗号分隔。',
      '视频黑名单中的关键词默认匹配标题、UP 主名和分区。可用前缀限定范围，例如 title:旅行攻略、up:示例作者、part:数码。',
      '正则表达式用斜线包围，例如 /旅行|摄影/。可在「工具 → 正则测试器」试用。含逗号的正则请单独写一行。',
      '组合标签用空格分隔，例如「旅行 摄影」。同一视频需同时匹配组内全部标签。',
    ],
  ],
  [
    'priority',
    '匹配优先级',
    [
      '视频白名单优先于视频屏蔽规则。只想放行一条视频时，使用 BV 号。放行 UP 主会影响该作者的全部视频。',
      '评论有独立的名单和过滤条件。放行视频作者不会同时放行其评论。',
      '严格搜索要求包含所有搜索词。同词豁免只跳过与搜索词相同的普通标题关键词，其他条件仍生效。',
    ],
  ],
  [
    'network',
    '联网说明',
    [
      '联网过滤按需查询 B 站的视频标签、点赞数和作者资料，也可补全 UID 对应的名称。缺少数据时会跳过相关条件。',
      '视频标签需要加载后才能获取。若视频已在加载前被移除，标签白名单无法恢复该条结果，请使用 BV 号放行。',
      '订阅会定期访问已添加的地址。从网址载入名单、查询投稿人和账号操作也会联网，不受联网过滤开关控制。',
    ],
  ],
  [
    'account',
    '账号操作',
    [
      '本地屏蔽仅修改脚本名单。确认拉黑后会写入 B 站账号黑名单，并添加本地视频屏蔽。评论入口还会添加本地评论屏蔽。',
      '未登录、请求失败或结果未知时，仍会在本地屏蔽已处理用户的视频。无法确认结果时请先核对账号黑名单。停止只取消未开始的请求。',
      '本页仅可用同一账号逐人撤销近期新增的拉黑，刷新后请到 B 站管理。撤销会保留原有、删后重加的规则和评论屏蔽。',
      '从账号黑名单导入只追加本地 UID，不会删除本地规则或更改账号。',
    ],
  ],
  [
    'faq',
    '常见问题',
    [
      '视频为什么还在？请检查是否开启了审查模式、命中白名单，或在搜索页关闭了过滤。',
      '如何找回视频？在「最近拦截」点击标题，或选择放行。加载前移除的视频下次加载时才会重新判断，不保证再次推荐。',
      '如何临时隐藏？右键选择「仅隐藏这张」，不会添加规则。要持续屏蔽，请选择「屏蔽此视频」。',
      '如何排查问题？在「工具 → 运行状态」刷新检查。反馈时可附上脚本版本和复现步骤，请勿附带私人名单或账号信息。',
    ],
  ],
] as const;

export const helpSection: PanelSection = {
  tab: 'tools',
  render(host, ctx) {
    for (const [key, title, paragraphs] of topics) {
      const item = document.createElement('details');
      item.id = 'bfb-help-' + key;
      item.className = 'sec bfb-help';
      const heading = document.createElement('summary');
      heading.textContent = title;
      item.append(heading);
      for (const text of paragraphs) {
        const p = document.createElement('p');
        p.textContent = text;
        item.append(p);
      }
      host.append(item);
    }
    for (const [tab, key, title] of [
      ['black', 'syntax', '规则语法'],
      ['allow', 'priority', '匹配优先级'],
      ['api', 'network', '联网说明'],
      ['comment', 'priority', '匹配优先级'],
    ]) {
      const button = document.createElement('button');
      button.textContent = title;
      button.className = 'bfb-help-link';
      button.onclick = () => ctx.go('tools', '#bfb-help-' + key);
      const group = ctx.groups[tab];
      (group.querySelector('.grp-tip') || group).append(button);
    }
  },
};
