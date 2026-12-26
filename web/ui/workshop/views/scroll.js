// 剧本工坊的展卷（kit 的 juan）。卷挂在工作台外头，工作台的样式够不着：记一笔 .ws-juan，键盘焦点、选字、减少动效都凭它（workshop.css）；
// 一问一答的小卷（内容是 .ws-form 的）再记 .ask：卷脚当先那枚牙牌朱底，展开了键盘落在它上头，回车就应，Esc 就罢。
// 不用「卷里有没有 .ws- 开头的东西」来认：那样写，页上随便改一个类名，浏览器都要把整页的样式重算一遍
import { juan } from '../../kit/index.js';

const STOPS = 'a[href], button, input, select, textarea, summary, [tabindex]';

export function unroll(o) {
  const from = document.activeElement;
  const j = juan(Object.assign({}, o, { onClosing(why) {
    if (from && from.isConnected) from.focus({ preventScroll: true });   // 收了卷，回到开卷之前的那一处
    o.onClosing?.(why);
  } }));
  const el = j.el, ask = o.content.classList.contains('ws-form');
  el.classList.add('ws-juan');
  el.tabIndex = -1;
  el.focus({ preventScroll: true });
  if (ask) {
    el.classList.add('ask');
    setTimeout(() => { if (!j.closing) el.querySelector('footer .q-yapai')?.focus({ preventScroll: true }); }, 360);
  }
  // 卷展着，Tab 只在卷里走：到头了绕回去
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const all = [...el.querySelectorAll(STOPS)].filter((n) => n.tabIndex >= 0 && !n.disabled && n.getClientRects().length), at = document.activeElement;
    const [first, last] = [all[0], all[all.length - 1]];
    if (!first || !(e.shiftKey ? at === first || at === el : at === last)) return;
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  });
  return j;
}
