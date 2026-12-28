// 剧本工坊 · 舆图章：一叶画着地图的稿本。图铺满版框，看、点、改都在图上。
// 左缘版心：鱼尾翻的是同列的上一处、下一处（没选着就翻页），当中刻一把远近尺，天下 / 省道 / 州县三档定点选的粒度，眼下那一档圈着。
// 右缘题签：写着眼下看的是哪儿，布色就是那一方在图上的色；点它，纸往左展开（sheet.js）——天下列各方，一方列其省道，
// 一道列其州县，一处给一张表：名称、归属、隶属、地形、区划、通路。体检查出的毛病也写在这张纸上，点一条飞到那一处。
// 图上缘垂着三枝透镜签（势力 / 地形 / 交通）定设色，左下图例。检索不另设：横栏的检索（Ctrl K）寻得到州县、省道，翻过来就停在那一处。
// 画幅、索引、命令全借舆图引擎（经 adapter/workshop-atlas.js）。一处工坊只起一幅画：canvas、题名、浮雕都重，
// 章页每回重绘把同一幅挪进新槽，镜头与选区不丢。
// 改动一律：引擎出「新稿 + 路径清单」，工作本 applyPaths 一笔写进（kind 'atlas'），可撤销、进改动史。动地界的几样在 land.js（分设、划地、并入在 cut.js），
// 拿笔成片染归属、染地形在 brush.js；空图上借别卷的州县起头在 start.js。
import { h, append, replaceChildren as put } from '../../core/dom.js';
import { qianzi } from '../../kit/index.js';
import { format, parse } from '../model/path.js';
import { chapterById } from '../model/catalog.js';
import { flagColor } from '../model/pigments.js';
import { mapAsks, layAsk } from '../model/asks.js';
import { originId, wan } from '../views/fields.js';
import { colorEditor } from '../views/palette.js';
import { menuButton } from '../views/menu.js';
import { createSpine } from '../views/spine.js';
import * as eng from '../../adapter/workshop-atlas.js';
import { relocate, tierAt, byCells, beside } from './pick.js';
import { createSheet } from './sheet.js';
import { createLand } from './land.js';
import { createMarks } from './marks.js';
import { createBrush } from './brush.js';
import { createStart } from './start.js';
import { field, nameIn, fromRoster, fromLots } from './form.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字
const msg = (err) => String((err && err.message) || err || '未知的错');
const LEVELS = [
  { name: '天下', note: '看各方疆域，点一方进去' },
  { name: '省道', note: '看各道，点一道进去' },
  { name: '州县', note: '看州县，点一处来改' }
];
const LENSES = [
  { value: 'land', label: '势力', title: '势力：按归属设色' },
  { value: 'terrain', label: '地形', title: '地形：按地貌设色；图例里点一种，单看它' },
  { value: 'roads', label: '交通', title: '交通：看通路；选一处州县，看它通向哪里' }
];
const ROADS = [['land', '陆路'], ['post', '驿道'], ['water', '水路']];
const LIST_STEP = 200;
const UNREGISTERED = '未登记';   // 与画幅「单看一种地形」的名目同字
// 收、展各处各记：天下收着看图，点进一处就展开；动过题签的，照人的意思
const UNFOLDED = Object.freeze({ world: false, blank: true, place: true, work: true, marks: false, brush: false, start: true });

let cssReady = null;
function ensureCss() {
  if (!cssReady) {
    cssReady = new Promise((resolve) => {
      const href = new URL('./atlas.css', import.meta.url).href;
      if ([...document.querySelectorAll('link[rel="stylesheet"]')].some((l) => l.href === href)) { resolve(); return; }
      const link = h('link', { rel: 'stylesheet', href });
      link.onload = () => resolve();
      link.onerror = () => { console.warn('[workshop] 舆图的样式表没载入'); resolve(); };
      document.head.append(link);
    });
  }
  return cssReady;
}

// shell：外壳的 api（navigate、notice……）。回 { mount(slot, key, ctx), light(e), where(), turn(by), marks（国师动过的几处圈出来看，见 marks.js）, dispose() }
export async function createAtlas(shell) {
  await Promise.all([eng.ensure(), ensureCss()]);
  const origin = originId();
  const st = {
    doc: null, rev: -1, field: '', idx: null,
    level: 0, realm: null, slice: null, cell: null,   // 选区：天下 → 一方 → 一道 → 一处
    layer: 'land', lit: '',                            // 透镜；地形透镜下单看的一种
    checking: false, audit: null, auditRev: -1,
    jur: null, jurRev: -1, roads: [], roadsKey: '', terrains: null, terrainsRev: -1, caps: null, capsRev: -1,
    more: LIST_STEP, folds: new Set(), unfolded: Object.assign({}, UNFOLDED),
    draft: null, tool: '', cut: null, pt: null,        // 动地界的几样（land.js、cut.js）
    marks: null,                                       // 圈着哪一份改动（marks.js）
    brush: null,                                       // 手上拿着笔（brush.js）
    start: null                                        // 正照旧图起稿（start.js）
  };
  let ctx = null;        // 章页交来的：doc、ui、say、ask、notice、leaf（没选着哪一处时，鱼尾翻的是哪两页）
  let spine = null, tipCell = null, auditTimer = 0, waiting = null;

  // ---------- 图 ----------
  const canvas = h('canvas.wa-canvas', { tabIndex: 0, dataset: { fk: '#tu' }, 'aria-label': '舆图：滚轮推近拉远，拖动挪图，点一处选它' });
  const lens = qianzi(LENSES, { value: st.layer, onchange: (v) => setLayer(v) });
  lens.classList.add('wa-lens');
  const pen = h('button.wa-bi', { type: 'button', dataset: { fk: '#bi' }, onclick: () => (st.brush ? brush.close() : brush.take()) }, h('i'), h('b', '点染'));   // 挂着的一管笔
  const legend = h('div.wa-legend', { hidden: true });
  const tip = h('div.wa-tip', { hidden: true, 'aria-hidden': 'true' });
  const modeBar = h('div.wa-mode', { hidden: true, role: 'status' });   // 绘地、勘界时：在做什么、怎么收
  const sheet = createSheet({ onflip: () => flip() });
  const free = h('div.wa-yu', modeBar, legend);   // 纸没盖住的那一截图
  const map = h('div.wa-map', canvas, h('div.wa-gua', lens, pen), free, tip, sheet.el);

  // 远近尺：上头远，下头近，当中三档。按着不抢焦点：正写着的那一格不丢
  const notch = (fk, label, title, fn) => h('button', { type: 'button', title, dataset: { fk }, onmousedown: (e) => e.preventDefault(), onclick: fn }, label);
  const far = notch('#far', '远', '拉远　－', () => view.zoom(1 / 1.4)), near = notch('#near', '近', '推近　＋', () => view.zoom(1.4));
  const tiers = LEVELS.map((l, n) => notch('#tier' + n, l.name, l.name + '：' + l.note, () => tier(n)));
  const gauge = h('div.wa-chi.ws-tg', { role: 'group', 'aria-label': '远近' }, far, tiers, near);
  const root = h('div.wa', { onkeydown: (e) => onKey(e) }, map, sheet.strip);
  canvas.addEventListener('pointerdown', () => canvas.focus({ preventScroll: true }));

  // 搭页的时候还没挂上去，头一回量不出纸宽：挂上了、窗口变了大小，再让镜头躲开它。要赶在图量自己多大之前（先立的先报），头一眼就在正处
  if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (root.isConnected) giveWay(); }).observe(sheet.el);
  const view = eng.createView(canvas, {
    choose: (c, at) => chooseFromMap(c, at),
    hover: (c, xy) => hover(c, xy),
    disabled: () => !st.idx,
    titleScenario: () => (st.marks ? marks.scenario() : st.start ? start.scenario() : st.doc ? st.doc.scenario : null),
    zoomed: (k, fitted, flying) => (st.marks ? marks.autoTier(k, flying) : autoTier(k, fitted, flying)),
    notice: (text) => ctx?.notice?.(text),
    addCorner: (xy) => land.addCorner(xy),
    point: (from, to) => land.onPoint(from, to),
    dab: (c) => brush.dab(c), dip: (c) => brush.dipAt(c), lift: (ok) => brush.lift(ok)
  });
  // 一方、一道在图上的色：图例、名录、题签都照它，与图上看到的是同一色
  const dye = (r) => view.realmPaint(r.color, r.key);
  const dyeOf = (f) => view.realmPaint(f.color, f.id);
  const dyeSlice = (s) => view.circuitPaint(s.key) || dye(s.realm);

  const land = createLand({
    st, view, edit: (command, label) => edit(command, label), fail: (text) => fail(text), paint: (refit) => paint(refit), sheet: () => { paintMode(); paintSheet(); },
    redraw: () => { view.set(st.idx, scene(), false); paintMode(); },
    go: (...a) => go(...a), caps: () => caps(), jur: () => jur(), cellById: (id) => cellById(id), factions: () => validFactions(), dye: dyeOf, tone: dye, notice: (...x) => ctx?.notice?.(...x),
    dissolve: () => dissolve(), path: (label, back, note) => path([[label, back]], note), focusMap: () => canvas.focus({ preventScroll: true }),
    focus: (fk) => sheet.el.querySelector('[data-fk="' + fk + '"]')?.focus({ preventScroll: true })
  });

  const marks = createMarks({
    st, view, paint: (refit) => paint(refit), dissolve: () => dissolve(), notice: (...x) => ctx?.notice?.(...x), drop: () => { land.drop(); brush.drop(); }, focusMap: () => canvas.focus({ preventScroll: true }),
    path: (note) => path([[(st.cell || st.slice || st.realm || { label: '天下' }).label, () => marks.close()]], note)
  });

  const brush = createBrush({
    st, view, paint: (refit) => paint(refit), write: (p, label) => write(p, label), dissolve: () => dissolve(), clear: () => { marks.drop(); land.drop(); fail(''); }, notice: (...x) => ctx?.notice?.(...x),
    factions: () => validFactions(), dye: dyeOf, cellById: (id) => cellById(id), path: (label, back, note) => path([[label, back]], note), focusMap: () => canvas.focus({ preventScroll: true })
  });
  const start = createStart({
    st, view, edit: (command, label) => edit(command, label), fail: (text) => fail(text), paint: (refit) => paint(refit), sheet: () => { paintMode(); paintSheet(); }, go: (...a) => go(...a),
    factions: () => validFactions(), dye: dyeOf, notice: (...x) => ctx?.notice?.(...x), dissolve: () => dissolve(), focusMap: () => canvas.focus({ preventScroll: true }),
    path: (label, back, note) => path([[label, back]], note), except: () => (shell.session && shell.session.book) || ''
  });
  // 换一面：眼下的画留一层在上头，慢慢淡去——看得见是哪几处换了颜色
  let ghost = null;
  function dissolve() {
    const { width, height } = canvas;
    ghost?.remove();
    if (!width || document.documentElement.dataset.motion === 'less') return;
    const g = ghost = h('canvas.wa-ghost', { width, height, 'aria-hidden': 'true' });
    g.getContext('2d').drawImage(canvas, 0, 0);
    canvas.after(g);
    g.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-in-out' }).onfinish = () => g.remove();
  }

  // ---------- 挂上、刷新 ----------
  // 章页交来一个空槽：同一幅画挪进去。卷换了，选区从头来；稿改了，重索引、按编号找回选区
  function mount(slot, key, viewCtx) {
    ctx = viewCtx;
    if (!root.isConnected) { marks.drop(); brush.drop(); }   // 翻到别处去过：圈着的不留，笔也挂回去了
    if (viewCtx.doc !== st.doc) reset(viewCtx.doc);
    if (st.field !== key) { st.field = key; st.idx = null; }
    spine = createSpine({ chapter: (chapterById(ctx.ui.chapter) || { short: '舆图' }).short, book: st.doc.scenario.name, onTurn: turn, mid: gauge });
    put(root, spine.el, map, sheet.strip);
    slot.append(root);
    refresh();
    arrive(viewCtx.ui.sel);
  }

  // 从别处点名来看的一处（检索、国师的折子、落笔之后）：地块表里的第几处，或省道登记里的第几条。看过就抹掉，往后重画不再跳回去
  function arrive(sel) {
    const take = (list) => { const k = format([st.field, list]), i = sel.get(k); sel.delete(k); return i; };
    const cell = take('regions'), reg = take('circuitRegistry');
    if (!st.idx || st.draft || st.start) return;
    const c = cell != null && st.idx.cells.find((x) => x.i === cell);
    const s = reg != null && [...st.idx.slices.values()].find((x) => { const r = regOf(x); return r && r.i === reg; });
    if (c) go(2, c.realm, c.slice, c);
    else if (s) go(2, s.realm, s);
  }

  function reset(doc) {
    marks.drop();
    brush.drop();
    brush.forget();
    start.drop();
    land.drop();
    Object.assign(st, { doc, rev: -1, field: '', idx: null, level: 0, realm: null, slice: null, cell: null, lit: '',
      checking: false, audit: null, auditRev: -1, jur: null, jurRev: -1, roadsKey: '', terrains: null, terrainsRev: -1, caps: null, capsRev: -1,
      more: LIST_STEP, draft: null });
    fail('');
  }

  function refresh() {
    const doc = st.doc;
    if (!doc) return;
    const first = !st.idx;
    if (first || st.rev !== doc.revision) {
      try { st.idx = eng.index(doc.scenario, st.field); } catch (err) {
        st.idx = null;
        sheet.title({ name: '舆图', kind: '读不出来' });
        sheet.open(true);
        sheet.fill('bad', { body: h('p.wa-say.bad', '这幅地图读不出来：' + msg(err)) });
        return;
      }
      st.rev = doc.revision;
      Object.assign(st, relocate(st.idx, st));
      land.follow();
      marks.follow();
      start.follow();
    }
    paint(first);
    auditSoon();
  }

  // 回：是不是换了一幅纸（铺过图、撤了铺图），镜头从头收了
  function paint(refit = false) {
    tipCell = null;   // 换了一面、改了一笔，指着的那一处要重说
    if (!st.idx) return false;
    if (st.layer === 'terrain' && st.lit && !terrainRows().some((r) => r.name === st.lit)) st.lit = '';
    const near = refit && st.cell && st.tool !== 'boundary' && !st.marks ? neighborhood(st.cell) : null;
    unfold();
    const anew = st.marks ? view.set(marks.idx(), marks.scene(), false) : st.start ? view.set(start.idx(), start.scene(), refit) : view.set(st.idx, st.brush ? brush.scene() : scene(), refit && !near);
    if (near) view.fit(near);
    paintChrome();
    paintSheet();
    shell.refreshFocus?.();
    return anew;
  }

  // 眼下该收该展。纸盖住图右一截：镜头只照余下的收拢、居中
  const spot = () => (st.marks ? 'marks' : st.brush ? 'brush' : st.start ? 'start' : st.draft || st.tool || st.checking ? 'work' : st.cell || st.slice || st.realm ? 'place' : st.idx && !st.idx.cells.length ? 'blank' : 'world');
  function unfold() { sheet.open(st.unfolded[spot()]); giveWay(); }
  function giveWay() {
    const w = sheet.width();
    free.style.right = w + 'px';
    view.cover(w);
  }
  function flip() {
    if (!st.idx) return;
    st.unfolded[spot()] = !st.unfolded[spot()];
    unfold();
    if (st.cell && st.unfolded[spot()]) view.reveal(st.cell);
  }

  // 选着一处时，镜头收在它与四邻上：只框它一块，看不出它在哪儿
  const neighborhood = (c) => [c].concat((Array.isArray(c.r.neighbors) ? c.r.neighbors : []).map((id) => (st.idx.byId.get(id) || [])[0]).filter(Boolean));
  function fitHere() {
    if (st.marks) marks.again();
    else if (st.cell && st.idx) view.fit(neighborhood(st.cell));
    else view.fit();
  }

  function scene() {
    return Object.assign({ level: st.level, realm: st.realm, slice: st.slice, selected: st.cell,
      roads: st.layer === 'roads' && st.cell && !st.draft && !st.cut ? routesOf(st.cell) : null,
      layer: st.layer, litTerrain: st.layer === 'terrain' ? st.lit : '', multi: null,
      boundary: st.tool === 'boundary' && !!st.cell, drawing: st.draft ? st.draft.points : null }, land.scene());
  }

  // 这一卷是不是工坊起的图（同一修订只问一回）：draw 绘地、勘界、补绘；reshape 撤除；lay 国师铺一整幅。分设、划地、并入不问这个，哪幅图都做得
  function caps() {
    if (st.capsRev !== st.rev || !st.caps) {
      const sc = st.doc.scenario;
      let draw = false, reshape = false, lay = false;
      try { draw = eng.canDraw(sc); reshape = draw && eng.canReshape(sc); lay = eng.canLay(sc); } catch (_err) { draw = reshape = lay = false; }
      st.caps = { draw, reshape, lay };
      st.capsRev = st.rev;
    }
    return st.caps;
  }
  const validFactions = () => [...st.idx.factions.values()].filter((f) => !f.why);
  const cellById = (id) => { const list = (id && st.idx.byId.get(id)) || []; return list.length === 1 ? list[0] : null; };

  // ---------- 图上的器物 ----------
  const bare = () => !(st.marks ? marks.idx() : st.start ? start.idx() : st.idx).cells.length;   // 眼下这一面是空图
  function paintChrome() {
    lens.setValue(st.layer);
    // 绘地时只许挪图、推拉：三档、鱼尾都歇着（一点就离了正在勾的这块）；Ctrl Z 撤的是落下的点。空图没有可分档、可设色的
    const drawing = !!st.draft, none = bare(), level = st.marks ? st.marks.level : st.level;
    root.classList.toggle('ws-own-undo', drawing || !!st.start);
    root.classList.toggle('blank', none || !!st.start);   // 借来的图上只点治所：透镜、笔都收着
    tiers.forEach((b, n) => { const on = !none && n === level; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.disabled = drawing || none; });
    paintSpine();
    paintPen();
    paintLegend();
    paintMode();
  }

  // 挂着的笔：毫尖是拿起来会蘸的那一样；拿在手上时只剩一枚挂钉，点它就挂回去。动着地界时歇着
  function paintPen() {
    const held = !!st.brush, ink = held ? brush.now() : brush.next(), land = st.layer !== 'terrain';
    pen.disabled = !!st.draft || !!st.tool;
    pen.classList.toggle('on', held);
    pen.setAttribute('aria-pressed', String(held));
    if (ink) pen.style.setProperty('--c', ink.color); else pen.style.removeProperty('--c');
    pen.dataset.tiao = held ? '把笔挂回去（Esc）' : (ink ? '蘸「' + ink.name + '」的颜料' : '蘸一方的颜料') + '，在图上点一处、抹一片：染到哪儿，' + (land ? '哪儿就归它' : '哪儿就是这种地形');
  }

  function paintSpine() {
    if (st.marks) { spine.paint(marks.spine()); return; }
    const { list, at } = beside(st.idx, st), still = !!st.draft || !!st.start || !!st.brush || !!st.tool;
    if (at < 0) { spine.paint(Object.assign({}, ctx.leaf ? ctx.leaf() : { at: 1, of: 1 }, still ? { prev: '', next: '' } : null)); return; }
    const word = st.cell ? '一处' : st.slice ? '一道' : '一方', tell = (x, way) => (x && !still ? way + word + '「' + x.label + '」' : '');
    spine.paint({ at: at + 1, of: list.length, prev: tell(list[at - 1], '上'), next: tell(list[at + 1], '下') });
  }

  function paintMode() {
    const words = st.marks ? marks.hint() : st.brush ? brush.hint() : st.start ? start.hint() : land.hint(), at = document.activeElement, fk = at && modeBar.contains(at) && at.dataset.fk;
    modeBar.hidden = !words;
    modeBar.classList.toggle('kan', !!st.marks || !!st.brush);
    modeBar.classList.toggle('ran', !!st.brush);
    put(modeBar, words);
    if (fk) modeBar.querySelector('[data-fk="' + CSS.escape(fk) + '"]')?.focus({ preventScroll: true });
  }

  function terrainRows() {
    if (st.terrainsRev !== st.rev || !st.terrains) {
      const by = new Map();
      for (const c of st.idx.cells) {
        const name = eng.terrainLabel(c.r.terrain) || UNREGISTERED;
        by.set(name, (by.get(name) || 0) + 1);
      }
      st.terrains = [...by].map(([name, count]) => ({ name, count, color: eng.terrainKey(name).color })).sort((a, b) => b.count - a.count);
      st.terrainsRev = st.rev;
    }
    return st.terrains;
  }

  // 图例：地形是一排颜料（点一样，单看它；拿着笔，就是蘸它），交通是三样线
  function paintLegend() {
    legend.hidden = st.layer === 'land' || bare();
    legend.classList.toggle('die', !!st.brush);
    if (st.layer === 'terrain' && st.brush) {
      const got = brush.now();
      put(legend, brush.inks().map((x) => { const on = !!got && x.v === got.v; return h('button' + (on ? '.on' : ''), { type: 'button', '--c': x.color, 'aria-pressed': String(on), title: on ? null : '蘸「' + x.name + '」', onclick: () => brush.dip(x.v) }, x.name); }));
    } else if (st.layer === 'terrain') {
      put(legend, terrainRows().map((r) => h('button' + (r.name === st.lit ? '.on' : ''), { type: 'button', '--c': r.color, disabled: !!st.marks, 'aria-pressed': String(r.name === st.lit),
        title: r.name + '：' + cnt(r.count) + ' 处' + (r.name === st.lit ? '。再点一下，看全部' : '。点一下，单看它'), onclick: () => { st.lit = st.lit === r.name ? '' : r.name; paint(false); } }, r.name)));
    } else if (st.layer === 'roads') {
      put(legend, ROADS.map(([k, label]) => h('span', h('i.' + k), label)), st.cell || st.marks ? null : h('small', '选一处州县，看它通向哪里'));
    } else put(legend);
  }

  function hover(c, xy) {
    if (!c || !xy) { tip.hidden = true; tipCell = null; return; }
    if (c !== tipCell) {
      tipCell = c;
      const lines = st.marks || st.brush || st.start || st.cut ? null : st.level === 0 ? [c.realm.label, cnt(c.realm.slices.length) + ' 道 ' + cnt(c.realm.cells.length) + ' 处']
        : st.level === 1 ? [c.slice.label, c.realm.label]
        : [c.label, (st.layer === 'terrain' ? (eng.terrainLabel(c.r.terrain) || UNREGISTERED) + ' · ' : '') + c.slice.label];
      put(tip, lines ? [h('b', lines[0]), h('small', lines[1])] : (st.marks ? marks : st.start ? start : st.cut ? land : brush).tell(c));
    }
    tip.hidden = false;
    const x = Math.min(xy[0] + 16, map.clientWidth - sheet.width() - tip.offsetWidth - 10);
    const y = Math.min(xy[1] + 18, map.clientHeight - tip.offsetHeight - 10);
    tip.style.transform = 'translate(' + Math.round(Math.max(8, x)) + 'px, ' + Math.round(Math.max(8, y)) + 'px)';
  }

  // ---------- 走动 ----------
  function go(level, realm = null, slice = null, cell = null, refit = true) {
    marks.drop();
    brush.drop();
    start.drop();
    if (!cell || !st.cell || cell.id !== st.cell.id) land.drop();
    Object.assign(st, { level, realm, slice, cell, checking: false, more: LIST_STEP });
    fail('');
    paint(refit);
    if (cell && !refit) view.reveal(cell);
  }
  // 名录、下划线的名字点过去：凭编号认（稿子改过一笔，手上的可能是旧索引里的）
  const goRealm = (key) => { const r = st.idx.realms.get(key); if (r) go(1, r); };
  const goSlice = (key) => { const s = st.idx.slices.get(key); if (s) go(2, s.realm, s); };
  const goCell = (id, refit = true) => { const c = (st.idx.byId.get(id) || [])[0]; if (c) go(2, c.realm, c.slice, c, refit); };

  // 图上点一处：天下那一档选它那一方，省道选它那一道，州县选它本身（镜头不动，人正指着它；压在签底下的才挪出来）
  function chooseFromMap(c, at) {
    if (!c) return;
    if (st.marks) marks.choose(c);
    else if (st.start) start.choose(c);
    else if (land.choose(c, at)) return;   // 正割着地：图上点的都归它
    else if (st.level === 0) go(1, c.realm);
    else if (st.level === 1) go(2, c.realm, c.slice);
    else go(2, c.realm, c.slice, c, false);
  }

  // 点一档。什么也没选：只换点选的粒度、镜头推到那一档的远近；选着：退到那一层的选区。已圈着的再点一下，收拢到全幅
  function tier(n) {
    if (st.marks) { marks.tier(n); return; }
    if (n === st.level && !st.cell) { fitHere(); return; }
    if (!st.realm && !st.slice && !st.cell) {
      st.level = n;
      st.checking = false;
      paint(false);
      if (n) view.flyTier(n); else view.fit();
    } else if (n === 0) go(0);
    else if (n === 1) go(1, st.realm);
    else go(2, st.realm, st.slice);
  }

  // 什么也没选时，推近拉远自动换档
  function autoTier(k, fitted, flying) {
    if (fitted || flying || !st.idx || st.realm || st.slice || st.cell) return;
    const n = tierAt(k, st.level);
    if (n !== st.level) { st.level = n; queueMicrotask(() => paint(false)); }
  }

  // 鱼尾、Alt ↑↓：同列的上一处、下一处；没选着就翻页
  function turn(by) {
    if (!st.idx || st.draft || st.start || st.brush || st.tool) return;
    if (st.marks) { marks.turn(by); return; }
    const { list, at } = beside(st.idx, st), to = list[at + by];
    if (at < 0) ctx.leaf?.().turn(by);
    else if (to && st.cell) go(2, to.realm, to.slice, to);
    else if (to && st.slice) go(2, to.realm, to);
    else if (to) go(1, to);
  }

  // Esc：一层层往外退；退到天下，把签也收了
  function up() {
    if (st.marks) marks.close();
    else if (st.tool) land.close();
    else if (st.checking) check(false);
    else if (st.cell) go(2, st.realm, st.slice);
    else if (st.slice) go(1, st.realm);
    else if (st.realm) go(0);
    else if (st.unfolded.world && st.idx.cells.length) flip();
    else return false;
    return true;
  }

  function setLayer(v) {
    if (v === st.layer) return;
    if (st.brush && v === 'roads') brush.close(); else brush.settle();   // 换透镜就是换一碟颜料；交通没有可染的，搁笔
    st.layer = v;
    st.lit = '';
    paint(v === 'roads' && !!st.cell);   // 交通透镜下选着州县：镜头收拢到它与邻地
  }

  function onKey(e) {
    const t = e.target;
    if (e.isComposing || (t && t.closest && t.closest('input:not([type=range]), select, textarea, .ws-pick'))) return;
    if (land.key(e) || (st.start && start.key(e)) || (st.brush && brush.key(e)) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { if (st.idx && up()) e.preventDefault(); }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); view.zoom(1.4); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); view.zoom(1 / 1.4); }
    else if (e.key === '0') { e.preventDefault(); fitHere(); }
  }

  // ---------- 改 ----------
  // 引擎出新稿与路径清单，工作本一笔写进；不成就在签上说为什么，不动稿子。
  // 成了回引擎的回执（id 是新立或留下的那一处），此时索引已跟上新稿
  function edit(command, label) {
    let p;
    try { p = eng.plan(st.doc.scenario, command); } catch (err) { fail(msg(err)); return null; }
    return write(p, label || '舆图：' + p.detail);
  }
  function write(p, label) {
    const doc = st.doc;
    try { doc.applyPaths(p.next, p.paths, label, { origin }); } catch (err) { fail('写不进：' + msg(err)); return null; }
    fail('');
    if (st.rev !== doc.revision && root.isConnected) refresh();
    return p;
  }
  function fail(text) {
    sheet.fail(text);
    if (text) ctx?.notice?.('舆图没改：' + text);
  }

  // 稿子变了（自己改的、撤销重做、国师落笔）
  function light() {
    if (st.doc && root.isConnected) refresh();
  }

  // ---------- 图边的签 ----------
  // 哪一格正开着单子（色谱挑一样就写一笔，单子不收）：图照改，这一页等单子收了再重写，不把手上的单子撤走
  function paintSheet() {
    const page = st.marks ? marks.page() : st.brush ? brush.page() : st.start ? start.page() : st.draft || st.tool ? land.page() : st.checking ? auditPage() : st.cell ? cellPage(st.cell) : st.slice ? slicePage(st.slice) : st.realm ? realmPage(st.realm) : st.idx.cells.length ? worldPage() : blankPage();
    sheet.title(page);
    paintMark();
    if (sheet.holding()) return;
    if (sheet.picking()) {
      if (!waiting) (waiting = new MutationObserver(() => { if (!sheet.picking()) { waiting.disconnect(); waiting = null; if (st.idx) paintSheet(); } })).observe(sheet.el, { childList: true, subtree: true });
      return;
    }
    // 签换了页，手上的焦点跟着旧页没了：交还给图，Esc、＋－这些键才接得上
    if (sheet.fill(page.key, page)) canvas.focus({ preventScroll: true });
  }

  const link = (label, fn, title) => h('button.wa-to', { type: 'button', title: title || null, onclick: fn }, label);
  // 所在：往外几层的名，点了回去；右端是这一层有多少
  const path = (steps, note) => [h('span', steps.map(([label, fn], i) => [i ? h('i', '›') : null, fn ? link(label, fn, '回到' + label) : label])), note ? h('small', note) : null];
  const outer = (...more) => [['天下', () => go(0)]].concat(more);
  const sizeOf = (r) => cnt(r.slices.length) + ' 道 ' + cnt(r.cells.length) + ' 处';

  // 名录的一行：色、名、一串点、注。指着哪一行，图上那一块亮起来
  const row = (name, note, color, cell, fn) => h('button.wa-row', { type: 'button', onclick: fn, onpointerenter: () => view.light(cell), onpointerleave: () => view.light(null) },
    h('i.ws-se-c', { '--c': color }), h('b', name), h('u'), h('small', note));
  function rows(list, make) {
    const out = list.slice(0, st.more).map(make);
    if (list.length > st.more) out.push(h('button.ws-pb.bare', { type: 'button', onclick: () => { st.more += LIST_STEP; paintSheet(); } }, '再列 ' + cnt(Math.min(LIST_STEP, list.length - st.more)) + ' 项（共 ' + cnt(list.length) + '）'));
    return h('div.wa-rows', out);
  }
  const drawBtn = (opts) => (caps().draw ? h('button.ws-pb.bare', { type: 'button', title: '在图上一点一点勾出一处新州县', onclick: () => land.start(opts) }, '绘地') : null);

  // 请国师：核疆界、讲形势、补区划……话照这一处说；末一项圈定了自己说
  function guoshi(at, segs, label, admin = null) {
    if (!ctx.say && !ctx.ask) return null;
    const items = ctx.say ? mapAsks(st.doc.scenario, at, segs, label, admin).map((a) => ({ label: a.label, hint: a.hint, onpick: () => ctx.say(a.text, { send: true, pin: a.pin }) })) : [];
    if (ctx.ask) items.push({ label: '自己说…', hint: '圈定这一处，话自己写', onpick: () => ctx.ask({ path: format(segs), label: '舆图 · ' + label }) });
    return menuButton('请国师', items, { title: '把这一处交国师：核疆界、讲形势，或自己说', cls: '.shi', zhu: true, start: true });
  }

  function worldPage() {
    const idx = st.idx, a = known(), bare = brush.inks('land').filter((x) => !x.n);
    return {
      key: 'world', name: '天下', kind: cnt(idx.realms.size) + ' 方 ' + cnt(idx.circuits.size) + ' 道 ' + cnt(idx.cells.length) + ' 处',
      path: path([['各方疆域']], '点一方进去'),
      body: [rows(byCells(idx.realms.values()), (r) => row(r.label, sizeOf(r), dye(r), r.cells[0], () => goRealm(r.key))),
        bare.length ? fold('bare', '还没有地的', cnt(bare.length) + ' 方', () => rows(bare, (x) => row(x.name, '给块地', x.color, null, () => brush.take(x.v)))) : null],
      foot: [guoshi('world', [st.field], '整幅图'), h('button.ws-pb.bare', { type: 'button', title: '查一遍归属、隶属、区划、轮廓、接壤、通路', onclick: () => check(true) }, '体检', a ? h('small' + (a.ok ? '.ok' : '.bad'), a.ok ? '无误' : cnt(a.problems.length) + ' 处') : null), drawBtn({})]
    };
  }

  function blankPage() {
    const ask = ctx.say && caps().lay ? layAsk(st.doc.scenario) : null;
    return {
      key: 'blank', name: '空图', kind: '还没有州县', path: path([['起头']]),
      body: land.blank(() => shell.navigate({ chapter: 'factionsSociety', key: 'factions' }), ask && { hint: ask.hint, run: () => ctx.say(ask.text, { send: true }) }, caps().lay && (() => start.open())),
      foot: [guoshi('blank', [st.field], '整幅图')]
    };
  }

  function realmPage(r) {
    const f = r.fac;
    const why = !f ? (r.key === 'unowned' ? '这些州县没有归属：点进一处，给它定一方；或拿起笔，成片地染。' : '这一方不在本卷的势力表里（地图上记的归属是「' + r.key + '」）。') : f.why || '';
    return {
      key: 'r:' + r.key, name: r.label, kind: '势力', tone: dye(r), path: path(outer(), sizeOf(r)),
      body: [why ? h('p.wa-say.bad', why) : null,
        f && !f.why ? h('div.wa-form', field('旗色', colorEditor(ctx, ['factions', f.i, 'color'], flagColor(st.doc.scenario, f.f)))) : null,
        rows(byCells(r.slices), (s) => row(s.label, cnt(s.cells.length) + ' 处' + (s.registered ? '' : ' · 未登记'), dyeSlice(s), s.cells[0], () => goSlice(s.key)))],
      foot: [f ? guoshi('realm', ['factions', f.i], r.label) : null,
        f ? h('button.ws-pb.bare', { type: 'button', title: '到「势力」章看这一方的全部字段', onclick: () => shell.navigate({ chapter: 'factionsSociety', key: 'factions', sel: [['factions'], f.i] }) }, '势力详情') : null,
        f && !f.why ? h('button.ws-pb.bare', { type: 'button', title: '拿起笔，蘸它的颜料：在图上点一处、抹一片，都归它', onclick: () => brush.take(f.id) }, '添地') : null,
        f && !f.why ? drawBtn({ ownerId: f.id }) : null]
    };
  }

  const regOf = (s) => { const list = st.idx.registry.get(s.id); return list && list.length === 1 ? list[0] : null; };

  function slicePage(s) {
    const reg = regOf(s), can = !!(reg && s.registered && s.circuit), f = s.realm.fac;
    return {
      key: 's:' + s.key, name: s.label, kind: '省道', tone: dye(s.realm), path: path(outer([s.realm.label, () => goRealm(s.realm.key)]), cnt(s.cells.length) + ' 处'),
      body: [h('div.wa-form', field('道名', nameIn(s.label, (v) => edit({ kind: 'circuit', id: s.id, name: v }), { fk: 'slice-name', off: !can }), can ? '' : '这一道在省道登记里没有唯一的一条，不能在这里改名'),
          field('归属', fromRoster({ fk: 'slice-owner', cur: f && !f.why ? f.id : null, text: s.realm.label, dot: dye(s.realm), hint: '寻一方势力', rows: brush.pots(), pick: (v) => brush.wash(s.cells, v) }), '州县连同官长、账目，整道改归')),
        rows(s.cells, (c) => { const t = eng.terrainLabel(c.r.terrain); return row(c.label, c.why ? '只读' : t || UNREGISTERED, eng.terrainKey(t || UNREGISTERED).color, c, () => goCell(c.id)); })],
      foot: [reg ? guoshi('slice', [st.field, 'circuitRegistry', reg.i], s.label) : null, f && !f.why ? drawBtn({ ownerId: f.id, circuitId: s.id }) : null]
    };
  }

  function cellPage(c) {
    const idx = st.idx, sc = st.doc.scenario, off = !!c.why, keys = !!ctx.ui.keys;
    const set = (values) => edit({ kind: 'cell', id: c.id, values });
    const terrains = eng.terrainOptions(idx), t = c.r.terrain;
    const j = jur();
    let opts;
    try { opts = eng.circuitOptions(sc, idx, c, j || undefined); } catch (err) { opts = { rows: [], why: msg(err) }; }
    const node = j ? j.cells.get(c.id) : null;
    const roads = routesOf(c);
    return {
      key: 'c:' + c.id, name: c.label, kind: '州县', tone: dye(c.realm), path: path(outer([c.realm.label, () => goRealm(c.realm.key)], [c.slice.label, () => goSlice(c.slice.key)])),
      body: [off ? h('p.wa-say.bad', c.why + '：这一处暂只读。') : null,
        h('div.wa-form',
          field('名称', nameIn(c.label, (v) => set({ name: v }), { fk: 'cell-name', off })),
          field('归属', fromRoster({ fk: 'cell-owner', off, cur: c.fac && !c.fac.why ? c.owner : null, text: c.realm.label, dot: dye(c.realm), hint: '寻一方势力', rows: brush.pots(), pick: (v) => set({ ownerId: v }) })),
          field('隶属', fromRoster({ fk: 'cell-circuit', off: off || !opts.rows.length, cur: c.slice.id, text: c.slice.label, hint: '寻一道',
            rows: opts.rows.map((s) => ({ v: s.id, name: s.label, note: cnt(s.cells.length) + ' 处' })), pick: (v) => edit({ kind: 'jurisdiction', id: c.id, circuitId: v }) }), off || opts.rows.length ? '' : opts.why),
          field('地形', fromLots({ fk: 'cell-terrain', off, cur: t, text: t ? eng.terrainLabel(t) : '', ph: UNREGISTERED, dot: eng.terrainKey(eng.terrainLabel(t) || UNREGISTERED).color,
            options: terrains.map((x) => [x, eng.terrainLabel(x)]), pick: (v) => set({ terrain: v }) })),
          field('区划', node ? link(String(node.node.name || node.node.id || node.pathKey), () => shell.navigate({ chapter: 'adminMap', key: 'adminHierarchy', node: node.pathKey }), '到「行政区划」看这一处：户口、赋税、职官都在那里') : h('span.ws-ro', '尚无唯一的行政登记'), node ? census(node.node) : ''),
          keys ? field('编号', h('code.wa-id', c.id)) : null),
        fold('roads', '通路', cnt(roads.length) + ' 条', () => (roads.length ? roads.map((r) => roadRow(c, r, off)) : h('p.wa-say', '这一处没有登记接壤的邻地。')), st.layer === 'roads'),
        land.tools(c),
        keys ? fold('raw', '原文', '地块表里的这一条', () => h('pre.wa-raw.ws-scroll', JSON.stringify(c.r, null, 2))) : null],
      foot: guoshi('cell', [st.field, 'regions', c.i], c.label, node && parse(node.pathKey))
    };
  }
  // 区划那一条里记着的几样大数
  const census = (d) => [['population', '人口', (n) => (n >= 1e4 ? wan(n) : cnt(n))], ['minxin', '民心', cnt], ['corruption', '贪腐', cnt], ['prosperity', '繁荣', cnt]]
    .filter(([k]) => Number.isFinite(d[k])).map(([k, label, say]) => h('span', label + ' ' + say(d[k])));
  // 折着的一节：开着才写里头的
  function fold(id, title, note, fill, forced = false) {
    const open = forced || st.folds.has(id), det = h('details.ws-grp.fold', { open: open || null }, h('summary', { dataset: { fk: 'fold-' + id } }, h('b', title), h('small', note)), open ? fill() : null);
    det.addEventListener('toggle', () => {
      if (det.open === open) return;
      if (det.open) st.folds.add(id); else st.folds.delete(id);
      if (det.open && det.children.length < 2) append(det, [fill()]);
    });
    return det;
  }

  // 一条通路：哪一路、通向哪里、路名、设不设驿（驿道只设在陆路）
  function roadRow(c, r, off) {
    const target = (st.idx.byId.get(r.to) || [])[0], name = target ? link(r.target, () => goCell(r.to, false), '到' + r.target) : h('b', r.target);
    if (r.why) return h('div.wa-lu.off', h('i'), name, h('small', r.why));
    const dry = r.type === 'land';
    return h('div.wa-lu', h('i.' + (r.hasPostRoad ? 'post' : dry ? 'land' : 'water'), { title: r.hasPostRoad ? '驿道' : { land: '陆路', water: '水路', sea: '海路' }[r.type] || r.type }), name,
      nameIn(r.name, (v) => edit({ kind: 'route', id: c.id, to: r.to, values: { name: v } }), { fk: 'road:' + r.to, off, ph: '路名', empty: true }),
      h('span.ws-tg', h('button' + (r.hasPostRoad ? '.on' : ''), { type: 'button', disabled: off || !dry, 'aria-pressed': String(!!r.hasPostRoad), dataset: { fk: 'post:' + r.to },
        title: !dry ? '驿道只设在陆路' : r.hasPostRoad ? '这条设了驿；再点一下撤驿' : '设驿：文书往来更快', onclick: () => edit({ kind: 'route', id: c.id, to: r.to, values: { hasPostRoad: !r.hasPostRoad } }) }, '驿')));
  }

  function routesOf(c) {
    const key = st.rev + ':' + c.i;
    if (st.roadsKey !== key) {
      st.roadsKey = key;
      try { st.roads = c.why ? [] : eng.routes(st.idx, c.id); } catch (_err) { st.roads = []; }
    }
    return st.roads;
  }
  function jur() {
    if (st.jurRev !== st.rev) {
      st.jurRev = st.rev;
      try { st.jur = eng.jurisdictions(st.doc.scenario, st.idx); } catch (_err) { st.jur = null; }
    }
    return st.jur;
  }

  // ---------- 体检 ----------
  // 整幅图查一遍（同一修订只查一回）。改停了手自己查，查出要改的，题签上写着几处
  const known = () => (st.audit && st.auditRev === st.rev && !st.audit.error ? st.audit : null);
  function auditNow() {
    if (st.auditRev !== st.rev || !st.audit) {
      st.auditRev = st.rev;
      try { st.audit = eng.audit(st.doc.scenario); } catch (err) { st.audit = { error: msg(err) }; }
    }
    paintMark();
    return st.audit;
  }
  function paintMark() {
    const a = known();
    sheet.mark(a && !a.ok && !st.marks ? a.problems.length : 0);
  }
  function auditSoon() {
    clearTimeout(auditTimer);
    if (!st.idx || !st.idx.cells.length) { sheet.mark(0); return; }
    auditTimer = setTimeout(() => { if (st.idx && root.isConnected) { const was = known(); auditNow(); if (!was && spot() === 'world') paintSheet(); } }, 400);
  }
  function check(on) {
    st.checking = on;
    if (on) st.unfolded.work = true;
    unfold();
    paintSheet();
  }
  function auditPage() {
    const a = auditNow(), back = path([['天下', () => check(false)]]);
    if (a.error) return { key: 'check', name: '体检', kind: '没查完', path: back, body: h('p.wa-say.bad', a.error) };
    const s = a.summary;
    return {
      key: 'check', name: '体检', kind: a.ok ? '无误' : cnt(a.problems.length) + ' 处要改', path: back,
      body: [h('p.wa-say', '图上 ' + cnt(s.cells) + ' 处州县，分属 ' + cnt(st.idx.realms.size) + ' 方、' + cnt(s.circuits) + ' 道；' + cnt(s.shapes) + ' 处有轮廓，' + cnt(s.links) + ' 处对得上行政区划，接壤 ' + cnt(s.borders) + ' 对，登记的通路 ' + cnt(s.roads) + ' 条。'),
        a.ok && !a.warnings.length ? h('p.wa-say.ok', '归属、隶属、区划、轮廓、接壤、通路都查过了，没有要改的。') : null, issues('要改', a.problems, true), issues('可留意', a.warnings, false)],
      foot: null
    };
  }
  // 同一句毛病并成一条，点州县名飞过去
  function issues(title, list, bad) {
    if (!list.length) return null;
    const by = new Map();
    for (const p of list) { if (!by.has(p.message)) by.set(p.message, []); by.get(p.message).push(p); }
    return h('section.ws-grp.wa-issues' + (bad ? '.bad' : ''), h('h4', title, h('small', cnt(list.length) + ' 处')),
      [...by].map(([m, items]) => {
        const named = items.filter((p) => p.id);
        return h('details', { open: by.size <= 3 && named.length <= 12 ? true : null },
          h('summary', h('span', m), h('small', cnt(items.length))),
          named.length ? h('p', named.slice(0, 60).map((p) => link(p.name || p.id, () => goCell(p.id))), named.length > 60 ? h('small', '还有 ' + cnt(named.length - 60) + ' 处') : null) : null);
      }));
  }

  // 国师席随话带的「眼下在看哪一处」
  function where() {
    if (!st.idx) return null;
    const f = st.field, seen = st.marks && marks.where();
    if (seen) return { segs: [f, 'regions', seen.i], list: [f, 'regions'], index: seen.i };
    if (st.marks) return { segs: [f] };
    if (st.cell) return { segs: [f, 'regions', st.cell.i], list: [f, 'regions'], index: st.cell.i };
    const reg = st.slice ? regOf(st.slice) : null;
    if (reg) return { segs: [f, 'circuitRegistry', reg.i], list: [f, 'circuitRegistry'], index: reg.i };
    if (st.realm && st.realm.fac) return { segs: ['factions', st.realm.fac.i], list: ['factions'], index: st.realm.fac.i };
    return { segs: [f] };
  }

  function dispose() {
    clearTimeout(auditTimer);
    land.dispose();
    marks.dispose();
    brush.dispose();
    start.dispose();
    waiting?.disconnect();
    view.dispose();
    root.remove();
  }

  // 国师动过的几处圈出来看：一份改动（s，见 marks.js）凭它的 id 认
  const here = (field) => root.isConnected && !!st.idx && st.field === field, shows = (id) => root.isConnected && !!st.marks && st.marks.s.id === id;
  const busy = () => root.isConnected && (!!st.draft || !!st.start || !!st.tool || !!st.brush);   // 手上正绘着、起着、勘着、染着
  return { mount, light, where, turn, dispose, marks: {
    here, shows, show: marks.show,
    busy, free: (field) => here(field) && !busy() && !sheet.picking() && !sheet.el.contains(document.activeElement),   // 图正摆着，手上没在写、没在绘
    point: (id, keys) => { if (shows(id)) marks.point(keys); },
    retake: (id) => { if (shows(id)) marks.retake(); },
    recheck: () => { if (st.marks && root.isConnected) { marks.follow(); paint(false); } },   // 账上有变：圈着的还作不作数，再看一眼
    hide: (id) => { if (shows(id)) marks.close(); },
    // 落了：圈抹去，图停在眼下这一处，已是落下后的样子
    settle: (id) => { if (shows(id)) go(st.marks.level, null, null, null, false); }
  } };
}
