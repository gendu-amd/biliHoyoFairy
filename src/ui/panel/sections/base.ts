// 基础分组：常规开关 + 卡片类型过滤。
import { PAGE_TYPES, pageType } from '../../../page';
import { quickRule } from '../quick-rule';
import { glyph } from '../../icons';
import { CONFIG, saveConfig } from '../../../config';
import { rescanAfterRuleChange } from '../../../dom';
import { applyAllStyleHides } from '../../../stylehide';
import { DYNAMIC_TYPE_LABELS } from '../../../cardinfo';
import { bindControl } from '../../field';
import { hideHoverBtn } from '../../menu';
import { updateBadge } from '../../toast';
import { setTimingEnabled } from '../../../health';
import { q, type PanelSection } from '../ctx';

export const baseSection: PanelSection = {
  tab: 'base',
  render(host, ctx) {
    const status = document.createElement('section');
    status.className = 'sec overview';
    status.innerHTML = `<label class="switch"><span class="status-icon">${glyph('shield')}</span>
      <span><strong id="bfb-state">启用过滤</strong><small id="bfb-total"></small></span>
      <input type="checkbox" id="bfb-enabled" aria-label="启用过滤"></label>`;
    host.appendChild(status);
    const shortcuts = document.createElement('div');
    shortcuts.className = 'bfb-shortcuts';
    shortcuts.innerHTML = `<button id="bfb-add">${glyph('plus')}添加规则</button>
      <button id="bfb-library">${glyph('grid')}浏览预置规则</button>
      <button id="bfb-manage">${glyph('list')}管理名单</button>`;
    q(shortcuts, '#bfb-add').onclick = () => void quickRule();
    q(shortcuts, '#bfb-library').onclick = () => ctx.go('tools', '#bfb-presets');
    q(shortcuts, '#bfb-manage').onclick = () => ctx.go('black');
    host.appendChild(shortcuts);
    const search = document.createElement('button');
    search.className = 'bfb-context';
    search.id = 'bfb-search-context';
    search.onclick = () => ctx.go('api', '#bfb-search-mode');
    host.appendChild(search);
    const recent = document.createElement('section');
    recent.id = 'bfb-recent';
    recent.innerHTML = `<div class="recent-head">最近拦截<button>查看全部 ${glyph('arrow')}</button></div><div id="bfb-recent-list"></div>`;
    q(recent,'button').onclick = () => ctx.go('tools', '#bfb-log-toggle');
    host.appendChild(recent);
    const sw = document.createElement('div');
    sw.className = 'sec preferences';
    sw.innerHTML = `
      <label>${glyph('sliders')} 浏览与操作</label>
      <label class="switch">悬停快捷操作 <small>在卡片上直接屏蔽</small><input type="checkbox" id="bfb-hoverbtn"></label>
      <label class="switch">审查模式 <small>标记命中，不隐藏</small><input type="checkbox" id="bfb-review"></label>
      <label class="switch">右键菜单 <input type="checkbox" id="bfb-rclick"></label>

      <label class="switch">简洁角标 <small>仅显示图标和命中次数</small><input type="checkbox" id="bfb-compact"></label>
      <label class="switch">拉黑时包含联合投稿人 <input type="checkbox" id="bfb-collab"></label>
      <div class="hint">开启审查模式后，刷新页面可查看新加载的匹配内容。</div>`;
    host.appendChild(sw);
    const options = document.createElement('div');
    options.className = 'sec preferences';
    options.innerHTML = `<label>匹配与调试</label>
      <label class="switch">模糊匹配 <small>忽略空格和常见分隔符</small><input type="checkbox" id="bfb-fuzzy"></label>
      <label class="switch">繁简归一 <input type="checkbox" id="bfb-trad"></label>
      <label class="switch">调试模式 <small>记录判定与耗时</small><input type="checkbox" id="bfb-debug"></label>`;
    bindControl(sw,'bfb-compact',CONFIG,'badgeCompact',{after:updateBadge});
    bindControl(status, 'bfb-enabled', CONFIG, 'enabled', {
      after: () => {
        updateBadge();
        rescanAfterRuleChange();
      },
    });
    bindControl(sw, 'bfb-review', CONFIG, 'reviewMode', { after: () => { rescanAfterRuleChange(); updateBadge(); } });
    const scope = document.createElement('details');
    scope.className = 'bfb-scope';
    const summary = document.createElement('summary');
    scope.append(summary);
    const syncPage = () => {
      const current = pageType();
      summary.textContent = '按页面设置 · 当前为' + current;
      search.hidden = current !== '搜索页';
    };
    host.addEventListener('bfb-route', syncPage);
    syncPage();
    sw.querySelector('#bfb-rclick')!.parentElement!.after(scope);
    for (const page of PAGE_TYPES) {
      const row = document.createElement('label');
      row.className = 'switch';
      const select = document.createElement('select');
      select.id = 'bfb-right-' + page;
      select.setAttribute('aria-label', page + '右键菜单');
      select.append(new Option('继承全局','inherit'),new Option('启用','on'),new Option('关闭','off'));
      row.append(page, select);
      scope.append(row);
      bindControl(scope,select.id,CONFIG.rightClickPages,page);
    }
    const syncScope = () => { scope.hidden = !CONFIG.rightClickBlock; };
    bindControl(sw, 'bfb-rclick', CONFIG, 'rightClickBlock', {after:syncScope});
    syncScope();
    bindControl(sw, 'bfb-hoverbtn', CONFIG, 'cardHoverBtn', { after: hideHoverBtn });
    bindControl(sw, 'bfb-collab', CONFIG, 'blacklistCollab');
    bindControl(options, 'bfb-fuzzy', CONFIG, 'fuzzyMatch', { after: rescanAfterRuleChange });
    bindControl(options, 'bfb-trad', CONFIG, 'tradNorm', { after: rescanAfterRuleChange });
    bindControl(options, 'bfb-debug', CONFIG, 'debug', {
      after: () => {
        setTimingEnabled(CONFIG.debug); // 顺带开/关耗时采样，结果见「工具 → 🩺 运行自检」
        rescanAfterRuleChange();
      },
    });

    const ct = document.createElement('div');
    ct.className = 'sec content-types';
    ct.innerHTML = `<label>${glyph('grid')} 内容过滤</label>
      <div class="type-grid">
        <label class="switch">广告与推广<input type="checkbox" id="bfb-ad"></label>
        <label class="switch">直播推荐<input type="checkbox" id="bfb-live"></label>
        <label class="switch">番剧与影视<input type="checkbox" id="bfb-pgc"></label>
        <label class="switch">课程<input type="checkbox" id="bfb-course"></label>
        <label class="switch">专栏文章<input type="checkbox" id="bfb-article"></label>
        <label class="switch">竖屏视频<input type="checkbox" id="bfb-vertical"></label>
        <label class="switch">整宽推广卡<input type="checkbox" id="bfb-floorbadge"></label>
        <label class="switch">搜索框热搜<input type="checkbox" id="bfb-hotsearch"></label>
      </div>
      <div class="hint">部分推广卡片只能整张隐藏。内容信息不完整时，可能无法识别视频类型。</div>`;
    host.appendChild(ct);
    bindControl(ct, 'bfb-ad', CONFIG, 'hideAd', { after: rescanAfterRuleChange });
    bindControl(ct, 'bfb-live', CONFIG, 'hideLiveCard', { after: rescanAfterRuleChange });
    bindControl(ct, 'bfb-pgc', CONFIG, 'hidePgc', { after: rescanAfterRuleChange });
    bindControl(ct, 'bfb-course', CONFIG, 'hideCourse', { after: rescanAfterRuleChange });
    bindControl(ct, 'bfb-article', CONFIG, 'hideArticle', { after: rescanAfterRuleChange });
    bindControl(ct, 'bfb-vertical', CONFIG, 'hideVertical', { after: rescanAfterRuleChange });
    bindControl(ct, 'bfb-floorbadge', CONFIG, 'hideFloorBadgeCard', { after: applyAllStyleHides });
    bindControl(ct, 'bfb-hotsearch', CONFIG, 'hideHotSearch', { after: applyAllStyleHides });

    // 动态类型单独折叠：代码/名称一一对应，勾选即写入 CONFIG.hideDynamicTypes。
    const dyn = document.createElement('details');
    dyn.className = 'sec bfb-dyn-types';
    const dsum = document.createElement('summary');
    dsum.textContent = '动态类型过滤';
    dyn.appendChild(dsum);
    const dhint = document.createElement('div');
    dhint.className = 'hint';
    dhint.textContent = '勾选要隐藏的动态类型，刷新动态页后生效。';
    dyn.appendChild(dhint);
    const dlist = document.createElement('div');
    dlist.className = 'bfb-dyn-list';
    for (const [code, label] of Object.entries(DYNAMIC_TYPE_LABELS)) {
      const row = document.createElement('label');
      row.className = 'switch';
      row.style.fontWeight = '400';
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = code;
      box.dataset.dtype = code;
      box.checked = (Array.isArray(CONFIG.hideDynamicTypes) ? CONFIG.hideDynamicTypes : []).includes(code);
      box.onchange = () => {
        const set = new Set(Array.isArray(CONFIG.hideDynamicTypes) ? CONFIG.hideDynamicTypes : []);
        if (box.checked) set.add(code);
        else set.delete(code);
        CONFIG.hideDynamicTypes = [...set];
        saveConfig();
        rescanAfterRuleChange();
      };
      row.title = code;
      row.append(label, box);
      dlist.appendChild(row);
    }
    dyn.appendChild(dlist);
    host.append(dyn,options);
  },
};
