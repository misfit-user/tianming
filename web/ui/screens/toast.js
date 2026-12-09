// 提示条：内核的 toast 一律改成一张纸签，从顶上淡入、按字数与轻重留足阅读时长（报错／中断长留、悬停暂停、可点关闭与划选），同一句话连发只留一张。
// 内核话里夹的阿拉伯数字照记数设置写；程序报错的英文原话换成中文（core/plain.js）。
import { h } from '../core/dom.js';
import { numText } from '../core/numerals.js';
import { plainError } from '../core/plain.js';

const ERR_RE = /回合中断|回合处理出错|失败|出错|超时|不可达|中断|故障|错误|超限|无效|已过期|余额不足|欠费|拒绝访问|限速|跨域|CORS|⚠|✕|未成|未能/i;

export function isErrorToast(text) {
  return ERR_RE.test(String(text || ''));
}

export function toastDurationMs(text, err = isErrorToast(text)) {
  const len = String(text || '').length;
  if (err) return Math.max(12000, Math.min(24000, 8000 + len * 90));
  return Math.max(4200, Math.min(8500, 2600 + len * 55));
}

export function installToasts(root, game) {
  const box = h('div.toasts');
  root.append(box);
  const recent = new Map();
  game.on('kernel:toast', ({ text }) => {
    if (!text) return;
    const raw = String(text);
    const now = performance.now();
    if (recent.has(raw) && now - recent.get(raw) < 2500) return;
    recent.set(raw, now);
    const shown = numText(plainError(raw));
    const err = isErrorToast(raw) || isErrorToast(shown);
    const duration = toastDurationMs(shown, err);

    let timer = null;
    let remaining = duration;
    let startedAt = 0;
    let dismissed = false;
    let paused = false;

    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      if (timer) { clearTimeout(timer); timer = null; }
      slip.classList.add('out');
      setTimeout(() => slip.remove(), 280);
    };
    const resume = () => {
      if (dismissed || !paused) return;
      paused = false;
      startedAt = performance.now();
      timer = setTimeout(dismiss, Math.max(1200, remaining));
    };
    const pause = () => {
      if (dismissed || paused) return;
      paused = true;
      if (timer) { clearTimeout(timer); timer = null; }
      remaining = Math.max(1200, remaining - (performance.now() - startedAt));
    };

    const closeBtn = err ? h('button.toast-close', { type: 'button', 'aria-label': '关闭提示', title: '关闭', onclick: dismiss }, '×') : null;
    const slip = h('div' + (err ? '.err' : ''), {
      role: err ? 'alert' : 'status',
      onmouseenter: pause,
      onmouseleave: resume,
      onfocusin: pause,
      onfocusout: resume
    }, h('span.toast-text', shown), closeBtn);

    box.append(slip);
    startedAt = performance.now();
    timer = setTimeout(dismiss, remaining);

    while (box.children.length > 4) {
      const victim = [...box.children].find((el) => el !== slip && !el.classList.contains('err')) || box.firstChild;
      if (victim && victim !== slip) victim.remove();
      else break;
    }
  });
}
