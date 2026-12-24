#!/usr/bin/env node
// 新界面剧本工坊 · 舆图命令落进工作本：数据层（web/workshop-atlas/scroll-atlas-model.js）算出「新稿 + 路径清单」，
// 工作本（web/ui/workshop/model/doc.js）的 applyPaths 照清单写成一笔。
//   天启官方舆图上改一块州县的名、归属、地形 → 工作本与新稿逐字相同，记一笔「舆图」；撤销回原卷，重做回新稿；
//   空白卷上绘两块地、分设、并入、撤除（清单里整块重写与逐项写混着）→ 每一步都与新稿逐字相同，一路撤到底回空白卷。
// 图上的设色（web/workshop-atlas/scroll-atlas-view.js 真画幅，开在一张假画布上）：主角那一方着缃黄；州县易主，各家的色照旧；
//   换了旗色当场重配，与重新开图配的一样。朱笔圈几处：同一种改法的相邻两处只描外缘，嵌着的碎孔不描，另抄的一份稿子不重描地界。
// 舆图章的选区（web/ui/workshop/atlas/pick.js）对改过的稿子重新索引：
//   易主后选区跟着州县换到新的一方；改名后在横栏的检索（model/register.js）里写旧名仍找得到它；州县撤除后选区退到它原先的道。
// 起始图（web/ui/workshop/atlas/sketch.js）：铺开的白纸引擎认得出可以绘地；五个势力各铺一块，
//   州县名取都城（撞名、缺名、与势力名相混的改叫「某某治所」），相邻的共界接壤、体检无误；分设出的新块可并回原块。
// 舆图章（web/ui/workshop/atlas/atlas.js 连 sheet.js、land.js，挂在一份够它开起来的假文档上，画幅是假的）：
//   从天下点到一方、一道、一处，题签跟着换；鱼尾翻同列的下一处；在签上改名，一笔写进，撤销了签上也回来；
//   Esc 一层层退回天下，再按把签收了；收着翻到别处，照人的意思还收着；别处点名来看的一处，一挂上就停在那里，镜头让开纸；
//   稿子里冒出要改的毛病，停一停题签上就写着几处；空图上铺起始图、绘一块新地、勘一处界，都真写进稿子。
//   一卷里 map、mapData 两份都有州县，翻到后一份是一页说明：与哪一份各存一套、钮到哪一份看图，都用中文名。
// 工作本是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const vm = require('vm');
const path = require('path');

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');
const M = require(path.join(WEB, 'workshop-atlas', 'scroll-atlas-model.js'));
const { installFakeDom, copyModules } = require('./lib/workshop-fake-dom.js');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-atlas] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-atlas-'));
  try {
    installFakeDom();
    const load = copyModules(dir, ['ui/workshop/atlas/atlas.js', 'ui/workshop/views/chapter.js', 'ui/workshop/views/shell.js']);
    const { createDoc } = await load('ui/workshop/model/doc.js');
    const { relocate } = await load('ui/workshop/atlas/pick.js');
    const { register, seek } = await load('ui/workshop/model/register.js');
    const sketch = await load('ui/workshop/atlas/sketch.js');
    const commit = (doc, edit) => {
      const p = M.plan(doc.scenario, edit);
      doc.applyPaths(p.next, p.paths, '舆图：' + p.detail);
      check(J(doc.scenario) === J(p.next), edit.kind + '：工作本与数据层算出的新稿逐字相同（' + p.detail + '）');
      return p;
    };

    // ———— 天启官方舆图：一块州县改名、易主、改地形 ————
    const file = fs.readdirSync(path.join(ROOT, 'scenarios')).find((f) => f.startsWith('天启') && f.includes('官方') && f.endsWith('.json'));
    const text = fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8');
    const doc = createDoc(JSON.parse(text));
    const original = J(doc.scenario);
    const idx = M.index(doc.scenario);
    const cell = idx.cells[1];
    const target = [...idx.factions.values()].find((f) => f.id !== cell.owner && idx.realms.has(f.id));
    const p = commit(doc, { kind: 'cell', id: cell.id, values: { name: cell.label + '勘校', ownerId: target.id, terrain: 'forest' } });
    check(p.paths.length > 3, '改归属牵动的不止地块本身（区划、图例等）：' + p.paths.length + ' 条路径');
    const moved = M.index(doc.scenario).byId.get(cell.id)[0];
    check(moved.owner === target.id && moved.label === cell.label + '勘校', '工作本里重新索引：' + cell.label + ' 已归「' + target.name + '」并改名');
    const last = doc.history().done.slice(-1)[0];
    check(doc.editCount() === 1 && last.kind === 'atlas' && last.label.startsWith('舆图：'), '记一笔舆图改动：' + last.label);
    doc.undo();
    check(J(doc.scenario) === original, '撤销：与原卷逐字相同');
    doc.redo();
    check(J(doc.scenario) === J(p.next), '重做：回到新稿');
    const again = M.index(doc.scenario);
    const kept = relocate(again, { realm: cell.realm, slice: cell.slice, cell });
    check(kept.cell && kept.cell.id === cell.id && kept.realm.key === target.id && kept.slice === kept.cell.slice,
      '选区跟着州县走：易主后落在「' + (kept.realm && kept.realm.label) + '」');
    commit(doc, { kind: 'cell', id: cell.id, values: { name: '试改之名' } });
    const byOld = seek(register(doc.scenario), cell.label).flatMap((g) => g.rows).find((x) => x.kind === '舆图' && x.go.sel[1] === cell.i);
    check(byOld && byOld.text === '试改之名' && J(byOld.go.sel[0]) === J(['map', 'regions']), '旧名「' + cell.label + '」检索得到改名后的「' + (byOld && byOld.text) + '」，点它到图上那一处');

    // ———— 图上的设色 ————
    const nil = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : nil), apply: () => nil, set: () => true });
    const page = { Path2D: class { moveTo() {} lineTo() {} closePath() {} }, ResizeObserver: class { observe() {} disconnect() {} }, AbortController, performance, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, TM: { ScrollAtlasModel: M } };
    page.window = page;
    vm.createContext(page);
    for (const f of ['shape', 'ink', 'view']) vm.runInContext(fs.readFileSync(path.join(WEB, 'workshop-atlas', 'scroll-atlas-' + f + '.js'), 'utf8'), page);
    const open = () => {
      const canvas = { getContext: () => nil, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }), clientWidth: 900, clientHeight: 600, dataset: {}, style: {} };
      const view = page.TM.ScrollAtlasView.create(canvas, { disabled: () => false });
      return (sc) => { const at = M.index(sc); view.set(at, { level: 0 }); return new Map([...at.realms.values()].map((r) => [r.key, view.realmPaint(r.color, r.key)])); };
    };
    const sheet = JSON.parse(text), lead = sheet.factions.find((f) => f.name === sheet.playerInfo.factionName), rival = sheet.factions[1];
    const paint = open(), first = paint(sheet), gold = page.TM.ScrollAtlasInk.primary, same = (a, b) => J([...a].sort()) === J([...b].sort());
    check(first.get(lead.id) === gold && [...first.values()].filter((c) => c === gold).length === 1, '主角的「' + lead.name + '」着缃黄，独它一家');
    const theirs = M.index(sheet).cells.find((c) => c.owner === lead.id), west = sheet.factions.find((f) => f.name === '瓦刺诸部');
    const ceded = M.plan(sheet, { kind: 'cell', id: theirs.id, values: { ownerId: west.id } }).next;
    check(!same(open()(ceded), first) && same(paint(ceded), first), theirs.label + '易主给「' + west.name + '」：从头配别家也要跟着变，照旧用就各家不动');
    const dyed = Object.assign({}, sheet, { factions: sheet.factions.map((f) => (f === rival ? Object.assign({}, f, { color: '#2f6b46' }) : f)) }), now = paint(dyed);
    check(now.get(rival.id) !== first.get(rival.id) && same(now, open()(dyed)), '「' + rival.name + '」换了旗色，图上当场换（' + first.get(rival.id) + ' → ' + now.get(rival.id) + '），与重新开图一样');
    check(paint(Object.assign({}, sheet, { playerInfo: Object.assign({}, sheet.playerInfo, { factionName: rival.name }) })).get(rival.id) === gold, '主角换到「' + rival.name + '」，缃黄归它');

    // ———— 图上的朱圈 ————
    // 甲、乙共界 x=120；甲里头一粒碎孔、一处嵌着的小寨（丙）；乙里头一处大些的飞地是空的
    const box = (x, y, w, t) => [[x, y], [x + w, y], [x + w, y + t], [x, y + t]], area = (id, ...rings) => ({ id, name: id, ownerId: 'one', factionId: 'one', geometry: { type: 'Polygon', coordinates: rings.map((r) => r.concat([r[0]])) } });
    const plot = { id: 'ring-smoke', factions: [{ id: 'one', name: '南庭', color: '#983827' }], map: { width: 300, height: 200, regions: [area('甲', box(20, 20, 100, 100), box(40, 40, 4, 4), box(60, 60, 6, 6)), area('乙', box(120, 20, 100, 100), box(150, 50, 30, 30)), area('丙', box(60, 60, 6, 6))] } };
    const drawn = [], queue = [];
    let traced = 0;
    class Path { constructor() { this.segs = []; } moveTo(x, y) { this.at = [x, y]; } lineTo(x, y) { this.segs.push([this.at, [x, y]]); this.at = [x, y]; } closePath() { traced++; } }
    Object.assign(page, { Path2D: Path, requestAnimationFrame: (fn) => queue.push(fn) });
    const pen = {}, ink = new Proxy(function () {}, { get: (_t, k) => (k === 'stroke' ? (p) => { if (p) drawn.push([pen.strokeStyle, p.segs]); } : k === Symbol.toPrimitive ? () => 0 : nil), apply: () => nil, set: (_t, k, v) => { pen[k] = v; return true; } });
    const board = page.TM.ScrollAtlasView.create({ getContext: () => ink, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }), clientWidth: 900, clientHeight: 600, dataset: {}, style: {} }, { disabled: () => false });
    // 圈着 groups 里的几处，朱笔描出的几段（一段两头，依小到大写）
    const rings = (sc, groups) => {
      const at = M.index(sc), on = new Map(Object.entries(groups).map(([name, g]) => [at.cells.find((c) => c.label === name).i, g]));
      board.set(at, { level: 2, marks: { on, off: new Map(), lit: new Set(on.keys()), at: new Set(), lines: [], hot: new Set() } });
      drawn.length = 0;
      while (queue.length) queue.shift()();
      return drawn.filter(([c]) => c === '#a3281b').flatMap(([, segs]) => segs).map((s) => s.map(String).sort().join(' '));
    };
    const shared = '120,120 120,20', one = rings(plot, { 甲: 'x', 乙: 'x' });
    check(one.length && !one.includes(shared) && one.includes('20,120 20,20'), '同一种改法的两处相邻：只描外缘，共边不描');
    check(rings(plot, { 甲: 'x', 乙: 'y' }).includes(shared), '两种改法的两处相邻：共边照描');
    check(one.includes('150,50 180,50') && !one.some((s) => s.startsWith('40,40 ') || s.startsWith('60,60 ')) && rings(plot, { 丙: 'x' }).some((s) => s.startsWith('60,60 ')), '圈里大些的缺口描出来，碎孔不描；嵌着的小寨自己被圈，照描');
    const before = traced;
    rings(JSON.parse(J(plot)), { 甲: 'x' });
    check(traced === before, '另抄的一份稿子，地界没动的不重描（描了 ' + (traced - before) + ' 圈）');

    // ———— 空白卷：绘地、分设、并入、撤除 ————
    const blank = { id: 'atlas-smoke', factions: [{ id: 'one', name: '南庭', color: '#983827' }] };
    const d = createDoc(JSON.parse(J(blank)));
    commit(d, { kind: 'draw', id: '', name: '京城', circuitName: '京畿', ownerId: 'one', points: [[40, 40], [120, 40], [120, 90], [40, 90]] });
    const circuit = M.index(d.scenario).cells[0].slice.id;
    commit(d, { kind: 'draw', id: '', name: '郊县', circuitId: circuit, ownerId: 'one', points: [[120, 40], [200, 40], [200, 90], [120, 90]] });
    const [capital, county] = M.index(d.scenario).cells;
    commit(d, { kind: 'split', id: capital.id, name: '西郊' });
    const three = M.index(d.scenario).cells;
    check(three.length === 3 && three[2].label === '西郊', '分设后三块：' + three.map((c) => c.label).join('、'));
    commit(d, { kind: 'merge', id: three[2].id, into: capital.id });
    const gone = M.index(d.scenario).byId.get(county.id)[0];
    commit(d, { kind: 'remove', id: county.id });
    const back = relocate(M.index(d.scenario), { realm: gone.realm, slice: gone.slice, cell: gone });
    check(!back.cell && back.slice && back.slice.key === gone.slice.key && back.realm.key === 'one', '州县撤除：选区退到它原先的道「' + (back.slice && back.slice.label) + '」');
    check(J(M.index(d.scenario).cells.map((c) => c.label)) === J(['京城']), '并入、撤除后只剩京城');
    check(d.editCount() === 5, '五条命令五笔：' + d.editCount());
    while (d.canUndo()) d.undo();
    check(J(d.scenario) === J(blank), '一路撤到底：回到空白卷');

    // ———— 白纸上铺起始图 ————
    const factions = [
      { id: 'a', name: '北朝', color: '#983827', capital: '平城' },
      { id: 'b', name: '南朝', color: '#3f6f8f', capital: '建康' },
      { id: 'c', name: '西凉', color: '#9a7a2a', capital: '建康' },
      { id: 'd', name: '北燕', color: '#5a7f4a' },
      { id: 'e', name: '吐谷浑', color: '#6b4c8a', capital: '北朝' }
    ];
    check(M.canDraw({ id: 'paper', factions, map: sketch.blankMap() }) && !M.canDraw({ id: 'paper', factions, map: {} }),
      '铺开的白纸引擎认得出可以绘地（光一个空对象不行）');
    const sd = createDoc(JSON.parse(J({ id: 'seed-smoke', factions, map: sketch.blankMap() })));
    const seed = sketch.seedPlan(M.index(sd.scenario));
    check(!seed.why && seed.operations.length === factions.length, '五个势力，起始图五笔绘地：' + (seed.why || seed.operations.length));
    commit(sd, { kind: 'atlasBatch', origin: 'manual', operations: seed.operations });
    check(sd.editCount() === 1, '成批的绘地记作一笔');
    const seeded = M.index(sd.scenario);
    const nameOf = (id) => (seeded.realms.get(id).cells.map((c) => c.label).join('、'));
    check(J(factions.map((f) => nameOf(f.id))) === J(['平城', '建康', '西凉治所', '北燕治所', '吐谷浑治所']),
      '各方一块，名取都城，撞名缺名的叫治所：' + factions.map((f) => nameOf(f.id)).join(' / '));
    const lonely = seeded.cells.filter((c) => !(c.r.neighbors || []).length).map((c) => c.label);
    check(!lonely.length, '每块都与邻块共界接壤' + (lonely.length ? '：孤悬 ' + lonely.join('、') : ''));
    const report = M.audit(sd.scenario);
    check(report.ok && !report.problems.length, '体检无误：' + J(report.problems.slice(0, 2)));
    check(!!sketch.seedPlan(seeded).why, '图上有了州县，不再铺起始图');
    const pingcheng = seeded.realms.get('a').cells[0];
    const sp = commit(sd, { kind: 'split', id: pingcheng.id, name: '新分' });
    const after = M.index(sd.scenario);
    const fresh = after.byId.get(sp.id)[0];
    const into = sketch.mergeTargets(after, fresh).map((c) => c.label);
    check(J(into) === J([pingcheng.label]), '分设出的「' + fresh.label + '」只可并回同属一方的「' + pingcheng.label + '」：' + into.join('、'));
    check(sketch.circuitChoices(after, 'a').some((s) => s.id === pingcheng.slice.id) && !sketch.circuitChoices(after, 'a').some((s) => s.realm.key !== 'a'),
      '隶属可选的只是本方的道');

    // ———— 舆图章 ————
    // 数据层用真的；画幅是一份只记话的假的，设色、题名这些只要「已载入」（不在这里画图）
    let hand = null, veil = 0;
    const mute = () => {}, framed = [];   // 每回收拢到一处：框着几块、当时让开了多宽
    window.TM = { MapCircuits: {}, ScrollAtlasShape: {}, ScrollAtlasSurvey: {}, ScrollAtlasModel: M, ScrollAtlasInk: {}, ScrollAtlasRelief: {}, ScrollAtlasTitles: {},
      ScrollAtlasView: { terrainKey: () => ({ color: '', path: '' }), create: (_canvas, api) => { hand = api; return { set: mute, cover: (px) => { veil = px; }, fit: (cells) => { if (cells) framed.push([cells.length, veil]); }, zoom: mute, flyTier: mute, reveal: mute, light: mute, nudge: mute, dispose: mute,
        realmPaint: (c) => c, circuitPaint: () => '', hasShape: () => true, selection: () => ({ step: 0 }), clearPoint: () => api.point(null) }; } } };
    window.TMMapRealmLayout = {};
    window.TMAtlasTitleCore = {};
    const { createAtlas } = await load('ui/workshop/atlas/atlas.js');
    const { newUiState } = await load('ui/workshop/views/shell.js');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const each = (root, fn, out = []) => { for (const c of root.children) { if (fn(c)) out.push(c); each(c, fn, out); } return out; };
    // 开一卷的舆图：see() 题签上写着什么（名 / 哪一层），row(名) 名录里那一行，press(键) 在图上按键
    const leafOf = (doc, ui) => ({ doc, ui: Object.assign(ui, { chapter: 'adminMap' }), notice: mute, focus: mute, leaf: () => ({ at: 2, of: 9, prev: '', next: '', turn: mute }) });
    const seat = async (doc, ui = newUiState()) => {
      const atlas = await createAtlas({ navigate: mute, notice: mute }), slot = document.createElement('div');
      document.body.append(slot);
      atlas.mount(slot, 'map', leafOf(doc, ui));
      const by = (cls) => slot.find((e) => e.has(cls)), text = (cls) => by(cls).textContent;
      return { atlas, slot, ui, by, text, see: () => text('wa-ti') + ' / ' + by('wa-qian').children[1].textContent,
        rows: () => each(slot, (e) => e.has('wa-row')).map((e) => e.children[1].textContent + ' ' + e.children[3].textContent),
        row: (name) => each(slot, (e) => e.has('wa-row')).find((e) => e.children[1].textContent === name),
        input: (fk) => slot.find((e) => e.dataset.fk === fk), button: (label) => each(slot, (e) => e.tagName === 'BUTTON').find((e) => e.textContent === label),
        open: () => by('wa-juan').has('open'), folio: () => slot.find((e) => e.has('ws-xin')).children.find((e) => e.tagName === 'SPAN').textContent,
        press: (key, init) => by('wa').fire('keydown', Object.assign({ key, target: by('wa-canvas') }, init)) };
    };
    const ming = createDoc(JSON.parse(text)), was = J(ming.scenario);
    const p1 = await seat(ming);
    check(p1.see() === '天下 / 18 方 43 道 307 处' && p1.rows()[0] === '明朝廷 18 道 195 处' && p1.rows().length === 18 && !p1.open(), '天下：签收着，纸上列各方，地多的在前（' + p1.see() + '；' + p1.rows()[0] + '）');
    p1.row('明朝廷').click();
    check(p1.see() === '明朝廷 / 势力' && p1.open() && p1.folio() === '118', '点一方进去，签就展开；鱼尾之间是第 1 方、共 18 方：' + p1.see() + ' ' + p1.folio());
    p1.row('湖广').click();
    p1.row('武昌府').click();
    check(p1.see() === '武昌府 / 州县' && p1.text('wa-path') === '天下›明朝廷›湖广', '一层层点到一处：' + p1.text('wa-path') + '›' + p1.see());
    p1.atlas.turn(1);
    const hanyang = M.index(ming.scenario).cells.find((c) => c.label === '汉阳府');
    check(p1.see() === '汉阳府 / 州县' && p1.folio() === '215' && J(p1.atlas.where().segs) === J(['map', 'regions', hanyang.i]), '鱼尾翻到同一道的下一处：' + p1.see() + ' ' + p1.folio());
    const name = p1.input('cell-name');
    name.value = '汉口';
    name.fire('change');
    check(M.index(ming.scenario).byId.get(hanyang.id)[0].label === '汉口' && ming.editCount() === 1 && ming.history().done.slice(-1)[0].kind === 'atlas' && p1.see() === '汉口 / 州县', '签上改名：一笔写进稿子，题签跟着改');
    ming.undo();
    p1.atlas.light();
    check(J(ming.scenario) === was && p1.see() === '汉阳府 / 州县', '撤销了，签上也回来');
    p1.ui.keys = true;
    p1.atlas.light();
    const raw = p1.input('fold-raw').parentNode;
    raw.open = true;
    raw.fire('toggle');
    check(raw.children.length === 2 && raw.children[1].textContent.includes(hanyang.id), '原键开着，掀开「原文」就见那一条');
    const out = [];
    for (let i = 0; i < 3; i++) { p1.press('Escape'); out.push(p1.see()); }
    check(J(out) === J(['湖广 / 省道', '明朝廷 / 势力', '天下 / 18 方 43 道 307 处']) && !p1.open(), 'Esc 一层层退回天下，签也收了：' + out.join('，'));
    p1.row('后金').click();
    p1.by('wa-qian').click();
    p1.atlas.turn(1);
    check(p1.see() !== '后金 / 势力' && !p1.open(), '把一方的签收了，翻到下一方还收着：' + p1.see());
    ming.set(['map', 'regions', hanyang.i, 'factionId'], 'nobody');
    p1.atlas.light();
    await wait(450);
    const mark = p1.by('wa-qian').children.find((e) => e.tagName === 'EM');
    check(!mark.hidden && Number(mark.textContent) === M.audit(ming.scenario).problems.length, '归属写坏一处，停一停题签上就写着 ' + mark.textContent + ' 处要改');
    p1.atlas.dispose();

    const ui = newUiState();
    ui.sel.set('map.regions', hanyang.i);
    const p2 = await seat(createDoc(JSON.parse(text)), ui);
    check(p2.see() === '汉阳府 / 州县' && !ui.sel.has('map.regions'), '别处点名来看的一处，一挂上就停在那里：' + p2.see());
    p2.atlas.dispose();

    // 从别的章跳来：页搭好了才挂上去，搭的时候量不出纸有多宽。挂上了镜头就让开它，再跳一处，一上来就让着
    const El = Object.getPrototypeOf(document.createElement('div')), resized = [];
    Object.defineProperty(El, 'offsetWidth', { configurable: true, get() { return this.isConnected && this.has('wa-juan') ? 252 : 0; } });
    globalThis.ResizeObserver = class { constructor(fn) { this.fn = fn; } observe() { resized.push(this.fn); } };
    const far = await createAtlas({ navigate: mute, notice: mute }), leap = createDoc(JSON.parse(text));
    const jump = (cell) => { const page = document.createElement('div'), at = newUiState(); at.sel.set('map.regions', cell.i); framed.length = 0; far.mount(page, 'map', leafOf(leap, at)); document.body.append(page); for (const fn of resized) fn(); return page; };
    const page1 = jump(hanyang);
    check(framed.length === 1 && framed[0][0] > 1 && veil === 252, '从别的章跳到一处：收拢到它与四邻，镜头让开纸的 252 像素（让了 ' + veil + '）');
    page1.remove();
    jump(M.index(leap.scenario).cells[0]);
    check(J(framed[0].slice(1)) === '[252]', '再跳一处，收拢时就照让开了的宽处算：' + J(framed));
    far.dispose();
    delete globalThis.ResizeObserver;

    // 空图：铺起始图 → 绘一块接在东头的新地 → 勘它一处界
    const own = createDoc(JSON.parse(J({ id: 'land-smoke', name: '新卷', factions: factions.slice(0, 2), map: sketch.blankMap() })));
    const p3 = await seat(own);
    p3.button('铺起始图').click();
    check(p3.rows().length === 2 && M.index(own.scenario).cells.length === 2 && own.editCount() === 1, '空图上铺起始图：' + p3.rows().join('、'));
    p3.row('南朝').click();
    p3.button('绘地').click();
    const nan = M.index(own.scenario).realms.get('b').cells[0], ring = [].concat(nan.r.points || nan.r.polygon || []), east = Math.max(...ring.map((p) => p[0]));
    const [w, tall] = [own.scenario.map.width, own.scenario.map.height];
    for (const pt of [[w - 40, tall - 60], [w - 10, tall - 60], [w - 10, tall - 20], [w - 40, tall - 20]]) hand.addCorner(pt);
    check(east < w - 40 && p3.see() === '绘地 / 已落 4 点', '在空处落四点：' + p3.see());
    p3.press('Enter');
    check(own.editCount() === 1 && p3.text('wa-err').includes('名'), '没起名收不了笔：' + p3.text('wa-err'));
    const dao = p3.input('draw-circuit');
    dao.click();
    const quest = p3.slot.find((e) => e.has('ws-pick')), word = quest.find((e) => e.tagName === 'INPUT');
    word.value = '没有的道';
    word.fire('input');
    check(quest.find((e) => e.has('ws-pick-none')).textContent === '没有这一道：照写就新设', '寻一个没有的道：' + quest.find((e) => e.has('ws-pick-none')).textContent);
    word.fire('keydown', { key: 'Escape' });
    const title = p3.input('draw-name');
    title.value = '海隅';
    title.fire('input');
    p3.press('Enter');
    const isle = M.index(own.scenario).cells.find((c) => c.label === '海隅');
    check(isle && isle.owner === 'b' && own.editCount() === 2 && p3.see() === '海隅 / 州县', '起了名再回车：新地归「南朝」，签停在它上头（' + p3.see() + '）');
    const shape = J(isle.r.points || isle.r.polygon);
    p3.input('tool-boundary').click();
    hand.point([w - 40, tall - 60], [w - 41, tall - 60]);
    await wait(160);
    p3.press('Enter');
    const now2 = M.index(own.scenario).byId.get(isle.id)[0].r, bent = J(now2.points || now2.polygon);
    check(own.editCount() === 3 && bent !== shape && bent.includes('[' + (w - 41) + ',' + (tall - 60) + ']'), '勘界：挪一个界点，试算过了，回车落定（' + own.editCount() + ' 笔；' + bent + '）');
    p3.atlas.dispose();

    // map、mapData 两份都有州县，翻到 mapData
    const { chapterView } = await load('ui/workshop/views/chapter.js');
    const { topTitle } = await load('ui/workshop/model/catalog.js');
    const cells = { regions: [{ id: 'r1', name: '甲州' }] }, went = [];
    const twin = createDoc(JSON.parse(J({ id: 'twin-smoke', map: cells, mapData: cells })));
    check(J(M.mapsOf(twin.scenario)) === J(['map', 'mapData']), '两份都有州县，画图的是 map');
    const at = newUiState();
    at.key.set('adminMap', 'mapData');
    const leaf = chapterView({ doc: twin, ui: at, navigate: (to) => went.push(to), atlas: { mount: () => { throw new Error('后一份不该另起一幅图'); } } }, 'adminMap').el;
    const see = topTitle('map'), go = each(leaf, (e) => e.tagName === 'BUTTON').find((e) => e.textContent.includes('看图'));
    check(/[\u4e00-\u9fff]/.test(see) && go && go.textContent === '到「' + see + '」看图' && leaf.textContent.includes('与「' + see + '」各存一套')
      && !leaf.textContent.includes('「map」'), '说明页用中文名称画图的那一份：' + J(leaf.textContent));
    go.click();
    check(J(went) === J([{ key: 'map' }]), '钮到画图的那一份：' + J(went));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-atlas] PASS ' + passed + ' 项');
  process.exit(0);
})().catch((err) => {
  console.error(err && err.stack || err);
  process.exit(1);
});
