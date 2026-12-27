// 进阶分组：数值阈值（播放量/时长/营销号）、信息流加载、精确过滤总开关。
import { CONFIG } from '../../../config';
import { rescanAfterRuleChange } from '../../../dom';
import { bindControl } from '../../field';
import { q } from '../ctx';
import type { PanelSection } from '../ctx';

export const advancedSection: PanelSection = {
  tab: 'api',
  render(host) {
    const num = document.createElement('div');
    num.className = 'sec';
    // 三项各自独立、互不依赖：任一命中即屏蔽，不是「同时满足」。
    // 每行两端都可以只填一边（单向阈值），也可以两边都填（区间外屏蔽）。
    num.innerHTML = `<label>数值范围</label><div class="stat">0 表示不限。任一项超出范围就会屏蔽。</div>
      <table class="numgrid">
        <tr><th></th><th>低于则屏蔽</th><th>高于则屏蔽</th></tr>
        <tr>
          <td>播放量</td>
          <td><input type="number" id="bfb-minviews" min="0" step="0.1"><span class="u">万</span></td>
          <td><input type="number" id="bfb-maxviews" min="0" step="0.1"><span class="u">万</span></td>
        </tr>
        <tr>
          <td>点赞数</td>
          <td><input type="number" id="bfb-minlikes" min="0" step="1"><span class="u"></span></td>
          <td><input type="number" id="bfb-maxlikes" min="0" step="1"><span class="u"></span></td>
        </tr>
        <tr>
          <td>时长</td>
          <td><input type="number" id="bfb-dmin" min="0" step="1"><span class="u">秒</span></td>
          <td><input type="number" id="bfb-dmax" min="0" step="1"><span class="u">秒</span></td>
        </tr>
      </table>
      <div class="hint">缺少点赞数据时跳过点赞条件。可开启联网过滤补充数据。</div>`;
    host.appendChild(num);
    const numOpts = { number: true, after: rescanAfterRuleChange };
    bindControl(num, 'bfb-minviews', CONFIG.block, 'minViews', numOpts);
    bindControl(num, 'bfb-maxviews', CONFIG.block, 'maxViews', numOpts);
    bindControl(num, 'bfb-minlikes', CONFIG.block, 'minLikes', { ...numOpts, int: true });
    bindControl(num, 'bfb-maxlikes', CONFIG.block, 'maxLikes', { ...numOpts, int: true });
    bindControl(num, 'bfb-dmin', CONFIG.block, 'minDuration', { ...numOpts, int: true });
    bindControl(num, 'bfb-dmax', CONFIG.block, 'maxDuration', { ...numOpts, int: true });

    const age = document.createElement('div');
    age.className = 'sec';
    age.innerHTML = `<label>发布时间</label>
      <div class="switch" style="font-weight:400">发布超过 <input type="number" id="bfb-maxage" min="0" step="1" style="width:64px"> 天则屏蔽</div>
      <div class="switch" style="font-weight:400">发布不足 <input type="number" id="bfb-minage" min="0" step="1" style="width:64px"> 天则屏蔽</div>
      <div class="hint">填 0 表示不限。没有发布时间的视频会跳过此条件。</div>`;
    host.appendChild(age);
    bindControl(age, 'bfb-maxage', CONFIG.block, 'maxAgeDays', { ...numOpts, int: true });
    bindControl(age, 'bfb-minage', CONFIG.block, 'minAgeDays', { ...numOpts, int: true });

    const spam = document.createElement('div');
    spam.className = 'sec';
    // 营销号是**复合**条件（低赞率 + 高播放同时成立），跟上面那张表的「各自独立」语义不同，
    // 混在一起会让人以为那些行之间也是「且」。单独一块，语义自明。
    spam.innerHTML = `<label>低点赞率过滤</label>
      <div class="switch" style="font-weight:400">点赞率低于 <input type="number" id="bfb-spamratio" min="0" max="100" step="0.1" style="width:56px"> %
        <b>且</b> 播放量 ≥ <input type="number" id="bfb-spamviews" min="0" step="1" style="width:56px"> 万</div>
      <div class="hint">同时满足两个条件才会屏蔽。点赞率填 0 表示关闭。</div>`;
    host.appendChild(spam);
    bindControl(spam, 'bfb-spamratio', CONFIG.block, 'spamLikeRatio', numOpts);
    bindControl(spam, 'bfb-spamviews', CONFIG.block, 'spamMinViews', { ...numOpts, int: true });

    const feed = document.createElement('div');
    feed.className = 'sec';
    feed.innerHTML = `<label>信息流加载</label>
      <label class="switch"><input type="checkbox" id="bfb-boost"> 增加首页每次加载的视频数量</label>
      <div class="hint">从下次加载开始生效。部分页面不支持调整加载数量。</div>`;
    host.appendChild(feed);
    bindControl(feed, 'bfb-boost', CONFIG, 'boostFeedLoad');

    const search = document.createElement('div');
    search.className = 'sec';
    search.innerHTML = `<label>搜索页</label>
      <div class="switch">结果过滤 <select id="bfb-search-mode" aria-label="搜索结果过滤">
        <option value="global">沿用全局规则</option>
        <option value="exempt">跳过与搜索词相同的标题关键词</option>
        <option value="off">关闭搜索结果过滤</option>
      </select></div>
      <div class="hint">同词豁免仅适用于普通标题关键词。其他规则仍生效。</div>
      <label class="switch"><input type="checkbox" id="bfb-search-strict"> 严格搜索 · 要求包含全部搜索词</label>
      <div class="hint">关闭搜索结果过滤时，严格搜索也会暂停。更改后请刷新搜索页。</div>`;
    host.appendChild(search);
    const syncSearch = () => { q<HTMLInputElement>(search, '#bfb-search-strict').disabled = CONFIG.searchMode === 'off'; };
    bindControl(search, 'bfb-search-mode', CONFIG, 'searchMode', {after: () => { syncSearch(); rescanAfterRuleChange(); }});
    syncSearch();
    bindControl(search, 'bfb-search-strict', CONFIG, 'searchStrict', { after: rescanAfterRuleChange });

    const api = document.createElement('div');
    api.className = 'sec api';
    api.innerHTML = `
      <label>联网过滤</label>
      <label class="switch"><input type="checkbox" id="bfb-api"> <b>启用联网过滤</b></label>
      <div class="hint">按需向 B 站查询视频和 UP 主资料。订阅、名单导入和账号操作可单独联网。</div>
      <div id="bfb-api-body" style="margin-top:6px">
        <label class="switch"><input type="checkbox" id="bfb-charging"> 屏蔽充电专属视频</label>
        <label style="margin-top:10px">作者条件</label>
        <div class="switch" style="font-weight:400">等级低于 <input type="number" id="bfb-up-level" min="0" max="6" style="width:48px"> 级</div>
        <div class="switch" style="font-weight:400">粉丝低于 <input type="number" id="bfb-up-fans" min="0" step="100" style="width:72px"> 人</div>
        <div class="switch" style="font-weight:400">注册不足 <input type="number" id="bfb-up-age" min="0" step="1" style="width:56px"> 天</div>
        <div class="switch" style="font-weight:400">屏蔽条件
          <select id="bfb-up-mode">
            <option value="all">满足所有已设置的条件</option>
            <option value="any">任一条件满足</option>
          </select>
        </div>
        <div class="hint">填 0 表示不限。要求满足所有条件时，资料不全的作者会跳过。</div>
      </div>`;
    host.appendChild(api);
    const apiBody = q(api, '#bfb-api-body');
    // 未启用精确过滤时收起子项：这些开关不联网就不会生效，直接可点会造成「设了没用」的误解
    const syncApiBody = () => {
      apiBody.hidden = !CONFIG.apiFilters;
    };
    bindControl(api, 'bfb-api', CONFIG, 'apiFilters', {
      after: () => {
        syncApiBody();
        rescanAfterRuleChange();
      },
    });
    bindControl(api, 'bfb-charging', CONFIG, 'hideCharging', { after: rescanAfterRuleChange });
    const upNum = { number: true, int: true, after: rescanAfterRuleChange };
    bindControl(apiBody, 'bfb-up-level', CONFIG.block, 'minUpLevel', upNum);
    bindControl(apiBody, 'bfb-up-fans', CONFIG.block, 'minUpFans', upNum);
    bindControl(apiBody, 'bfb-up-age', CONFIG.block, 'minUpAgeDays', upNum);
    bindControl(apiBody, 'bfb-up-mode', CONFIG.block, 'upProfileMode', { after: rescanAfterRuleChange });
    syncApiBody();
  },
};
