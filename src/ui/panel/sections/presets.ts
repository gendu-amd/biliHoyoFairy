// 预置规则库：一键把整组规则并入黑名单。
import { watchConfig, CONFIG } from '../../../config';
import { PRESET_LIBRARY } from '../../../presets';
import type { Preset } from '../../../presets';
import { ruleVersion } from '../../../match/engine';
import { applyLocal } from '../../local-actions';
import { previewKeywords } from '../quick-rule';
import { toast } from '../../toast';
import { confirmModal } from '../../confirm';
import { q } from '../ctx';
import type { PanelSection } from '../ctx';

// 需联网读取才生效的维度：含这些维度的预置若未开「联网过滤」会静默失效，必须显式引导。
const API_DIM_KEYS = ['tags', 'dualTags', 'upBio'];

export const presetsSection: PanelSection = {
  tab: 'tools',
  render(host) {
    const preset = document.createElement('div');
    preset.className = 'sec';
    preset.innerHTML =
      '<label>预置规则库</label>' +
      '<div class="hint">添加前可预览。已有规则会跳过，停用状态保持不变。</div>' +
      '<div id="bfb-presets"></div>';
    host.appendChild(preset);
    const presetBox = q(preset, '#bfb-presets');

    const applyPreset = async (group: Preset) => {
      const version = ruleVersion;
      const current = watchConfig();
      const all = Object.entries(group.rules).flatMap(([dim, lines]) => {
        const arr = CONFIG.block[dim as keyof typeof CONFIG.block];
        return Array.isArray(arr) ? lines.map((value) => ({ arr, value })) : [];
      });
      const fresh = all.filter(({ arr, value }) => !arr.includes(value));
      if (!fresh.length) return toast('这些规则已在名单中');
      const needsApi = Object.keys(group.rules).some((d) => API_DIM_KEYS.includes(d));
      const preview = group.rules.keywords
        ? previewKeywords(fresh.filter(item => item.arr === CONFIG.block.keywords).map(item => item.value))
        : '标签需联网读取，无法提前统计。';
      const consent = needsApi && !CONFIG.apiFilters;
      const ok = await confirmModal(
        [
          group.desc,
          `新增 ${fresh.length} 条，跳过 ${all.length - fresh.length} 条。`,
          ...fresh.map((item) => '· ' + item.value),
          '',
          preview,
          consent ? '下一步需确认开启联网过滤。' : '',
        ].join('\n'),
        { title: '预览 · ' + group.name, okText: consent ? '下一步' : '添加规则' }
      );
      if (!ok) return;
      if (
        consent &&
        !(await confirmModal(
          '开启后会按需查询 B 站视频和作者资料，已配置的联网条件也会生效。撤销新增规则不会关闭此开关。',
          {
            title: '开启联网过滤并添加规则？',
            okText: '开启并添加',
          }
        ))
      )
        return;
      if (!current() || version !== ruleVersion) return toast('规则已变化，请重新预览', 'warn');
      if (consent) CONFIG.apiFilters = true;
      applyLocal(fresh, `已添加「${group.name}」${fresh.length} 条规则`);
    };

    // 按大类分组渲染
    const byCat: Record<string, Preset[]> = {};
    PRESET_LIBRARY.forEach((pp) => (byCat[pp.cat] = byCat[pp.cat] || []).push(pp));
    Object.keys(byCat).forEach((cat) => {
      const cl = document.createElement('div');
      cl.style.cssText = 'font-size:12px;color:var(--muted);margin:8px 0 4px';
      cl.textContent = cat;
      presetBox.appendChild(cl);
      const bar = document.createElement('div');
      bar.className = 'toolbar';
      byCat[cat].forEach((pp: Preset) => {
        const btn = document.createElement('button');
        btn.className = 'act ghost';
        btn.textContent =
          pp.name + (Object.keys(pp.rules).some((d) => API_DIM_KEYS.includes(d)) ? ' · 联网' : '') + ' ›';
        if (pp.desc) btn.title = pp.desc;
        btn.onclick = () => void applyPreset(pp);
        bar.appendChild(btn);
      });
      presetBox.appendChild(bar);
    });
  },
};
