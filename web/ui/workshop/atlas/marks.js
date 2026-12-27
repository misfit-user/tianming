// 剧本工坊 · 舆图上的朱圈：一份改动动过图上哪几处，一齐用朱笔圈出来看。
// 两面来回翻着比：还没落的折子是「现在｜落下后」，落过的一笔是「落前｜落后」；圈的地方不动，设色、名字、界线跟着那一面的稿子走。
// 圈着的时候只看不改稿：点图、翻鱼尾都在圈着的几处之间走；取舍写回折子（take），两面的稿子由交来的那一头算（faces）。
import { h } from '../../core/dom.js';
import * as eng from '../../adapter/workshop-atlas.js';
import { ringOf } from '../model/layout.js';
import { tierAt } from './pick.js';

const ZHU = '#a3281b';
const LAND_MS = 620;    // 镜头先滑过去，停一停再翻到后一面：看得见是哪几处在变
const REDO_MS = 180;    // 勾去、勾上之后，停一停再重算后一面
const LENS = { 地形: 'terrain', 路名: 'roads', 驿道: 'roads' };   // 改的全是这一样，就换上看它的那枝透镜
const msg = (err) => String((err && err.message) || err || '未知的错');
const still = () => document.documentElement.dataset.motion === 'less' || !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// 整幅铺过的（whole）不圈哪几处：两面是两幅图，来回翻着比；一并圈着别的几处的，照圈。
// host：{ st, view, paint(refit)（回：换了一幅纸没有）, dissolve()（眼下的画慢慢淡去，露出底下新的一面）, notice(text, tone), drop()（开着的地界工具收了）, path(note)（纸上头一行：所在，右端一句注）, focusMap() }
// 一份 s（agent/onmap.js 编的）：{ id（同一份重画过折子也认得）, name（题签）, state（未落、已落、已撤）, field（哪一份图）, sides（两面怎么称）,
//   rows：[{ key, place, what, before, after, note, cells（州县编号）, circuit（省道更名：那一道的编号）, whole（整幅铺过）, road（改的是两处之间的路） }],
//   faces() → [前一面的稿, 后一面的稿, 落不下的（Map：key → 缘故）]（不作数了的回 null）,
//   taken(key)、take(key, on)（取舍；落过的没有）, find(key)（折子翻到那一条） }
// 圈着时 st.marks：{ s, side（眼下哪一面）, at（看着哪一条）, hot（折子上指着哪几条）, sc、idx（两面的稿与索引）, missed, level（随远近走）, was（收起时回到哪儿） }
export function createMarks(host) {
  const { st, view } = host;
  let flip = 0, redo = 0, drawn = null;

  const rowOf = (key) => st.marks.s.rows.find((r) => r.key === key) || null;
  const taken = (r) => !st.marks.s.taken || st.marks.s.taken(r.key);
  const idxNow = () => st.marks.idx[st.marks.side];
  // 一条在这一面的图上是哪几块（撤除的，后一面上就没有了）
  const cellsOf = (r, idx = idxNow()) => (r.whole ? idx.cells : r.circuit ? idx.cells.filter((c) => c.slice.id === r.circuit) : (r.cells || []).map((id) => (idx.byId.get(id) || [])[0]).filter(Boolean));
  const rowsAt = (c) => st.marks.s.rows.filter((r) => !r.whole && cellsOf(r).includes(c));
  const tally = (rows) => { const n = rows.filter((r) => !r.whole).length; return n === rows.length ? n + ' 处' : '整幅' + (n ? '，另 ' + n + ' 处' : ''); };
  const near = (c) => (Array.isArray(c.r.neighbors) ? c.r.neighbors : []).map((id) => (idxNow().byId.get(id) || [])[0]).filter(Boolean);

  // 两面的稿子重新取一遍。不作数了（折子落了、作废了）、读不出来的，收起
  function read() {
    const m = st.marks;
    let got = null;
    try {
      got = m.s.faces();
      if (got) { m.sc = got.slice(0, 2); m.missed = got[2] || new Map(); m.idx = m.sc.map((sc) => (sc === st.doc.scenario ? st.idx : eng.index(sc, st.field))); }
    } catch (err) { got = null; host.notice('这几处在图上摆不出来：' + msg(err), 'warn'); }
    if (!got) drop();
    return !!got;
  }

  // 圈出来。keys：从哪几条点过来的（镜头收到那几处；不给就框住全部）。quiet：不是人点的，键盘还留在他手上那一格
  function show(s, keys = null, quiet = false) {
    if (st.draft || st.start) { host.notice(st.draft ? '图上正绘着一块地：先收笔，或按 Esc 作罢，再来看' : '图上正照旧图起稿：先铺上，或按 Esc 作罢，再来看', 'warn'); return; }
    if (st.marks && st.marks.s.id === s.id) st.marks.s = s;
    else {
      const was = st.marks ? st.marks.was : { camera: view.readCamera(), layer: st.layer };
      host.drop();
      stop();
      st.marks = { s, side: 0, at: null, hot: [], sc: [], idx: [], missed: new Map(), level: st.level, was };
      if (!read()) { host.paint(true); return; }
      const lens = new Set(s.rows.map((r) => LENS[r.what] || 'land'));
      st.layer = lens.size === 1 ? [...lens][0] : 'land';
      st.lit = '';
      if (still()) st.marks.side = 1; else flip = setTimeout(() => turnOver(1), LAND_MS);
    }
    const hit = keys ? s.rows.filter((r) => keys.includes(r.key)) : [];
    st.marks.at = hit.length === 1 ? hit[0].key : s.rows.length === 1 ? s.rows[0].key : null;
    host.paint(false);
    frame(hit.length ? hit : s.rows);
    if (!quiet) host.focusMap();
  }
  // 镜头框住这几条，四边照四邻的大小留白（只框它一块，看不出它在哪儿）。这一面上没有的，照它的四邻找
  function frame(rows) {
    if (rows.some((r) => r.whole)) { view.fit(idxNow().cells); return; }
    const cells = rows.flatMap((r) => { const here = cellsOf(r); return here.length ? here : cellsOf(r, st.marks.idx[1 - st.marks.side]).flatMap(near); });
    if (cells.length) view.fit(cells, cells.flatMap(near));
  }
  const again = () => frame(st.marks.at == null ? st.marks.s.rows : [rowOf(st.marks.at)]);
  const redraw = () => { if (host.paint(false)) again(); };   // 两面不是一幅纸：镜头照这一面重新框
  function turnOver(n) {
    clearTimeout(flip);
    if (!st.marks || st.marks.side === n) return;
    st.marks.side = n;
    host.dissolve();
    redraw();
  }
  // 看着哪一条：折子也翻到那一条
  function look(key) {
    st.marks.at = key;
    host.paint(false);
    st.marks.s.find(key);
  }
  function fly(key) { look(key); frame([rowOf(key)]); }
  // 图上点一处（人正指着它，镜头不动）。同一处改了几样的，再点一下看下一样
  function choose(c) {
    const list = rowsAt(c);
    if (!list.length) return;
    look(list[(list.findIndex((r) => r.key === st.marks.at) + 1) % list.length].key);
    view.reveal(c);
  }
  const place = () => st.marks.s.rows.findIndex((r) => r.key === st.marks.at);
  function turn(by) {
    const { rows } = st.marks.s, at = place(), to = rows[at < 0 ? (by > 0 ? 0 : rows.length - 1) : at + by];
    if (to) fly(to.key);
  }
  function spine() {
    const { rows } = st.marks.s, at = place(), tell = (r, way) => (r ? way + '「' + r.place + '」' : '');
    return { at: at + 1, of: rows.length, prev: tell(rows[at < 0 ? rows.length - 1 : at - 1], '上一处'), next: tell(rows[at + 1], '下一处') };
  }
  function tier(n) {
    if (n) view.flyTier(n); else view.fit(idxNow().cells);
  }
  function autoTier(k, flying) {
    const m = st.marks, n = tierAt(k, m.level);
    if (!flying && n !== m.level) { m.level = n; queueMicrotask(() => { if (st.marks === m) host.paint(false); }); }
  }
  // 折子上、签上指着哪几条，图上那几处亮起来
  const hotOf = (keys) => new Set(st.marks.s.rows.filter((r) => !r.whole && keys.includes(r.key)).flatMap((r) => cellsOf(r).map((c) => c.i)));
  function point(keys) {
    if (!st.marks || !drawn) return;
    st.marks.hot = keys;
    drawn.marks.hot = hotOf(keys);
    view.repaint();
  }

  // 取舍变了：圈当场改浓淡，后一面停一停再重算
  function retake() {
    host.paint(false);
    clearTimeout(redo);
    redo = setTimeout(() => { if (!st.marks) return; if (read()) redraw(); else host.paint(false); }, REDO_MS);
  }

  // 收起：回到圈之前看的地方。drop 只收不重画（翻走了、换了卷）
  function stop() { clearTimeout(flip); clearTimeout(redo); }
  function drop() {
    stop();
    if (st.marks) st.layer = st.marks.was.layer;
    st.marks = drawn = null;
  }
  function close() {
    if (!st.marks) return;
    const { camera } = st.marks.was;
    drop();
    host.paint(!camera);
    if (camera) view.restoreCamera(camera);
  }

  // ---------- 图 ----------
  function scene() {
    const m = st.marks, on = new Map(), off = new Map(), lit = new Set(), at = new Set(), lines = [];
    for (const r of m.s.rows) {
      const cells = cellsOf(r).map((c) => c.i), yes = taken(r), to = yes ? on : off;
      for (const i of cells) {
        lit.add(i);
        if (r.whole) continue;
        if (!r.road) to.set(i, (to.get(i) || '') + '|' + r.what + (r.after === undefined ? i : '→' + r.after));
        if (r.key === m.at && !r.road) at.add(i);
      }
      if (r.road && cells.length === 2) lines.push([...cells, yes]);
    }
    for (const i of on.keys()) off.delete(i);
    drawn = { level: m.level, realm: null, slice: null, selected: null, roads: null, layer: st.layer, litTerrain: '', multi: null, boundary: false, drawing: null, marks: { on, off, lit, at, lines, hot: hotOf(m.hot) } };
    return drawn;
  }

  // ---------- 怎么说 ----------
  // 归属、地形的两头各带一抹图上的色
  function dot(r, v, side) {
    const realm = r.what === '归属' && [...st.marks.idx[side].realms.values()].find((x) => x.label === v);
    const color = realm ? view.realmPaint(realm.color, realm.key) : r.what === '地形' ? eng.terrainKey(v).color : '';
    return color ? h('i.ws-se-c', { '--c': color }) : null;
  }
  const change = (r) => h('span.wa-gai', h('em', r.what), r.after === undefined ? r.note || null : [h('s', dot(r, r.before, 0), r.before), h('ins', dot(r, r.after, 1), r.after)]);
  const tick = (r, fk) => (st.marks.s.taken ? h('input.ws-ck', { type: 'checkbox', checked: taken(r), 'aria-label': '取不取这一处', dataset: { fk: fk + r.key }, onchange: (e) => st.marks.s.take(r.key, e.target.checked) }) : null);
  const missed = (r) => (st.marks.missed.has(r.key) ? h('em.bad', '落不下' + (st.marks.missed.get(r.key) ? '：' + st.marks.missed.get(r.key) : '')) : null);

  // 图下缘的一条：圈的是谁改的、两面来回翻、看着的那一条改了什么
  function hint() {
    const m = st.marks, r = rowOf(m.at);
    return [h('b', m.s.name),
      h('span.ws-tg', { role: 'group', 'aria-label': '看哪一面' }, m.s.sides.map((label, n) => h('button' + ringOf(label) + (n === m.side ? '.on' : ''), { type: 'button', 'aria-pressed': String(n === m.side), dataset: { fk: '#side' + n }, onmousedown: (e) => e.preventDefault(), onclick: () => turnOver(n) }, label))),
      r ? [h('span.wa-kan', h('b', r.place), change(r), missed(r)), m.s.taken ? h('label.wa-qu', tick(r, 'take:'), '取') : null] : h('small', tally(m.s.rows)),
      h('button.ws-pb.bare', { type: 'button', title: '收起，回到原先看的地方（Esc）', onclick: close }, '收起')];
  }
  // 指着图上一处：圈着的说改了什么，旁的说是哪儿
  function tell(c) {
    const list = rowsAt(c);
    return list.length ? [h('b', c.label), list.map((r) => change(r))] : [h('b', c.label), h('small', c.realm.label + ' · ' + c.slice.label)];
  }
  // 签上：一条一条列着，点一条飞过去；没落的可以就着图勾
  function page() {
    const m = st.marks, { s } = m, by = new Map();
    for (const r of s.rows) by.set(r.what, (by.get(r.what) || 0) + 1);
    return {
      key: 'marks', name: s.name, kind: tally(s.rows) + ' ' + s.state, tone: ZHU, path: host.path([...by].map(([what, n]) => what + ' ' + n).join(' · ')),
      body: h('div.wa-rows', s.rows.map((r) => h('div.wa-yi' + (r.key === m.at ? '.on' : '') + (taken(r) ? '' : '.off'), { onpointerenter: () => point([r.key]), onpointerleave: () => point([]) },
        tick(r, 'yi-take:'), h('button', { type: 'button', dataset: { fk: 'yi:' + r.key }, onclick: () => fly(r.key) }, h('b', r.place), change(r), missed(r))))),
      foot: null
    };
  }

  return { show, close, drop, choose, turn, spine, tier, autoTier, point, retake, scene, hint, tell, page,
    idx: idxNow, scenario: () => st.marks.sc[st.marks.side],
    again,
    // 稿子变了（撤销、手改、落笔）：两面重新取；不作数的收起
    follow: () => { if (st.marks) read(); },
    where: () => { const r = rowOf(st.marks.at); return r && !r.circuit && !r.whole ? cellsOf(r, st.idx)[0] || null : null; },
    dispose: stop };
}
