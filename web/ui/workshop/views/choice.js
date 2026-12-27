// 剧本工坊 · 有定数的：几样里取一样，短的几样都写着，取哪个圈哪个；多的点开成一排竖签，自右往左，抽哪支是哪支。
// 可以取好几样的（管哪几处、开哪几类朝议），一样样全写着，取的圈上，再点一下就去圈。
// 运行时认得的几样写在 model/help.js；原卷写着别的值照留（头一支，注「原写」），要写单子以外的走「自填」。
import { h } from '../../core/dom.js';
import { format } from '../model/path.js';
import { valueName } from '../model/naming.js';
import { choiceLabel } from '../model/help.js';
import { wideOf, ringOf } from '../model/layout.js';
import { slip } from './slip.js';
import { say, textEditor } from './fields.js';

export const ROW = 14;          // 竖签一排至多几支，再多分作几排
const FEW = 4, SHORT = 10;      // 不过四样、合起来不过十个字的，都写出来

let circled = '';   // 正圈的是哪一格：圈只在落笔那一下画出来，换条目、翻页时已圈的不再一齐重画一遍

// 都写着，圈一个。words：[[值, 词]…]
function circles(ctx, segs, words, cur, cls = '') {
  const label = say(ctx, segs, '改'), path = format(segs);
  const circle = (v) => {
    if (v === cur || ctx.doc.get(segs) === v) return;
    circled = path;
    ctx.focus?.(path);   // 写稿当即重画这一页，键盘落回圈着的那个字
    ctx.doc.set(segs, v, label);
    circled = '';
  };
  const none = !words.some(([v]) => v === cur);
  return h('span.ws-tg' + cls, words.map(([v, text], i) => {
    const on = v === cur;
    return h('button' + ringOf(text) + (on ? '.on' + (circled === path ? '.now' : '') : ''), { type: 'button', 'aria-pressed': String(on), dataset: on || (none && !i) ? { fk: path } : null, onclick: () => circle(v) }, text);
  }));
}

// 可以取好几样的：options 全写着，取的圈上，再点去圈；单子以外的也照圈着写。添进去按 options 的次序站。
// 圈一下不重画这一页，自己换圈；paint(取了哪几样) 另叫一声，表格里那一格好跟着改字
export function manyEditor(ctx, segs, options, paint = null) {
  const path = format(segs), label = say(ctx, segs, '改'), origin = path + '#many', keys = !!(ctx.ui && ctx.ui.keys);
  const now = () => ctx.doc.get(segs) || [];
  const own = now().filter((v) => !options.some(([x]) => x === v)).map((v) => [v, valueName(ctx.doc.scenario, segs, v) || String(v)]);
  const all = options.concat(own), rank = (v) => all.findIndex(([x]) => x === v);
  const flip = (v, b) => {
    const cur = now(), on = !cur.includes(v), at = cur.findIndex((x) => rank(x) > rank(v));
    ctx.doc.set(segs, on ? cur.toSpliced(at < 0 ? cur.length : at, 0, v) : cur.filter((x) => x !== v), label, { origin });
    b.classList.toggle('on', on);
    b.classList.toggle('now', on);
    b.setAttribute('aria-pressed', String(on));
    paint?.(now());
  };
  return h('span.ws-tg.many', all.map(([v, name], i) => {
    const on = now().includes(v), text = keys && v !== name ? name + ' · ' + v : name;
    const b = h('button' + ringOf(text) + (on ? '.on' : ''), { type: 'button', 'aria-pressed': String(on), dataset: i || paint ? null : { fk: path }, onclick: () => flip(v, b) }, text);
    return b;
  }));
}

export const boolEditor = (ctx, segs, value) => circles(ctx, segs, [[true, '是'], [false, '否']], !!value, '.yn');

// 一排竖签。options：[[值, 名, 小字]…]；own：末一支「自填」，不给就没有
export function lots(options, cur, pick, own = null) {
  const n = options.length + (own ? 1 : 0), per = Math.ceil(n / Math.ceil(n / ROW));
  const lot = (cls, on, onclick, ...text) => h('button.ws-lot' + cls + (on ? '.on' : ''), { type: 'button', role: 'option', 'aria-selected': String(on), onclick }, text);
  const all = options.map(([v, name, small]) => lot('', v === cur, () => pick(v), name, small ? h('small', small) : null)).concat(own ? lot('.own', false, own, '自填') : []);
  all.forEach((b, i) => { b.classList.toggle('end', (i + 1) % per === 0); b.classList.toggle('low', i >= per); });
  const turn = (e) => {
    const i = all.indexOf(document.activeElement);
    const to = { ArrowLeft: i + 1, ArrowRight: i - 1, ArrowDown: i + (n > per ? per : 1), ArrowUp: i - (n > per ? per : 1), Home: 0, End: n - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    all[Math.max(0, Math.min(n - 1, to))].focus();
  };
  return { body: h('div.ws-lots', { role: 'listbox', '--per': String(per), onkeydown: turn }, all), focus: all[Math.max(0, options.findIndex(([v]) => v === cur))] };
}

// roomy：这一格宽敞（一项占半栏的），短的几样就都写出来；表格里、并在一行的几样里仍是点开挑
export function choiceEditor(ctx, segs, value, key, help, { roomy = false } = {}) {
  const path = format(segs);
  const cur = value == null ? '' : String(value);
  const keys = !!(ctx.ui && ctx.ui.keys);
  const words = help.options.map(([v, l]) => [v, keys && v !== l ? l + ' · ' + v : l]);
  const listed = words.some(([v]) => v === cur);
  const twin = !listed && help.alias ? words.find(([v]) => v === help.alias[cur]) || null : null;   // 与单子上哪一样同义（「君主」即一方之主）：圈着那一样，不另列
  const named = choiceLabel(help, cur, valueName(ctx.doc.scenario, segs, cur));
  if (roomy && !keys && (listed || twin || !cur) && words.length <= FEW && words.reduce((n, [, l]) => n + wideOf(l), 0) <= SHORT) return circles(ctx, segs, words, twin ? twin[0] : cur);
  const face = h('button.ws-in.ws-link.ws-sel', { type: 'button', title: twin ? '原写「' + cur + '」，与「' + twin[1] + '」是一回事' : null, 'aria-haspopup': 'listbox', dataset: { fk: path } }, h('span' + (cur ? '' : '.ws-ph'), cur ? (listed ? words.find(([v]) => v === cur)[1] : named) : '未选'));
  const s = slip(face, (close) => lots(listed || twin || !cur ? words : [[cur, named]].concat(words), twin ? twin[0] : cur,
    (v) => { close(true); if (v !== cur && !(twin && v === twin[0])) { ctx.focus?.(path); ctx.doc.set(segs, v, say(ctx, segs, '改')); } },
    words.some(([v]) => v === 'custom') ? null : () => {   // 单子上有「自定」的，另有一格写自定的内容；这里自填的字，运行时认不得
      close();
      const cell = s.el.parentNode;
      s.el.replaceWith(textEditor(ctx, segs, listed ? '' : cur, key));
      cell.querySelector('[data-fk="' + CSS.escape(path) + '"]')?.focus();
    }), { cls: '.rack' });
  return s.el;
}
