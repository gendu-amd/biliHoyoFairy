import { displayReason } from '../../reason';
// 规则体检：让「我的规则集」本身可被审视。
//
// 用户的规则是一年年攒下来的，攒的过程没有反馈——加了就再也不知道它有没有用。
// 于是两类问题会一直烂在名单里：一条过宽的两字词天天误伤，一条打错字的规则一次都没生效。
// 本区把持久化的规则级命中数摊开：拦得最多的排前面（过宽的嫌疑），观察够久仍零命中的单列（写错的嫌疑），
// 并就地给「✂删」——发现问题和修问题必须在同一个地方，否则用户看完还得去列表里翻。
import { ruleHealth, pruneRuleStats, OBSERVE_DAYS } from '../../../rulehealth';
import { watchConfig } from '../../../config';
import { ruleListOf, rulePathOf } from '../../../match/engine';
import { removeFromList, restoreToList, toggleRuleDisabled } from '../../../rules';
import { escapeHtml } from '../../../util';
import { toast } from '../../toast';
import { confirmModal } from '../../confirm';
import { q } from '../ctx';
import type { PanelSection } from '../ctx';

const HOT_N = 5;
// 死规则一次最多列这么多。从账号黑名单导回几千个 UID 后，观察期一到它们大多会被判成
// 「从未命中」——全列出来既卡面板，也没人会去逐条看。列一批 + 说清还有多少，比列完更有用。
const DEAD_N = 50;

export const ruleHealthSection: PanelSection = {
  tab: 'tools',
  render(host, ctx) {
    const sec = document.createElement('div');
    sec.className = 'sec';
    sec.innerHTML = `<label>规则分析 <button class="act ghost" id="bfb-rh-refresh" style="float:right">刷新</button></label>
      <div class="stat" id="bfb-rh-since"></div>
      <div class="stat" id="bfb-rh-hot" style="margin-top:4px"></div>
      <div id="bfb-rh-dead" style="margin-top:6px"></div>`;
    host.appendChild(sec);
    const sinceEl = q(sec, '#bfb-rh-since');
    const hotEl = q(sec, '#bfb-rh-hot');
    const deadEl = q(sec, '#bfb-rh-dead');

    const render = () => {
      pruneRuleStats(); // 顺手清掉已删规则的遗留计数（否则存档随「加了又删」无界膨胀）
      const h = ruleHealth();

      sinceEl.textContent = h.days
        ? `已统计 ${h.days} 天。仅记录实际命中的原因，同一规则的命中合并计算。`
        : '暂无命中数据。首次命中后开始统计。';

      hotEl.innerHTML = h.hot.length
        ? '常见命中原因　' +
          h.hot
            .slice(0, HOT_N)
            .map((x) => `<span title="累计命中次数">${escapeHtml(displayReason(x.key))}×${x.n}</span>`)
            .join('  ')
        : '';
      hotEl.style.display = h.hot.length ? '' : 'none';

      deadEl.innerHTML = '';
      // 未启用 ≠ 死规则：联网维度的规则在「精确过滤」关着时根本不会被求值，
      // 把它们混进「从未命中」会诱导用户删掉一批其实没问题的规则。
      if (h.disabled.length) {
        const n = document.createElement('div');
        n.className = 'hint';
        n.textContent = `已停用 ${h.disabled.length} 条规则 · ${h.disabled.map((r) => r.line).join("、")}`;
        deadEl.appendChild(n);
      }
      if (h.inactive.length) {
        const n = document.createElement('div');
        n.className = 'hint';
        n.textContent = `${h.inactive.length} 条规则需要开启联网过滤或评论过滤，暂不计入分析。`;
        deadEl.appendChild(n);
      }
      if (!h.ready) {
        const n = document.createElement('div');
        n.className = 'hint';
        n.textContent = h.days
          ? `再过 ${OBSERVE_DAYS - h.days} 天显示未命中的规则。`
          : `统计满 ${OBSERVE_DAYS} 天后显示未命中的规则。`;
        deadEl.appendChild(n);
        return;
      }
      if (!h.dead.length) {
        const n = document.createElement('div');
        n.className = 'hint';
        n.style.color = 'var(--muted)';
        n.textContent = '当前没有需要检查的未命中规则。';
        deadEl.appendChild(n);
        return;
      }
      const title = document.createElement('div');
      title.className = 'hint';
      title.textContent = `${h.dead.length} 条规则尚未记录到命中。新增规则的统计时间可能较短。`;
      deadEl.appendChild(title);
      const list = document.createElement('div');
      list.style.cssText = 'max-height:180px;overflow:auto;overscroll-behavior:contain;margin-top:4px;font-size:12px';
      h.dead.slice(0, DEAD_N).forEach((r) => {
        const row = document.createElement('div');
        row.className = 'log-row';
        const tx = document.createElement('span');
        tx.className = 'log-tx';
        tx.innerHTML = `<span class="log-rs">[${escapeHtml(r.dim)}]</span> ${escapeHtml(r.line)}`;
        tx.title = r.line;
        row.appendChild(tx);
        // 订阅规则只给「停用」，不给「删除」——删不掉，真正的入口是订阅面板。
        if (r.subUrl) {
          const sub = document.createElement('span');
          sub.className = 'log-src';
          sub.textContent = '订阅';
          sub.title = '可单独停用。请在规则订阅中管理来源。';
          row.appendChild(sub);
        }
        // 停用排在删除前面：更保守的选项放在更顺手的位置。
        const off = document.createElement('button');
        off.className = 'log-pass';
        off.textContent = '停用';
        off.title = r.subUrl
          ? '停用此订阅规则'
          : '停用此规则';
        off.onclick = () => {
          toggleRuleDisabled(rulePathOf(r), r.line);
          toast(`已停用规则 · ${r.line}`);
          ctx.rerender();
        };
        row.appendChild(off);
        if (!r.subUrl) {
          const del = document.createElement('button');
          del.className = 'log-pass';
          del.textContent = '删除';
          del.title = '从名单中删除这条规则';
          del.onclick = () => {
            const current = watchConfig();
            confirmModal(`将从「${r.dim}」名单中删除这条规则：\n${r.line}`, {
              title: '删除规则',
              okText: '删除',
              danger: true,
            }).then((ok) => {
              if (!ok) return;
              const arr = ruleListOf(r);
              const at = arr.indexOf(r.line);
              if (!current() || at < 0 || !removeFromList(arr, r.line)) return toast('规则已变化，请重新核对');
              const stillRemoved = watchConfig();
              toast(`已删除规则：${r.line}`, 'info', {
                label: '撤销',
                onClick: () => {
                  if (!stillRemoved()) return toast('规则已变化，请重新核对');
                  restoreToList(arr, r.line, at);
                  ctx.rerender();
                },
              });
              ctx.rerender();
            });
          };
          row.appendChild(del);
        }
        list.appendChild(row);
      });
      if (h.dead.length > DEAD_N) {
        const more = document.createElement('div');
        more.className = 'hint';
        more.textContent = `仅显示前 ${DEAD_N} 条，共 ${h.dead.length} 条。`;
        list.appendChild(more);
      }
      deadEl.appendChild(list);
    };

    q(sec, '#bfb-rh-refresh').onclick = render;
    render();
  },
};
