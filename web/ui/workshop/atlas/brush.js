// 剧本工坊 · 舆图上的点染：蘸一方的颜料，在图上点一处、抹一片，染到哪儿归到哪儿；地形透镜下蘸的是地貌，染的是地形。
// 笔挂在透镜签旁边，毫尖就是拿起来会蘸的那一样：选着哪一方，蘸哪一方；什么也没选，还是上回那一色；从没蘸过的，先点图上一处，就蘸它那一方的。
// 一笔从落下到提起：压过的当场着色，边抹边在草稿上算，提笔一齐写进稿子——一笔就是一步，撤得回来。
// 不拿笔的，签上也能整道改归一方（wash），与抹过这一道一样算、一样写。
import { h } from '../../core/dom.js';
import * as eng from '../../adapter/workshop-atlas.js';
import { relocate, byCells } from './pick.js';
import { fromRoster, fromLots } from './form.js';

const msg = (err) => String((err && err.message) || err || '未知的错');
const PAPER = '#efe4cc';   // 净毫的色

// 手里的笔：毫尖蘸着色，尖上那一点就是落笔处
const cursorOf = (color) => 'url("data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><g transform="translate(3 29) rotate(45)" stroke="#2a1d14" stroke-linejoin="round">'
  + '<path d="M-1.6-13v-22h3.2v22z" fill="#b98a4e"/><path d="M-2.5-10.6v-3h5v3z" fill="#2a1d14"/><path d="M0 0C-.8-2.8-3.5-5-3.4-8c0-1.4.9-2.6.9-2.6h5s.9 1.2.9 2.6C3.5-5 .8-2.8 0 0z" fill="' + color + '"/></g></svg>') + '") 3 29, crosshair';

// host：{ st, view, paint(refit), write(p, label)（引擎出的新稿一笔写进）, dissolve(), clear()（圈着的、动着地界的都收了）, notice(…), factions(), dye(f), cellById(id), path(label, back, note)（纸上头一行）, focusMap() }
// 拿着笔时 st.brush：{ was（拿起笔时选着什么，搁下还回到那儿）, whole（一笔下去是一道）, from（拿起笔时各处归谁、是什么地形：数染了多少处） }
export function createBrush(host) {
  const { st, view } = host;
  const ink = { land: '', terrain: '' }, wet = new Set();   // ink：两碟颜料里各蘸着哪一样；wet：手上这一笔压过的几处（州县下标）
  let s = null, spent = false, timer = 0;                    // s：手上这一笔；spent：按下这一回已用掉了（蘸了色、作罢了），抹过去的不算

  // ---------- 颜料 ----------
  // 势力透镜下是各方，地形透镜下是各种地貌。{ v, name, color, note, n（图上有几处） }
  const kind = () => (st.layer === 'terrain' ? 'terrain' : 'land');
  const valueOf = (c, k = kind()) => (k === 'land' ? c.owner : c.r.terrain || '');
  function inks(k = kind()) {
    const held = new Map();
    for (const c of st.idx.cells) held.set(valueOf(c, k), (held.get(valueOf(c, k)) || 0) + 1);
    const list = k === 'land' ? host.factions().map((f) => ({ v: f.id, name: f.name, color: host.dye(f) }))
      : eng.terrainOptions(st.idx).map((t) => ({ v: t, name: eng.terrainLabel(t), color: eng.terrainKey(eng.terrainLabel(t)).color }));
    return list.map((x) => Object.assign(x, { n: held.get(x.v) || 0 })).sort((a, b) => b.n - a.n);
  }
  const inkOf = (v, k) => (v ? inks(k).find((x) => x.v === v) || null : null);
  // 拿起来会蘸哪一样：选着的那一处、那一方（单看着的那种地形）；没有就还是上回的
  function next() {
    const k = kind(), pick = k === 'land' ? (st.realm && st.realm.key) : st.cell ? st.cell.r.terrain : st.lit && (inks(k).find((x) => x.name === st.lit) || {}).v;
    return inkOf(pick, k) || inkOf(ink[k], k);
  }
  const now = () => inkOf(ink[kind()]);
  // 名录单里的各方：写明图上有几处
  const pots = () => inks('land').map((x) => ({ v: x.v, name: x.name, dot: x.color, note: x.n ? x.n + ' 处' : '图上没有地' }));
  // 这一处染得上：看得懂、又还不是这一色
  const takes = (c) => !!ink[kind()] && !c.why && valueOf(c) !== ink[kind()];
  const under = (c) => (st.brush.whole ? c.slice.cells : [c]);

  // ---------- 拿起、搁下 ----------
  // v：点名要蘸哪一方的
  function take(v) {
    host.clear();
    if (v || st.layer === 'roads') st.layer = 'land';
    const { realm, slice, cell } = st, pick = v ? inkOf(v, 'land') : next();
    if (pick) ink[kind()] = pick.v;
    st.brush = { was: { realm, slice, cell }, whole: false, from: new Map(st.idx.cells.map((c) => [c.id, { land: valueOf(c, 'land'), terrain: valueOf(c, 'terrain') }])) };
    Object.assign(st, { realm: null, slice: null, cell: null, checking: false, lit: '' });
    host.paint(false);
    host.focusMap();
  }
  // drop 只放下不重画（翻走了、换了卷、点到别处去）；close 搁下，回到拿起笔之前看的那一处（镜头不动）
  function drop() {
    settle();
    cancel();
    st.brush = null;
  }
  function close() {
    if (!st.brush) return;
    settle();
    const { was } = st.brush;
    drop();
    Object.assign(st, relocate(st.idx, was));
    if (st.realm) st.level = st.slice ? 2 : 1;
    host.paint(false);
  }
  function dip(v) {
    settle();
    ink[kind()] = v;
    host.paint(false);
  }
  // 蘸图上一处的色
  const bare = () => (kind() === 'land' ? '没有归哪一方' : '没登记地形');
  function dipAt(c) {
    if (!c) return;
    const got = inkOf(valueOf(c));
    if (got) dip(got.v); else host.notice('「' + c.label + '」' + bare() + '，蘸不出色来', 'warn');
  }

  // ---------- 一笔 ----------
  // 压着一处：笔净着，这一下是蘸；蘸着色的，染得上的几处记下，当场着色，随即排着算
  function dab(c) {
    if (spent || !st.brush) return;
    if (!now()) { spent = true; dipAt(c); return; }
    settle();
    const fresh = under(c).filter((x) => takes(x) && !wet.has(x.i));
    if (!fresh.length) return;
    if (!s) s = begin(kind(), now());
    for (const x of fresh) { wet.add(x.i); s.queue.push(x); }
    view.repaint();
    pump();
  }
  const begin = (k, got) => ({ k, v: got.v, name: got.name, rev: st.doc.revision, next: st.doc.scenario, paths: new Map(), queue: [], done: [], missed: [], up: false });
  function wash(cells, v) {
    settle();
    const got = inkOf(v, 'land');
    if (!got || s) return;
    s = begin('land', got);
    s.queue = cells.filter((c) => !c.why && c.owner !== v);
    s.up = true;
    pump();
  }
  // 稿子在手底下变过（撤了一步、国师落了笔）：从新稿重算
  function renew() {
    if (s.rev === st.doc.revision) return;
    const again = s.done.concat(s.queue).map((c) => host.cellById(c.id)).filter((c) => c && valueOf(c, s.k) !== s.v);
    Object.assign(s, { rev: st.doc.revision, next: st.doc.scenario, paths: new Map(), queue: again, done: [] });
    wet.clear();
    for (const c of again) wet.add(c.i);
  }
  // 一拍算一处，不挡着手
  function pump() {
    if (timer || !s) return;
    renew();
    if (s.queue.length) timer = setTimeout(() => { timer = 0; if (s) { step(); pump(); } }, 0); else if (s.up) finish();
  }
  function step() {
    const c = s.queue.shift();
    if (!c) return;
    try {
      const p = eng.plan(s.next, { kind: 'cell', id: c.id, values: s.k === 'land' ? { ownerId: s.v } : { terrain: s.v } });
      s.next = p.next;
      for (const path of p.paths) s.paths.set(JSON.stringify(path), path);
      s.done.push(c);
    } catch (err) { s.missed.push([c, msg(err)]); wet.delete(c.i); }
  }
  // 提笔。算得完当场写，算不完的接着算、算完再写；没提稳（第二根手指下来了）就作罢
  function lift(ok) {
    spent = false;
    if (!s || s.up) return;
    if (!ok) { cancel(); return; }
    s.up = true;
    pump();
  }
  // 上一笔还没算完就要动别的：先算完写进
  function settle() {
    if (!s || !s.up) return;
    renew();
    while (s.queue.length) step();
    finish();
  }
  function cancel() {
    clearTimeout(timer);
    timer = 0;
    s = null;
    if (wet.size) { wet.clear(); view.repaint(); }
  }
  function finish() {
    const { k, name, next: root, paths, done, missed } = s, n = done.length;
    host.dissolve();
    cancel();
    if (n) {
      const { slice } = done[0], whole = n > 1 && n === slice.cells.length && done.every((c) => c.slice === slice);
      host.write({ next: root, paths: [...paths.values()] }, '舆图：' + (whole ? slice.label + ' ' + n + ' 处' : done[0].label + (n > 1 ? ' 等 ' + n + ' 处' : '')) + (k === 'land' ? '划归' : '改作') + name);
    }
    if (missed.length) host.notice('有 ' + missed.length + ' 处染不上（' + missed.slice(0, 3).map(([c]) => c.label).join('、') + '）：' + missed[0][1], 'warn');
  }

  // Esc：正抹着，这一笔作罢；没在抹，搁笔
  function key(e) {
    if (e.key !== 'Escape' || e.ctrlKey || e.metaKey || e.altKey) return false;
    e.preventDefault();
    if (s && !s.up) { cancel(); spent = true; } else close();
    return true;
  }

  // ---------- 图 ----------
  function scene() {
    const got = now(), color = got ? got.color : '';
    return { level: st.level, realm: null, slice: null, selected: null, roads: null, layer: st.layer, litTerrain: '', multi: null, boundary: false, drawing: null,
      brush: { color, cursor: cursorOf(color || PAPER), whole: st.brush.whole, wet, takes } };
  }

  // ---------- 怎么说 ----------
  // 自拿起笔来，这一碟颜料染了几处（撤了的不算）
  const tally = () => st.idx.cells.filter((c) => { const was = st.brush.from.get(c.id); return was && was[kind()] !== valueOf(c); }).length;
  const pan = () => (globalThis.matchMedia?.('(pointer: coarse)').matches ? '两指挪图' : '右键拖着挪图');
  // 图下缘的一条：蘸着哪一样、一笔下去多大、染了多少、怎么搁
  function hint() {
    const got = now(), land = kind() === 'land', n = tally();
    const pot = { fk: 'brush-ink', cur: got ? got.v : null, text: got ? got.name : '', dot: got ? got.color : '', pick: dip, title: '换一样颜料。按着 Alt 点图上一处，就蘸那一处的' };
    return [h('b', '点染'),
      land ? fromRoster(Object.assign(pot, { ph: '蘸哪一方', hint: '寻一方势力', rows: pots() }))
        : fromLots(Object.assign(pot, { ph: '蘸哪一种', options: inks().map((x) => [x.v, x.name]) })),
      h('span.ws-tg', { role: 'group', 'aria-label': '一笔下去多大' }, [['一处', '一笔下去是一处州县'], ['一道', '一笔下去是整整一道']].map(([label, title], i) => {
        const on = st.brush.whole === !!i;
        return h('button' + (on ? '.on' : ''), { type: 'button', title: on ? null : title, 'aria-pressed': String(on), dataset: { fk: '#nib' + i }, onmousedown: (e) => e.preventDefault(), onclick: () => { settle(); st.brush.whole = !!i; host.paint(false); } }, label);
      })),
      h('small', (n ? '已染 ' + n + ' 处' : got ? '点一处、抹一片' : land ? '笔还净着：点一处，蘸它那一方的' : '笔还净着：点一处，蘸它的地形') + ' · ' + pan()),
      h('button.ws-pb.bare', { type: 'button', title: '把笔挂回去（Esc）', onclick: close }, '搁笔')];
  }
  // 指着图上一处：点下去会怎样
  function tell(c) {
    const got = now(), land = kind() === 'land';
    if (!got) { const pot = inkOf(valueOf(c)); return [h('b', c.label), h('small', pot ? '点一下，蘸「' + pot.name + '」' : bare())]; }
    const fresh = under(c).filter(takes), from = new Set(fresh.map((x) => (land ? x.realm.label : eng.terrainLabel(x.r.terrain) || '未登记')));
    return [h('b', st.brush.whole ? c.slice.label + (fresh.length ? '　' + fresh.length + ' 处' : '') : c.label),
      fresh.length ? h('span.wa-gai', from.size === 1 ? h('s', [...from][0]) : h('s', from.size + ' 种地形'), h('ins', h('i.ws-se-c', { '--c': got.color }), got.name)) : h('small', c.why || (land ? '已归' : '已是') + got.name)];
  }
  // 签上：一碟一碟的颜料，点一样蘸它
  function page() {
    const got = now(), { was } = st.brush, n = tally();
    return {
      key: 'brush', name: '点染', kind: (got ? got.name + ' ' : '') + (n ? '已染 ' + n + ' 处' : ''), tone: got ? got.color : '', path: host.path((was.cell || was.slice || was.realm || { label: '天下' }).label, close, '点一样，蘸它'),
      body: h('div.wa-rows', inks().map((x) => h('button.wa-row' + (got && x.v === got.v ? '.on' : ''), { type: 'button', 'aria-pressed': String(!!got && x.v === got.v), dataset: { fk: 'dip:' + x.v }, onclick: () => dip(x.v) },
        h('i.ws-se-c', { '--c': x.color }), h('b', x.name), h('u'), h('small', x.n ? x.n + ' 处' : '图上没有')))),
      foot: null
    };
  }

  return { take, drop, close, dip, dipAt, dab, lift, wash, settle, key, scene, hint, tell, page, next, inks, now, pots,
    forget: () => { ink.land = ink.terrain = ''; }, dispose: cancel };
}
