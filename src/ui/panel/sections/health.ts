import { filterStatus, healthNotes, healthSummary, timingReport } from '../../../health';
import { CONFIG } from '../../../config';
import { q } from '../ctx';
import type { PanelSection } from '../ctx';

export const healthSection: PanelSection = {
  tab: 'tools',
  render(host) {
    const sec = document.createElement('div');
    sec.className = 'sec';
    sec.innerHTML = `<label>运行状态 <button class="act ghost" id="bfb-health-refresh" style="float:right">刷新</button></label>
      <div id="bfb-health-sum" class="bfb-health-state" role="status"></div>
      <div id="bfb-health-warn" class="hint"></div>
      <details><summary>详细信息</summary><div id="bfb-health-timing" class="stat"></div></details>`;
    host.appendChild(sec);
    const sum = q(sec, '#bfb-health-sum');
    const refresh = () => {
      const b = CONFIG.block;
      const needsLikes = !CONFIG.apiFilters && (b.minLikes > 0 || b.maxLikes > 0 || b.spamLikeRatio > 0);
      const { title, tips } = filterStatus(CONFIG.enabled, needsLikes);
      sum.textContent = title;
      sum.classList.toggle('limited', title === '部分功能受限');
      q(sec, '#bfb-health-warn').textContent = tips.join(' ');
      const times = timingReport();
      const lines = [healthSummary(), ...healthNotes(), ...(times.length ? ['调试耗时', ...times] : [])];
      q(sec, '#bfb-health-timing').replaceChildren(
        ...lines.map((text) => {
          const row = document.createElement('p');
          row.textContent = text;
          return row;
        })
      );
    };
    host.addEventListener('bfb-show', refresh);
    host.addEventListener('bfb-route', refresh);
    q(sec, '#bfb-health-refresh').onclick = refresh;
    refresh();
  },
};
