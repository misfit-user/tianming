// 剧本工坊 · 舆图章：「舆图」一目里摊开整幅地图，看、点、改都在图上与图边的签上。
// 图左缘三枚层级印（天下 / 省道 / 州县）定点选的粒度，图上缘三枝透镜签（势力 / 地形 / 交通）定设色，
// 检索条直飞一处。图右一张签随选区换：天下列各方，一方列其省道，一道列其州县，一处给一张表——
// 名称、归属、地形、隶属、通路。「体检」列出整幅图的毛病，点一条飞到那一处。
// 画幅、索引、命令全借舆图引擎（经 adapter/workshop-atlas.js）。一处工坊只起一幅画：canvas、题名、浮雕都重，
// 章页每回重绘把同一幅挪进新槽，镜头与选区不丢。
// 改动一律：引擎出「新稿 + 路径清单」，工作本 applyPaths 一笔写进（kind 'atlas'），可撤销、进改动史。
import { h, replaceChildren as put } from '../../core/dom.js';
import { sealButton, qianzi } from '../../kit/index.js';
import { format } from '../model/path.js';
import { originId } from '../views/fields.js';
import * as eng from '../../adapter/workshop-atlas.js';
import { relocate, tierAt, search } from './pick.js';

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
    hits: [], hit: 0, more: LIST_STEP, raw: false, shown: ''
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
  const stage = h('div.wa-stage', canvas, h('i.wa-frame'), h('div.wa-title', titleB, titleS),
    h('nav.wa-seals', { 'aria-label': '层级' }, seals), lens, h('div.wa-find', findIn, hitsBox), legend, zoomBox, tip);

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
    notice: (text) => ctx?.notice?.(text)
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
  }

  function reset(doc) {
    Object.assign(st, { doc, rev: -1, field: '', idx: null, level: 0, realm: null, slice: null, cell: null, lit: '',
      checking: false, audit: null, auditRev: -1, jur: null, jurRev: -1, roadsKey: '', terrains: null, terrainsRev: -1,
      hits: [], hit: 0, more: LIST_STEP, raw: false, shown: '' });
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
      roads: st.layer === 'roads' && st.cell ? routesOf(st.cell) : null,
      layer: st.layer, litTerrain: st.layer === 'terrain' ? st.lit : '', multi: null, boundary: false, drawing: null };
  }

  // ---------- 图上的器物 ----------
  function paintChrome() {
    const idx = st.idx;
    titleB.textContent = String(st.doc.scenario.name || '未命名剧本');
    titleS.textContent = cnt(idx.realms.size) + ' 势力 · ' + cnt(idx.circuits.size) + ' 省道 · ' + cnt(idx.cells.length) + ' 州县';
    seals.forEach((s, n) => { s.classList.toggle('on', n === st.level); s.setAttribute('aria-pressed', n === st.level ? 'true' : 'false'); });
    lens.setValue(st.layer);
    root.dataset.level = String(st.level);
    root.dataset.layer = st.layer;
    paintLegend();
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
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape') { if (st.checking || st.realm || st.slice || st.cell) { e.preventDefault(); up(); } }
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
  // 引擎出新稿与路径清单，工作本一笔写进；不成就在签上说为什么，不动稿子
  function edit(command) {
    const doc = st.doc;
    let p;
    try { p = eng.plan(doc.scenario, command); } catch (err) { fail(msg(err)); return false; }
    try { doc.applyPaths(p.next, p.paths, '舆图：' + p.detail, { origin }); } catch (err) { fail('写不进：' + msg(err)); return false; }
    fail('');
    return true;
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
    const content = st.checking ? auditSlip() : st.cell ? cellSlip(st.cell) : st.slice ? sliceSlip(st.slice) : st.realm ? realmSlip(st.realm) : worldSlip();
    put(crumbs, crumbRow(), h('span.ws-spacer'), checkButton());
    const shown = st.checking ? 'check' : st.cell ? 'c:' + st.cell.id : st.slice ? 's:' + st.slice.key : st.realm ? 'r:' + st.realm.key : 'w:' + st.level;
    const same = shown === st.shown;
    const active = document.activeElement;
    const fk = same && active && body.contains(active) && active.dataset ? active.dataset.fk : '';
    const top = body.scrollTop;
    put(body, content);
    st.shown = shown;
    body.scrollTop = same ? top : 0;
    if (fk) body.querySelector('[data-fk="' + CSS.escape(fk) + '"]')?.focus({ preventScroll: true });
  }

  function crumbRow() {
    const out = [];
    const dot = (color) => (color ? h('u', { style: { background: color } }) : null);
    const step = (label, fn, color) => {
      if (out.length) out.push(h('i.wa-sep', '›'));
      out.push(fn ? h('button.wa-cb', { type: 'button', title: '回到' + label, onclick: fn }, dot(color), label) : h('b.wa-cb', dot(color), label));
    };
    const deep = (n) => st.checking || n;
    step('天下', deep(st.realm || st.slice || st.cell) ? () => go(0) : null);
    if (st.realm) step(st.realm.label, deep(st.slice || st.cell) ? () => go(1, st.realm) : null, st.realm.color);
    if (st.slice) step(st.slice.label, deep(st.cell) ? () => go(2, st.realm, st.slice) : null);
    if (st.cell) step(st.cell.label, st.checking ? () => go(2, st.realm, st.slice, st.cell) : null);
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
  const realmRow = (r) => h('button.ws-row', { type: 'button', onclick: () => go(1, r) },
    h('i', { style: { background: r.color } }), h('b', r.label), h('small', cnt(r.slices.length) + ' 省道 · ' + cnt(r.cells.length) + ' 州县'));
  const sliceRow = (s) => h('button.ws-row', { type: 'button', onclick: () => go(2, s.realm, s) },
    h('i', { style: { background: s.realm.color } }), h('b', s.label),
    h('small', (st.realm ? '' : s.realm.label + ' · ') + cnt(s.cells.length) + ' 州县' + (s.registered ? '' : ' · 省道未登记')));
  const cellRow = (c) => h('button.ws-row', { type: 'button', onclick: () => go(2, c.realm, c.slice, c) },
    h('i', { style: { background: c.color } }), h('b', c.label),
    h('small', [st.slice ? null : c.slice.label, eng.terrainLabel(c.r.terrain) || null, c.why ? '只读' : null].filter(Boolean).join(' · ') || c.id));

  function worldSlip() {
    const idx = st.idx;
    if (!idx.cells.length) {
      return [head('天下', '空图'), h('div.ws-empty', h('b', '空图'), h('small', '这一卷的地图上还没有州县。')),
        h('div.ws-pbs.wa-acts', askBtn([st.field], '整幅地图'))];
    }
    if (st.level === 0) {
      const realms = [...idx.realms.values()].sort((a, b) => b.cells.length - a.cells.length);
      return [head('天下', cnt(realms.length) + ' 势力 · 点一方，看它的省道'), rows(realms, realmRow)];
    }
    if (st.level === 1) {
      const slices = [...idx.slices.values()];
      return [head('省道', cnt(slices.length) + ' 道 · 点一道，看它的州县'), rows(slices, sliceRow)];
    }
    return [head('州县', cnt(idx.cells.length) + ' 处 · 点一处来改'), rows(idx.cells, cellRow)];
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
      h('div.ws-pbs.wa-acts', reg ? askBtn([st.field, 'circuitRegistry', reg.i], s.label) : null),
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

  // 下拉：current 是眼下的值不在可选之列时的那一行（如未归属、未登记、当前隶属）
  function choice(options, value, current, pick, disabled) {
    const sel = h('select.wa-sel', { disabled: !!disabled, onchange: () => { if (sel.value && !pick(sel.value)) sel.value = value || ''; } });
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
      h('p.ws-keynote', '这一份与「' + primary + '」各存一套州县，游戏两处都可能读。舆图上的改动两份一并写进，这里不必另改。', h('code', key)),
      h('div.ws-big', h('b', '州县'), h('span', cnt(Array.isArray(v.regions) ? v.regions.length : 0) + ' 处'),
        h('b', '舆图'), h('span', h('button.ws-pb.zhu', { type: 'button', onclick: () => shell.navigate({ key: primary }) }, '到「' + primary + '」看图'))));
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
    view.dispose();
    root.remove();
  }

  return { mount, light, where, dispose };
}
