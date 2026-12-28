// 剧本工坊 · 寻到的那一处：翻到了那一页，再把那一格露出来、朱笔圈一圈；寻的是文中的字，就选中那几个字。
// 那一格没摆出来的（太大的一块、程序自记），退到收着它的那一层。
import { parse, format } from '../model/path.js';
import { fold } from '../../core/hanzi.js';

const STAY = 2400;   // 圈留这么久（毫秒）
const away = (x) => { const c = x.closest('.ws-dir, .meta'); return !!c && (!c.matches('.meta') || getComputedStyle(c).display === 'none'); };   // 名录里那一行不算；编号的列平时收着

// 露到眼前（收着它的先展开），朱笔圈一圈
function bring(n, box) {
  for (let d = n.closest('details:not([open])'); d; d = d.closest('details:not([open])')) d.open = true;
  box.scrollIntoView({ block: 'center', inline: 'nearest' });
}
export function circle(box) {
  box.classList.add('ws-here');
  setTimeout(() => box.classList.remove('ws-here'), STAY);
}
// 国师的几处刚落下：摆在眼前的，朱字慢慢收成墨色。list：[{ path, item（整条是新添的） }]
export function dry(main, list) {
  const at = new Set(list.map((x) => x.path)), whole = list.filter((x) => x.item).map((x) => x.path + '.');
  const seen = [...main.querySelectorAll('[data-path], [data-fk]')].filter((n) => { const p = n.dataset.path || n.dataset.fk; return (at.has(p) || whole.some((w) => p.startsWith(w))) && !n.closest('.ws-dir'); });
  for (const n of seen) n.classList.add('ws-dry');
  setTimeout(() => { for (const n of seen) n.classList.remove('ws-dry'); }, STAY);
}
export function ring(n) { if (n) { bring(n, n); circle(n); } }

export function spot(main, at, word = '') {
  let n = null;
  for (let segs = parse(at); segs.length && !n; segs = segs.slice(0, -1)) {
    const p = CSS.escape(format(segs));
    n = [...main.querySelectorAll('[data-fk="' + p + '"], [data-path="' + p + '"]')].find((x) => !away(x)) || null;
  }
  if (!n) return;
  const box = n.matches('details') ? n.querySelector('summary') : n.matches('.ws-f.block') ? n.querySelector('.ws-bh') : n.closest('.ws-f:not(.block), .ws-mini, .ws-lines > li, td') || n;
  bring(n, box);
  const f = word && (n.matches('textarea, input') ? n : n.querySelector('textarea, input')), i = f ? fold(f.value).indexOf(word) : -1;
  if (i >= 0) {
    f.setSelectionRange(i, i + word.length);
    f.focus();   // 长文自己也滚到选中的那几个字
  }
  if (!n.closest('.ws-prose')) circle(box);   // 整幅的笺，圈它没有意思
}
