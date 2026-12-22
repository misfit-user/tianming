// 国师席 · 改动折子怎么画：分章，一件一件摆开（怎么并捆、怎么分见 model/bundles.js，两截怎么画见 values.js），一处一处取舍；
// 国师想记下的记忆、技能另成一栏。这里只管画、只记取舍（off、fxOff 两个 Set 是席上给的），落不落、怎么落在 dock.js。
import { h, replaceChildren as put } from '../../core/dom.js';
import { chaptersOf } from '../model/bundles.js';
import { groupsOf, spotsOf } from './mapwork.js';
import { valuesOf, entryBody, linkBtn, signed } from './values.js';
import { readIssues, issueLine } from '../model/checkup.js';
import { badge, colorOf } from '../views/face.js';

const CHIPS = 18;     // 一捆先列这么多枚，余的点开再看
const HEADED = 3;     // 过了这么多件、又不止一章，才立章名
const CROWDED = 8;    // 过了这么多件，几处一组的先收着
const CARDS = 3;      // 新添的过了这么多条，小传先收着

// o：{ work（mapwork.js 的 layOut）, fx（commit.js 的 effectRows）, off（Set：舍掉的第几处）, fxOff（Set：舍掉的那几条的编号）,
//      doubts(d) → [{ label, reason }], verdict（校验差量那一块，可缺）, applyLabel, look(pos) → 翻到那一处的动作 | null, onpaint, oncommit, ondiscard }
// → { el, note, acts, all(take), drop(idxs), settle(), reset() }
export function createSheet(o) {
  const { work, fx, off, fxOff } = o;
  const { entries } = work;
  const every = entries.map((_d, i) => i), chapters = chaptersOf(groupsOf(work));
  const units = chapters.flatMap((c) => c.units), headed = chapters.length > 1 && units.length > HEADED;
  const crowded = units.length > CROWDED, cards = units.filter((u) => u.kind === 'entry' && u.g.status === 'added').length;
  const views = [];      // 折子上的每一枚勾：它管哪几处（[取舍的那个 Set, 第几处]）
  let settled = false;

  // ---------- 取舍 ----------
  const verb = o.applyLabel || '落笔';
  const goBtn = h('button.ws-pb.solid', { type: 'button', onclick: () => o.oncommit() });
  const dropBtn = h('button.ws-pb', { type: 'button', title: '这一轮的改动都不要', onclick: () => o.ondiscard() }, '放弃');
  const state = (v) => { const on = v.refs.filter(([set, id]) => !set.has(id)).length; v.box.checked = on === v.refs.length && on > 0; v.box.indeterminate = on > 0 && on < v.refs.length; };
  function sync() {
    views.forEach(state);
    const n = spotsOf(work, off), m = fx.length - fxOff.size;
    goBtn.textContent = n ? verb + ' ' + n + ' 处' + (m ? ' · 记下 ' + m + ' 条' : '') : m ? '记下 ' + m + ' 条' + (entries.length ? '（稿子不动）' : '') : verb + ' 0 处';
    goBtn.disabled = !n && !m;
    if (!settled) o.onpaint();
  }
  // 拆不开的那一种（work.whole）：动一处就是动全部
  function mark(refs, take) {
    const all = work.whole && refs.some(([set]) => set === off) ? every.map((i) => [off, i]).concat(refs.filter(([set]) => set !== off)) : refs;
    for (const [set, id] of all) { if (take) set.delete(id); else set.add(id); }
    sync();
  }
  function tick(refs, title) {
    const box = h('input', { type: 'checkbox', title: title || null, disabled: settled, onclick: (e) => { e.stopPropagation(); mark(refs, box.checked); } });
    const v = { refs, box };
    state(v);
    views.push(v);
    return box;
  }
  const spots = (rows) => rows.flatMap((r) => r.idxs).map((i) => [off, i]), notes = fx.map((r) => [fxOff, r.id]), whole = every.map((i) => [off, i]).concat(notes);

  // ---------- 一件 ----------
  // 国师自己标了没把握的：缘由写在跟前，不藏在悬停里
  function doubtsOn(rows, name) {
    const list = rows.flatMap((r) => o.doubts(entries[r.idx]).map((u) => ({ who: name ? name(r) : '', ...u })));
    return list.length ? h('p.ag-doubt', h('em', '待核'), list.slice(0, 4).map((u) => [u.who, u.label].filter(Boolean).join(' ') + (u.who || u.label ? '：' : '') + (u.reason || '国师自己标了没把握')).join('；') + (list.length > 4 ? '；等 ' + list.length + ' 处' : '')) : null;
  }
  const look = (pos, title = '在主案上翻到这一处') => { const run = pos && o.look(pos); return run ? linkBtn('看', title, run, '.ag-see') : null; };
  // 名目：叫什么、是什么（套在里头的说在谁名下；立了章名的，与章同名的那一类不必再说）
  const nameOf = (g, title) => [h('b', g.entity ? g.name : g.title), g.atlas ? (headed ? null : h('small', '舆图')) : g.entity ? (g.of ? h('small', g.of) : headed && g.noun === title ? null : h('small', g.noun)) : null];
  // 一枚勾、一截名目（点名目也是勾），右端是「看」；底下的占名目那一栏
  const unit = (cls, refs, name, see, ...body) => h('div.ag-it' + cls, h('label', tick(refs), h('span.ag-nm', name)), see, body);

  function row(r) {
    const v = valuesOf(r);
    return h('div.ag-r' + (v.block ? '.block' : ''), h('label', tick(spots([r])), h('span.ag-rl', r.label)), v.el, doubtsOn([r]));
  }
  function single(u, title) {
    const { g } = u, r = u.rows[0].row, v = valuesOf(r), field = r.label === '整条' ? null : h('span.ag-rl', r.label);
    const see = g.atlas ? look(entries[r.idx].at, '在舆图上看这一处') : look(g.pos);
    return unit('.single', spots([r]), [nameOf(g, title), field, v.block ? null : v.el], see, v.block ? v.el : null, doubtsOn([r]));
  }
  function group(u, title) {
    const { g } = u, rows = u.rows.map((x) => x.row), box = h('div.ag-rows', { hidden: true });
    const gist = rows.slice(0, 4).map((r) => r.label).join('、') + (rows.length > 4 ? ' 等' : '') + ' ' + rows.length + ' 处';
    const flip = linkBtn('', '', () => toggle(box.hidden), '.ag-flip');
    const toggle = (on) => { if (on && !box.childElementCount) box.append(...rows.map(row)); box.hidden = !on; flip.textContent = on ? '收起' : gist; flip.classList.toggle('on', on); };
    const short = !crowded && rows.length <= CHIPS / 2;
    toggle(short);
    flip.hidden = short;
    const see = g.atlas ? look(entries[rows[0].idx].at, '在舆图上看这一处') : look(g.pos);
    return unit('.group', spots(rows), nameOf(g, title), see, box, flip, short ? null : doubtsOn(rows));
  }
  const HOW = { same: (u) => [h('s', word(u.before)), h('ins', word(u.after))], to: (u) => ['一律改为 ', h('ins.on', word(u.after))], by: (u) => ['一律 ', h('ins.on', signed(u.by))],
    list: (u) => [u.after ? ['都添 ', h('ins.on', word(u.after))] : null, u.before ? ['都去 ', h('s', word(u.before))] : null], drop: () => ['都去掉'], each: () => [] };
  function bundle(u) {
    const rows = u.rows.map((x) => x.row), n = rows.length, count = n + (u.noun === '人物' ? ' 人' : u.atlas || u.noun === '区划' ? ' 处' : ' 条');
    const chip = ({ g, row: r }) => {
      const sure = !o.doubts(entries[r.idx]).length;
      const tail = u.how === 'each' || u.how === 'by' ? [h('s', word(r.before)), h('ins', word(r.after))] : (u.how === 'to' || u.how === 'drop') && r.before !== undefined ? h('s', word(r.before)) : null;
      return h('label.ag-pl' + (sure ? '' : '.shaky'), { title: '勾去就不改这一' + (u.noun === '人物' ? '位' : '处') }, tick(spots([r])), h('span', g.name), tail);
    };
    const more = n > CHIPS ? linkBtn('全部 ' + n + (u.noun === '人物' ? ' 人' : ' 处'), '把余下的 ' + (n - CHIPS) + ' 枚也列出来', () => { more.replaceWith(...u.rows.slice(CHIPS).map(chip)); }) : null;
    return unit('.bundle', spots(rows), [h('b', u.label), h('span.ag-rv.how', HOW[u.how](u)), h('small', count)], u.atlas ? look(entries[rows[0].idx].at, '在舆图上看') : null,
      h('div.ag-places', u.rows.slice(0, CHIPS).map(chip), more), doubtsOn(rows, (r) => u.rows.find((x) => x.row === r).g.name));
  }
  function entry(u, title) {
    const { g } = u, r = u.rows[0].row, gone = g.status === 'removed', d = entries[r.idx], { sc, segs } = r.here, item = gone ? d.before : d.after;
    const face = badge(g.kind, item, colorOf(g.kind, item, sc));
    return unit('.entry.' + g.status, spots([r]), [face, nameOf(g, title), h('em.' + g.status, gone ? '删去' : '新增')], look(gone ? g.pos : null),
      entryBody({ sc, segs, item, kind: g.kind, gone, brief: cards > CARDS }), doubtsOn([r]));
  }
  const DRAW = { single, group, bundle, entry };
  // ---------- 一章 ----------
  // 新增几条、删去几条、改几处；舆图的论笔
  function gistOf(rows, groups) {
    const n = (s) => groups.filter((g) => g.status === s).length, maps = rows.filter((r) => r.type === 'atlas').length, chg = rows.length - maps - n('added') - n('removed');
    return [n('added') && '新增 ' + n('added') + ' 条', n('removed') && '删去 ' + n('removed') + ' 条', chg && '改 ' + chg + ' 处', maps && '舆图 ' + maps + ' 笔'].filter(Boolean);
  }
  const groupsIn = (us) => us.flatMap((u) => (u.kind === 'bundle' ? [] : [u.g]));
  const chapterEl = (c) => h('section.ag-ch' + (headed ? '.headed' : ''),
    headed ? h('label.ag-chh', tick(spots(c.rows), '这一章全取／全舍'), h('b', c.title), h('small', gistOf(c.rows, groupsIn(c.units)).join(' · '))) : null,
    c.units.map((u) => DRAW[u.kind](u, c.title)),
    c.also.length ? h('p.ag-also', '随着图一并改好的：' + c.also.join('、') + '。跟着上面的取舍走，不必另挑。') : null);
  // 想记下的：一条一行，勾去的不存；正文点开看
  const fxEl = fx.length ? h('section.ag-ch.headed.ag-fx',
    h('label.ag-chh', tick(notes, '这一栏全取／全舍'), h('b', '国师想记下'), h('small', fx.length + ' 条')),
    fx.map((r) => unit('.fx', [[fxOff, r.id]], [h('b', r.name), h('em', r.tag)], null, r.note ? h('p.ag-tx', r.note) : null, r.body ? h('details.ag-fxbody', h('summary', '正文'), h('p', r.body)) : null)),
    h('p.ag-also', '存在本机，往后共事国师按需想起；随这份折子落下才存，放弃就不存。存下了 Ctrl+Z 撤不回；不要了，点笺下右边那一圈，在「会话上下文」里删。')) : null;

  // ---------- 折子 ----------
  const gist = [...gistOf(chapters.flatMap((c) => c.rows), groupsIn(units)), fx.length && '记下 ' + fx.length + ' 条', entries.length ? '' : '稿子不动'].filter(Boolean).join(' · ');
  const note = h('div.ag-note');
  const acts = h('footer.ag-acts.stick', goBtn, dropBtn);
  const el = h('section.ag-folio', h('header', h('label', units.length + fx.length > 1 ? tick(whole, '全取／全舍') : null, h('b', entries.length ? '改动折子' : '折子')), h('small', gist)),
    work.whole ? h('p.ag-also', '这回舆图上的改动与别处缠在一起，拆不开：要么全取，要么全舍。') : null, chapters.map(chapterEl), fxEl, o.verdict || null, note, acts);
  sync();
  return {
    el, note, acts,
    all: (take) => mark(whole, take),
    // 连名带号的一处，舍一样就都舍
    drop(idxs) { const hit = new Set(idxs); mark(chapters.flatMap((c) => c.rows).filter((r) => r.idxs.some((i) => hit.has(i))).flatMap((r) => r.idxs).map((i) => [off, i]), false); },
    // 落了、放弃了：取舍定下来，不再可勾（没展开过的，展开时也是定下来的样子）
    settle() {
      settled = true;
      for (const v of views) v.box.disabled = true;
      el.classList.add('settled');
    },
    reset() { put(acts, goBtn, dropBtn); sync(); }
  };
}
const word = (v) => (Array.isArray(v) ? v.join('、') : v == null || v === '' ? '空' : String(v));

export const fixBrief = (rows) => '把这次改动带来的这些问题修掉：\n' + rows.slice(0, 12).map((x) => '- ' + x).join('\n');
// 校验差量：只认这次新带来的问题；剧本原有的折起来。v：commit.js 的 verdictOf；sc：这几句话说的那份稿子；onfix(text)：把「修掉这些」写上笺
export function verdictView(v, sc, onfix) {
  const said = (arr) => readIssues(sc, arr).map((x) => issueLine(x));
  const list = (rows, n) => [h('ul', rows.slice(0, n).map((x) => h('li', x))), rows.length > n ? h('small', '还有 ' + (rows.length - n) + ' 样') : null];
  const fixChip = (rows) => h('div.ag-chips', h('button', { type: 'button', onclick: () => onfix(fixBrief(rows)) }, '让国师修掉这些'));
  const bad = said(v.blocking), warn = said(v.warn), old = said(v.old);
  const parts = [];
  if (bad.length) {
    parts.push(h('div.ag-val.bad', h('b', '这次改动带来 ' + bad.length + ' 样新问题，会拦住落笔'), list(bad, 8),
      h('p.ag-dim', '去掉惹出问题的那几条再落，或让国师接着修。'), fixChip(bad.concat(warn))));
  }
  if (warn.length) {
    parts.push(h('div.ag-val.warn', h('b', (bad.length ? '另有 ' : '带来 ') + warn.length + ' 条新提示，不拦落笔'), list(warn, 6), bad.length ? null : fixChip(warn)));
  }
  if (!parts.length) parts.push(h('div.ag-val.ok', old.length ? '没有带来新问题' : '校验通过'));
  return h('div.ag-vals', parts, old.length ? h('details.ag-old', h('summary', '剧本原有 ' + old.length + ' 条提示'), list(old, 60)) : null);
}
