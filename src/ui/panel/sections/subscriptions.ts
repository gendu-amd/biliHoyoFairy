// 规则订阅：从 URL 自动拉取并合并黑名单。订阅只并入黑名单维度，不碰白名单与开关。
import { CONFIG, saveConfig, subRulePath } from '../../../config';
import { rescanAfterRuleChange } from '../../../dom';
import { chipModel, personModel, renderListField } from '../../field';
import { SUB_DIMS } from '../../../subscriptions/parse';
import { escapeHtml } from '../../../util';
import { refreshSubscriptions, syncSubscription, metaGet } from '../../../subscriptions/refresh';
import { loadSubStore, saveSubStore } from '../../../subscriptions/store';
import { toast } from '../../toast';
import { confirmModal } from '../../confirm';
import { q } from '../ctx';
import type { PanelSection } from '../ctx';

// 订阅规则维度的用户可读名称（与 SUB_DIMS 一一对应）。
const SUB_DIM_LABEL: Record<string, string> = {
  uids: 'UID',
  upNames: 'UP 主名称',
  keywords: '关键词',
  partitions: '分区',
  tags: '视频标签',
  upBio: 'UP 主简介',
  bvids: 'BV 号',
};

export function refreshSubscriptionList() {
  document.querySelector('#bfb-sub-list')?.dispatchEvent(new Event('bfb-sub-sync'));
}

export const subscriptionsSection: PanelSection = {
  tab: 'tools',
  render(host) {
    const subSec = document.createElement('div');
    subSec.className = 'sec';
    subSec.innerHTML = `<label>规则订阅</label>
      <div class="addrow"><input type="text" id="bfb-sub-url" placeholder="订阅网址（JSON 或纯文本）"></div>
      <div class="addrow" style="margin-top:6px"><input type="text" id="bfb-sub-name" placeholder="备注名（可选）"><button id="bfb-sub-add">添加</button></div>
      <div class="hint">定期访问订阅网址，更新屏蔽规则。白名单和开关保持不变。请只添加可信来源。</div>
      <div class="toolbar" style="margin-top:8px"><button class="act ghost" id="bfb-sub-refresh">刷新全部订阅</button></div>
      <div id="bfb-sub-list" style="margin-top:8px"></div>`;
    host.appendChild(subSec);

    const subListEl = q(subSec, '#bfb-sub-list');
    const fmtSubTime = (t?: number) => (t ? new Date(t).toLocaleString() : '从未');
    const renderSubList = () => {
      subListEl.innerHTML = '';
      const store = loadSubStore();
      const subs = CONFIG.subscriptions || [];
      if (!subs.length) {
        const e = document.createElement('div');
        e.className = 'empty';
        e.textContent = '暂无订阅';
        subListEl.appendChild(e);
        return;
      }
      // 行内动作一律按 url 现查现改，不闭包持有这一行的 sub 对象或它的下标。
      // 订阅行的两个动作（启用开关、删除）都可能跨越一段异步（删除要过确认弹窗），
      // 而这期间 CONFIG.subscriptions 的元素可能已被换成新对象——别的标签页改了配置、
      // installConfigSync 采纳了一份新快照（deepMerge 只保住数组本身的身份，保不住里面的元素）。
      // 那时写回旧对象就是写进空气：开关拨了没生效，删除按下标可能删掉相邻的另一条订阅。
      const findSub = (url: string) => (CONFIG.subscriptions || []).find((s) => s.url === url);
      subs.forEach((sub) => {
        const e = store[sub.url] || {};
        const status = e.ok ? `${e.error ? '更新失败，沿用缓存（' + e.error + '）' : '已同步'} · ${e.count || 0} 条 · 上次成功 ${fmtSubTime(e.lastSync)}` : e.error ? `${e.error}` : '未同步';
        const row = document.createElement('div');
        row.className = 'bfb-sub-row';
        row.innerHTML = `
          <label class="switch" style="margin:0"><input type="checkbox" class="sub-en" ${sub.enabled ? 'checked' : ''}> <b>${escapeHtml(sub.name || metaGet(e.meta, 'title') || '订阅')}</b></label>
          <div class="bfb-sub-url">${escapeHtml(sub.url)}</div>
          <div class="bfb-sub-status">${escapeHtml(status)}</div>
          <div class="chip-bar"><button class="chip-act sub-refresh">刷新</button><button class="chip-act sub-del">删除</button></div>`;
        q<HTMLInputElement>(row, '.sub-en').onchange = (ev) => {
          const cur = findSub(sub.url);
          if (!cur) return renderSubList(); // 这条订阅已经不在了（别处删掉的）：重画一遍即可
          cur.enabled = (ev.target as HTMLInputElement).checked;
          saveConfig();
          rescanAfterRuleChange();
        };
        q(row, '.sub-refresh').onclick = () => {
          toast('刷新中…');
          syncSubscription(sub.url, (ok, changed) => {
            if (ok === null) return;
            if (changed) rescanAfterRuleChange();
            refreshSubscriptionList();
            toast(ok ? '已刷新' : '刷新失败');
          });
        };
        q(row, '.sub-del').onclick = () => {
          confirmModal('删除该订阅？其规则将立即移除。', { title: '删除订阅', okText: '删除', danger: true }).then((ok) => {
            if (!ok) return;
            const i = (CONFIG.subscriptions || []).findIndex((s) => s.url === sub.url);
            if (i >= 0) CONFIG.subscriptions.splice(i, 1);
            const st = loadSubStore(true);
            delete st[sub.url];
            saveSubStore(st);
            saveConfig();
            rescanAfterRuleChange();
            renderSubList();
          });
        };
        // 订阅规则预览 + 单条停用：默认折叠，展开时才建 DOM，避免几万条 UID 把面板卡死。
        if (e.ok && e.rules) {
          const det = document.createElement('details');
          det.className = 'bfb-sub-rules';
          const sum = document.createElement('summary');
          sum.textContent = '查看规则 / 单独停用';
          det.appendChild(sum);
          const box = document.createElement('div');
          det.appendChild(box);
          let built = false;
          const buildRules = () => {
            if (built) return;
            built = true;
            box.innerHTML = '';
            for (const dim of SUB_DIMS) {
              const arr = e.rules && e.rules[dim];
              if (!Array.isArray(arr) || !arr.length) continue;
              const path = subRulePath(sub.url, dim);
              renderListField(box, {
                subscription: true,
                label: SUB_DIM_LABEL[dim] || dim,
                model: dim === 'uids' || dim === 'upNames'
                  ? personModel(arr, path, dim === 'uids')
                  : chipModel(arr, false, path),
              });
            }
          };
          det.addEventListener('toggle', () => {
            if (det.open) buildRules();
          });
          row.appendChild(det);
        }
        subListEl.appendChild(row);
      });
    };
    subListEl.addEventListener('bfb-sub-sync', renderSubList);
    renderSubList();

    q(subSec, '#bfb-sub-add').onclick = () => {
      const urlEl = q<HTMLInputElement>(subSec, '#bfb-sub-url');
      const nameEl = q<HTMLInputElement>(subSec, '#bfb-sub-name');
      const url = (urlEl.value || '').trim();
      const name = (nameEl.value || '').trim();
      if (!/^https?:\/\//i.test(url)) return toast('请输入有效的 HTTP 或 HTTPS 网址');
      if ((CONFIG.subscriptions || []).some((s) => s.url === url)) return toast('该订阅已存在');
      CONFIG.subscriptions = CONFIG.subscriptions || [];
      CONFIG.subscriptions.push({ url, name, enabled: true });
      saveConfig();
      urlEl.value = '';
      nameEl.value = '';
      renderSubList();
      toast('已添加，正在更新…');
      syncSubscription(url, (ok, changed) => {
        if (ok === null) return;
        if (changed) rescanAfterRuleChange();
        refreshSubscriptionList();
        toast(ok ? '订阅已同步' : '更新失败，请检查订阅网址');
      });
    };
    q(subSec, '#bfb-sub-refresh').onclick = () => {
      toast('刷新全部订阅…');
      refreshSubscriptions(true, (n, failed) => {
        refreshSubscriptionList();
        toast('刷新完成，' + n + ' 个来源规则有变动，' + failed + ' 个失败', failed ? 'warn' : 'success');
      });
    };
  },
};
