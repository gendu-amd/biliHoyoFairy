// 批量拉黑当前页：优先用本次会话的结构化拦截目标（网络层删掉的项没有 DOM），
// 再补充扫描当前页仍存在的已隐藏卡片。不可只扫 DOM——首页主路径是网络层。
import { CONFIG } from '../../../config';
import { ATTR_BLOCKED } from '../../../constants';
import { networkCandidates } from '../../../stats';
import { doBlacklistMany } from '../../../blacklist';
import type { BlockController, BlockTarget, BlockResult, BlockProgress } from '../../../blacklist';
import { extractCardInfo, cachedCardInfo } from '../../../cardinfo';
import { queryAllRoots } from '../../../dom';
import { formatBlockResult } from '../../account-result';
import { toast } from '../../toast';
import type {Candidate} from '../../../targets';
import { prepareAccounts } from '../../menu/shared';
import { q } from '../ctx';
import type { PanelSection } from '../ctx';

export const batchBlockSection: PanelSection = {
  tab: 'tools',
  render(host, ctx) {
    const batch = document.createElement('div');
    batch.className = 'sec';
    batch.innerHTML = `<label>批量拉黑</label>
      <button class="act" id="bfb-batch-block" style="width:100%">预览当前页已屏蔽的 UP 主</button>
      <button class="act ghost" id="bfb-batch-stop" style="display:none;width:100%;margin-top:6px;color:#e67e22">停止</button>
      <div class="hint">按当前规则核对本页拦截记录，跳过已放行的视频。缺少 UID 时会联网查询。确认后写入账号黑名单，可停止后续请求。</div>
      <div id="bfb-batch-result" class="stat" style="margin-top:6px;min-height:1.2em"></div>`;
    host.appendChild(batch);

    const btn = q<HTMLButtonElement>(batch, '#bfb-batch-block');
    const stopBtn = q<HTMLButtonElement>(batch, '#bfb-batch-stop');
    const resultEl = q(batch, '#bfb-batch-result');

    const showResult = (r: BlockResult) => {
      resultEl.textContent = formatBlockResult(r);
      if (r.addedUids.length) {
        const exp = document.createElement('button');
        exp.className = 'chip-act';
        exp.style.marginLeft = '8px';
        exp.textContent = `导出新增 ${r.addedUids.length} 个 UID`;
        exp.title = '导出本次新拉黑的 UID，便于日后手动撤销或核对';
        exp.onclick = () => {
          const blob = new Blob([r.addedUids.join('\n') + '\n'], { type: 'text/plain' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = `biliHoyoFairy-blacklisted-${new Date().toISOString().slice(0, 10)}.txt`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        };
        resultEl.appendChild(exp);
      }
    };

    const runBlacklist = (all: BlockTarget[], valid: () => boolean) => {
      const origLabel = btn.textContent || '';
      btn.disabled = true;
      stopBtn.style.display = '';
      stopBtn.disabled = false;
      stopBtn.textContent = '停止';
      resultEl.textContent = '';


      let ctl: BlockController | null = null;
      stopBtn.onclick = () => {
        if (!ctl) return;
        stopBtn.disabled = true;
        stopBtn.textContent = '停止中…';
        ctl.cancel();
      };

      ctl = doBlacklistMany(
        all,
        (r: BlockResult) => {
          delete batch.dataset.busy;
          btn.disabled = false;
          btn.textContent = origLabel;
          stopBtn.style.display = 'none';
          showResult(r);
          toast(formatBlockResult(r), r.failed.length ? 'warn' : 'success');
          ctx.rerender();
        },
        (pg: BlockProgress) => {
          btn.textContent = pg.paused ? `请求受限，暂停 ${pg.wait}s · ${pg.done}/${pg.total}` : `拉黑中 ${pg.done}/${pg.total}…`;
        }, valid
      );
    };

    btn.onclick = async () => {
      if (!CONFIG.enabled || CONFIG.reviewMode) {
        toast('请恢复拦截并退出审查模式后再操作', 'warn');
        return;
      }
      const items: Candidate[] = networkCandidates().map(info => ({...info,source:'已拦截'}));
      for (const card of queryAllRoots('[' + ATTR_BLOCKED + ']',true)) {
        const info = extractCardInfo(card,true);
        const cached = cachedCardInfo(card);
        if (!cached || cached.bvid !== info.bvid || (cached.uid && cached.uid !== info.uid)) continue;
        items.push({...info,source:'页面卡片', current: () => {
          if (!card.isConnected || !card.hasAttribute(ATTR_BLOCKED)) return false;
          const now = extractCardInfo(card,true);
          return now.bvid === info.bvid && now.uid === info.uid;
        }});
      }
      const controller = new AbortController();
      batch.dataset.busy = '1';
      btn.disabled = true;
      stopBtn.disabled = false;
      stopBtn.style.display = '';
      stopBtn.textContent = '取消解析';
      const reset = () => {
        delete batch.dataset.busy;
        btn.disabled = false;
        stopBtn.style.display = 'none';
        resultEl.textContent = '';
      };
      stopBtn.onclick = () => { controller.abort(); reset(); };
      resultEl.textContent = '正在核对作者和白名单…';
      const plan = await prepareAccounts(items,'',controller.signal);
      if (controller.signal.aborted) return;
      if (!plan || !plan.valid()) return reset();
      runBlacklist(plan.selected,plan.valid);
    };
  },
};
