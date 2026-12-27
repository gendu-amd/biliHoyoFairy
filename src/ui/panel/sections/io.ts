// 规则配置导入 / 导出。
//
// ⚠ 安全红线（见 docs/ARCHITECTURE.md §9）：导入的文件可能来自任何人。
// 三道关卡缺一不可——迁移旧结构 → 按 DEFAULT_CONFIG 形状清洗 → 剔除不可移植键（尤其 subscriptions，
// 否则一份「规则文件」就能悄悄给别人装上会自动联网拉取的订阅源）。
import {
  CONFIG,
  saveConfig,
  exportConfig,
  exportSubscription,
  mergeImport,
  migrateConfig,
  sanitizeConfigInput,
  NON_PORTABLE,
} from '../../../config';
import { rescanAfterRuleChange } from '../../../dom';
import { toast } from '../../toast';
import { promptModal } from '../../confirm';
import { q } from '../ctx';
import type { PanelSection } from '../ctx';

export const ioSection: PanelSection = {
  tab: 'tools',
  render(host, ctx) {
    const io = document.createElement('div');
    io.className = 'sec';
    io.innerHTML = `<label>导入与导出</label>
      <div class="toolbar"><button class="act" id="bfb-export">导出为文件</button><button class="act ghost" id="bfb-import">从文件导入</button><button class="act ghost" id="bfb-export-sub">导出为订阅名单</button></div>
      <div class="hint">导入会合并规则，按文件更新开关。导出不含统计和个人偏好。分享前请检查名单中的个人信息。</div>`;
    host.appendChild(io);

    q(io, '#bfb-export').onclick = () => {
      const blob = new Blob([exportConfig()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `biliHoyoFairy-rules-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('已导出规则配置文件');
    };

    q(io, '#bfb-export-sub').onclick = () => {
      promptModal('仅导出本地视频黑名单中已启用的订阅规则。请输入名单标题。', { title: '导出为订阅名单', placeholder: '例如 旅行视频规则', okText: '导出' }).then((input) => {
        const title = (input || '').trim();
        if (input === null) return; // 取消
        const blob = new Blob([exportSubscription(title)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `biliHoyoFairy-blocklist-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        toast('已导出订阅名单，分享前请检查内容', 'success');
      });
    };

    q(io, '#bfb-import').onclick = () => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = 'application/json,.json';
      inp.onchange = () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          try {
            const parsed = JSON.parse(String(r.result || ''));
            if (parsed?.rules && !parsed.config)
              return toast('这是订阅名单，请使用「规则订阅」或「批量处理名单」', 'warn');
            const raw = parsed?.config ?? parsed;
            if (!raw || typeof raw !== 'object') throw new Error('bad');
            // 先按存档结构版本迁移（可能是老版本导出的文件），再按 DEFAULT_CONFIG 形状清洗：
            // 未知键、类型不符的值、数组里的非字符串元素一律丢弃。
            const incoming = sanitizeConfigInput(migrateConfig(raw));
            NON_PORTABLE.forEach((k) => delete incoming[k]);
            delete incoming.schemaVersion;
            if (!Object.keys(incoming).length) return toast('未找到可导入的规则配置', 'warn');
            // 先合并到副本并校验结构，避免坏配置原地写坏 CONFIG 并被持久化
            const draft = structuredClone(CONFIG);
            mergeImport(draft, incoming);
            const okObj = (o: unknown) => o && typeof o === 'object' && !Array.isArray(o);
            if (!okObj(draft.block) || !okObj(draft.allow)) throw new Error('bad');
            Object.assign(CONFIG, draft);
            saveConfig();
            rescanAfterRuleChange();
            ctx.rerender();
            toast('已导入并合并规则配置');
          } catch (e) {
            if (e instanceof RangeError) return toast(e.message, 'warn');
            toast('无法读取文件，请选择有效的 JSON 配置文件', 'error');
          }
        };
        r.readAsText(f);
      };
      inp.click();
    };
  },
};
