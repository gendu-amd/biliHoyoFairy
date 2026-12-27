// 样式化弹窗：替代原生 confirm()/prompt()，与面板同风格。支持键盘（Esc 取消 / Enter 确认）、点击遮罩取消、
// 危险操作默认聚焦「取消」。挂在 document.body（与 toast/panel 同级，样式由 GM_addStyle 提供，含暗色）。
interface ConfirmOpts {
  anchor?: HTMLElement;
  title?: string;
  okText?: string;
  cancelText?: string;
  danger?: boolean;
}
interface PromptOpts extends ConfirmOpts {
  placeholder?: string;
  value?: string;
}

// 当前打开的弹窗（同一时刻只允许一个）。叠加打开新弹窗时，先把旧的按「取消」收掉——
// 移除其 keydown 监听并 resolve(null)，杜绝监听器泄漏与 Promise 永久悬空。
let current: { close: () => void } | null = null;

// 通用底座：统一处理遮罩/键盘/焦点/清理/叠加；fill() 负责往弹窗里塞正文+按钮并返回取值器与初始焦点。
// 结果：确定 → fill 的 value()；取消/Esc/点遮罩 → null。
export function baseModal<T>(
  opts: ConfirmOpts,
  fill: (box: HTMLElement, submit: () => void, cancel: () => void) => { focus?: HTMLElement; value: () => T }
): Promise<T | null> {
  return new Promise((resolve) => {
    if (current) current.close(); // 叠加：先收掉旧弹窗（移除监听 + resolve(null)）
    const previous = document.activeElement;
    const back = document.createElement('div');
    back.className = 'bfb-modal-back';
    const box = document.createElement('div');
    box.className = 'bfb-modal' + (opts.danger ? ' danger' : '');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    const title = document.createElement('div');
    title.className = 'bfb-modal-title';
    title.textContent = opts.title || '确认操作';
    box.setAttribute('aria-label', title.textContent);
    box.appendChild(title);

    let done = false;
    const ctl = { close: () => settle(null) };
    const settle = (v: T | null) => {
      if (done) return;
      done = true;
      document.removeEventListener('keydown', onKey, true);
      back.remove();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({preventScroll:true});
      if (current === ctl) current = null;
      resolve(v);
    };
    let valueGetter: () => T = () => null as unknown as T;
    const submit = () => settle(valueGetter());
    const cancel = () => settle(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return;
      e.stopPropagation();
      if (e.key === 'Tab') {
        const items = Array.from(box.querySelectorAll<HTMLElement>('input:enabled,button:enabled,select:enabled'));
        const i = items.indexOf(document.activeElement as HTMLElement);
        e.preventDefault();
        items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length]?.focus();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        cancel();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const el = document.activeElement;
        if (el instanceof HTMLButtonElement && box.contains(el)) el.click();
        else if (!opts.danger && !(el instanceof HTMLSelectElement) && box.contains(el)) submit();
      }
    };

    const filled = fill(box, submit, cancel);
    valueGetter = filled.value;
    back.appendChild(box);
    (document.body || document.documentElement).appendChild(back);
    current = ctl;
    back.onclick = (e) => {
      if (e.target === back) cancel(); // 点遮罩（非弹窗本体）= 取消
    };
    document.addEventListener('keydown', onKey, true);
    if (opts.anchor) {
      back.classList.add('bfb-anchored');
      const r = opts.anchor.getBoundingClientRect();
      const gap = 6;
      const below = r.bottom + gap;
      const top = below + box.offsetHeight <= innerHeight - gap ? below : r.top - gap - box.offsetHeight;
      box.style.left = Math.max(gap, Math.min(r.left, innerWidth - box.offsetWidth - gap)) + 'px';
      box.style.top = Math.max(gap, Math.min(top, innerHeight - box.offsetHeight - gap)) + 'px';
    }
    (filled.focus || box).focus();
  });
}

function mkBtns(opts: ConfirmOpts, submit: () => void, cancel: () => void): { btns: HTMLElement; ok: HTMLElement } {
  const btns = document.createElement('div');
  btns.className = 'bfb-modal-btns';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'bfb-modal-btn ghost';
  cancelBtn.textContent = opts.cancelText || '取消';
  cancelBtn.onclick = cancel;
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'bfb-modal-btn' + (opts.danger ? ' danger' : '');
  ok.textContent = opts.okText || '确定';
  ok.onclick = submit;
  btns.append(cancelBtn, ok);
  return { btns, ok: opts.danger ? cancelBtn : ok };
}

export function confirmModal(message: string, opts: ConfirmOpts = {}): Promise<boolean> {
  return baseModal<boolean>(opts, (box, submit, cancel) => {
    const msg = document.createElement('div');
    msg.className = 'bfb-modal-msg';
    msg.textContent = message; // textContent：防注入；换行靠 CSS white-space:pre-line 呈现
    box.appendChild(msg);
    const { btns, ok } = mkBtns(opts, submit, cancel);
    box.appendChild(btns);
    return { focus: ok, value: () => true };
  }).then((v) => v === true);
}

// 样式化输入弹窗：返回输入字符串；取消/Esc/遮罩 → null。
export function promptModal(message: string, opts: PromptOpts = {}): Promise<string | null> {
  return baseModal<string>(opts, (box, submit, cancel) => {
    const msg = document.createElement('div');
    msg.className = 'bfb-modal-msg';
    msg.textContent = message;
    box.appendChild(msg);
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'bfb-modal-input';
    if (opts.placeholder) input.placeholder = opts.placeholder;
    if (opts.value) input.value = opts.value;
    box.appendChild(input);
    const { btns } = mkBtns(opts, submit, cancel);
    box.appendChild(btns);
    return { focus: input, value: () => input.value };
  });
}

// 返回原始对象的子集，不能从可编辑的页面文本或属性读回 UID。
export function chooseAccounts<T extends { uid: string | number; name?: string; source?: string }>(
  targets: T[], note: string
): Promise<T[] | null> {
  return baseModal<T[]>({title:'确认账号拉黑', danger:true}, (box, submit, cancel) => {
    const msg = document.createElement('div');
    msg.className = 'bfb-modal-msg';
    msg.textContent = note;
    const list = document.createElement('div');
    list.className = 'bfb-targets';
    const boxes = targets.map(t => {
      const row = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.checked = true;
      row.append(check, ' ' + (t.name || '') + '  UID ' + t.uid + ' · ' + t.source);
      list.append(row);
      return check;
    });
    const selected = () => targets.filter((_, i) => boxes[i].checked);
    const {btns, ok} = mkBtns({danger:true}, submit, cancel);
    const apply = btns.lastElementChild as HTMLButtonElement;
    const update = () => {
      const count = selected().length;
      apply.disabled = !count;
      apply.textContent = '拉黑 ' + count + ' 人';
    };
    list.onchange = update;
    update();
    box.append(msg, list, btns);
    return {focus:ok, value:selected};
  });
}

// 从卡片直接发起的联合投稿拉黑没有常驻面板，提供同样可停止的进度。
export function accountProgress(total: number, stop: () => void) {
  const message = document.createElement('div');
  message.className = 'bfb-modal-msg';
  message.setAttribute('role', 'status');
  const update = (done: number, paused: boolean) => {
    message.textContent = (paused ? '风控暂停' : '拉黑中') + ' · ' + done + ' / ' + total;
  };
  update(0, false);
  let finish: () => void = () => {};
  baseModal<boolean>({title:'联合投稿账号'}, (box, submit, cancel) => {
    finish = submit;
    const button = document.createElement('button');
    button.className = 'bfb-modal-btn ghost';
    button.textContent = '停止后续请求';
    button.onclick = cancel;
    box.append(message, button);
    return {focus:button, value:() => true};
  }).then(completed => { if (!completed) stop(); });
  return {update,close:finish};
}
