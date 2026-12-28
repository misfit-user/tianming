#!/usr/bin/env node
// 新界面剧本工坊 · 舆图命令落进工作本：数据层（web/workshop-atlas/scroll-atlas-model.js）算出「新稿 + 路径清单」，
// 工作本（web/ui/workshop/model/doc.js）的 applyPaths 照清单写成一笔。
//   天启官方舆图上改一块州县的名、归属、地形 → 工作本与新稿逐字相同，记一笔「舆图」；撤销回原卷，重做回新稿；
//   空白卷上绘两块地、分设、并入、撤除（清单里整块重写与逐项写混着）→ 每一步都与新稿逐字相同，一路撤到底回空白卷。
// 图上的设色（web/workshop-atlas/scroll-atlas-view.js 真画幅，开在一张假画布上）：主角那一方着缃黄；州县易主，各家的色照旧；
//   换了旗色当场重配，与重新开图配的一样。朱笔圈几处：同一种改法的相邻两处只描外缘，嵌着的碎孔不描，另抄的一份稿子不重描地界。
//   还没落笔的一片用朱笔点划着描、题上名，割不成留着的褪成墨色；点图时连点在画幅哪一处一并报来。
// 舆图章的选区（web/ui/workshop/atlas/pick.js）对改过的稿子重新索引：
//   易主后选区跟着州县换到新的一方；改名后在横栏的检索（model/register.js）里写旧名仍找得到它；州县撤除后选区退到它原先的道。
// 空着的图：没有舆图这一键、空对象、一块地也没有的，都当白纸，可以绘地；另有来历的（外来的邻接表之类）不行。
//   绘地、划地、并入时可选之列（web/ui/workshop/atlas/sketch.js）：并入只列同属一方的邻处，划地不论归谁，隶属只列本方的道。
// 舆图章（web/ui/workshop/atlas/atlas.js 连 sheet.js、land.js，挂在一份够它开起来的假文档上，画幅是假的）：
//   从天下点到一方、一道、一处，题签跟着换；鱼尾翻同列的下一处；在签上改名，一笔写进，撤销了签上也回来；
//   Esc 一层层退回天下，再按把签收了；收着翻到别处，照人的意思还收着；别处点名来看的一处，一挂上就停在那里，镜头让开纸；
//   稿子里冒出要改的毛病，停一停题签上就写着几处；空图上绘头一块地（镜头先落到中原）、在东头接一块、勘一处界，都真写进稿子。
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

    // ———— 还没落笔的一片 ————
    // 朱笔点划着描，割不成留着的褪成墨色；治所点一点、题上名（还没落笔的着朱），图上原来的题名让给它；两处贴得近，名字一上一下。点图时，点在画幅哪一处也告诉人
    const titled = [];   // 图上的题名请哪几处写、谁算选着的
    page.TM.ScrollAtlasTitles = { create: () => ({ update() {}, dispose() {}, draw: (_g, visible, scene) => titled.push([visible.map((it) => it.cell.label).sort(), scene.selected ? scene.selected.label : null]) }) };
    const wet = (patch, seats) => {
      const at = M.index(plot), dashes = [], words = [], hits = [], on = {};
      let dash = 0;
      const g = new Proxy(function () {}, { get: (_t, k) => (k === 'setLineDash' ? (d) => { dash = d.length; } : k === 'stroke' ? (p) => { if (p && dash) dashes.push([pen.strokeStyle, p.segs.length]); } : k === 'fillText' ? (s, x, y) => { words.push([s, pen.fillStyle, x, y]); }
        : k === 'measureText' ? (s) => ({ width: s.length * 18 }) : k === 'isPointInPath' ? () => true : k === Symbol.toPrimitive ? () => 0 : nil), apply: () => nil, set: (_t, k, v) => { pen[k] = v; return true; } });
      const v = page.TM.ScrollAtlasView.create({ getContext: () => g, addEventListener: (type, fn) => { on[type] = fn; }, setPointerCapture() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }), clientWidth: 900, clientHeight: 600, dataset: {}, style: {} },
        { disabled: () => false, choose: (c, xy) => hits.push([c.label, xy]) });
      titled.length = 0;
      v.set(at, { level: 2, selected: at.cells[0], patch, seats });
      while (queue.length) queue.shift()();
      return { dashes, words, titled: titled.pop(), hits, word: (s) => words.find((w) => w[0] === s), tap: (x, y) => { const e = { button: 0, pointerId: 1, clientX: x, clientY: y, preventDefault() {} }; on.pointerdown(Object.assign({ type: 'pointerdown' }, e)); on.pointerup(Object.assign({ type: 'pointerup' }, e)); } };
    };
    const strip = [[box(20, 20, 30, 100)]], red = '#a3281b', post = (name, at, more) => Object.assign({ name, at }, more), fresh1 = post('新治', [35, 70], { fresh: true });
    const shown = wet({ polys: strip, faint: false }, [fresh1, post('甲', [90, 70], { i: 0 })]), gone1 = wet({ polys: strip, faint: true }, []), none = wet(null);
    check(shown.dashes.some(([c, n]) => c === red && n === 3) && gone1.dashes.length && !gone1.dashes.some(([c]) => c === red) && !none.dashes.length, '还没落笔的一片：朱笔点划着描；割不成留着的褪成墨色；没有这一片的不画');
    check(shown.word('新治')[1] === red && shown.word('甲')[1] !== red && shown.word('甲')[3] === shown.word('新治')[3] && !gone1.words.length, '两处治所：新的朱笔、旧的墨笔，名字题在点上');
    check(J(shown.titled) === '[["丙","乙"],null]' && J(none.titled) === '[["丙","乙","甲"],"甲"]', '标了治所的一处，图上不再另题它的名字（' + J(shown.titled) + '）');
    const tight = wet(null, [fresh1, post('甲', [36, 71], { i: 0 })]);
    check(tight.word('新治')[3] + 30 < tight.word('甲')[3], '两处治所贴着：名字一上一下，不叠在一处');
    // 屏上四十四像素以内算贴着顶边
    const y0 = shown.word('甲')[3], step = (tight.word('甲')[2] - tight.word('新治')[2]) / 1, high = wet(null, [post('甲', [90, 70 - (y0 - 8) / step], { i: 0 })]);
    check(high.word('甲')[3] > 25 && y0 > 100, '治所贴着顶边：名字写到下头，不出画幅（' + high.word('甲')[3] + '）');
    const spot = shown.word('新治');
    shown.tap(spot[2], 300);
    check(shown.hits.length === 1 && Math.abs(shown.hits[0][1][0] - 35) < 1e-6, '点图：点在画幅哪一处一并报来（' + J(shown.hits[0]) + '）');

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

    // ———— 空着的图；并入、隶属可选哪些 ————
    const factions = [{ id: 'a', name: '北朝', color: '#983827' }, { id: 'b', name: '南朝', color: '#3f6f8f' }];
    const free = (map) => M.canDraw({ id: 'paper', factions, map });
    check([undefined, null, {}, { regions: [] }, { regions: [], width: 1200, height: 720, source: 'tm-atlas', atlasSchema: 'tm-atlas/1' }].every(free) && ![{ regions: [], adjacencyGraph: {} }, [], '图'].some(free), '没有舆图这一键、空对象、一块地也没有的，都可以绘地；另有来历的不行');
    const pair = createDoc({ id: 'pair-smoke', factions });
    commit(pair, { kind: 'draw', id: '', name: '平城', circuitName: '代北', ownerId: 'a', points: [[40, 40], [120, 40], [120, 90], [40, 90]] });
    commit(pair, { kind: 'draw', id: '', name: '建康', circuitName: '江左', ownerId: 'b', points: [[120, 40], [200, 40], [200, 90], [120, 90]] });
    const sp = commit(pair, { kind: 'split', id: M.index(pair.scenario).cells[0].id, name: '新分', side: '东' });
    const after = M.index(pair.scenario), fresh = after.byId.get(sp.id)[0];
    const mates = (kind) => sketch.matesOf(M.survey.around(after, fresh).rows, fresh, kind).map((r) => r.cell.label).sort().join();
    check(mates('annex') === ['平城', '建康'].sort().join() && mates('merge') === '平城', '分设出的「新分」两边都接壤：地可以划给两边，并只可并回同属一方的「平城」');
    const lone = (more) => ['annex', 'merge'].map((k) => sketch.matesOf([{ cell: Object.assign({ id: 'x', owner: 'a', why: '' }, more), line: [1] }], { owner: 'a', r: { neighbors: ['x'] } }, k).length).join();
    check(lone() === '1,1' && lone({ why: '地块已锁定' }) === '0,0', '锁着的邻州不列');
    check(J(sketch.circuitChoices(after, 'a').map((s) => s.label)) === J(['代北']), '隶属可选的只是本方的道');

    // ———— 舆图章 ————
    // 数据层用真的；画幅是一份只记话的假的，设色、题名这些只要「已载入」（不在这里画图）
    let hand = null, veil = 0;
    const mute = () => {}, framed = [], looked = [];   // framed 每回收拢到一处：框着几块、当时让开了多宽；looked 每回落到图上的一框
    window.TM = { MapCircuits: {}, ScrollAtlasShape: {}, ScrollAtlasSurvey: {}, ScrollAtlasModel: M, ScrollAtlasInk: {}, ScrollAtlasRelief: {}, ScrollAtlasTitles: {},
      ScrollAtlasView: { terrainKey: () => ({ color: '', path: '' }), create: (_canvas, api) => { hand = api; return { set: mute, cover: (px) => { veil = px; }, fit: (cells) => { if (cells) framed.push([cells.length, veil]); }, zoom: mute, flyTier: mute, reveal: mute, light: mute, nudge: mute, dispose: mute, readCamera: () => null, look: (box) => { looked.push(box); },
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

    // 空图：绘头一块 → 在东头接一块 → 勘它一处界
    const own = createDoc(JSON.parse(J({ id: 'land-smoke', name: '新卷', factions })));
    const p3 = await seat(own), read = (name) => M.index(own.scenario).cells.find((c) => c.label === name), ring = (c) => J(c.r.points || c.r.polygon);
    const write = (fk, v, type = 'input') => { const el = p3.input(fk); el.value = v; el.fire(type); };
    p3.button('绘地').click();
    const seen = looked.pop(), lonLat = (x, y) => [55 + x / 20, 67 - y / 20].join();
    check(p3.see() === '绘地 / 还没落点' && lonLat(seen[0], seen[1]) === '99,43' && lonLat(seen[2], seen[3]) === '124,20', '白纸上起笔：镜头落到中原（东经 99–124、北纬 20–43）');
    for (const pt of [[1000, 600], [1100, 600], [1100, 700], [1000, 700]]) hand.addCorner(pt);
    p3.press('Enter');
    check(own.editCount() === 0 && p3.text('wa-err').includes('名'), '没起名收不了笔：' + p3.text('wa-err'));
    write('draw-name', '长安');
    p3.press('Enter');
    check(own.editCount() === 0 && p3.text('wa-err').includes('道'), '没说隶属哪一道收不了笔：' + p3.text('wa-err'));
    p3.input('draw-circuit').click();
    const quest = p3.slot.find((e) => e.has('ws-pick')), word = quest.find((e) => e.tagName === 'INPUT');
    word.value = '关中';
    word.fire('input');
    check(quest.find((e) => e.has('ws-pick-none')).textContent === '没有这一道：照写就新设', '寻一个没有的道：' + quest.find((e) => e.has('ws-pick-none')).textContent);
    word.fire('keydown', { key: 'Enter' });
    p3.press('Enter');
    check(read('长安') && read('长安').owner === 'a' && read('长安').slice.label === '关中' && own.editCount() === 1 && p3.see() === '长安 / 州县', '名字、隶属都有了再回车：头一块地落在稿子里，签停在它上头（' + p3.see() + '）');
    for (let i = 0; i < 3; i++) p3.press('Escape');
    p3.row('北朝').click();
    p3.button('绘地').click();
    for (const pt of [[1100, 600], [1180, 600], [1180, 700], [1100, 700]]) hand.addCorner(pt);
    check(p3.see() === '绘地 / 已落 4 点' && !looked.length, '图上有了地：看着哪儿就在哪儿起笔，镜头不动（' + p3.see() + '）');
    write('draw-name', '洛阳');
    p3.press('Enter');
    check(read('洛阳').slice.key === read('长安').slice.key && J(read('洛阳').r.neighbors) === J([read('长安').id]), '接在东头的一块：与长安接壤，隶属照着本方的道');
    const shape = ring(read('洛阳'));
    p3.input('tool-boundary').click();
    hand.point([1180, 600], [1179, 600]);
    await wait(160);
    p3.press('Enter');
    check(own.editCount() === 3 && ring(read('洛阳')) !== shape && ring(read('洛阳')).includes('[1179,600]'), '勘界：挪一个界点，试算过了，回车落定（' + own.editCount() + ' 笔；' + ring(read('洛阳')) + '）');
    own.undo();
    own.undo();
    p3.atlas.light();
    check(!read('洛阳') && !/勘界/.test(p3.see()) && !p3.input('tool-boundary'), '勘着界，那一处撤没了：手上的作罢（' + p3.see() + '）');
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
