import { watchConfig, CONFIG, isRuleDisabled } from '../../config';
import { cachedCardInfo } from '../../cardinfo';
import { PROCESSED } from '../../constants';
import { queryAllRoots } from '../../dom';
import { compileScopedKeywords, kwHit, lc } from '../../match/normalize';
import { isWhitelisted, ruleVersion } from '../../match/engine';
import { baseModal } from '../confirm';
import { applyLocal, videoAction } from '../local-actions';
import { toast } from '../toast';
import { q } from './ctx';

// 只读已扫描卡片。没有出现在页面中的接口拦截项不纳入估算，也不另取详情。
function samples() {
  return queryAllRoots('[' + PROCESSED + ']', true)
    .slice(0, 200)
    .map(cachedCardInfo)
    .filter((c) => c !== null);
}

export function previewKeywords(lines: string[], cards = samples()) {
  const matcher = compileScopedKeywords(lines);
  if (Object.values(matcher).every((m) => m.empty)) return '';
  const found = cards.filter(
    (c) => kwHit(matcher, 'title', c.title) || kwHit(matcher, 'up', c.up) || kwHit(matcher, 'part', c.partition)
  );
  if (!cards.length) return '暂无可预览的卡片，后续加载时按规则匹配。';
  const titles = found.slice(0, 3).map((c) => '· ' + (c.title || c.up).slice(0, 48));
  return [
    `已识别的 ${cards.length} 张卡片中，${found.length} 张匹配，${found.filter((c) => isWhitelisted(c)).length} 张受白名单保护。`,
    ...titles,
    '仅作预览，未计入搜索豁免和联网条件。',
  ].join('\n');
}

export async function quickRule() {
  const version = ruleVersion;
  const current = watchConfig();
  const cards = samples();
  const result = await baseModal({ title: '添加本地规则' }, (box, submit, cancel) => {
    box.insertAdjacentHTML(
      'beforeend',
      `<div class="bfb-quick">
      <select aria-label="规则类型"><option value="title">屏蔽标题关键词</option>
      <option value="up">屏蔽 UP 主</option><option value="allowUp">放行 UP 主</option></select>
      <input aria-label="规则内容" class="bfb-modal-input" type="text" maxlength="120">
      <div class="bfb-samples"></div><div class="bfb-modal-msg" aria-live="polite"></div>
      <div class="bfb-modal-btns"><button class="bfb-modal-btn ghost">取消</button><button class="bfb-modal-btn">添加</button></div></div>`
    );
    const select = q<HTMLSelectElement>(box, 'select');
    const input = q<HTMLInputElement>(box, 'input');
    const ok = q<HTMLButtonElement>(box, '.bfb-modal-btn:last-child');
    const message = q(box, '.bfb-modal-msg');
    const suggestions = q(box, '.bfb-samples');
    const render = () => {
      const title = select.value === 'title';
      const text = input.value.trim();
      input.placeholder = title ? '输入一个标题关键词' : '输入完整 UP 主名称或 UID';
      ok.disabled = !text;
      if (!text)
        message.textContent = title
          ? '只匹配标题。正则和多条规则可在黑名单中添加。'
          : '纯数字按 UID 识别。放行 UP 主会影响这位作者的所有视频。';
      else if (title) {
        const preview = text.startsWith('/') ? '' : previewKeywords(['title:' + text], cards);
        ok.disabled = !preview;
        message.textContent = preview || '请输入普通关键词。正则请在黑名单中添加。';
      } else {
        const n = cards.filter((c) => (/^\d+$/.test(text) ? c.uid === text : lc(c.up) === lc(text))).length;
        message.textContent = `已识别的卡片中有 ${n} 张匹配该${/^\d+$/.test(text) ? ' UID' : '用户名'}。仅更改本地视频规则。`;
      }
    };
    select.onchange = () => {
      input.value = '';
      suggestions.replaceChildren();
      if (select.value !== 'title') {
        for (const name of [...new Set(cards.map((c) => c.up).filter(Boolean))].slice(0, 5)) {
          const button = document.createElement('button');
          button.textContent = name;
          button.onclick = () => {
            input.value = name;
            render();
          };
          suggestions.append(button);
        }
      }
      render();
      input.focus();
    };
    input.oninput = render;
    q(box, '.ghost').onclick = cancel;
    ok.onclick = submit;
    render();
    return { focus: input, value: () => (ok.disabled ? null : { type: select.value, text: input.value.trim() }) };
  });
  if (!result) return;
  if (!current() || version !== ruleVersion) return toast('规则已变化，请重新预览', 'warn');
  const { type, text } = result;
  if (type === 'title') {
    const value = 'title:' + text;
    if (isRuleDisabled('block.keywords', value)) return toast('该词已停用，请在黑名单中重新启用');
    applyLocal([{ arr: CONFIG.block.keywords, value }], '已添加标题关键词 · ' + text);
  } else {
    videoAction(/^\d+$/.test(text) ? { uid: text } : { up: text }, type === 'up' ? 'up' : 'allowUp');
  }
}
