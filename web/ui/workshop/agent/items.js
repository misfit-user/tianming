// 国师席 · 折子上一件一件怎么画：一条改动一行、几处一组、改法一致的一捆、整条添删的一张小传（怎么并、怎么分章见 model/bundles.js，两截怎么画见 values.js）。
// 折子（sheet.js）与改动账（ledger.js）同用：折子上每件前头有一枚勾，账上只看不勾。
import { h } from '../../core/dom.js';
import { valuesOf, entryBody, linkBtn, signed, word } from './values.js';
import { badge, colorOf } from '../views/face.js';

const CHIPS = 18;     // 一捆先列这么多枚，余的点开再看
const HEADED = 3;     // 过了这么多件、又不止一章，才立章名
const CROWDED = 8;    // 过了这么多件，几处一组的先收着
const CARDS = 3;      // 新添的过了这么多条，小传先收着

// 一件的架子：一枚勾（可缺）、一截名目（点名目也是勾），右端是「看」；底下的占名目那一栏
export const item = (cls, box, name, see, ...body) => h('div.ag-it' + cls, h(box ? 'label' : 'span.ag-row', box, h('span.ag-nm', name)), see, body);

// chapters：bundles.js 的 chaptersOf。o：{ tick(rows, title) → 勾 | null, doubts(hunk) → [{ label, reason }], look(pos) → 「看」那枚钮 | null,
//   circle(rows) → 图上的几处圈出来看的那枚「看」| null, point(rows)（指着图上的哪几条；[]：没指着） }
// → { els（一章一块）, gist（总起来的几句）, count（几件）, find(idx) → 图上那一条画在哪儿（收着的先展开） | null }
export function drawChapters(chapters, { tick = () => null, doubts = () => [], look = () => null, circle = () => null, point = null } = {}) {
  const units = chapters.flatMap((c) => c.units), headed = chapters.length > 1 && units.length > HEADED;
  const crowded = units.length > CROWDED, brief = units.filter((u) => u.kind === 'entry' && u.g.status === 'added').length > CARDS;

  // 国师自己标了没把握的：缘由写在跟前，不藏在悬停里
  function doubtsOn(rows, name) {
    const list = rows.flatMap((r) => doubts(r.hunk).map((u) => ({ who: name ? name(r) : '', ...u })));
    return list.length ? h('p.ag-doubt', h('em', '待核'), list.slice(0, 4).map((u) => [u.who, u.label].filter(Boolean).join(' ') + (u.who || u.label ? '：' : '') + (u.reason || '国师自己标了没把握')).join('；') + (list.length > 4 ? '；等 ' + list.length + ' 处' : '')) : null;
  }
  const seen = (g, rows) => (g.atlas ? circle(rows) : look(g.pos));
  // 图上的一条画在折子上哪儿（open：先把收着它的展开）；指着它，图上那一处亮起来。还没画出来的先记怎么展开（later）
  const drawn = new Map();
  function onMap(r, el, open) {
    if (r.type !== 'atlas') return el;
    drawn.set(r.idx, () => { open?.(); return el; });
    if (point) { el.addEventListener('pointerenter', () => point([r])); el.addEventListener('pointerleave', () => point([])); }
    return el;
  }
  const later = (rows, open) => { for (const r of rows) if (r.type === 'atlas' && !drawn.has(r.idx)) drawn.set(r.idx, () => { open(); return drawn.get(r.idx)(); }); };
  // 名目：叫什么、是什么（套在里头的说在谁名下；立了章名的，与章同名的那一类不必再说）
  const nameOf = (g, title) => [h('b', g.entity ? g.name : g.title), g.atlas ? (headed ? null : h('small', '舆图')) : g.entity ? (g.of ? h('small', g.of) : headed && g.noun === title ? null : h('small', g.noun)) : null];

  function row(r) {
    const v = valuesOf(r), box = tick([r]), label = h('span.ag-rl', r.label);
    return h('div.ag-r' + (v.block ? '.block' : ''), h(box ? 'label' : 'span.ag-row', box, label), v.el, doubtsOn([r]));
  }
  function single(u, title) {
    const { g } = u, r = u.rows[0].row, v = valuesOf(r), field = r.label === '整条' ? null : h('span.ag-rl', r.label);
    return onMap(r, item('.single', tick([r]), [nameOf(g, title), field, v.block ? null : v.el], seen(g, [r]), v.block ? v.el : null, doubtsOn([r])));
  }
  function group(u, title) {
    const { g } = u, rows = u.rows.map((x) => x.row), box = h('div.ag-rows', { hidden: true });
    const gist = rows.slice(0, 4).map((r) => r.label).join('、') + (rows.length > 4 ? ' 等' : '') + ' ' + rows.length + ' 处';
    const flip = linkBtn('', '', () => toggle(box.hidden), '.ag-flip');
    const toggle = (on) => { if (on && !box.childElementCount) box.append(...rows.map((r) => onMap(r, row(r), () => toggle(true)))); box.hidden = !on; flip.textContent = on ? '收起' : gist; flip.classList.toggle('on', on); };
    const short = !crowded && rows.length <= CHIPS / 2;
    toggle(short);
    later(rows, () => toggle(true));
    flip.hidden = short;
    return item('.group', tick(rows), nameOf(g, title), seen(g, rows), box, flip, short ? null : doubtsOn(rows));
  }
  const HOW = { same: (u) => [h('s', word(u.before)), h('ins', word(u.after))], to: (u) => ['一律改为 ', h('ins.on', word(u.after))], by: (u) => ['一律 ', h('ins.on', signed(u.by))],
    list: (u) => [u.after ? ['都添 ', h('ins.on', word(u.after))] : null, u.before ? ['都去 ', h('s', word(u.before))] : null], drop: () => ['都去掉'], each: () => [] };
  function bundle(u) {
    const rows = u.rows.map((x) => x.row), n = rows.length, who = u.noun === '人物', count = n + (who ? ' 人' : u.atlas || u.noun === '区划' ? ' 处' : ' 条');
    const chip = ({ g, row: r }) => {
      const box = tick([r]), sure = !doubts(r.hunk).length;
      const tail = u.how === 'each' || u.how === 'by' ? [h('s', word(r.before)), h('ins', word(r.after))] : (u.how === 'to' || u.how === 'drop') && r.before !== undefined ? h('s', word(r.before)) : null;
      return onMap(r, h((box ? 'label' : 'span') + '.ag-pl' + (sure ? '' : '.shaky'), { title: box ? '勾去就不改这一' + (who ? '位' : '处') : null }, box, h('span', g.name), tail));
    };
    const more = n > CHIPS ? linkBtn('全部 ' + n + (who ? ' 人' : ' 处'), '把余下的 ' + (n - CHIPS) + ' 枚也列出来', () => { more.replaceWith(...u.rows.slice(CHIPS).map(chip)); }) : null;
    const places = h('div.ag-places', u.rows.slice(0, CHIPS).map(chip), more);
    later(rows, () => more.click());
    return item('.bundle', tick(rows), [h('b', u.label), h('span.ag-rv.how', HOW[u.how](u)), h('small', count)], u.atlas ? circle(rows) : null,
      places, doubtsOn(rows, (r) => u.rows.find((x) => x.row === r).g.name));
  }
  function entry(u, title) {
    const { g } = u, r = u.rows[0].row, gone = g.status === 'removed', { sc, segs } = r.here, it = gone ? r.hunk.before : r.hunk.after;
    return item('.entry.' + g.status, tick([r]), [badge(g.kind, it, colorOf(g.kind, it, sc)), nameOf(g, title), h('em.' + g.status, gone ? '删去' : '新增')], look(gone ? g.pos : null),
      entryBody({ sc, segs, item: it, kind: g.kind, gone, brief }), doubtsOn([r]));
  }
  const DRAW = { single, group, bundle, entry };

  // 新增几条、删去几条、改几处；舆图的论笔
  const groupsIn = (us) => us.flatMap((u) => (u.kind === 'bundle' ? [] : [u.g]));
  function gistOf(cs) {
    const rows = cs.flatMap((c) => c.rows), groups = groupsIn(cs.flatMap((c) => c.units)), n = (s) => groups.filter((g) => g.status === s).length;
    const maps = rows.filter((r) => r.type === 'atlas').length, chg = rows.length - maps - n('added') - n('removed');
    return [n('added') && '新增 ' + n('added') + ' 条', n('removed') && '删去 ' + n('removed') + ' 条', chg && '改 ' + chg + ' 处', maps && '舆图 ' + maps + ' 笔'].filter(Boolean);
  }
  function chapterEl(c) {
    const box = headed ? tick(c.rows, '这一章全取／全舍') : null;
    return h('section.ag-ch' + (headed ? '.headed' : ''), headed ? h((box ? 'label' : 'div') + '.ag-chh', box, h('b', c.title), h('small', gistOf([c]).join(' · '))) : null,
      c.units.map((u) => DRAW[u.kind](u, c.title)),
      c.also.length ? h('p.ag-also', '随着图一并改好的：' + c.also.join('、') + (box || !headed ? '。跟着上面的取舍走，不必另挑。' : '。')) : null);
  }
  return { els: chapters.map(chapterEl), gist: gistOf(chapters), count: units.length, find: (idx) => (drawn.has(idx) ? drawn.get(idx)() : null) };
}
