import { baseModal } from '../confirm';
import { glyph } from '../icons';

type Action = 'toggle' | 'remove';

// 复用面板弹窗的焦点管理、Esc 和点击外部关闭。用户填写的规则始终按纯文本显示。
export function chooseAction(anchor: HTMLElement, label: string, detail: string, off: boolean | undefined, removable: boolean) {
  return baseModal<Action | null>({ title: label, anchor }, (box, submit, cancel) => {
    let result: Action | null = null;
    const close = document.createElement('button');
    close.className = 'chip-close';
    close.innerHTML = glyph('close');
    close.setAttribute('aria-label', '关闭');
    close.onclick = cancel;
    box.append(close);
    if (detail && detail !== label) {
      const sub = document.createElement('div');
      sub.className = 'chip-detail';
      sub.textContent = detail;
      box.append(sub);
    }
    const action = (key: Action, text: string, icon: 'play' | 'pause' | 'trash') => {
      const b = document.createElement('button');
      b.className = 'chip-' + key;
      b.innerHTML = glyph(icon);
      b.append(text);
      b.onclick = () => {
        result = key;
        submit();
      };
      box.append(b);
    };
    if (off !== undefined) action('toggle', off ? '重新启用' : '停用', off ? 'play' : 'pause');
    if (removable) action('remove', '删除', 'trash');
    return { focus: close, value: () => result };
  });
}
