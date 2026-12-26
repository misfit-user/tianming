// 国师席 · 记事里的专名：国师说的、你说过的，凡这一卷里有的人、方、地、官、兵，名下一道线——指着看是谁，按下去主案就翻到那一条。
// 认名字照 model/names.js。一轮做完的话照它那份草稿认（刚添的人也认得），按的时候稿子里还没有，就说还没落笔。
import { h } from '../../core/dom.js';

// 这几样里的字不画线：代码、钮、勾得的一行（按它是勾），折子（条目自有「看」）、一排钮、挂着的图、服务商的原话
const TAGS = /^(?:CODE|PRE|BUTTON|LABEL|TEXTAREA|INPUT|SUMMARY|U|SVG|H4)$/i;
const BOXES = ['ag-folio', 'ag-landed', 'ag-acts', 'ag-chips', 'ag-tus', 'ag-raw', 'ag-url'];

// o：{ book() 眼下这一卷的名册（没开卷的为 null）, go(路径), gone(名字)（稿子里已没有了） }
export function createNamed(o) {
  const who = (f) => (f.places.length > 1 ? '同名 ' + f.places.length + ' 处：' : '') + f.places.slice(0, 3).map((p) => [p.kind, p.sub].filter(Boolean).join(' · ')).join('；');
  // 去哪儿到按的时候再认：说完话稿子又改过，序号会挪
  const go = (name, picks) => { const book = o.book(), f = book && book.find(name, picks)[0]; if (f && f.text === name) o.go(f.places[0].rows[0].segs); else o.gone(name); };
  const line = (f, picks) => h('u.ag-ming', { title: who(f), onclick: (e) => { e.preventDefault(); e.stopPropagation(); go(f.text, picks); } }, f.text);

  // 一截话 → 几段：字，与带线的名
  function dress(text, picks = [], book = o.book()) {
    const out = [];
    let i = 0;
    for (const f of book ? book.find(text, picks) : []) { out.push(text.slice(i, f.at), line(f, picks)); i = f.at + f.text.length; }
    return out.concat(text.slice(i)).filter((x) => x !== '');
  }
  // 已摆好的一张卡、一段话：里头的字逐处认过
  function walk(el, book = o.book()) {
    if (!book) return el;
    (function visit(n) {
      for (const c of [...n.childNodes]) {
        if (c.nodeType === 3) { const bits = dress(c.data, [], book); if (bits.length > 1 || typeof bits[0] === 'object') c.replaceWith(...bits); }
        else if (c.nodeType === 1 && !TAGS.test(c.tagName) && !BOXES.some((x) => c.classList.contains(x))) visit(c);
      }
    })(el);
    return el;
  }
  return { dress, walk };
}
