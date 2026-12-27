// 仅在用户确认后复制到本地。已添加的旧预置与个人名单不随目录更新。
export interface Preset {
  cat: string;
  name: string;
  desc: string;
  rules: Record<string, string[]>;
}

export const PRESET_LIBRARY: Preset[] = [
  {
    cat: '标题夸张与诱导',
    name: '夸张标题',
    desc: '仅匹配标题。引用这些话的视频也可能匹配。',
    rules: { keywords: ['title:震惊全网', 'title:看完惊呆了', 'title:不看后悔一辈子'] },
  },
  {
    cat: '广告与推广',
    name: '优惠推广',
    desc: '仅匹配标题中的推广用语，也可能屏蔽优惠信息汇总。',
    rules: { keywords: ['title:点击链接领券', 'title:专属优惠码', 'title:下单立减'] },
  },
  {
    cat: '广告与推广',
    name: '推广标签',
    desc: '匹配含以下文字的视频标签。讨论商业推广的视频也可能匹配。',
    rules: { tags: ['商业推广', '品牌推广'] },
  },
  {
    cat: '营销话术',
    name: '收益承诺',
    desc: '仅匹配标题中的收益承诺，也可能屏蔽反诈提醒。',
    rules: { keywords: ['title:零成本月入过万', 'title:保底日赚', 'title:躺赚过万'] },
  },
];
