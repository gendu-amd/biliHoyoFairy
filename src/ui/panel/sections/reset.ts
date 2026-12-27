// 清空计数 / 记录、恢复默认配置。
import { CONFIG, DEFAULT_CONFIG, saveConfig, saveStats } from '../../../config';
import { blockedLog, setSessionBlocked, clearBlockedTargets } from '../../../stats';
import { rescanAfterRuleChange } from '../../../dom';
import { toast, updateBadge } from '../../toast';
import { confirmModal } from '../../confirm';
import { q } from '../ctx';
import type { PanelSection } from '../ctx';

export const resetSection: PanelSection = {
  tab: 'tools',
  render(host, ctx) {
    const tool = document.createElement('div');
    tool.className = 'sec toolbar';
    tool.innerHTML = `<button class="act ghost" id="bfb-clearcount">清空计数 / 记录</button><button class="act ghost" id="bfb-reset">恢复默认</button>`;
    host.appendChild(tool);

    q(tool, '#bfb-clearcount').onclick = () => {
      CONFIG.blockedCount = 0;
      saveStats(true);
      setSessionBlocked(0);
      blockedLog.length = 0;
      clearBlockedTargets();
      saveConfig();
      updateBadge();
      ctx.rerender();
      toast('已清空计数与本次记录');
    };
    q(tool, '#bfb-reset').onclick = () => {
      confirmModal('将清空本地规则和订阅，并重置所有设置。此操作不会更改 B 站账号黑名单，无法直接撤销。', { title: '恢复默认', okText: '恢复默认', danger: true }).then((ok) => {
        if (!ok) return;
        Object.assign(CONFIG, structuredClone(DEFAULT_CONFIG));
        saveConfig();
        rescanAfterRuleChange();
        ctx.rerender();
      });
    };
  },
};
