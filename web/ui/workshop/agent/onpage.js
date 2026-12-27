// 国师席 · 稿上见改：折子等着取舍的时候，国师动到的几处先用朱笔写在稿本原处——墨字一个不动，改成什么写在它底下，前头一枚勾，
// 与折子上的是同一枚。落了、放弃了，朱字就抹去。哪一处动在稿上的哪儿，凭条目是谁来认（其间增删过别的也对得上）；
// 摆在哪一格底下，稿本各处画到自己时来问（ctx.yi）。舆图的几笔另有图上的圈（onmap.js），这里只记个数。
import { h } from '../../core/dom.js';
import { format, get } from '../model/path.js';
import { relocate, relocateAll, sameValue } from '../model/align.js';
import { placeOf } from '../model/catalog.js';
import { isShort } from '../model/bundles.js';
import { compareText } from '../model/folio.js';
import { isPicture } from '../model/pictures.js';
import { groupsOf } from './mapwork.js';
import { valuesOf } from './values.js';
import { doubtLine, whyOf } from './items.js';

// 凭什么在稿上认出这一处：添的认它进哪一列、哪一条（自己还没有），别的认它自己
const perch = (d) => (d.type === 'added' ? { segs: d.at.segs.slice(0, -1), keys: d.at.keys.slice(0, -1) } : d.at);

// o：{ work（mapwork.js 的 layOut）, off（Set：舍掉的第几处，见 sheet.js）, doubts(hunk) → [{ label, reason }], turn(翻到哪, 写进稿子的字)（翻开案头那一份）, doc()（工作本）,
//      live()（这份折子还作不作数）, take(idxs, on)（勾了） }
// → { face()（重画主案时要的一份，各处拿它写朱字；不作数了 → null）, touch()（有人在勾、在写：摆着的跟上）,
//     tally(tops)（这几个顶层键里动到几处：{ n：取了的, of } | null）, seat(idx)（那一处翻到哪儿看，外壳的 navigate 认；认不着 → null） }
export function createOnPage({ work, off, doubts = () => [], turn = null, doc, live, take }) {
  // 一处：{ g, row（mapwork.js 的 groupsOf）, id（要添的一条在名录里的代称）, segs（眼下在稿上的哪儿；添的是它进的那一列）, seated }
  const spots = groupsOf(work).flatMap((g) => g.rows.map((row) => ({ g, row, id: '+' + row.idx, segs: [], seated: false })));
  const on = (s) => !off.has(s.row.idx);
  const fresh = (s) => s.row.type === 'added' && !!s.row.hunk.item;

  // ---------- 认座 ----------
  let seen = -1, book = null;
  function index() {
    if (!live()) return null;
    const { scenario: sc, revision } = doc();
    if (seen === revision) return book;
    seen = revision;
    book = { at: new Map(), adds: new Map(), news: new Map(), under: new Map() };
    const put = (m, k, s) => { if (m.has(k)) m.get(k).push(s); else m.set(k, [s]); };
    const mine = spots.filter((s) => !s.g.atlas), found = relocateAll(sc, mine.map((s) => perch(s.row.hunk)));
    mine.forEach((s, i) => {
      const d = s.row.hunk, segs = found[i];
      s.seated = segs.length === perch(d).segs.length;
      if (!s.seated) return;
      if (fresh(s)) { s.segs = segs; put(book.adds, format(segs), s); }
      else {
        s.segs = d.type === 'added' ? segs.concat(d.at.segs[segs.length]) : segs;
        if (d.type === 'added') put(book.news, format(segs), s);
        book.at.set(format(s.segs), s);
      }
      for (let n = 1; n <= s.segs.length; n++) put(book.under, format(s.segs.slice(0, n)), s);
    });
    for (const s of spots) if (s.g.atlas) put(book.under, s.g.top, s);
    return book;
  }
  // 这一处眼下：'same' 稿上已经是那个样子了；'clash' 折子上来以后有人改过它，照落会撞上；其余 ''。
  // 折子上的改前是随着图改过以后的，稿上的是图还没动的：两样都算没人动过
  function stateOf(s) {
    const d = s.row.hunk;
    if (d.type === 'order' || fresh(s)) return '';
    const now = get(doc().scenario, s.segs);
    if (sameValue(now, d.after)) return 'same';
    if (sameValue(now, d.before)) return '';
    const was = work.seen === work.base ? [] : relocate(work.base, d.at);
    return was.length === d.at.segs.length && sameValue(now, get(work.base, was)) ? '' : 'clash';
  }

  // ---------- 朱字 ----------
  // 摆出来的每一样怎么跟上取舍与手改；离了页的不再管
  let painted = [];
  const bind = (el, paint) => { painted.push([el, paint]); paint(); return el; };
  const touch = () => { painted = painted.filter(([el]) => el.isConnected); for (const [, paint] of painted) paint(); };

  const tick = (s) => {
    const box = h('input.ws-ck', { type: 'checkbox', 'aria-label': '取这一处：' + s.row.label, onclick: (e) => { e.stopPropagation(); take(s.row.idxs, box.checked); } });
    return bind(box, () => { box.checked = on(s); });
  };
  // 墨字底下的一行：勾、改成什么；成段的另起一块，只有勾管取舍。inline：表里、并排的一格里，总是一行
  function line(s, { inline = false } = {}) {
    const { type, hunk } = s.row, say = type === 'removed' ? (inline ? '删去' : hunk.item ? '删去这一条' : '删去这一项') : inline && fresh(s) ? '拟添' : '';
    const v = say ? { el: h('span.ag-rv', h('ins', say)) } : valuesOf(s.row, null, true), block = !!v.block && !inline;
    const clash = h('small.ws-yi-no', '其间你改过这里，照落会撞上');
    const el = h((block ? 'div' : 'label') + '.ws-yi' + (block ? '.block' : inline ? '.inline' : ''), tick(s), h(block ? 'div' : 'span', v.el, clash, inline ? null : whyOf(s.row, { turn }), doubtLine(doubts(s.row.hunk))));
    return bind(el, () => { const st = stateOf(s); el.hidden = st === 'same'; clash.hidden = st !== 'clash'; el.classList.toggle('off', !on(s)); });
  }
  // 要换掉的墨字：短的划一道细朱线；成段的整个重写了，墨色淡下去（图也是）；只动了几个字的，底下的朱字里逐字标着，墨字不动
  function strike(el, s) {
    const { type, list, before: was, after: now } = s.row, text = typeof was === 'string' && !isShort(was);
    const cls = isPicture(was) ? 'dan' : type === 'removed' ? 'qu' : list || was === undefined || (text && compareText(was, String(now ?? '')).kind === 'edit') ? '' : text ? 'dan' : isShort(was) ? 'qu' : '';
    return cls ? bind(el, () => el.classList.toggle(cls, on(s) && !stateOf(s))) : el;
  }
  // 要添的一整条：不取它，字淡下去
  const fade = (el, s) => bind(el, () => el.classList.toggle('off', !on(s)));
  // 名旁、题旁、章名旁记的数：取了几处；一处都没取的淡下去。say：怎么说
  function count(list, say = String) {
    if (!list.length) return null;
    const el = h('em.ws-yn');
    return bind(el, () => { const n = list.filter(on).length; el.textContent = say(n || list.length); el.classList.toggle('off', !n); });
  }

  function face() {
    painted = [];
    const b = index();
    return b && {
      at: (segs) => b.at.get(format(segs)) || null,          // 正是这一格的那一处
      under: (segs) => b.under.get(format(segs)) || [],      // 这一格连同里头的几处
      adds: (segs) => b.adds.get(format(segs)) || [],        // 要往这一列里添的几条
      news: (segs) => b.news.get(format(segs)) || [],        // 要给这一条添的几项
      // 连同要添的几项：原来没有这一项的，也有一格写朱字
      full(segs, obj) {
        const more = (b.news.get(format(segs)) || []).filter((s) => !(s.segs[s.segs.length - 1] in obj));
        return more.length ? Object.assign({}, obj, Object.fromEntries(more.map((s) => [s.segs[s.segs.length - 1], s.row.hunk.after]))) : obj;
      },
      tick, line, strike, fade, count, doubt: (s) => doubtLine(doubts(s.row.hunk)), why: (s) => whyOf(s.row, { turn })
    };
  }
  function tally(tops) {
    const b = index(), list = b ? tops.flatMap((k) => b.under.get(k) || []) : [];
    return list.length ? { n: list.filter(on).length, of: list.length } : null;
  }
  function seat(idx) {
    const s = index() && spots.find((x) => x.row.idx === idx);
    if (!s || !s.seated) return null;
    const go = placeOf(s.segs);
    if (!fresh(s)) return go;
    // 要添的一条：名录上的那一行（套在里头的，它所在的那一块里）
    return Object.assign(go, { at: format(s.segs) + '.' + s.id }, go.sel ? null : { sel: [s.segs[0] === 'adminHierarchy' ? ['adminHierarchy'] : s.segs, s.id] });
  }
  return { face, touch, tally, seat };
}
