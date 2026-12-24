#!/usr/bin/env node
// 新界面剧本工坊 · 白卷请国师铺图，在舆图页上从头走到底（views/chapter.js、atlas/atlas.js、land.js、marks.js、agent/dock.js）。
//   外壳、国师席、舆图页都真开起来，国师核心与舆图引擎也是真的；只有模型照本子念，底图是一幅六列四行的小图，画幅只记交给它画的是哪一份稿。
//   卷里连「舆图」这一键都没有，舆图页也在，图上有三样起法；点「请国师铺图」，一句话就呈了上去；
//   折子上来，图就翻到「落下后」：整幅在望、不一处处圈，镜头框住全图；翻回「现在」是白纸；
//   舍了铺图，靠着它的几处跟着舍，图也空回去；落了笔图上有地，撤回又是白纸；还没有势力的，照样请得动国师。
// 真画幅（scroll-atlas-view.js 开在一张假画布上）：换了一幅纸，镜头从头收；同一幅纸不动它。
//   白纸上底图铺满画幅；镜头推拉、换档、落到一框以后，题名照整幅的远近算浓淡（与档位同一把尺子），收在一方上的照那一层算。
'use strict';
const fs = require('fs');
const os = require('os');
const vm = require('vm');
const path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, all, button, until } = require('./lib/workshop-fake-model.js');
const { base } = require('./lib/workshop-fake-ground.js');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-laypage] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);

(async () => {
  installFakeDom();
  installFakeIdb();
  const model = installFakeModel();
  const M = require(path.join(WEB, 'workshop-atlas/scroll-atlas-model.js')), mute = () => {};
  let view = null;
  Object.assign(window.TM, { MapCircuits: {}, ScrollAtlasShape: {}, ScrollAtlasSurvey: {}, ScrollAtlasModel: M, ScrollAtlasInk: {}, ScrollAtlasRelief: {}, ScrollAtlasTitles: {}, ScrollAtlasView: {
    terrainKey: () => ({ color: '', path: '' }),
    create: (_canvas, api) => (view = { api, camera: 'home', set(idx, scene) { const anew = !!this.idx && this.idx.map.width !== idx.map.width; this.idx = idx; this.scene = scene; return anew; }, fit(cells) { this.camera = cells ? cells.map((c) => c.label).join() : 'world'; },
      readCamera() { return { at: this.camera }; }, restoreCamera(c) { this.camera = c.at; }, cover: mute, zoom: mute, flyTier: mute, reveal: mute, light: mute, nudge: mute, repaint: mute, dispose: mute,
      realmPaint: (c) => c, circuitPaint: () => '', hasShape: () => true, selection: () => ({ step: 0 }), clearPoint: mute })
  } });
  window.TMMapRealmLayout = {};
  window.TMAtlasTitleCore = {};
  // 图库里只有一卷：没说拿哪一幅当底的，就用它
  const ground = Object.assign(base(), { id: 'base', name: '晚唐·小样（官方）' }), before = J(ground);
  window.TMOfficialScenarioManifest = { entries: [{ id: 'base', name: ground.name }] };
  window.TMOfficialScenarioBuiltins = { base: ground };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-laypage-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js', 'ui/workshop/agent/dock.js', 'ui/workshop/atlas/atlas.js']);
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js'), { createDoc } = await load('ui/workshop/model/doc.js');
    const { createDock } = await load('ui/workshop/agent/dock.js'), { createAtlas } = await load('ui/workshop/atlas/atlas.js'), { layAsk } = await load('ui/workshop/model/asks.js');
    const facs = [{ id: 'fa', name: '甲方', color: '#983827', territories: [] }, { id: 'fb', name: '乙方', color: '#3f6f8f' }];
    // 开一卷，翻到舆图
    const open = async (sc) => {
      const doc = createDoc(JSON.parse(J(sc))), session = { doc, book: sc.id, ui: newUiState(), project: {} };
      const shell = createShell({ session, extensions: { dock: createDock, atlas: createAtlas } });
      document.body.append(shell.el);
      await until(() => session.agent && session.agent.dock, '国师席');
      view = null;
      shell.navigate({ chapter: 'adminMap', key: 'map' });
      await until(() => view && view.scene, '舆图页');
      const page = (fn) => shell.el.find(fn);
      return { doc, session, shell, st: session.agent, page, by: (cls) => page((e) => e.has(cls)), ways: () => all(shell.el, (e) => e.has('wa-ways')).flatMap((e) => all(e, (b) => b.tagName === 'BUTTON')).map((b) => b.textContent) };
    };

    // ———— 白卷 ————
    const blank = { id: 'laypage-smoke', name: '新卷', factions: facs, playerInfo: { factionId: 'fa', factionName: '甲方' }, adminHierarchy: {} };
    const p = await open(blank), { doc, st, by } = p, was = J(doc.scenario);
    const names = () => view.idx.cells.map((c) => c.label).join(), side = () => { const on = by('wa-mode').find((e) => e.has('on')); return on ? on.textContent : ''; };
    check(J(p.ways()) === J(['请国师铺图', '照旧图起', '绘地']) && by('wa').has('blank') && !('map' in doc.scenario), '卷里还没有舆图这一键，页也在：图上三样起法，请国师铺图在前：' + J(p.ways()));

    // ———— 请国师铺图 ————
    const lay = { circuits: [{ name: '西郡', owner: '甲方', places: ['西城 101.5,32.5', '北寨 101.5,33.6'] }, { name: '东郡', owner: '乙方', places: ['东城 104.5,32.5'] }] };
    model.play([[{ name: 'layAtlas', input: lay }], [{ name: 'editAtlas', input: { operations: [{ kind: 'split', id: '西城', name: '南寨' }] } }, { name: 'applyEdit', input: { path: 'adminHierarchy.player.divisions.0.officialPosition', value: '郡守', reason: '设官' } }], [{ name: 'finish', input: { status: 'completed', summary: '铺好了。' } }]]);
    button(by('wa-ways'), '请国师铺图').click();
    await until(() => model.asked.length && !st.run && st.folio, '折子');
    check(model.asked[0].includes(layAsk(doc.scenario).text.slice(0, 40)), '点一下就把铺图的话呈了上去');
    await until(() => side() === '落下后', '停一停翻过去');
    check(names() === '西城,北寨,东城,南寨' && view.camera === names() && !by('wa').has('blank') && J(doc.scenario) === was, '图翻到落下后的样子，镜头框住全图，稿子没动：' + names() + ' ' + view.camera);
    const { marks } = view.scene, spot = view.idx.cells.filter((c) => marks.on.has(c.i)).map((c) => c.label);
    check(marks.lit.size === 4 && spot.join() === '西城,南寨' && by('wa-mode').textContent.includes('整幅，另 1 处'), '整幅都亮着，只圈分设的两处：' + spot + ' ' + by('wa-mode').textContent);
    const steps = all(st.log, (e) => e.has('st')).map((e) => e.textContent).join('｜');
    check(steps.includes('铺图：3 处，隶 2 道，归 2 方，底图《晚唐·小样》'), '步子里说得清铺了多少、借的哪一幅：' + steps);
    p.page((e) => e.dataset.fk === '#side0').click();
    check(!names() && by('wa').has('blank') && side() === '现在', '翻回现在：还是白纸');
    p.page((e) => e.dataset.fk === '#side1').click();
    check(names() === '西城,北寨,东城,南寨' && view.camera === names(), '再翻过去：镜头照这一幅重新框');

    // ———— 舍了铺图，靠着它的跟着舍 ————
    const row = all(st.log, (e) => e.has('single') && e.textContent.includes('铺图')).pop(), box = row.find((e) => e.tagName === 'INPUT');
    const tick = (e, on) => { e.checked = on; e.click(); };
    const taken = () => st.folio.work.entries.length - st.folio.off.size;
    tick(box, false);
    await until(() => !names(), '图空回去');
    check(taken() === 0 && by('wa').has('blank'), '舍了铺图：分设、设官跟着舍，落下后的一面也是白纸');
    tick(box, true);
    await until(() => names(), '图又有了');

    // ———— 落笔、撤回 ————
    for (const e of all(st.log, (x) => x.has('ws-ck') && !x.checked)) if (!e.checked) tick(e, true);
    check(taken() === 3, '几处都取回');
    st.folio.acts.find((e) => e.textContent.startsWith('落笔')).click();
    await until(() => !st.draft, '落笔');
    check(M.index(doc.scenario).cells.length === 4 && doc.scenario.adminHierarchy.player.divisions[0].officialPosition === '郡守' && !view.scene.marks && names() === '西城,北寨,东城,南寨' && !p.ways().length, '落了笔：图上有地，三样起法收了');
    check(M.audit(doc.scenario).ok, '落下的图体检没有病');
    button(all(st.log, (e) => e.has('ag-landed')).pop(), '撤回').click();
    await until(() => !(doc.scenario.map && M.index(doc.scenario).cells.length), '撤回');
    check(J(doc.scenario) === was && p.ways().length === 3 && by('wa').has('blank'), '撤回：又是白卷，三样起法还在');
    check(J(ground) === before && !Object.isFrozen(ground.map.regions[0]), '当底图的那一卷一个字没动，也没被冻住');
    await p.shell.close({ quiet: true });

    // ———— 还没有势力；势力各有其地的老图 ————
    const bare = await open({ id: 'laypage-bare', name: '白纸', factions: [], adminHierarchy: {} });
    check(J(bare.ways()) === J(['请国师铺图', '去立势力']), '还没有势力：自己动手的先去立势力，国师照样请得动：' + J(bare.ways()));
    await bare.shell.close({ quiet: true });

    // ———— 真画幅：换了一幅纸 ————
    const nil = new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : nil), apply: () => nil, set: () => true });
    const sheet = { Path2D: class { moveTo() {} lineTo() {} closePath() {} }, ResizeObserver: class { observe() {} disconnect() {} }, AbortController, performance, requestAnimationFrame: () => 0, cancelAnimationFrame() {}, TM: { ScrollAtlasModel: M } };
    sheet.window = sheet;
    vm.createContext(sheet);
    for (const f of ['shape', 'ink', 'view']) vm.runInContext(fs.readFileSync(path.join(WEB, 'workshop-atlas', 'scroll-atlas-' + f + '.js'), 'utf8'), sheet);
    const canvas = { getContext: () => nil, addEventListener() {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }), clientWidth: 900, clientHeight: 600, dataset: {}, style: {} };
    const real = sheet.TM.ScrollAtlasView.create(canvas, { disabled: () => false }), at = (map) => M.index({ factions: [{ id: 'old', name: '旧主' }], map });
    const seen = () => J(real.selection().camera || [canvas.dataset.zoom, canvas.dataset.x, canvas.dataset.y]), home = at(ground.map);
    check(!real.set(home, { level: 0 }), '头一回摆上，不算换纸');
    check(!real.set(at({ ...ground.map, name: '改个名' }), { level: 0 }, false) && real.set(at({ ...ground.map, width: 1600 }), { level: 0 }, false) && real.set(home, { level: 0 }, false) && !real.set(home, { level: 1 }, false), '画幅大小变了才算换了一幅纸：' + seen());
    // ———— 真画幅：白纸、题名的远近 ————
    // 底图的一方当作一点一点对得上图纸；题名只记收到的远近；排着队的画面一帧一帧放完
    const queue = [], cams = [], ks = [];
    let now = 0;
    Object.assign(sheet, { performance: { now: () => now }, requestAnimationFrame: (fn) => { queue.push(fn); return fn; }, cancelAnimationFrame: (fn) => { const i = queue.indexOf(fn); if (i >= 0) queue.splice(i, 1); } });
    Object.assign(sheet.TM, { ScrollAtlasRelief: { frame: () => [1, 0, 0, 1, 0, 0], ready: () => new Promise(() => {}), draw: () => false }, ScrollAtlasTitles: { create: () => ({ update() {}, draw: (_g, _v, _s, cam) => cams.push(cam), dispose() {} }) } });
    const roam = sheet.TM.ScrollAtlasView.create({ ...canvas, dataset: {}, style: {} }, { disabled: () => false, zoomed: (k) => ks.push(k) }), run = () => { while (queue.length) queue.shift()(now += 40); };
    roam.set(at(undefined), { level: 0 });
    run();
    const [l, t, r, b] = roam.sight();
    check(l >= 0 && t >= 0 && r <= 2100 && b <= 1540 && r - l > 2000, '白纸：底图铺满画幅，不露白边：' + [l, t, r, b].map(Math.round));
    // 字照多远算（正式地图的远近尺：整幅 2000、省道 1000、州县 430），与档位用的倍数对一对
    const reads = () => { run(); const c = cams[cams.length - 1]; return [2000, 1000, 430][c.scopeTier] * c.scopeFit / c.scale; }, agrees = () => { const d = reads(), k = ks[ks.length - 1]; return Math.abs(d * k - 2000) < 1; };
    const land = at(ground.map);
    roam.set(land, { level: 0 });
    const rungs = [['收拢', () => {}], ['推近', () => roam.zoom(2.2)], ['换到州县一档', () => roam.flyTier(2)], ['落到一框', () => roam.look([100, 100, 300, 200])]].map(([what, go]) => { go(); return [what, agrees()]; });
    roam.set(land, { level: 1 });   // 省道一档，又收拢到整幅，再推、再落到一框
    run();
    rungs.push(...[['省道一档收拢后推近', () => roam.zoom(1.6)], ['换到州县一档', () => { roam.set(land, { level: 1 }); roam.flyTier(2); }], ['再落到一框', () => { roam.set(land, { level: 1 }); roam.look([100, 100, 300, 200]); }]].map(([what, go]) => { go(); return [what, agrees()]; }));
    check(rungs.every(([, ok]) => ok), '题名的远近与档位同一把尺子：' + J(rungs));
    const seen2 = roam.sight();
    check(seen2[0] <= 100 && seen2[1] <= 100 && seen2[2] >= 300 && seen2[3] >= 200 && Math.min(seen2[2] - seen2[0] - 200, seen2[3] - seen2[1] - 100) < 1, '落到一框：那一框整个在眼里，四边不多留：' + seen2.map(Math.round));
    roam.set(land, { level: 1, realm: land.realms.values().next().value });
    check(Math.abs(reads() - 1000) < 1, '收在一方上：照省道那一层算起');
    const camera = (roam.zoom(1.5), run(), roam.readCamera()), d = reads();
    roam.set(land, { level: 0 });
    run();
    roam.restoreCamera(camera);
    check(Math.abs(reads() - d) < 1 && Math.abs(d - 1000 / 1.5) < 1, '滑回记下的镜头，字的浓淡也回来');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-laypage] PASS ' + passed + ' 项');
  process.exit(0);
})().catch((err) => {
  console.error((err && err.stack) || err);
  process.exit(1);
});
