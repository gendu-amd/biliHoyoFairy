// 名单批量处理：粘贴 / 文件 / URL 载入一批 UID 或名称 → 仅屏蔽（本地）或 拉黑（写账号黑名单）。
// 归到「导入/导出」一族，注册顺序紧跟 io section。
import { CONFIG, saveConfig, watchConfig } from '../../../config';
import { doBlacklistMany, importAccountBlacklist } from '../../../blacklist';
import { riskGuard } from '../../../api';
import type { BlockResult, BlockProgress } from '../../../blacklist';
import { rescanAfterRuleChange } from '../../../dom';
import { pushUnique } from '../../../rules';
import { parseNameList } from '../../../batch';
import { formatBlockResult } from '../../account-result';
import { toast } from '../../toast';
import { prepareAccounts } from '../../menu/shared';
import { promptModal, confirmModal } from '../../confirm';
import { gmRequest } from '../../../gm';
import { q } from '../ctx';
import type { PanelSection } from '../ctx';

export const nameListSection: PanelSection = {
  tab: 'tools',
  render(host, ctx) {
    const listSec = document.createElement('div');
    listSec.className = 'sec';
    listSec.innerHTML = `<label>批量处理名单</label>
      <textarea id="bfb-list-input" class="bfb-listta" rows="4" placeholder="输入 UID 或 UP 主名称，用空格、逗号、分号或换行分隔。&#10;至少 3 位纯数字视为 UID。短 UID 请加 uid:，数字名称请加 up:。"></textarea>
      <div class="toolbar" style="margin-top:6px">
        <button class="act ghost" id="bfb-list-file">从文件载入</button>
        <button class="act ghost" id="bfb-list-url">从网址载入</button>
        <button class="act ghost" id="bfb-list-account">从账号黑名单导入</button>
      </div>
      <div class="toolbar" style="margin-top:6px">
        <button class="act" id="bfb-list-hide">仅屏蔽（本地）</button>
        <button class="act ghost" id="bfb-list-block">预览账号拉黑名单</button>
        <button class="act ghost" id="bfb-list-stop" style="display:none;color:#e67e22">停止</button>
      </div>
      <div class="hint">支持纯文本和只含 rules.uids、rules.upNames 的 JSON。以 # 或 ! 开头的行会跳过。从账号导入只追加本地 UID。拉黑会写入账号黑名单，无法批量撤销。仅有名称时只在本地屏蔽。</div>
      <div id="bfb-list-status" class="stat" style="margin-top:6px;min-height:1.2em"></div>`;
    host.appendChild(listSec);

    const listTa = q<HTMLTextAreaElement>(listSec, '#bfb-list-input');
    const listStatus = q(listSec, '#bfb-list-status');
    // 输入解析的纯逻辑在 ./batch.parseNameList（可单测）
    const parseList = () => {
      try {
        const { uids, names } = parseNameList(listTa.value);
        return { uids, names: [...new Set(names)] };
      } catch (err) {
        summary.textContent = String((err as Error).message);
        return null;
      }
    };
    const summary = document.createElement('div');
    summary.className = 'stat';
    summary.id = 'bfb-list-summary';
    summary.setAttribute('aria-live','polite');
    listTa.after(summary);
    const preview = () => {
      const parsed = parseList();
      if (!parsed) return;
      const { uids, names } = parsed;
      summary.textContent = listTa.value.trim()
        ? `去重后 ${uids.length} 个 UID · ${names.length} 个名称。仅含名称的条目只在本地处理。`
        : '可粘贴名单，或从文件、网址载入。';
    };
    const append = (text: string) => {
      const combined = listTa.value ? listTa.value + '\n' + text : text;
      try {
        const { uids, names } = parseNameList(text);
        if (!uids.length && !names.length) throw new Error('未找到可载入的 UID 或名称');
        parseNameList(combined);
      } catch (err) {
        return toast((err as Error).message, 'warn');
      }
      listTa.value = combined;
      preview();
      toast('已载入名单，请核对后操作');
    };
    listTa.oninput = preview;
    preview();
    // 仅屏蔽：UID→block.uids，名称→block.upNames（批量去重，最后统一存盘+重扫，避免逐条重扫）
    const addLocalMany = (uids: string[], names: string[]) => {
      const n = pushUnique(CONFIG.block.uids, uids) + pushUnique(CONFIG.block.upNames, names);
      if (n) {
        saveConfig();
        rescanAfterRuleChange();
      }
      return n;
    };

    q(listSec, '#bfb-list-file').onclick = () => {
      const inp = document.createElement('input');
      inp.type = 'file';
      inp.accept = '.txt,.csv,.json,text/plain,application/json';
      inp.onchange = () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => append(String(r.result || ''));
        r.readAsText(f);
      };
      inp.click();
    };

    q(listSec, '#bfb-list-url').onclick = () => {
      promptModal('输入纯文本名单的网址，每行一个 UID 或 UP 主名称。', { title: '从网址载入', placeholder: 'https://…', okText: '载入' }).then((input) => {
        const url = (input || '').trim();
        if (!url) return;
        if (!/^https?:\/\//i.test(url)) return toast('请输入有效的 HTTP 或 HTTPS 网址', 'warn');
        toast('载入中…');
        const sent = gmRequest({
          method: 'GET',
          url,
          timeout: 15000,
          onload: (r) => {
            if (r.status >= 200 && r.status < 300 && r.responseText) {
              append(r.responseText);
            } else toast('载入失败：HTTP ' + r.status, 'error');
          },
          onerror: () => toast('网络错误，载入失败', 'error'),
          ontimeout: () => toast('载入超时', 'error'),
        });
        if (!sent) toast('当前环境不支持联网载入', 'warn');
      });
    };

    // 从权威源（账号黑名单）重建本地名单，不必对着官方网页一个个手抄。
    q(listSec, '#bfb-list-account').onclick = () => {
      const controls = listSec.querySelectorAll<HTMLButtonElement>('button');
      listSec.dataset.busy = '1';
      controls.forEach(el => el.disabled = true);
      listStatus.textContent = '正在读取账号黑名单…';
      importAccountBlacklist(
        (r) => {
          delete listSec.dataset.busy;
          controls.forEach(el => el.disabled = false);
          // 拿不到 ≠ 你的黑名单是空的：混为一谈会让用户以为账号那边也没了。
          if (!r) {
            listStatus.textContent = '未导入。请确认登录账号未变化，并检查网络后重试。';

            return;
          }
          // 如实拆成三个数：合成一句话的话，「读到的比账号里少」这种最该被看见的情况就被抹掉了。
          const dup = r.fetched - r.added;
          listStatus.textContent =
            `账号黑名单共 ${r.total} 人，本次读到 ${r.fetched} 条，本地新增 ${r.added} 条` +
            (dup > 0 ? `（${dup} 条本地已有）` : '') +
            (r.truncated ? '。未能读完，请稍后重试。' : '');
          const result = listStatus.textContent;
          toast(result, r.truncated ? 'warn' : 'success');
          ctx.rerender();
        },
        (done, total, paused) => {
          // 风控退避时如实说，不然界面会「卡在某个数字不动」，看着像挂了
          listStatus.textContent = paused
            ? `请求受限，约  ${Math.ceil(riskGuard.remaining() / 1000)}s 后自动继续 · 已读 ${done}${total ? '/' + total : ''}`
            : `读取中 ${done}${total ? '/' + total : ''}…`;
        }
      );
    };

    q(listSec, '#bfb-list-hide').onclick = () => {
      const parsed = parseList();
      if (!parsed) return toast(summary.textContent || '名单格式有误', 'warn');
      const { uids, names } = parsed;
      if (!uids.length && !names.length) return toast('请输入 UID 或 UP 主名称');
      const n = addLocalMany(uids, names);
      toast(`本地屏蔽新增 ${n} 条，跳过 ${uids.length + names.length - n} 条`);
      ctx.rerender();
    };

    q(listSec, '#bfb-list-block').onclick = async () => {
      const parsed = parseList();
      if (!parsed) return toast(summary.textContent || '名单格式有误', 'warn');
      const { uids, names } = parsed;
      if (!uids.length && !names.length) return toast('请输入 UID 或 UP 主名称');
      const nameTip = names.length ? ` 另有 ${names.length} 个名称仅在本地屏蔽。` : '';
      // 日限/总量提示：账号黑名单有总量上限，单日大批量更易触发风控，数量多时提醒分批。
      const limitTip = uids.length > 200 ? ' 批量操作可能受限，建议分批处理。' : '';

      const run = (uids: string[],valid: () => boolean) => {
        const nLocal = uids.length ? pushUnique(CONFIG.block.upNames, names) : addLocalMany([], names); // 名称部分仅本地屏蔽
        if (uids.length && nLocal) saveConfig();
        if (!uids.length) {
          toast(`本地屏蔽新增 ${nLocal} 条，跳过 ${names.length - nLocal} 条`);
          ctx.rerender();
          return;
        }

        listStatus.textContent = `准备拉黑 ${uids.length} 个…`;
        const stopBtn = q<HTMLButtonElement>(listSec, '#bfb-list-stop');
        const controls = listSec.querySelectorAll<HTMLButtonElement | HTMLTextAreaElement>('button:not(#bfb-list-stop), textarea');
        const resetButtons = () => {
          delete listSec.dataset.busy;
          stopBtn.style.display = 'none';
          stopBtn.disabled = false;
          stopBtn.textContent = '停止';
          controls.forEach(el => el.disabled = false);
        };
        listSec.dataset.busy = '1';
        controls.forEach(el => el.disabled = true);
        stopBtn.style.display = '';
        const ctl = doBlacklistMany(
          uids.map((u: string) => ({ uid: u, name: '' })),
          (r: BlockResult) => {
            resetButtons();
            // 如实拆分：新拉黑(code0) / 此前已在黑名单(22120) / 失败(各 code)。失败 + 未处理(停止时) 回填输入框便于续传/重试。
            const failUids = r.failed.filter(f=>f.code != null).map((f) => f.uid);
            listStatus.textContent = formatBlockResult(r) +
              (nLocal ? ` · 本地新增 ${nLocal} 个名称` : '') +
              (failUids.length || r.done < r.total ? '。已回填失败和未处理的 UID。' : '');
            const remain = r.cancelled ? uids.slice(r.done) : []; // 停止时把未处理的一并回填，便于续传
            const refill = failUids.concat(remain);
            listTa.value = refill.map(uid => uid.length < 3 ? 'uid:' + uid : uid).join('\n');
            preview();
            toast(formatBlockResult(r), r.failed.length ? 'warn' : 'success');
            ctx.rerender();
          },
          (pg: BlockProgress) => {
            listStatus.textContent = pg.paused
              ? `请求受限，约 ${pg.wait} 秒后继续 · 已处理 ${pg.done}/${pg.total}`
              : `拉黑中 ${pg.done}/${pg.total} · 新增 ${pg.added} · 已在黑名单 ${pg.already} · 失败或未知 ${pg.fail}`;
            ctx.refreshStats();
          }, valid
        );
        // 执行期间：禁用「拉黑」、亮出「停止」。停止只中断后续，在途请求会正常收尾。
        stopBtn.onclick = () => {
          stopBtn.disabled = true;
          stopBtn.textContent = '停止中…';
          listStatus.textContent = '正在等待当前请求完成…';
          ctl.cancel();
        };
      };

      if (!uids.length) {
        const current = watchConfig();
        const confirmed = await confirmModal(
          `这份名单只有 ${names.length} 个名称，没有可写入账号的 UID。要把这些名称加入本地视频黑名单吗？`,
          {title: '仅含 UP 主名称', okText: '仅在本地屏蔽'}
        );
        if (!confirmed) return;
        if (!current()) return toast('规则已变化，请重新预览', 'warn');
        return run([], () => true);
      }
      const plan = await prepareAccounts(uids.map(uid=>({uid,source:'导入名单'})), nameTip+limitTip);
      if (plan && plan.valid()) run(plan.selected.map(t=>t.uid),plan.valid);
    };
  },
};
