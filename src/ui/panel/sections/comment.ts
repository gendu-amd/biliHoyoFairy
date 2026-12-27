// 评论区分组：总开关 + 各项判定开关 + 三个关键词列表。与视频规则完全独立。
import { CONFIG } from '../../../config';
import { rescanAfterRuleChange } from '../../../dom';
import { bindControl, chipModel, personModel, renderListField } from '../../field';
import { q } from '../ctx';
import type { PanelSection } from '../ctx';

export const commentSection: PanelSection = {
  tab: 'comment',
  render(host) {
    const cmt = document.createElement('div');
    cmt.className = 'sec';
    cmt.innerHTML = `
      <label>评论区过滤</label>
      <label class="switch"><input type="checkbox" id="bfb-cmt"> <b>启用评论区过滤</b></label>
      <div class="hint">评论与视频使用独立的过滤规则。</div>
      <div class="switch" style="margin-top:6px;font-weight:400">右键菜单
        <select id="bfb-cmt-rclick">
          <option value="header">仅用户名、头像或时间</option>
          <option value="alt">按住 Alt + 右键</option>
          <option value="any">评论区任意位置</option>
        </select>
      </div>
      <div class="hint">按住 Alt 键点击右键可临时打开评论菜单。</div>
      <div id="bfb-cmt-body" style="margin-top:6px">
        <div class="stat">匹配任一条件即过滤。填 0 或缺少数据时跳过该条件。</div>
        <div class="switch" style="font-weight:400">评论者等级低于 <input type="number" id="bfb-cmt-level" min="0" max="6" style="width:56px"> 级</div>
        <div class="switch" style="font-weight:400">评论正文少于 <input type="number" id="bfb-cmt-minwords" min="0" style="width:56px"> 字</div>
        <div class="switch" style="font-weight:400">评论点赞低于 <input type="number" id="bfb-cmt-minlikes" min="0" style="width:56px"> 次</div>
        <div class="switch" style="font-weight:400">无标点且至少 <input type="number" id="bfb-cmt-nopunct" min="0" style="width:56px"> 字</div>
        <div class="switch" style="font-weight:400">评论回复数超过 <input type="number" id="bfb-cmt-replies" min="0" style="width:56px"> 条</div>
        <label class="switch"><input type="checkbox" id="bfb-cmt-senior"> 仅保留硬核会员评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-noface"> 过滤使用默认头像的非会员评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-bot"> 过滤 AI 机器人发布的评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-callbot"> 过滤召唤 AI 的评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-ad"> 过滤带货和导流广告</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-callonly"> 过滤仅含 @ 提及的评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-emoji"> 过滤纯表情评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-collapse"> 折叠匹配的评论，点击可展开</label>
        <label style="margin-top:10px">优先放行</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-up"> UP 主的评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-pin"> 置顶评论</label>
        <label class="switch"><input type="checkbox" id="bfb-cmt-me"> 我发布的或提到我的评论</label>
      </div>`;
    host.appendChild(cmt);
    const cmtBody = q(cmt, '#bfb-cmt-body');
    const syncCmtBody = () => {
      cmtBody.hidden = !CONFIG.comment.enabled;
    };
    bindControl(cmt, 'bfb-cmt', CONFIG.comment, 'enabled', {
      after: () => {
        syncCmtBody();
        rescanAfterRuleChange();
      },
    });
    bindControl(cmt, 'bfb-cmt-rclick', CONFIG, 'rightClickCommentMode');
    bindControl(cmt, 'bfb-cmt-level', CONFIG.comment, 'minLevel', { number: true, int: true, after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-minwords', CONFIG.comment, 'minWords', { number: true, int: true, after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-minlikes', CONFIG.comment, 'minCmtLikes', { number: true, int: true, after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-nopunct', CONFIG.comment, 'noPunctMinWords', { number: true, int: true, after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-replies', CONFIG.comment, 'maxCmtReplies', { number: true, int: true, after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-senior', CONFIG.comment, 'onlySenior', { after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-noface', CONFIG.comment, 'hideNoFace', { after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-bot', CONFIG.comment, 'hideBot', { after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-callbot', CONFIG.comment, 'hideCallBot', { after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-ad', CONFIG.comment, 'hideAd', { after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-callonly', CONFIG.comment, 'hideCallOnly', { after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-emoji', CONFIG.comment, 'hideEmojiOnly', { after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-collapse', CONFIG.comment, 'collapse', { after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-up', CONFIG.comment, 'allowUp', { after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-pin', CONFIG.comment, 'allowPin', { after: rescanAfterRuleChange });
    bindControl(cmt, 'bfb-cmt-me', CONFIG.comment, 'allowMe', { after: rescanAfterRuleChange });
    syncCmtBody();

    renderListField(host, {
      label: '评论关键词',
      placeholder: '例如 领取优惠券',
      hint: '匹配评论正文，支持正则表达式。',
      model: chipModel(CONFIG.comment.keywords, false, 'comment.keywords'),
    });
    renderListField(host, {
      label: '评论者用户名',
      placeholder: '精确用户名',
      hint: '匹配完整用户名。改名后可能失效。',
      model: personModel(CONFIG.comment.userNames, 'comment.userNames', false),
    });
    renderListField(host, {
      label: '评论者 UID',
      placeholder: '纯数字 UID',
      hint: '按 UID 匹配，不受改名影响。',
      model: personModel(CONFIG.comment.uids, 'comment.uids', true),
    });
    renderListField(host, {
      label: '用户名关键词',
      placeholder: '例如 领券',
      hint: '匹配用户名中的文字，支持正则表达式。',
      model: chipModel(CONFIG.comment.userNameKeywords, false, 'comment.userNameKeywords'),
    });
    renderListField(host, {
      label: '评论者 UID 白名单', fieldKey: 'allowUids',
      isAllow: true,
      placeholder: '纯数字 UID',
      hint: '优先放行此用户的评论。',
      model: personModel(CONFIG.comment.allowUids, 'comment.allowUids', true),
    });
    renderListField(host, {
      label: '评论者用户名白名单', fieldKey: 'allowNames',
      isAllow: true,
      placeholder: '精确用户名',
      hint: '按完整用户名放行。建议优先使用 UID。',
      model: personModel(CONFIG.comment.allowNames, 'comment.allowNames', false),
    });
  },
};
