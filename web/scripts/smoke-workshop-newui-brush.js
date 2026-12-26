#!/usr/bin/env node
// 新界面剧本工坊 · 舆图上的点染（web/ui/workshop/atlas/brush.js，笔触在 web/workshop-atlas/scroll-atlas-view.js）。
//   图上：左键抹过去，一路压着的几处都沾上（手快，中间没报到的也算）；签盖着的不算；右键挪图；第二根手指下来，这一笔作罢；按着 Alt 是蘸。
//   稿上：压过的当场着色，提笔才写进，一笔一步；与一处一处改的一字不差；抹到一半按 Esc 什么也没动；抹的当口稿子变了，从新稿重算。
//   笔净着，头一点是蘸不是染；一笔可以是一道；地形透镜下染的是地形；有一处染不上，别处照写，说清是哪一处。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-brush] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const M = require(path.join(WEB, 'workshop-atlas/scroll-atlas-model.js'));

// ———— 图上的笔触：真的画幅，画布只会答「这一点在不在这一块里」 ————
function strokes() {
  class Path { constructor() { this.segs = []; } moveTo(x, y) { this.at = [x, y]; } lineTo(x, y) { this.segs.push([this.at, [x, y]]); this.at = [x, y]; } closePath() {} }
  const nil = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : nil), apply: () => nil, set: () => true });
  const within = (p, x, y) => p.segs.filter(([[a, b], [c, d]]) => (b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a).length % 2 === 1;
  const g = new Proxy(function () {}, { get: (_t, k) => (k === 'isPointInPath' ? within : k === Symbol.toPrimitive ? () => 0 : nil), apply: () => nil, set: () => true });
  const page = { Path2D: Path, ResizeObserver: class { observe() {} disconnect() {} }, AbortController, performance, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, matchMedia: () => ({ matches: true }), TM: { ScrollAtlasModel: M } };
  page.window = page;
  vm.createContext(page);
  for (const f of ['shape', 'ink', 'view']) vm.runInContext(fs.readFileSync(path.join(WEB, 'workshop-atlas', 'scroll-atlas-' + f + '.js'), 'utf8'), page);
  // 一排四处：甲乙丙丁，归一方
  const area = (name, x) => ({ id: name, name, ownerId: 'one', factionId: 'one', geometry: { type: 'Polygon', coordinates: [[[x, 0], [x + 60, 0], [x + 60, 90], [x, 90], [x, 0]]] } });
  const sc = { id: 'brush-smoke', factions: [{ id: 'one', name: '南庭', color: '#983827' }], map: { width: 240, height: 90, regions: ['甲', '乙', '丙', '丁'].map((n, i) => area(n, i * 60)) } };
  const heard = {}, told = [];
  const canvas = { getContext: () => g, addEventListener: (type, fn) => { (heard[type] = heard[type] || []).push(fn); }, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }), clientWidth: 900, clientHeight: 600, dataset: {}, style: {} };
  let pointed = null;
  const view = page.TM.ScrollAtlasView.create(canvas, { disabled: () => false, hover: (c) => { pointed = c; }, choose: (c) => told.push('选' + c.label), dab: (c) => told.push(c.label), dip: (c) => told.push('蘸' + c.label), lift: (ok) => told.push(ok ? '提' : '罢') });
  const act = (type, x, y, more) => { for (const fn of heard[type]) fn(Object.assign({ type, button: 0, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: y, preventDefault() {} }, more)); };
  const said = () => told.splice(0).join('');
  view.set(M.index(sc), { level: 0, layer: 'land', brush: { color: '#5f88a8', cursor: 'crosshair', whole: false, wet: new Set(), takes: () => true } });
  // 各处在屏上哪儿：横着扫一遍
  const where = () => { const at = {}; for (let x = 4; x < 900; x += 8) { act('pointermove', x, 300); if (pointed) (at[pointed.label] = at[pointed.label] || []).push(x); } return Object.fromEntries(Object.entries(at).map(([k, v]) => [k, v[v.length >> 1]])); };
  const at = where();
  check(J(Object.keys(at)) === J(['甲', '乙', '丙', '丁']), '四处都在图上：' + J(at));
  act('pointerdown', at.甲, 300);
  act('pointermove', at.丁, 300);
  act('pointerup', at.丁, 300);
  check(said() === '甲乙丙丁提', '从甲一下拖到丁，中间没报到的乙、丙也沾上，提笔');
  act('pointermove', at.乙, 300);
  check(J(where()) === J(at), '抹过一笔，图没有跟着挪');
  act('pointerdown', at.甲, 300, { button: 2 });
  act('pointermove', at.甲 + 50, 300);
  act('pointerup', at.甲 + 50, 300, { button: 2 });
  const slid = where();
  check(said() === '' && Math.abs(slid.乙 - at.乙 - 50) <= 8, '右键拖着：挪图，一处也没染（' + at.乙 + ' → ' + slid.乙 + '）');
  act('pointerdown', slid.乙, 300, { altKey: true });
  act('pointerup', slid.乙, 300, { altKey: true });
  check(said() === '蘸乙', '按着 Alt 点一处，是蘸它的色');
  act('pointerdown', slid.甲, 300, { pointerType: 'touch' });
  act('pointerdown', slid.丙, 300, { pointerType: 'touch', pointerId: 2 });
  act('pointermove', slid.丁, 300, { pointerType: 'touch', pointerId: 2 });
  act('pointerup', slid.甲, 300, { pointerType: 'touch' });
  act('pointerup', slid.丁, 300, { pointerType: 'touch', pointerId: 2 });
  check(said() === '甲罢', '第二根手指下来：这一笔作罢，改成推拉，不再沾别处');
  view.fit();
  const now = where();
  check(J(now) === J(at), '重新框住全图');
  view.cover(900 - now.丙 - 12);   // 签的左缘停在丙上
  check(J(where()) === J(now), '手上拿着笔，签展开盖住一截：图不动');
  act('pointerdown', now.乙, 300);
  act('pointermove', now.丁, 300);
  act('pointerup', now.丁, 300);
  check(said() === '乙丙提', '抹到签底下的一处不算');
  view.dispose();
}

(async () => {
  strokes();
  installFakeDom();
  let hand = null, view = null;
  const mute = () => {};
  window.TM = { MapCircuits: {}, ScrollAtlasShape: {}, ScrollAtlasSurvey: {}, ScrollAtlasModel: M, ScrollAtlasInk: {}, ScrollAtlasRelief: {}, ScrollAtlasTitles: {}, ScrollAtlasView: {
    terrainKey: (name) => ({ color: '色' + name, path: '' }),
    create: (_canvas, api) => { hand = api; return (view = { set(idx, scene) { this.idx = idx; this.scene = scene; }, repaint: mute, cover: mute, fit: mute, zoom: mute, flyTier: mute, reveal: mute, light: mute, nudge: mute, dispose: mute, realmPaint: (c) => c, circuitPaint: () => '', hasShape: () => true, selection: () => ({ step: 0 }), clearPoint: mute, readCamera: () => null, restoreCamera: mute }); }
  } };
  window.TMMapRealmLayout = {};
  window.TMAtlasTitleCore = {};
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-brush-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js', 'ui/workshop/atlas/atlas.js']);
    const { createAtlas } = await load('ui/workshop/atlas/atlas.js'), { newUiState } = await load('ui/workshop/views/shell.js'), { createDoc } = await load('ui/workshop/model/doc.js');

    // 北朝四处两道，南朝两处一道，连成两排；西朝还没有地
    let sc = { id: 'brush-smoke', name: '试染卷', factions: [{ id: 'n', name: '北朝', color: '#983827' }, { id: 's', name: '南朝', color: '#3f6f8f' }, { id: 'w', name: '西朝', color: '#7a6a3a' }], map: { width: 400, height: 300, regions: [] } };
    for (const [name, x, y, ownerId, circuitName] of [['甲州', 0, 0, 'n', '北道'], ['乙州', 1, 0, 'n', '北道'], ['丙州', 2, 0, 'n', '东道'], ['丁州', 0, 1, 'n', '东道'], ['戊州', 1, 1, 's', '南道'], ['己州', 2, 1, 's', '南道']]) {
      const at = [40 + x * 80, 40 + y * 60], ring = [[0, 0], [80, 0], [80, 60], [0, 60]].map(([a, b]) => [at[0] + a, at[1] + b]);
      const known = [...M.index(sc).slices.values()].find((s) => s.label === circuitName);
      sc = M.plan(sc, Object.assign({ kind: 'draw', id: '', name, ownerId, points: ring }, known ? { circuitId: known.id } : { circuitName })).next;
    }
    const id = (name) => M.index(sc).cells.find((c) => c.label === name).id, notes = [];
    const seat = async (scenario) => {
      const doc = createDoc(JSON.parse(J(scenario))), atlas = await createAtlas({ navigate: mute, notice: mute }), slot = document.createElement('div'), ui = newUiState();
      ui.chapter = 'adminMap';
      document.body.append(slot);
      atlas.mount(slot, 'map', { doc, ui, notice: (text) => notes.push(text), focus: mute, leaf: () => ({ at: 2, of: 9, prev: '', next: '', turn: mute }) });
      const by = (cls) => slot.find((e) => e.has(cls));
      return { doc, atlas, by, slot, row: (name) => slot.find((e) => e.has('wa-row') && e.children[1].textContent === name), key: (key) => by('wa').fire('keydown', { key, target: by('wa-canvas') }), at: (fk) => slot.find((e) => e.dataset.fk === fk),
        bar: () => (by('wa-mode').hidden ? '' : by('wa-mode').textContent), owner: () => M.index(doc.scenario).cells.map((c) => c.realm.label[0]).join('') };
    };
    const cell = (name) => view.idx.cells.find((c) => c.id === id(name));
    const written = async (doc, n) => { for (let i = 0; i < 200 && doc.editCount() !== n; i++) await new Promise((r) => setTimeout(r, 5)); return doc.editCount() === n; };

    // ———— 蘸着选中的一方，抹两处 ————
    const p = await seat(sc), { doc } = p;
    p.row('北朝').click();
    p.at('#bi').click();
    const pen = () => view.scene.brush;
    check(p.by('wa-ti').textContent === '点染' && !p.by('wa-juan').has('open') && p.bar().startsWith('点染北朝') && pen().color === '#983827', '选着北朝拿起笔：签收了，毫尖就是北朝的色：' + p.bar());
    check(pen().takes(cell('戊州')) && !pen().takes(cell('甲州')), '南朝的地染得上，本就是北朝的不必染');
    hand.dab(cell('甲州'));
    hand.dab(cell('戊州'));
    hand.dab(cell('己州'));
    check([...pen().wet].map((i) => view.idx.cells.find((c) => c.i === i).label).join() === '戊州,己州' && doc.editCount() === 0, '压过的两处当场着色，还没提笔，稿子没动');
    hand.lift(true);
    check(await written(doc, 1) && p.owner() === '北北北北北北' && !pen().wet.size, '提笔：两处一笔写进：' + p.owner());
    const twice = ['戊州', '己州'].reduce((s, n) => M.plan(s, { kind: 'cell', id: id(n), values: { ownerId: 'n' } }).next, sc);
    check(J(doc.scenario) === J(twice), '与一处一处改的一字不差（区划、图例都跟着走）');
    check(doc.history().done[0].label === '舆图：南道 2 处划归北朝' && p.bar().includes('已染 2 处'), '改动史上一句话，条子上记着数：' + doc.history().done[0].label + '；' + p.bar());
    doc.undo();
    p.atlas.light();
    check(J(doc.scenario) === J(sc) && p.at('#bi').has('on') && !p.bar().includes('已染'), '撤一步，两处一齐还回去；笔还在手上，数也退了');

    // ———— 蘸图上的色，一笔一道 ————
    hand.dip(cell('己州'));
    p.at('#nib1').click();
    check(p.bar().startsWith('点染南朝') && pen().whole, '蘸己州：换成南朝的色；一笔下去是一道');
    hand.dab(cell('乙州'));
    hand.lift(true);
    check(await written(doc, 1) && p.owner() === '南南北北南南', '点乙州，整个北道（甲、乙）划过去：' + p.owner());

    // ———— 作罢，搁笔 ————
    p.at('#nib0').click();
    hand.dab(cell('丙州'));
    p.key('Escape');
    hand.dab(cell('丁州'));
    hand.lift(true);
    await new Promise((r) => setTimeout(r, 30));
    check(doc.editCount() === 1 && !pen().wet.size && p.owner() === '南南北北南南', '抹到一半按 Esc：这一笔作罢，手没抬起来，接着抹过去的也不算');
    // 抹的当口稿子在手底下变了：那一样改动留着，这一笔从新稿重算
    hand.dab(cell('丙州'));
    hand.dab(cell('丁州'));
    await new Promise((r) => setTimeout(r, 30));
    const other = M.plan(JSON.parse(J(doc.scenario)), { kind: 'cell', id: id('丁州'), values: { ownerId: 's' } }), both = J(M.plan(other.next, { kind: 'cell', id: id('丙州'), values: { ownerId: 's' } }).next);
    doc.applyPaths(other.next, other.paths, '别处划走了丁州', { origin: 'x' });
    p.atlas.light();
    hand.lift(true);
    check(await written(doc, 3) && p.owner() === '南南南南南南' && doc.history().done[2].label === '舆图：丙州划归南朝' && J(doc.scenario) === both, '抹的当口别处划走了丁州：只补丙州一处，两样都在：' + doc.history().done.map((e) => e.label).join('；'));
    doc.goTo('base');
    p.atlas.light();
    p.key('Escape');
    check(!pen() && p.by('wa-ti').textContent === '北朝' && p.by('wa-juan').has('open') && p.bar() === '', '再按 Esc 搁笔：回到拿起笔之前看的北朝');

    // ———— 换透镜就是换一碟颜料 ————
    p.at('#bi').click();
    p.slot.find((e) => e.tagName === 'BUTTON' && e.textContent === '地形').click();
    check(p.bar().includes('笔还净着') && pen().color === '', '地形那一碟还没蘸过：' + p.bar());
    p.by('wa-legend').find((e) => e.tagName === 'BUTTON' && e.textContent === '山地').click();
    hand.dab(cell('甲州'));
    hand.dab(cell('己州'));
    hand.lift(true);
    check(await written(doc, 1) && M.index(doc.scenario).cells.map((c) => c.r.terrain).join() === ['山地', ...Array(4).fill('平原'), '山地'].join() && p.owner() === '北北北北南南', '图例上点一样就蘸它；染的是地形，归属没动：' + doc.history().done[0].label);
    p.slot.find((e) => e.tagName === 'BUTTON' && e.textContent === '交通').click();
    check(!pen(), '换到交通：没有可染的，笔挂回去');
    doc.undo();

    // ———— 从签上来：给没有地的一方一块地，整道改归，给一方添地 ————
    const r = await seat(sc), press = (label) => r.slot.find((e) => e.tagName === 'BUTTON' && e.textContent === label).click();
    const bare = r.at('fold-bare').parentNode;
    bare.open = true;
    bare.fire('toggle');
    r.row('西朝').click();
    check(r.bar().startsWith('点染西朝') && pen().color === '#7a6a3a', '天下那一面列着还没有地的一方，点它就拿起笔蘸它的颜料：' + r.bar());
    r.key('Escape');
    r.row('北朝').click();
    r.row('北道').click();
    r.at('slice-owner').click();
    r.slot.find((e) => e.has('ws-pick-row') && e.textContent.startsWith('南朝')).click();
    check(await written(r.doc, 1) && r.owner() === '南南北北南南' && r.doc.history().done[0].label === '舆图：北道 2 处划归南朝', '道的签上换归属：整道一笔划过去：' + r.owner());
    check(r.by('wa-ti').textContent === '北道' && r.by('wa-path').textContent === '天下›南朝2 处', '签还停在这一道，已在新的一方名下：' + r.by('wa-path').textContent);
    press('地形');
    r.key('Escape');
    press('添地');
    check(r.bar().startsWith('点染南朝') && view.scene.layer === 'land', '看着地形，从一方的签上「添地」：蘸的是它的颜料：' + r.bar());

    // ———— 净笔头一点是蘸；有一处染不上，别处照写 ————
    const torn = JSON.parse(J(sc));   // 卷里另存着一份地图，己州两边记的地形不一样
    torn.mapData = JSON.parse(J(torn.map));
    torn.mapData.regions.find((r) => r.id === id('己州')).terrain = '草原';
    const q = await seat(torn);
    q.at('#bi').click();
    hand.dab(cell('甲州'));
    hand.dab(cell('戊州'));
    hand.lift(true);
    check(q.bar().startsWith('点染北朝') && q.doc.editCount() === 0, '笔还净着：头一点是蘸，跟着抹过去的不染：' + q.bar());
    notes.length = 0;
    hand.dab(cell('戊州'));
    hand.dab(cell('己州'));
    hand.lift(true);
    check(await written(q.doc, 1) && q.owner() === '北北北北北南' && notes.length === 1 && notes[0].startsWith('有 1 处染不上（己州）：'), '己州染不上，戊州照写，说清是哪一处：' + notes.join());
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-brush] PASS ' + passed + ' checks');
  process.exit(0);
})().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
