import { CONFIG } from '../../config';
import { q, type PanelCtx } from './ctx';

// 使用现有控件作为跳转目标，避免两套高级设置相互覆盖。
export function wireGuides(ctx: PanelCtx) {
  const { groups, go } = ctx;
  function guide(tab: string, links: [string, string][]) {
    const host = groups[tab];
    const nav = document.createElement('nav');
    nav.className = 'bfb-guide';
    const status = document.createElement('div');
    status.setAttribute('aria-live', 'polite');
    nav.append(status);
    for (const [title, selector] of links) {
      const jump = document.createElement('button');
      jump.textContent = title;
      jump.onclick = () => go(tab, selector);
      nav.append(jump);
    }
    host.prepend(nav);
    return status;
  }
  const api = guide('api', [
    ['数值范围', '.numgrid'],
    ['发布时间', '#bfb-maxage'],
    ['低点赞率', '#bfb-spamratio'],
    ['加载', '#bfb-boost'],
    ['搜索', '#bfb-search-mode'],
    ['联网条件', '#bfb-api'],
    ['标签与简介', '.field'],
  ]);
  const comment = guide('comment', [
    ['过滤条件', '#bfb-cmt'],
    ['屏蔽名单', '.field'],
    ['放行名单', '.allow'],
  ]);
  const switchList = (tab: string, other: string, text: string) => {
    const b = document.createElement('button');
    b.className = 'bfb-context';
    b.textContent = text;
    b.onclick = () => go(other);
    groups[tab].prepend(b);
  };
  switchList('black', 'allow', '屏蔽未生效？检查白名单 ›');
  switchList('allow', 'black', '放行优先于屏蔽 · 返回黑名单 ›');
  const table = q(groups.api, '.numgrid');
  table.querySelectorAll('tr').forEach((row) => {
    row
      .querySelectorAll('input')
      .forEach((el, i) => el.setAttribute('aria-label', row.cells[0].textContent + (i === 0 ? '下限' : '上限')));
  });
  const rangeNote = document.createElement('div');
  rangeNote.className = 'stat';
  rangeNote.setAttribute('role', 'status');
  table.after(rangeNote);
  const apiNote = document.createElement('div');
  apiNote.className = 'stat';
  q(groups.api, '#bfb-api-body').before(apiNote);
  const summary = () => {
    const b = CONFIG.block;
    const search = q<HTMLSelectElement>(groups.api, '#bfb-search-mode').selectedOptions[0]?.textContent || '';
    const context = groups.base.querySelector('#bfb-search-context');
    if (context) context.textContent = '搜索页 · ' + search + ' ›';
    const invalid = [
      ['播放量', b.minViews, b.maxViews],
      ['点赞数', b.minLikes, b.maxLikes],
      ['时长', b.minDuration, b.maxDuration],
      ['发布日期', b.minAgeDays, b.maxAgeDays],
    ]
      .filter(([, min, max]) => Number(max) > 0 && Number(min) > Number(max))
      .map(([title]) => title);
    rangeNote.classList.toggle('danger', invalid.length > 0);
    rangeNote.textContent = invalid.length
      ? invalid.join('、') + '下限大于上限，可能过滤全部结果，请调整。'
      : '';
    const ranges = [
      [b.minViews, b.maxViews, '播放量', '万'],
      [b.minLikes, b.maxLikes, '点赞数', ''],
      [b.minDuration, b.maxDuration, '时长', '秒'],
      [b.minAgeDays, b.maxAgeDays, '发布', '天'],
    ].flatMap(([low, high, title, unit]) =>
      low || high
        ? [String(title) + (low && high ? low + '–' + high : low ? ' ≥ ' + low : ' ≤ ' + high) + unit]
        : []
    );
    if (b.spamLikeRatio) ranges.push('低点赞率过滤');
    api.textContent =
      (CONFIG.enabled ? '' : '已暂停 · ') +
      '搜索 · ' +
      search +
      (CONFIG.searchMode !== 'off' && CONFIG.searchStrict ? '（严格）' : '') +
      (CONFIG.apiFilters ? '　联网过滤已开启' : '　联网过滤已关闭') +
      (ranges.length ? '\n' + ranges.join(' · ') : '');
    q(groups.api, '.bfb-guide').classList.toggle('invalid', invalid.length > 0);
    if (invalid.length) api.textContent += '\n请修正范围 · ' + invalid.join('、');
    apiNote.textContent = CONFIG.apiFilters
      ? ''
      : '作者条件、充电专属、标签和简介规则暂不生效。';
    comment.textContent = !CONFIG.comment.enabled
      ? '评论过滤已关闭 · 已保留名单和条件'
      : (!CONFIG.enabled ? '全局过滤已暂停' : '评论过滤中') +
        ' · 命中后' +
        (CONFIG.comment.collapse ? '折叠' : '隐藏');
  };
  groups.api.addEventListener('change', summary);
  groups.comment.addEventListener('change', summary);
  groups.base.addEventListener('change', summary);
  summary();
}
