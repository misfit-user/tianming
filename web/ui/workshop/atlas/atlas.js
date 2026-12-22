// 剧本工坊 · 舆图章：「舆图」一目里摊开整幅地图，看、点、改都在图上与图边的签上。
// 图左缘三枚层级印（天下 / 省道 / 州县）定点选的粒度，图上缘三枝透镜签（势力 / 地形 / 交通）定设色，
// 检索条直飞一处。图右一张签随选区换：天下列各方，一方列其省道，一道列其州县，一处给一张表——
// 名称、归属、地形、隶属、通路。「体检」列出整幅图的毛病，点一条飞到那一处。
// 画幅、索引、命令全借舆图引擎（经 adapter/workshop-atlas.js）。一处工坊只起一幅画：canvas、题名、浮雕都重，
// 章页每回重绘把同一幅挪进新槽，镜头与选区不丢。
// 改动一律：引擎出「新稿 + 路径清单」，工作本 applyPaths 一笔写进（kind 'atlas'），可撤销、进改动史。
// 工坊自绘的图（引擎认得出、肯让动地界的）另有两样：「绘地」在图上一点一点勾出新州县，空图上「铺起始图」
// 每个势力先铺一块；一处州县的表下有「地界」——分设、并入、勘界、撤除。正式的大图只改名目，不动地界。
import { h, replaceChildren as put } from '../../core/dom.js';
import { sealButton, qianzi } from '../../kit/index.js';
import { format } from '../model/path.js';
import { topTitle } from '../model/catalog.js';
import { originId } from '../views/fields.js';
import * as eng from '../../adapter/workshop-atlas.js';
import { relocate, tierAt, search } from './pick.js';
import { seedPlan, circuitChoices, mergeTargets } from './sketch.js';

const cnt = (n) => String(n);   // 工坊里的数是数据：一律阿拉伯数字
const msg = (err) => String((err && err.message) || err || '未知的错');
const LEVELS = [
  { chars: ['天', '下'], name: '天下', note: '看各方疆域，点一方进去' },
  { chars: ['省', '道'], name: '省道', note: '看一方之内的省道，点一道进去' },
  { chars: ['州', '县'], name: '州县', note: '看州县，点一处来改' }
];
const LENSES = [
  { value: 'land', label: '势力', title: '势力：按归属设色' },
  { value: 'terrain', label: '地形', title: '地形：按地貌设色；图例里点一种，单看它' },
  { value: 'roads', label: '交通', title: '交通：看通路；选一处州县，看它通向哪里' }
];
const KIND = { realm: '势力', slice: '省道', cell: '州县' };
const ROAD_TYPES = { land: '陆路', water: '水路', sea: '海路' };
const LIST_STEP = 200;
const UNREGISTERED = '未登记';   // 与画幅「单看一种地形」的名目同字
const MAX_CORNERS = 160;          // 引擎一块地最多认这么多界点
const NEW_CIRCUIT = '#new';       // 省道下拉里「新设一道」那一行
const TOOLS = [
  { key: 'split', label: '分设', title: '从这一处划出一块，另立一处州县' },
  { key: 'merge', label: '并入', title: '把这一处并进相邻的同一方州县' },
  { key: 'boundary', label: '勘界', title: '挪动这一处的界点；共界的邻地跟着动' },
  { key: 'remove', label: '撤除', title: '把这一处从图上、区划里撤掉' }
];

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

// shell：外壳的 api（navigate、notice……）。回 { mount(slot, key, ctx), light(e), where(), dispose() }
export async function createAtlas(shell) {
  await Promise.all([eng.ensure(), ensureCss()]);
  const origin = originId();
  const st = {
    doc: null, rev: -1, field: '', idx: null, mirror: '',
    level: 0, realm: null, slice: null, cell: null,   // 选区：天下 → 一方 → 一道 → 一处
    layer: 'land', lit: '',                            // 透镜；地形透镜下单看的一种
    checking: false, audit: null, auditRev: -1,
    jur: null, jurRev: -1, roads: [], roadsKey: '', terrains: null, terrainsRev: -1,
    hits: [], hit: 0, more: LIST_STEP, raw: false, shown: '',
    draft: null,          // 绘地中：{ id（补绘时是那一处的编号）, points, name, ownerId, circuitId, circuitName, terrain, why }
    tool: '', form: {},   // 一处的「地界」里开着哪一样、表里填着什么
    pt: null,             // 勘界选着的界点 { from, to }
    caps: null, capsRev: -1, escAt: 0
  };
  let ctx = null;        // 章页交来的：doc、ask、notice
  let tipCell = null;

  // ---------- 图 ----------
  const canvas = h('canvas.wa-canvas', { tabIndex: 0, 'aria-label': '舆图：滚轮推近拉远，拖动挪图，点一处选它' });
  const titleB = h('b'), titleS = h('small');
  const seals = LEVELS.map((l, n) => {
    const s = sealButton({ chars: l.chars, size: '2.375rem', title: l.name + '：' + l.note, rotate: [-5, 3, -2][n], onclick: () => tier(n) });
    s.classList.add('wa-seal');
    return s;
  });
  const lens = qianzi(LENSES, { value: st.layer, onchange: (v) => setLayer(v) });
  lens.classList.add('wa-lens');
  const findIn = h('input.wa-q.ws-native-undo', { type: 'search', placeholder: '检索州县、省道、势力', spellcheck: 'false', 'aria-label': '在舆图里检索',
    oninput: () => onSearch(), onkeydown: (e) => onSearchKey(e),
    onfocus: () => { if (findIn.value.trim()) paintHits(); },
    onblur: () => setTimeout(() => { hitsBox.hidden = true; }, 150) });
  const hitsBox = h('ol.wa-hits.ws-scroll', { hidden: true });
  const legend = h('div.wa-legend', { hidden: true });
  const zb = (label, title, fn, extra = '') => h('button' + extra, { type: 'button', title, onclick: fn }, label);
  const zoomBox = h('div.wa-zoom',
    zb('＋', '推近（+）', () => view.zoom(1.4)),
    zb('－', '拉远（-）', () => view.zoom(1 / 1.4)),
    zb('全幅', '回到这一层的全幅（0）', () => fitHere(), '.small'));
  const tip = h('div.wa-tip', { hidden: true, 'aria-hidden': 'true' });
  const modeBar = h('div.wa-mode', { hidden: true, role: 'status' });   // 绘地、勘界时：在做什么、怎么收
  const stage = h('div.wa-stage', canvas, h('i.wa-frame'), h('div.wa-title', titleB, titleS),
    h('nav.wa-seals', { 'aria-label': '层级' }, seals), lens, h('div.wa-find', findIn, hitsBox), legend, zoomBox, modeBar, tip);

  // ---------- 图边的签 ----------
  const crumbs = h('nav.wa-crumbs', { 'aria-label': '所在' });
  const errBox = h('p.ws-hint.bad.wa-err', { hidden: true, role: 'alert' });
  const body = h('div.wa-body.ws-scroll', { dataset: { sk: 'atlas' } });
  const root = h('div.wa', { onkeydown: (e) => onKey(e) }, stage, h('aside.wa-slip', crumbs, errBox, body));
  canvas.addEventListener('pointerdown', () => canvas.focus({ preventScroll: true }));

  const view = eng.createView(canvas, {
    choose: (c) => chooseFromMap(c),
    hover: (c, xy) => hover(c, xy),
    disabled: () => !st.idx,
    titleScenario: () => (st.doc ? st.doc.scenario : null),
    zoomed: (k, fitted, flying) => autoTier(k, fitted, flying),
    notice: (text) => ctx?.notice?.(text),
    addCorner: (xy) => addCorner(xy),
    point: (from, to) => onPoint(from, to)
  });

  // ---------- 挂上、刷新 ----------
  // 章页交来一个空槽：同一幅画挪进去。卷换了，选区从头来；稿改了，重索引、按编号找回选区
  function mount(slot, key, viewCtx) {
    ctx = viewCtx;
    if (viewCtx.doc !== st.doc) reset(viewCtx.doc);
    const fields = eng.mapsOf(st.doc.scenario);
    if (fields.length && fields[0] !== key) {
      st.mirror = key;
      put(slot, mirrorPane(key, fields[0]));
      return;
    }
    st.mirror = '';
    if (st.field !== key) { st.field = key; st.idx = null; }
    slot.append(root);
    refresh();
    arrive(viewCtx.ui.sel);
  }

  // 从别处点名来看的一处（国师的折子、落笔之后）：地块表里的第几处，或省道登记里的第几条。看过就抹掉，往后重画不再跳回去
  function arrive(sel) {
    const take = (list) => { const k = format([st.field, list]), i = sel.get(k); sel.delete(k); return i; };
    const cell = take('regions'), reg = take('circuitRegistry');
    if (!st.idx || st.draft) return;
    const c = cell != null && st.idx.cells.find((x) => x.i === cell);
    const s = reg != null && [...st.idx.slices.values()].find((x) => { const r = regOf(x); return r && r.i === reg; });
    if (c) go(2, c.realm, c.slice, c);
    else if (s) go(2, s.realm, s);
  }

  function reset(doc) {
    Object.assign(st, { doc, rev: -1, field: '', idx: null, level: 0, realm: null, slice: null, cell: null, lit: '',
      checking: false, audit: null, auditRev: -1, jur: null, jurRev: -1, roadsKey: '', terrains: null, terrainsRev: -1,
      hits: [], hit: 0, more: LIST_STEP, raw: false, shown: '', draft: null, tool: '', form: {}, pt: null, caps: null, capsRev: -1 });
    findIn.value = '';
    hitsBox.hidden = true;
    fail('');
  }

  function refresh() {
    const doc = st.doc;
    if (!doc) return;
    const first = !st.idx;
    if (first || st.rev !== doc.revision) {
      try { st.idx = eng.index(doc.scenario, st.field); } catch (err) {
        st.idx = null;
        put(body, h('p.ws-hint.bad.wa-pad', '这幅地图读不出来：' + msg(err)));
        return;
      }
      st.rev = doc.revision;
      Object.assign(st, relocate(st.idx, st));
    }
    paint(first);
  }

  function paint(refit = false) {
    if (!st.idx) return;
    if (st.layer === 'terrain' && st.lit && !terrainRows().some((r) => r.name === st.lit)) st.lit = '';
    const near = refit && st.cell ? neighborhood(st.cell) : null;
    view.set(st.idx, scene(), refit && !near);
    if (near) view.fit(near);
    paintChrome();
    paintSlip();
    shell.refreshFocus?.();
  }

  // 选着一处时，镜头收在它与四邻上：只框它一块，看不出它在哪儿
  const neighborhood = (c) => [c].concat((Array.isArray(c.r.neighbors) ? c.r.neighbors : []).map((id) => (st.idx.byId.get(id) || [])[0]).filter(Boolean));
  function fitHere() {
    if (st.cell && st.idx) view.fit(neighborhood(st.cell));
    else view.fit();
  }

  function scene() {
    return { level: st.level, realm: st.realm, slice: st.slice, selected: st.cell,
      roads: st.layer === 'roads' && st.cell && !st.draft ? routesOf(st.cell) : null,
      layer: st.layer, litTerrain: st.layer === 'terrain' ? st.lit : '', multi: null,
      boundary: st.tool === 'boundary' && !!st.cell, drawing: st.draft ? st.draft.points : null };
  }

  // 这一卷肯不肯动地界（同一修订只问一回）：draw 绘地、勘界、补绘；reshape 分设、并入、撤除
  function caps() {
    if (st.capsRev !== st.rev || !st.caps) {
      const sc = st.doc.scenario;
      let draw = false, reshape = false;
      try { draw = eng.canDraw(sc); reshape = draw && eng.canReshape(sc); } catch (_err) { draw = reshape = false; }
      st.caps = { draw, reshape };
      st.capsRev = st.rev;
    }
    return st.caps;
  }
  const validFactions = () => [...st.idx.factions.values()].filter((f) => !f.why);

  // ---------- 图上的器物 ----------
  function paintChrome() {
    const idx = st.idx;
    titleB.textContent = String(st.doc.scenario.name || '未命名剧本');
    titleS.textContent = idx.cells.length ? cnt(idx.realms.size) + ' 势力 · ' + cnt(idx.circuits.size) + ' 省道 · ' + cnt(idx.cells.length) + ' 州县' : '空图 · 还没有州县';
    seals.forEach((s, n) => { s.classList.toggle('on', n === st.level); s.setAttribute('aria-pressed', n === st.level ? 'true' : 'false'); });
    lens.setValue(st.layer);
    root.dataset.level = String(st.level);
    root.dataset.layer = st.layer;
    // 绘地时只许挪图、推拉：层级印、检索都歇着（一点就离了正在勾的这块）；Ctrl Z 撤的是落下的点
    const drawing = !!st.draft;
    root.classList.toggle('drawing', drawing);
    root.classList.toggle('ws-native-undo', drawing);
    for (const s of seals) s.disabled = drawing;
    findIn.disabled = drawing;
    paintLegend();
    paintMode();
  }

  function paintMode() {
    const k = (t) => h('kbd', t);
    if (st.draft) {
      const n = st.draft.points.length;
      put(modeBar, h('b', st.draft.id ? '补绘' : '绘地'), h('span', '已落 ' + cnt(n) + ' 点'),
        n >= 3 ? h('span', '点回首点或按', k('回车'), '收笔') : h('span', '在虚线框里点出轮廓'),
        h('span', k('Ctrl Z'), '撤一点'), h('span', k('Esc'), '作罢'));
    } else if (st.tool === 'boundary' && st.cell) {
      const pt = st.pt;
      put(modeBar, h('b', '勘界'), h('span', '「' + st.cell.label + '」'),
        pt && pt.to && pt.why ? h('span', '挪不成：往回收一些，或换个方向')
          : pt && pt.to ? h('span', k('回车'), '落定 · ', k('Esc'), '放回')
          : pt ? h('span', '拖过去，或点图上新处；方向键微挪') : h('span', '点一个白点，选中界点'));
    } else { modeBar.hidden = true; put(modeBar); return; }
    modeBar.hidden = false;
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

  function paintLegend() {
    if (st.layer === 'terrain') {
      put(legend, h('b', '地形'), terrainRows().map((r) => h('button' + (r.name === st.lit ? '.on' : ''),
        { type: 'button', title: r.name === st.lit ? '再点一下，看全部' : '单看' + r.name, onclick: () => { st.lit = st.lit === r.name ? '' : r.name; paint(false); } },
        h('i', { style: { background: r.color } }), h('span', r.name), h('small', cnt(r.count)))));
      legend.hidden = false;
    } else if (st.layer === 'roads') {
      put(legend, h('b', '交通'), [['land', '陆路'], ['post', '驿道'], ['water', '水路']].map(([k, label]) => h('div.wa-road', h('i.' + k), h('span', label))),
        st.cell ? null : h('small.wa-lnote', '选一处州县，看它通向哪里'));
      legend.hidden = false;
    } else {
      legend.hidden = true;
      put(legend);
    }
  }

  function hover(c, xy) {
    if (!c || !xy) { tip.hidden = true; tipCell = null; return; }
    if (c !== tipCell) {
      tipCell = c;
      const lines = st.level === 0 ? [c.realm.label, cnt(c.realm.cells.length) + ' 州县']
        : st.level === 1 ? [c.slice.label, c.realm.label]
        : [c.label, (st.layer === 'terrain' ? (eng.terrainLabel(c.r.terrain) || UNREGISTERED) + ' · ' : '') + c.slice.label];
      put(tip, h('b', lines[0]), h('small', lines[1]));
    }
    tip.hidden = false;
    const x = Math.min(xy[0] + 16, stage.clientWidth - tip.offsetWidth - 10);
    const y = Math.min(xy[1] + 18, stage.clientHeight - tip.offsetHeight - 10);
    tip.style.transform = 'translate(' + Math.round(Math.max(8, x)) + 'px, ' + Math.round(Math.max(8, y)) + 'px)';
  }

  // ---------- 走动 ----------
  function go(level, realm = null, slice = null, cell = null, refit = true) {
    if (!cell || !st.cell || cell.id !== st.cell.id) Object.assign(st, { tool: '', form: {}, pt: null });
    Object.assign(st, { level, realm, slice, cell, checking: false, more: LIST_STEP, raw: false });
    fail('');
    paint(refit);
  }

  // 图上点一处：天下层选它那一方，省道层选它那一道，州县层选它本身（镜头不动，人正指着它）
  function chooseFromMap(c) {
    if (!c) return;
    if (st.level === 0) go(1, c.realm);
    else if (st.level === 1) go(2, c.realm, c.slice);
    else go(2, c.realm, c.slice, c, false);
  }

  // 层级印：什么也没选时，只换点选的粒度、把镜头推到那一层的远近；选着时，退到那一层的选区
  function tier(n) {
    if (!st.realm && !st.slice && !st.cell) {
      if (n !== st.level) { st.level = n; st.checking = false; paint(false); }
      view.flyTier(n);
      return;
    }
    if (n === st.level && !st.cell) { fitHere(); return; }
    if (n === 0) go(0);
    else if (n === 1) go(1, st.realm);
    else go(2, st.realm, st.slice);
  }

  // 什么也没选时，推近拉远自动换层
  function autoTier(k, fitted, flying) {
    if (fitted || flying || !st.idx || st.realm || st.slice || st.cell) return;
    const n = tierAt(k, st.level);
    if (n !== st.level) { st.level = n; queueMicrotask(() => paint(false)); }
  }

  function up() {
    if (st.tool) { closeTool(); return; }
    if (st.checking) { st.checking = false; paintSlip(); return; }
    if (st.cell) go(2, st.realm, st.slice);
    else if (st.slice) go(1, st.realm);
    else if (st.realm) go(0);
  }

  function setLayer(v) {
    if (v === st.layer) return;
    st.layer = v;
    st.lit = '';
    paint(v === 'roads' && !!st.cell);   // 交通透镜下选着州县：镜头收拢到它与邻地
  }

  function onKey(e) {
    const t = e.target;
    if (t && t.closest && t.closest('input, select, textarea')) return;
    if (st.draft && draftKey(e)) return;
    if (st.tool === 'boundary' && boundaryKey(e)) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { if (st.tool || st.checking || st.realm || st.slice || st.cell) { e.preventDefault(); up(); } }
    else if (e.key === '+' || e.key === '=') { e.preventDefault(); view.zoom(1.4); }
    else if (e.key === '-' || e.key === '_') { e.preventDefault(); view.zoom(1 / 1.4); }
    else if (e.key === '0') { e.preventDefault(); fitHere(); }
    else if (e.key === '/') { e.preventDefault(); findIn.focus(); }
  }

  // ---------- 检索 ----------
  function onSearch() {
    st.hits = st.idx ? search(st.idx, findIn.value) : [];
    st.hit = 0;
    paintHits();
  }
  const hitNote = (x) => (x.kind === 'realm' ? cnt(x.realm.cells.length) + ' 州县' : x.kind === 'slice' ? x.realm.label : x.slice.label + ' · ' + x.realm.label);
  function paintHits() {
    if (!findIn.value.trim()) { hitsBox.hidden = true; put(hitsBox); return; }
    hitsBox.hidden = false;
    if (!st.hits.length) { put(hitsBox, h('li.none', '没有对得上的')); return; }
    put(hitsBox, st.hits.map((x, i) => h('li', h('button' + (i === st.hit ? '.on' : ''),
      { type: 'button', onmousedown: (e) => e.preventDefault(), onclick: () => jump(x) },
      h('small', KIND[x.kind]), h('span', x.label, x.alias ? h('em', '旧名 ' + x.alias) : null), h('em', hitNote(x))))));
    const on = hitsBox.querySelector('button.on');
    if (on) on.scrollIntoView({ block: 'nearest' });
  }
  function jump(x) {
    findIn.value = '';
    st.hits = [];
    paintHits();
    findIn.blur();
    if (x.kind === 'realm') go(1, x.realm);
    else if (x.kind === 'slice') go(2, x.realm, x.slice);
    else go(2, x.realm, x.slice, x.cell);
  }
  function onSearchKey(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (st.hits.length) { st.hit = (st.hit + (e.key === 'ArrowDown' ? 1 : st.hits.length - 1)) % st.hits.length; paintHits(); }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (st.hits[st.hit]) jump(st.hits[st.hit]);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      findIn.value = '';
      onSearch();
      findIn.blur();
    }
  }

  // ---------- 改 ----------
  // 引擎出新稿与路径清单，工作本一笔写进；不成就在签上说为什么，不动稿子。
  // 成了回引擎的回执（id 是新立或留下的那一处），此时索引已跟上新稿
  function edit(command, label) {
    const doc = st.doc;
    let p;
    try { p = eng.plan(doc.scenario, command); } catch (err) { fail(msg(err)); return null; }
    try { doc.applyPaths(p.next, p.paths, label || '舆图：' + p.detail, { origin }); } catch (err) { fail('写不进：' + msg(err)); return null; }
    fail('');
    if (st.rev !== doc.revision) refresh();
    return p;
  }
  const cellById = (id) => { const list = (id && st.idx.byId.get(id)) || []; return list.length === 1 ? list[0] : null; };

  // ---------- 绘地 ----------
  // 起笔：归属、省道先按眼下选着的一方一道；补绘（id）沿用那一处的名与归属
  function startDraft({ id = '', ownerId = '', circuitId = '' } = {}) {
    const idx = st.idx, facs = validFactions();
    const src = id ? cellById(id) : null;
    const owner = idx.factions.get(ownerId) && !idx.factions.get(ownerId).why ? ownerId : facs.length ? facs[0].id : '';
    const choices = circuitChoices(idx, owner);
    const circuit = choices.some((s) => s.id === circuitId) ? circuitId : choices.length ? choices[0].id : '';
    const terrains = eng.terrainOptions(idx);
    st.draft = { id: src ? src.id : '', points: [], name: '', ownerId: owner, circuitId: circuit, circuitName: '',
      terrain: src && terrains.includes(src.r.terrain) ? src.r.terrain : terrains[0] || '', why: '' };
    Object.assign(st, { checking: false, tool: '', form: {}, pt: null });
    if (!src) st.cell = null;
    fail('');
    paint(true);   // 绘地时镜头框住整张图幅（虚线框）
    canvas.focus({ preventScroll: true });
  }

  function addCorner(xy) {
    const d = st.draft;
    if (!d) return;
    const pts = d.points;
    // 点回首点：收笔（容差按眼下的远近，约十二个屏上像素）
    if (pts.length >= 3 && Math.hypot(xy[0] - pts[0][0], xy[1] - pts[0][1]) <= 12 * (view.selection().step || 0)) { finishDraft(); return; }
    const last = pts[pts.length - 1];
    if (last && last[0] === xy[0] && last[1] === xy[1]) return;   // 同一处连点两下
    if (pts.length >= MAX_CORNERS) { fail('一块地最多 ' + cnt(MAX_CORNERS) + ' 个界点：先收笔，再分设。'); return; }
    pts.push(xy.slice());
    trial();
  }
  function undoCorner() {
    if (!st.draft || !st.draft.points.length) return;
    st.draft.points.pop();
    trial();
  }
  function clearCorners() {
    if (!st.draft) return;
    st.draft.points = [];
    trial();
  }
  // 每落一点试一试：眼下收笔成不成（交叉、重叠、穿过邻地……），成就不说，不成在签上点明
  function trial() {
    const d = st.draft;
    d.why = d.points.length >= 3 ? eng.ringProblem(st.idx, d.points) : '';
    fail('');
    paint(false);
  }
  function draftWhy(d) {
    if (d.points.length < 3) return '至少落三点，才成一块地。';
    if (!d.id && !d.name.trim()) return '先给这一处起个名。';
    if (!d.ownerId) return '先定它归哪一方。';
    if (!d.circuitId && !d.circuitName.trim()) return '先定它隶属哪一道，或新设一道、起个道名。';
    return '';
  }
  function finishDraft() {
    const d = st.draft;
    if (!d) return;
    const why = draftWhy(d);
    if (why) { fail(why); return; }
    const cmd = { kind: 'draw', id: d.id, points: d.points.map((p) => p.slice()), ownerId: d.ownerId, terrain: d.terrain || undefined };
    if (!d.id) cmd.name = d.name.trim();
    if (d.circuitId) cmd.circuitId = d.circuitId; else cmd.circuitName = d.circuitName.trim();
    const p = edit(cmd);
    if (!p) return;
    st.draft = null;
    const c = cellById(p.id);
    if (c) go(2, c.realm, c.slice, c); else go(st.level, st.realm, st.slice);
  }
  function cancelDraft() {
    st.draft = null;
    fail('');
    paint(true);
  }
  // 绘地时的键：回车收笔，Ctrl Z / 退格撤一点，Esc 作罢（落了三点以上，要连按两回）
  function draftKey(e) {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z') { e.preventDefault(); undoCorner(); return true; }
    if (mod || e.altKey) return false;
    if (e.key === 'Enter') { e.preventDefault(); finishDraft(); return true; }
    if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); undoCorner(); return true; }
    if (e.key === 'Escape') {
      e.preventDefault();
      const now = Date.now();
      if (st.draft.points.length < 3 || now - st.escAt < 2500) { st.escAt = 0; cancelDraft(); }
      else { st.escAt = now; ctx?.notice?.('再按一次 Esc 作罢这块地（已落 ' + cnt(st.draft.points.length) + ' 点）'); }
      return true;
    }
    return false;
  }

  // 铺起始图：每个势力一块，一笔写进
  function seed() {
    const plan = seedPlan(st.idx);
    if (plan.why) { fail(plan.why); return; }
    const p = edit({ kind: 'atlasBatch', origin: 'manual', operations: plan.operations }, '舆图：铺起始图 · ' + cnt(plan.operations.length) + ' 块');
    if (p) go(0);
  }

  // ---------- 地界：分设、并入、勘界、撤除 ----------
  function openTool(key) {
    if (st.tool === key) { closeTool(); return; }
    if (st.tool === 'boundary') view.clearPoint();
    Object.assign(st, { tool: key, form: {}, pt: null });
    fail('');
    paint(false);
    body.querySelector('.wa-tool')?.scrollIntoView({ block: 'nearest' });
    body.querySelector('.wa-tool [data-fk]')?.focus({ preventScroll: true });
  }
  function closeTool() {
    if (st.tool === 'boundary') view.clearPoint();
    Object.assign(st, { tool: '', form: {}, pt: null });
    fail('');
    paint(false);
  }
  // 勘界的阶段：0 没选点，1 选着一点，2 挪了（why：引擎试算的结论，null 是还没试完）
  const phaseOf = (pt) => (!pt ? 0 : !pt.to ? 1 : 2);
  let trialTimer = 0;
  function onPoint(from, to) {
    const was = phaseOf(st.pt), wasWhy = st.pt ? st.pt.why : null;
    st.pt = from ? { from: from.slice(), to: to ? to.slice() : null, why: null } : null;
    if (st.tool !== 'boundary') return;
    clearTimeout(trialTimer);
    if (st.pt && st.pt.to) trialTimer = setTimeout(trialBoundary, 120);   // 拖动时每一挪都报：停一停再试算
    if (phaseOf(st.pt) !== was || wasWhy) { paintMode(); paintSlip(); }
  }
  // 挪到这里成不成，让引擎照真的算一遍（只算不写）：一回只许微挪、不许穿过别的轮廓、不许越过治所……都以它为准
  function trialBoundary() {
    const c = st.cell, pt = st.pt;
    if (!c || !pt || !pt.to || st.tool !== 'boundary') return;
    let why = '';
    try { eng.plan(st.doc.scenario, { kind: 'boundary', id: c.id, from: pt.from, to: pt.to }); } catch (err) { why = msg(err); }
    pt.why = why;
    paintMode();
    paintSlip();
  }
  function commitBoundary() {
    const c = st.cell, pt = st.pt;
    if (!c || !pt || !pt.to) return;
    if (edit({ kind: 'boundary', id: c.id, from: pt.from, to: pt.to })) view.clearPoint();
  }
  // 勘界时的键：方向键挪选着的界点（Shift 大步），回车落定，Esc 先放回、再收起
  function boundaryKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (dir && st.pt) { e.preventDefault(); const k = e.shiftKey ? 5 : 1; view.nudge(dir[0] * k, dir[1] * k); return true; }
    if (e.key === 'Enter' && st.pt && st.pt.to && !st.pt.why) { e.preventDefault(); commitBoundary(); return true; }
    if (e.key === 'Escape' && st.pt) { e.preventDefault(); view.clearPoint(); return true; }
    return false;
  }
  function split(c) {
    const f = st.form, name = String(f.name || '').trim();
    if (!name) { fail('先给新分出的一处起个名。'); return; }
    const cmd = { kind: 'split', id: c.id, name };
    if (f.circuit === NEW_CIRCUIT) {
      if (!String(f.circuitName || '').trim()) { fail('新设的道要有名字。'); return; }
      cmd.circuitName = f.circuitName.trim();
    } else if (f.circuit && f.circuit !== c.slice.id) cmd.circuitId = f.circuit;
    const p = edit(cmd);
    if (!p) return;
    const made = cellById(p.id);
    if (made) go(2, made.realm, made.slice, made, false); else closeTool();
  }
  function merge(c) {
    const into = st.form.into || (mergeTargets(st.idx, c)[0] || {}).id;
    if (!into) return;
    const p = edit({ kind: 'merge', id: c.id, into });
    if (!p) return;
    const kept = cellById(p.id || into);
    if (kept) go(2, kept.realm, kept.slice, kept); else go(1, st.realm);
  }
  function removeCell(c) {
    if (!edit({ kind: 'remove', id: c.id })) return;
    go(st.slice ? 2 : st.realm ? 1 : 0, st.realm, st.slice);   // 选区已退到原先的道（道也撤了就退到那一方）
  }
  function fail(text) {
    errBox.textContent = text;
    errBox.hidden = !text;
    if (text) ctx?.notice?.('舆图没改：' + text);
  }

  // 稿子变了（自己改的、撤销重做、国师落笔）
  function light() {
    if (!st.mirror && st.doc && root.isConnected) refresh();
  }

  // ---------- 图边的签：天下、一方、一道、一处、体检 ----------
  function paintSlip() {
    const content = st.draft ? drawSlip(st.draft) : st.checking ? auditSlip() : st.cell ? cellSlip(st.cell) : st.slice ? sliceSlip(st.slice) : st.realm ? realmSlip(st.realm) : worldSlip();
    put(crumbs, h('div.wa-path', crumbRow()), st.draft ? null : checkButton());
    const shown = st.draft ? 'draw' : st.checking ? 'check' : st.cell ? 'c:' + st.cell.id : st.slice ? 's:' + st.slice.key : st.realm ? 'r:' + st.realm.key : 'w:' + st.level;
    const same = shown === st.shown;
    const active = document.activeElement;
    const inside = !!(active && body.contains(active));
    const fk = same && inside && active.dataset ? active.dataset.fk : '';
    const top = body.scrollTop;
    put(body, content);
    st.shown = shown;
    body.scrollTop = same ? top : 0;
    if (fk) body.querySelector('[data-fk="' + CSS.escape(fk) + '"]')?.focus({ preventScroll: true });
    // 签换了页，手上的焦点跟着旧页没了：交还给图，Esc、＋－这些键才接得上
    if (inside && !root.contains(document.activeElement)) canvas.focus({ preventScroll: true });
  }

  function crumbRow() {
    const out = [];
    const dot = (color) => (color ? h('u', { style: { background: color } }) : null);
    // 分隔号跟着后一节走：一行放不下就整节折到下一行，不把名字挤成半个字
    const step = (label, fn, color) => {
      const crumb = fn ? h('button.wa-cb', { type: 'button', title: '回到' + label, onclick: fn }, dot(color), h('span', label)) : h('b.wa-cb', { title: label }, dot(color), h('span', label));
      out.push(h('span.wa-seg', out.length ? h('i.wa-sep', '›') : null, crumb));
    };
    const deep = (n) => !st.draft && (st.checking || n);   // 绘地时不许点走
    step('天下', deep(st.realm || st.slice || st.cell) ? () => go(0) : null);
    if (st.realm) step(st.realm.label, deep(st.slice || st.cell) ? () => go(1, st.realm) : null, st.realm.color);
    if (st.slice) step(st.slice.label, deep(st.cell) ? () => go(2, st.realm, st.slice) : null);
    if (st.cell) step(st.cell.label, st.checking && !st.draft ? () => go(2, st.realm, st.slice, st.cell) : null);
    return out;
  }

  function checkButton() {
    const a = st.audit && st.auditRev === st.rev && !st.audit.error ? st.audit : null;
    return h('button.wa-check' + (st.checking ? '.on' : ''), { type: 'button', title: '体检整幅地图：归属、隶属、区划、轮廓、接壤、通路',
      onclick: () => { st.checking = !st.checking; paintSlip(); } },
      '体检', a ? h('small.' + (a.ok ? 'ok' : 'bad'), a.ok ? '无误' : cnt(a.problems.length)) : null);
  }

  const head = (title, note, color) => h('header.wa-h', h('i' + (color ? '' : '.none'), { style: color ? { background: color } : null }), h('div', h('h3', title), h('small', note)));
  const sub = (title, n, extra) => h('div.wa-sub', h('h4', title, n != null ? h('small', cnt(n)) : null), extra || null);
  const field = (label, control, hint) => h('div.ws-f', h('label', label), h('div.ws-v', control, hint ? h('p.ws-hint', hint) : null));
  const askBtn = (segs, label) => (ctx && ctx.ask
    ? h('button.ws-pb.zhu', { type: 'button', title: '圈定这一处，跟国师说', onclick: () => ctx.ask({ path: format(segs), label: '舆图 · ' + label }) }, '问国师')
    : null);

  function rows(list, row) {
    const out = list.slice(0, st.more).map(row);
    if (list.length > st.more) {
      out.push(h('button.ws-pb.wa-more', { type: 'button', onclick: () => { st.more += LIST_STEP; paintSlip(); } },
        '再列 ' + cnt(Math.min(LIST_STEP, list.length - st.more)) + ' 项（共 ' + cnt(list.length) + '）'));
    }
    return out;
  }
  const dotOf = (color) => h('i.ws-dot', { style: { background: color } });
  const realmRow = (r) => h('button.ws-row', { type: 'button', onclick: () => go(1, r) },
    dotOf(r.color), h('span', h('b', r.label), h('small', cnt(r.slices.length) + ' 省道 · ' + cnt(r.cells.length) + ' 州县')));
  const sliceRow = (s) => h('button.ws-row', { type: 'button', onclick: () => go(2, s.realm, s) },
    dotOf(s.realm.color), h('span', h('b', s.label),
      h('small', (st.realm ? '' : s.realm.label + ' · ') + cnt(s.cells.length) + ' 州县' + (s.registered ? '' : ' · 省道未登记'))));
  const cellRow = (c) => h('button.ws-row', { type: 'button', onclick: () => go(2, c.realm, c.slice, c) },
    dotOf(c.color), h('span', h('b', c.label),
      h('small', [st.slice ? null : c.slice.label, eng.terrainLabel(c.r.terrain) || null, c.why ? '只读' : null].filter(Boolean).join(' · ') || c.id)));

  // 绘地的入口：只在肯动地界的图上有
  const drawBtn = (opts) => (caps().draw
    ? h('button.ws-pb.zhu', { type: 'button', title: '在图上一点一点勾出一处新州县', onclick: () => startDraft(opts) }, '绘地')
    : null);

  function worldSlip() {
    const idx = st.idx;
    if (!idx.cells.length) return blankSlip();
    const acts = caps().draw ? h('div.ws-pbs.wa-acts', drawBtn({})) : null;
    if (st.level === 0) {
      const realms = [...idx.realms.values()].sort((a, b) => b.cells.length - a.cells.length);
      return [head('天下', cnt(realms.length) + ' 势力 · 点一方，看它的省道'), acts, rows(realms, realmRow)];
    }
    if (st.level === 1) {
      const slices = [...idx.slices.values()];
      return [head('省道', cnt(slices.length) + ' 道 · 点一道，看它的州县'), acts, rows(slices, sliceRow)];
    }
    return [head('州县', cnt(idx.cells.length) + ' 处 · 点一处来改'), acts, rows(idx.cells, cellRow)];
  }

  // 空图：肯动地界的，给两条路——铺起始图（每个势力一块）、自己绘地；还没有势力的，先去立势力
  function blankSlip() {
    const cap = caps(), facs = validFactions();
    let way;
    if (!cap.draw) {
      way = h('p.ws-hint.wa-pad', '这一卷的区划或地图另有来历（多层的行政树、分账合同、外来的地图），在这里起图会把两边弄乱，所以不开绘地。');
    } else if (!facs.length) {
      way = [h('p.wa-pad', '州县要有归属：先到「势力」章立一方，再回来铺图。'),
        h('div.ws-pbs.wa-acts', h('button.ws-pb.zhu', { type: 'button', onclick: () => shell.navigate({ chapter: 'factionsSociety', key: 'factions' }) }, '去立势力'))];
    } else {
      const plan = seedPlan(st.idx);
      way = h('div.wa-start',
        h('div', h('button.ws-pb.solid', { type: 'button', disabled: !!plan.why, onclick: () => seed() }, '铺起始图'),
          h('small', plan.why || '本卷 ' + cnt(facs.length) + ' 个势力各铺一块示意的地' + (facs.length > 1 ? '，相邻的接上界' : '') + '；之后再分设、改名、勘界。')),
        h('div', h('button.ws-pb.zhu', { type: 'button', onclick: () => startDraft({}) }, '绘地'),
          h('small', '自己在图上一点一点勾出第一块。')));
    }
    return [head('天下', '空图 · 还没有州县'), h('p.wa-pad', '这一卷的地图上还没有州县。'), way,
      h('div.ws-pbs.wa-acts', askBtn([st.field], '整幅地图'))];
  }

  function realmSlip(r) {
    const f = r.fac;
    const why = !f ? (r.key === 'unowned' ? '这些州县没有归属：在一处州县的表里给它定一方。' : '这一方不在本卷的势力表里（地图上记的归属是「' + r.key + '」）。')
      : f.why || '';
    const cells = st.level === 2 ? r.cells : null;   // 一方之内直接看州县
    return [
      head(r.label, '势力 · ' + cnt(r.slices.length) + ' 省道 · ' + cnt(r.cells.length) + ' 州县', r.color),
      why ? h('p.ws-hint.wa-pad' + (f && f.why ? '.bad' : ''), why) : null,
      h('div.ws-pbs.wa-acts',
        f && !f.why ? drawBtn({ ownerId: f.id }) : null,
        f ? h('button.ws-pb', { type: 'button', title: '到「势力」章看这一方的全部字段', onclick: () => shell.navigate({ chapter: 'factionsSociety', key: 'factions', sel: [['factions'], f.i] }) }, '势力详情') : null,
        f ? askBtn(['factions', f.i], r.label) : null),
      cells ? sub('州县', cells.length) : sub('省道', r.slices.length),
      cells ? rows(cells, cellRow) : rows(r.slices.slice().sort((a, b) => b.cells.length - a.cells.length), sliceRow)
    ];
  }

  const regOf = (s) => { const list = st.idx.registry.get(s.id); return list && list.length === 1 ? list[0] : null; };

  function sliceSlip(s) {
    const reg = regOf(s);
    const can = !!(reg && s.registered && s.circuit);
    const name = textIn(s.label, (v) => edit({ kind: 'circuit', id: s.id, name: v }), { fk: 'slice-name', disabled: !can });
    return [
      head(s.label, '省道 · ' + s.realm.label + ' · ' + cnt(s.cells.length) + ' 州县', s.realm.color),
      h('div.wa-form', field('道名', name, can ? null : '这一道在省道登记里没有唯一的一条，不能在这里改名')),
      h('div.ws-pbs.wa-acts', s.realm.fac && !s.realm.fac.why ? drawBtn({ ownerId: s.realm.fac.id, circuitId: s.id }) : null,
        reg ? askBtn([st.field, 'circuitRegistry', reg.i], s.label) : null),
      sub('州县', s.cells.length),
      rows(s.cells, cellRow)
    ];
  }

  function cellSlip(c) {
    const idx = st.idx, sc = st.doc.scenario, ro = !!c.why;
    const name = textIn(c.label, (v) => edit({ kind: 'cell', id: c.id, values: { name: v } }), { fk: 'cell-name', disabled: ro });
    const facs = [...idx.factions.values()].filter((f) => !f.why);
    const owner = choice(facs.map((f) => [f.id, f.name]), c.fac && !c.fac.why ? c.owner : '', c.realm.label,
      (v) => edit({ kind: 'cell', id: c.id, values: { ownerId: v } }), ro);
    const terrains = eng.terrainOptions(idx);
    const terrain = choice(terrains.map((t) => [t, eng.terrainLabel(t)]), terrains.includes(c.r.terrain) ? c.r.terrain : '',
      c.r.terrain ? eng.terrainLabel(c.r.terrain) : '（' + UNREGISTERED + '）', (v) => edit({ kind: 'cell', id: c.id, values: { terrain: v } }), ro);
    const j = jur();
    let opts;
    try { opts = eng.circuitOptions(sc, idx, c, j || undefined); } catch (err) { opts = { rows: [], why: msg(err) }; }
    const circuit = choice(opts.rows.map((s) => [s.id, s.label]), '', c.slice.label,
      (v) => edit({ kind: 'jurisdiction', id: c.id, circuitId: v }), ro || !opts.rows.length);
    const slot = j ? j.cells.get(c.id) : null;
    const admin = slot
      ? h('button.wa-to', { type: 'button', title: '到「行政区划」看这一处', onclick: () => shell.navigate({ chapter: 'adminMap', key: 'adminHierarchy', node: slot.pathKey }) }, String(slot.node.name || slot.node.id || slot.pathKey))
      : h('span.ws-ro', '尚无唯一的行政登记');
    const roads = routesOf(c);
    return [
      head(c.label, '州县 · ' + c.realm.label + ' › ' + c.slice.label, c.color),
      ro ? h('p.ws-hint.bad.wa-pad', c.why + '：这一处暂只读') : null,
      h('div.wa-form',
        field('名称', name),
        field('归属', owner),
        field('地形', terrain),
        field('隶属', circuit, ro || opts.rows.length ? null : opts.why),
        field('区划', admin),
        field('编号', h('code.wa-id', c.id))),
      sub('通路', roads.length, st.layer !== 'roads' && roads.length ? h('button.ws-pb.bare', { type: 'button', title: '换到交通透镜', onclick: () => setLayer('roads') }, '图上看') : null),
      h('div.wa-roads', roads.length ? roads.map((r) => roadRow(c, r, ro)) : h('p.ws-hint', '这一处没有登记接壤的邻地。')),
      landTools(c),
      h('div.ws-pbs.wa-acts', askBtn([st.field, 'regions', c.i], c.label),
        h('button.ws-pb', { type: 'button', onclick: () => { st.raw = !st.raw; paintSlip(); } }, st.raw ? '收起原文' : '原文')),
      st.raw ? h('pre.wa-raw.ws-scroll', JSON.stringify(c.r, null, 2)) : null
    ];
  }

  function roadRow(c, r, ro) {
    const target = (st.idx.byId.get(r.to) || [])[0] || null;
    const to = target ? h('button.wa-to', { type: 'button', title: '到' + r.target, onclick: () => go(2, target.realm, target.slice, target, false) }, r.target) : h('b', r.target);
    if (r.why) return h('div.wa-road-row.off', h('div.wa-rt', h('i.none'), to), h('p.ws-hint', r.why));
    const land = r.type === 'land';
    const post = h('button.wa-post' + (r.hasPostRoad ? '.on' : ''), { type: 'button', disabled: ro || !land, 'aria-pressed': r.hasPostRoad ? 'true' : 'false',
      title: !land ? '驿道只设在陆路' : r.hasPostRoad ? '这条是驿道；点一下取消' : '点一下设为驿道：设驿传，文书往来更快',
      onclick: () => edit({ kind: 'route', id: c.id, to: r.to, values: { hasPostRoad: !r.hasPostRoad } }) }, '驿道');
    const name = textIn(r.name, (v) => edit({ kind: 'route', id: c.id, to: r.to, values: { name: v } }), { fk: 'road:' + r.to, disabled: ro, placeholder: '路名（可空）', allowEmpty: true });
    return h('div.wa-road-row', h('div.wa-rt', h('i.' + (r.hasPostRoad ? 'post' : land ? 'land' : 'water')), to, h('small', ROAD_TYPES[r.type] || r.type)),
      h('div.wa-rv', name, post));
  }

  // 绘地的签：怎么点、落了几点、眼下收笔成不成，再填名、归属、隶属、地形
  function drawSlip(d) {
    const idx = st.idx, src = d.id ? cellById(d.id) : null, facs = validFactions();
    const line = (fk, value, placeholder, set) => h('input.ws-in.ws-native-undo', { type: 'text', value, placeholder, spellcheck: 'false', dataset: { fk },
      oninput: (e) => set(e.target.value),
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); finishDraft(); } } });
    const name = src ? h('span.ws-ro', src.label) : line('draw-name', d.name, '这一处的名字', (v) => { d.name = v; });
    const owner = choice(facs.map((f) => [f.id, f.name]), d.ownerId, '（选一方）', (v) => {
      d.ownerId = v;
      const list = circuitChoices(idx, v);
      d.circuitId = list.length ? list[0].id : '';
      paintSlip();
      return true;
    }, !facs.length, 'draw-owner');
    const list = circuitChoices(idx, d.ownerId);
    const circuit = choice(list.map((x) => [x.id, x.label]).concat([[NEW_CIRCUIT, '新设一道…']]), d.circuitId || NEW_CIRCUIT, '',
      (v) => { d.circuitId = v === NEW_CIRCUIT ? '' : v; paintSlip(); return true; }, false, 'draw-circuit');
    const terrains = eng.terrainOptions(idx);
    const terrain = choice(terrains.map((t) => [t, eng.terrainLabel(t)]), d.terrain, '（' + UNREGISTERED + '）', (v) => { d.terrain = v; return true; }, false, 'draw-terrain');
    const n = d.points.length;
    const state = n < 3 ? '还差 ' + cnt(3 - n) + ' 点成形' : d.why ? '眼下收笔会被拦下：' + d.why : '成形了：点回首点，或按回车收笔';
    return [
      head(src ? '补绘 · ' + src.label : '绘地', src ? '给这一处补上轮廓' : '新立一处州县'),
      h('ol.wa-steps',
        h('li', '在图上的虚线框里一点一点点出轮廓；拖动挪图，滚轮推拉。'),
        h('li', '点在已有的界点旁会吸上去。要与邻地接壤，就沿着共界把它的界点挨个点过去。'),
        h('li', '点回第一个点，或按回车，收笔。')),
      h('div.wa-pts' + (n >= 3 ? (d.why ? '.warn' : '.ok') : ''), h('b', cnt(n)), h('small', '点'), h('span', state)),
      h('div.wa-form',
        field('名称', name),
        field('归属', owner, facs.length ? null : '这一卷还没有可用的势力'),
        field('隶属', circuit),
        d.circuitId ? null : field('道名', line('draw-cname', d.circuitName, '新设这一道的名字', (v) => { d.circuitName = v; })),
        field('地形', terrain)),
      h('div.ws-pbs.wa-acts',
        h('button.ws-pb.solid', { type: 'button', disabled: n < 3, title: '收笔（回车）', onclick: () => finishDraft() }, '收笔'),
        h('button.ws-pb', { type: 'button', disabled: !n, title: '撤掉最后一点（Ctrl Z）', onclick: () => undoCorner() }, '撤一点'),
        h('button.ws-pb', { type: 'button', disabled: !n, title: '落下的点全撤了，从头点', onclick: () => clearCorners() }, '清空'),
        h('button.ws-pb', { type: 'button', title: '不绘了（Esc）', onclick: () => cancelDraft() }, '作罢'))
    ];
  }

  // 一处州县的「地界」：工坊自绘的图上才有。没有轮廓的先补绘；有的，分设、并入、撤除只在引擎肯拆合的图上
  function landTools(c) {
    const cap = caps();
    if (c.why || !cap.draw) return null;
    if (!view.hasShape(c)) {
      return [sub('地界'), h('p.ws-hint.wa-pad', '这一处还没有轮廓：补绘一圈，它就上图了。'),
        h('div.ws-pbs.wa-acts', h('button.ws-pb.zhu', { type: 'button', onclick: () => startDraft({ id: c.id, ownerId: c.owner, circuitId: c.slice.id }) }, '补绘轮廓'))];
    }
    const tools = TOOLS.filter((t) => t.key === 'boundary' || cap.reshape);
    return [
      sub('地界'),
      h('div.wa-tools', tools.map((t) => h('button' + (st.tool === t.key ? '.on' : '') + (t.key === 'remove' ? '.danger' : ''),
        { type: 'button', title: t.title, 'aria-pressed': st.tool === t.key ? 'true' : 'false', onclick: () => openTool(t.key) }, t.label))),
      st.tool && tools.some((t) => t.key === st.tool) ? toolForm(c) : null
    ];
  }

  function toolForm(c) {
    const f = st.form;
    const close = h('button.ws-pb', { type: 'button', title: '收起（Esc）', onclick: () => closeTool() }, '收起');
    const line = (fk, key, placeholder, submit) => h('input.ws-in.ws-native-undo', { type: 'text', value: f[key] || '', placeholder, spellcheck: 'false', dataset: { fk },
      oninput: (e) => { f[key] = e.target.value; },
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } } });
    if (st.tool === 'split') {
      const list = circuitChoices(st.idx, c.owner);
      if (f.circuit !== NEW_CIRCUIT && !list.some((x) => x.id === f.circuit)) f.circuit = list.some((x) => x.id === c.slice.id) ? c.slice.id : list.length ? list[0].id : NEW_CIRCUIT;
      const circuit = choice(list.map((x) => [x.id, x.label + (x.id === c.slice.id ? '（同属）' : '')]).concat([[NEW_CIRCUIT, '新设一道…']]), f.circuit, '',
        (v) => { f.circuit = v; paintSlip(); return true; }, false, 'split-circuit');
      return h('div.wa-tool',
        h('p', '从「' + c.label + '」划出一块，另立一处州县。界线由引擎找：留住原治所，不穿过邻地。'),
        h('div.wa-form.bare',
          field('新名', line('split-name', 'name', '分出那一处的名字', () => split(c))),
          field('隶属', circuit),
          f.circuit === NEW_CIRCUIT ? field('道名', line('split-cname', 'circuitName', '新设这一道的名字', () => split(c))) : null),
        h('div.ws-pbs', h('button.ws-pb.solid', { type: 'button', onclick: () => split(c) }, '分设'), close));
    }
    if (st.tool === 'merge') {
      const targets = mergeTargets(st.idx, c);
      if (!targets.length) return h('div.wa-tool', h('p', '四邻里没有同属「' + c.realm.label + '」的州县可并。'), h('div.ws-pbs', close));
      if (!targets.some((t) => t.id === f.into)) f.into = targets[0].id;
      const into = choice(targets.map((t) => [t.id, t.label + (t.slice !== c.slice ? '（' + t.slice.label + '）' : '')]), f.into, '',
        (v) => { f.into = v; return true; }, false, 'merge-into');
      return h('div.wa-tool',
        h('p', '把「' + c.label + '」并进相邻的一处：两块合成一块，名与隶属用对方的。'),
        h('div.wa-form.bare', field('并进', into)),
        h('div.ws-pbs', h('button.ws-pb.solid', { type: 'button', onclick: () => merge(c) }, '并入'), close));
    }
    if (st.tool === 'boundary') {
      const phase = phaseOf(st.pt), why = phase === 2 ? st.pt.why : '';
      return h('div.wa-tool',
        h('p', '图上的白点是「' + c.label + '」的界点。点一个选中，拖到新处，或再点图上一处挪过去；方向键逐点微挪，按住 Shift 大五倍。一回只许微挪，挪得多就分几回；共界的邻地跟着动。'),
        h('p.wa-phase' + (why ? '.bad' : ''), why ? '这样挪不成：' + why : ['还没选界点。', '选着一个界点：拖过去，或点到新处。', '挪好了：落定，或放回原处。'][phase]),
        h('div.ws-pbs',
          h('button.ws-pb.solid', { type: 'button', disabled: phase < 2 || !!why, title: '落定（回车）', onclick: () => commitBoundary() }, '落定'),
          h('button.ws-pb', { type: 'button', disabled: !phase, onclick: () => view.clearPoint() }, '放回'), close));
    }
    const last = c.realm.cells.length < 2;
    return h('div.wa-tool.danger',
      h('p', last ? '「' + c.label + '」是「' + c.realm.label + '」最后一块辖地，撤不得。'
        : '撤去「' + c.label + '」：图上抹掉这一块（留出空白），区划里删掉这一条，四邻的接壤重算。剧本别处还提到它，或它记着治所、驻军、户口的，撤不得——会说是哪里。'),
      h('div.ws-pbs', h('button.ws-pb.solid', { type: 'button', disabled: last, onclick: () => removeCell(c) }, '撤除「' + c.label + '」'), close));
  }

  // 一行字：回车或移开才写（舆图的名字牵动区划、名录，不逐字写）；Esc 放弃
  function textIn(value, commit, { fk = '', disabled = false, placeholder = '', allowEmpty = false } = {}) {
    const was = String(value || '');
    const input = h('input.ws-in.ws-native-undo', { type: 'text', value: was, placeholder, disabled, spellcheck: 'false', dataset: fk ? { fk } : null,
      onkeydown: (e) => { if (e.key === 'Escape') { e.stopPropagation(); input.value = was; input.classList.remove('bad'); input.blur(); } },
      oninput: () => input.classList.remove('bad'),
      onchange: () => {
        const v = input.value.trim();
        if (v === was.trim()) return;
        if (!v && !allowEmpty) { input.value = was; return; }
        if (!commit(v)) input.classList.add('bad');
      } });
    return input;
  }

  // 下拉：current 是眼下的值不在可选之列时的那一行（如未归属、未登记、当前隶属）；fk 让签重画后焦点回到它
  function choice(options, value, current, pick, disabled, fk = '') {
    const sel = h('select.wa-sel', { disabled: !!disabled, dataset: fk ? { fk } : null, onchange: () => { if (sel.value && !pick(sel.value)) sel.value = value || ''; } });
    if (!value) sel.append(h('option', { value: '' }, current));
    for (const [v, label] of options) sel.append(h('option', { value: v }, label));
    sel.value = value || '';
    return sel;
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

  // 体检：整幅图查一遍（同一修订只查一回）。同一句毛病并成一条，点州县名飞过去
  function auditNow() {
    if (st.auditRev !== st.rev || !st.audit) {
      st.auditRev = st.rev;
      try { st.audit = eng.audit(st.doc.scenario); } catch (err) { st.audit = { error: msg(err) }; }
    }
    return st.audit;
  }
  function auditSlip() {
    const a = auditNow();
    if (a.error) return [head('体检', '没查完'), h('p.ws-hint.bad.wa-pad', a.error)];
    const s = a.summary;
    const facts = [['势力', s.factions], ['省道', s.circuits], ['州县', s.cells], ['有区划', s.links], ['有轮廓', s.shapes], ['接壤', s.borders], ['通路', s.roads]];
    return [
      head('体检', a.ok ? '这幅图没查出要改的' : cnt(a.problems.length) + ' 处要改' + (a.warnings.length ? ' · ' + cnt(a.warnings.length) + ' 处可留意' : '')),
      h('dl.wa-facts', facts.map(([k, v]) => [h('dt', k), h('dd', cnt(v))])),
      issues('要改', a.problems, true),
      issues('可留意', a.warnings, false)
    ];
  }
  function issues(title, list, bad) {
    if (!list.length) return null;
    const by = new Map();
    for (const p of list) { if (!by.has(p.message)) by.set(p.message, []); by.get(p.message).push(p); }
    return h('section.wa-issues' + (bad ? '.bad' : ''), h('h4', title, h('small', cnt(list.length))),
      [...by].map(([m, items]) => {
        const named = items.filter((p) => p.id);
        return h('details', { open: by.size <= 3 && named.length <= 12 ? true : null },
          h('summary', h('span', m), h('small', cnt(items.length))),
          named.length ? h('div', named.slice(0, 60).map((p) => h('button.wa-issue', { type: 'button', onclick: () => jumpTo(p.id) }, p.name || p.id)),
            named.length > 60 ? h('small.ws-hint', '还有 ' + cnt(named.length - 60) + ' 处') : null) : null);
      }));
  }
  function jumpTo(id) {
    const c = (st.idx.byId.get(id) || [])[0];
    if (c) go(2, c.realm, c.slice, c);
  }

  // 另一份地图：与头一份各存一套州县，舆图上的改动两份一并写进
  function mirrorPane(key, primary) {
    const v = st.doc.scenario[key];
    return h('div.ws-pane.ws-scroll', { dataset: { sk: 'p:' + key } },
      h('p.ws-keynote', '这一份与「' + topTitle(primary) + '」各存一套州县，游戏两处都可能读。舆图上的改动两份一并写进，这里不必另改。', h('code', key)),
      h('div.ws-big', h('b', '州县'), h('span', cnt(Array.isArray(v.regions) ? v.regions.length : 0) + ' 处'),
        h('b', '舆图'), h('span', h('button.ws-pb.zhu', { type: 'button', onclick: () => shell.navigate({ key: primary }) }, '到「' + topTitle(primary) + '」看图'))));
  }

  // 国师席随话带的「眼下在看哪一处」
  function where() {
    if (st.mirror) return { segs: [st.mirror] };
    if (!st.idx) return null;
    const f = st.field;
    if (st.cell) return { segs: [f, 'regions', st.cell.i], list: [f, 'regions'], index: st.cell.i };
    const reg = st.slice ? regOf(st.slice) : null;
    if (reg) return { segs: [f, 'circuitRegistry', reg.i], list: [f, 'circuitRegistry'], index: reg.i };
    if (st.realm && st.realm.fac) return { segs: ['factions', st.realm.fac.i], list: ['factions'], index: st.realm.fac.i };
    return { segs: [f] };
  }

  function dispose() {
    clearTimeout(trialTimer);
    view.dispose();
    root.remove();
  }

  return { mount, light, where, dispose };
}
