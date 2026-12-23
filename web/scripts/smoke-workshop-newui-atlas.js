#!/usr/bin/env node
// 新界面剧本工坊 · 舆图命令落进工作本：数据层（web/workshop-atlas/scroll-atlas-model.js）算出「新稿 + 路径清单」，
// 工作本（web/ui/workshop/model/doc.js）的 applyPaths 照清单写成一笔。
//   天启官方舆图上改一块州县的名、归属、地形 → 工作本与新稿逐字相同，记一笔「舆图」；撤销回原卷，重做回新稿；
//   空白卷上绘两块地、分设、并入、撤除（清单里整块重写与逐项写混着）→ 每一步都与新稿逐字相同，一路撤到底回空白卷。
// 图上的设色（web/workshop-atlas/scroll-atlas-view.js 真画幅，开在一张假画布上）：主角那一方着缃黄；州县易主，各家的色照旧；
//   换了旗色当场重配，与重新开图配的一样。
// 舆图章的选区与检索（web/ui/workshop/atlas/pick.js）对改过的稿子重新索引：
//   易主后选区跟着州县换到新的一方；改名后用旧名检索仍找得到它；州县撤除后选区退到它原先的道。
// 起始图（web/ui/workshop/atlas/sketch.js）：铺开的白纸引擎认得出可以绘地；五个势力各铺一块，
//   州县名取都城（撞名、缺名、与势力名相混的改叫「某某治所」），相邻的共界接壤、体检无误；分设出的新块可并回原块。
// 舆图章（web/ui/workshop/atlas/atlas.js，挂在一份只够它开起来的假文档上）：一卷里 map、mapData 两份都有州县，翻到后一份是一页说明——
//   说与哪一份各存一套、钮到哪一份看图，都用那一份的中文名（原先写着「到「map」看图」）。
// 工作本是 ES 模块：拷进临时目录（目录标成 ES 模块）再 import。
'use strict';
const fs = require('fs');
const os = require('os');
const vm = require('vm');
const path = require('path');
const { pathToFileURL } = require('url');

const WEB = path.resolve(__dirname, '..');
const ROOT = path.resolve(WEB, '..');
const M = require(path.join(WEB, 'workshop-atlas', 'scroll-atlas-model.js'));
const { installFakeDom, importClosure } = require('./lib/workshop-fake-dom.js');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-atlas] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-atlas-'));
  try {
    fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"module"}');
    for (const rel of ['ui/workshop/model/path.js', 'ui/workshop/model/doc.js', 'ui/workshop/atlas/pick.js', 'ui/workshop/atlas/sketch.js']) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    }
    const { createDoc } = await import(pathToFileURL(path.join(dir, 'ui/workshop/model/doc.js')).href);
    const { relocate, search } = await import(pathToFileURL(path.join(dir, 'ui/workshop/atlas/pick.js')).href);
    const sketch = await import(pathToFileURL(path.join(dir, 'ui/workshop/atlas/sketch.js')).href);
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
    const byOld = search(M.index(doc.scenario), cell.label).find((x) => x.kind === 'cell' && x.cell.id === cell.id);
    check(byOld && byOld.label === '试改之名' && byOld.alias === cell.label, '旧名「' + cell.label + '」检索得到改名后的「' + (byOld && byOld.label) + '」');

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

    // ———— 舆图章：map、mapData 两份都有州县，翻到 mapData ————
    // 数据层用真的；画幅、设色、题名这些只要「已载入」（不在这里画图）
    installFakeDom();
    window.TM = { MapCircuits: {}, ScrollAtlasShape: {}, ScrollAtlasModel: M, ScrollAtlasInk: {}, ScrollAtlasRelief: {}, ScrollAtlasTitles: {},
      ScrollAtlasView: { create: () => ({ dispose() {} }) } };
    window.TMMapRealmLayout = {};
    window.TMAtlasTitleCore = {};
    for (const rel of importClosure('ui/workshop/atlas/atlas.js')) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.copyFileSync(path.join(WEB, rel), path.join(dir, rel));
    }
    const { createAtlas } = await import(pathToFileURL(path.join(dir, 'ui/workshop/atlas/atlas.js')).href);
    const { topTitle } = await import(pathToFileURL(path.join(dir, 'ui/workshop/model/catalog.js')).href);
    const went = [];
    const atlas = await createAtlas({ navigate: (to) => went.push(to), notice() {} });
    const cells = { regions: [{ id: 'r1', name: '甲州' }] };
    const twin = createDoc(JSON.parse(J({ id: 'twin-smoke', map: cells, mapData: cells })));
    check(J(M.mapsOf(twin.scenario)) === J(['map', 'mapData']), '两份都有州县，画图的是 map');
    const slot = document.createElement('div');
    atlas.mount(slot, 'mapData', { doc: twin });
    const name = topTitle('map');
    const go = slot.find((e) => e.tagName === 'BUTTON');
    check(/[\u4e00-\u9fff]/.test(name) && go && go.textContent === '到「' + name + '」看图' && slot.textContent.includes('与「' + name + '」各存一套')
      && !slot.textContent.includes('「map」'), '说明页用中文名称画图的那一份：' + J(slot.textContent));
    go.click();
    check(J(went) === J([{ key: 'map' }]), '钮到画图的那一份：' + J(went));
    atlas.dispose();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-atlas] PASS ' + passed + ' 项');
})().catch((err) => {
  console.error(err && err.stack || err);
  process.exit(1);
});
