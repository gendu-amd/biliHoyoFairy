// 正则测试器：纯调试工具，不读也不写任何规则。
import { compileLines, regexRejectReason, textHit } from '../../../match/normalize';
import { q } from '../ctx';
import type { PanelSection } from '../ctx';

export const regexTesterSection: PanelSection = {
  tab: 'tools',
  render(host) {
    const retest = document.createElement('div');
    retest.className = 'sec';
    retest.innerHTML = `<label>正则测试器</label>
      <div class="addrow"><input type="text" id="bfb-re-pat" placeholder="输入关键词或正则，例如 /旅行|摄影/"></div>
      <div class="addrow" style="margin-top:6px"><input type="text" id="bfb-re-txt" placeholder="输入测试文本"></div>
      <div class="hint" id="bfb-re-out" style="margin-top:6px">测试不会修改现有规则。</div>`;
    host.appendChild(retest);
    const rePat = q<HTMLInputElement>(retest, '#bfb-re-pat');
    const reTxt = q<HTMLInputElement>(retest, '#bfb-re-txt');
    const reOut = q(retest, '#bfb-re-out');
    const runReTest = () => {
      const pat = (rePat.value || '').trim();
      const txt = reTxt.value || '';
      if (!pat) {
        reOut.textContent = '测试不会修改现有规则。';
        reOut.style.color = '';
        return;
      }
      const m = pat.match(/^\/(.*)\/([a-z]*)$/);
      // 引擎会拒收的正则，测试器也不能装作能用：否则这里报「命中」，抄进名单却一条都拦不到。
      // 顺带也避免在这里真的去跑它——测试器是 oninput 实时执行的，跑一条灾难性回溯正则就是卡死面板。
      const reject = m && regexRejectReason(m[1]);
      if (reject) {
        reOut.textContent = `无法使用此正则，请修改后重试（${reject}）`;
        reOut.style.color = '#e67e22';
        return;
      }
      const matcher = compileLines([pat]);
      if (matcher.empty) {
        reOut.textContent = m ? '正则语法错误，请检查表达式和标志。' : '归一后关键词为空，请更换关键词。';
        reOut.style.color = '#e74c3c';
        return;
      }
      if (!txt) {
        reOut.textContent = '请输入测试文本。';
        reOut.style.color = '';
        return;
      }
      const hit = textHit(txt, matcher);
      reOut.textContent = hit ? '命中' : '未命中';
      reOut.style.color = hit ? '#1b7a3d' : '#6e6e6e';
    };
    rePat.oninput = runReTest;
    reTxt.oninput = runReTest;
  },
};
