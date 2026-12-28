#!/usr/bin/env node
// 新界面剧本工坊 · 国师动过的几处，在舆图上圈出来看（web/ui/workshop/atlas/marks.js、agent/onmap.js）。
//   外壳、国师席、舆图页都真开起来，国师核心与舆图引擎也是真的；只有模型照本子念，画幅只记交给它画的是哪一份稿、圈着哪几处。
//   折子上点「看」：翻到舆图，先摆现在的图，再翻到落下后的；圈着的几处不变，归属跟着那一面走。
//   图上勾去一处，折子跟着舍，落下后的那一面它就还归原主——与真落下去的一字不差；图上点一处，折子翻到那一条。
//   落了笔圈就抹去；「图上看」比的是落笔前后；撤回了圈跟着收；改动账上点「看」圈的是账上那一笔。
//   一笔都没写成的，短笺上说清改的是舆图、为什么没成。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, all, button, until } = require('./lib/workshop-fake-model.js');

const WEB = path.resolve(__dirname, '..');
let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-marks] FAIL ' + msg);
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
    create: (_canvas, api) => (view = { api, camera: 'home', set(idx, scene) { this.idx = idx; this.scene = scene; }, fit(cells) { this.camera = cells ? cells.map((c) => c.label).join() : 'world'; },
      readCamera() { return { at: this.camera }; }, restoreCamera(c) { this.camera = c.at; }, cover: mute, zoom: mute, flyTier: mute, reveal: mute, light: mute, nudge: mute, repaint: mute, dispose: mute,
      realmPaint: (c) => c, circuitPaint: () => '', hasShape: () => true, selection: () => ({ step: 0 }), clearPoint: mute })
  } });
  window.TMMapRealmLayout = {};
  window.TMAtlasTitleCore = {};
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-marks-'));
  try {
    const load = copyModules(dir, ['ui/workshop/views/shell.js', 'ui/workshop/agent/dock.js', 'ui/workshop/atlas/atlas.js']);
    const { createShell, newUiState } = await load('ui/workshop/views/shell.js'), { createDoc } = await load('ui/workshop/model/doc.js');
    const { createDock } = await load('ui/workshop/agent/dock.js'), { createAtlas } = await load('ui/workshop/atlas/atlas.js');

    // 一幅小图：北朝四处两道，南朝两处一道，连成两排
    let sc = { id: 'marks-smoke', name: '试圈卷', factions: [{ id: 'n', name: '北朝', color: '#983827' }, { id: 's', name: '南朝', color: '#3f6f8f' }], map: { width: 400, height: 300, regions: [] } };
    for (const [name, x, y, ownerId, circuitName] of [['甲州', 0, 0, 'n', '北道'], ['乙州', 1, 0, 'n', '北道'], ['丙州', 2, 0, 'n', '东道'], ['丁州', 0, 1, 'n', '东道'], ['戊州', 1, 1, 's', '南道'], ['己州', 2, 1, 's', '南道']]) {
      const at = [40 + x * 80, 40 + y * 60], ring = [[0, 0], [80, 0], [80, 60], [0, 60]].map(([a, b]) => [at[0] + a, at[1] + b]);
      const known = M.index(sc).slices ? [...M.index(sc).slices.values()].find((s) => s.label === circuitName) : null;
      sc = M.plan(sc, Object.assign({ kind: 'draw', id: '', name, ownerId, points: ring }, known ? { circuitId: known.id } : { circuitName })).next;
    }
    const id = (name) => M.index(sc).cells.find((c) => c.label === name).id;
    const doc = createDoc(JSON.parse(J(sc))), session = { doc, book: 'marks-smoke', ui: newUiState(), project: {} };
    const shell = createShell({ session, extensions: { dock: createDock, atlas: createAtlas } });
    document.body.append(shell.el);
    await until(() => session.agent && session.agent.dock, '国师席');
    const st = session.agent, page = (fn) => shell.el.find(fn), by = (cls) => page((e) => e.has(cls));
    // 国师改几笔：写着 path 的改稿面，写着 kind 的改舆图
    const say = async (...all) => {
      const edits = all.filter((x) => x.path).map((input) => ({ name: 'applyEdit', input })), operations = all.filter((x) => x.kind);
      model.play([[{ name: 'requestTools', input: { names: ['editAtlas'] } }], [...edits, { name: 'editAtlas', input: { operations } }], [{ name: 'finish', input: { status: 'completed', summary: '改好了。' } }]]);
      const n = model.asked.length;
      st.dock.say('改舆图', { send: true });
      await until(() => model.asked.length > n && !st.run && st.folio, '折子');
    };
    // 眼下画着的那一面：某处归谁、圈着哪几处（一律叫开工时的名字）
    const old = new Map(M.index(sc).cells.map((c) => [c.id, c.label])), nameAt = (i) => old.get(view.idx.cells.find((c) => c.i === i).id);
    const whose = (name) => view.idx.cells.find((c) => c.id === id(name)).realm.label;
    const ringed = (k = 'on') => (view.scene.marks ? [...view.scene.marks[k].keys()].map(nameAt).sort().join() : '');
    const set = (...names) => names.sort().join();
    const side = () => { const on = by('wa-mode').find((e) => e.has('on')); return on ? on.textContent : ''; };
    const here = (label) => all(st.log, (e) => e.has('ag-pl') && e.textContent.startsWith(label)).pop();

    // ———— 折子上点「看」 ————
    await say(...['甲州', '乙州', '丙州'].map((n) => ({ kind: 'cell', id: id(n), ownerId: 's' })), { kind: 'cell', id: id('己州'), name: '己州新' });
    check(!view && session.ui.chapter === 'glance', '折子上来，人在别处：不抢他眼下的一页');
    const bundle = all(st.log, (e) => e.has('bundle'))[0];
    bundle.find((e) => e.has('ag-see')).click();
    await until(() => view && view.scene && view.scene.marks, '图上圈出来');
    check(session.ui.chapter === 'adminMap' && ringed() === set('甲州', '乙州', '丙州', '己州') && side() === '现在' && whose('甲州') === '北朝', '翻到舆图，改到的四处圈着，先摆现在的图：' + ringed() + ' ' + side() + ' ' + whose('甲州'));
    check(view.camera === '甲州,乙州,丙州', '镜头收在点的那三处上：' + view.camera);
    await until(() => side() === '落下后', '停一停翻过去');
    check(whose('甲州') === '南朝' && whose('丁州') === '北朝' && ringed() === set('甲州', '乙州', '丙州', '己州') && view.idx.cells.some((c) => c.label === '己州新'), '落下后的一面：划走的归了南朝，改名的写着新名，圈的还是那四处');
    by('wa-mode').find((e) => e.dataset.fk === '#side0').click();
    check(side() === '现在' && whose('甲州') === '北朝' && doc.editCount() === 0, '翻得回现在的图，稿子没动过');
    by('wa-mode').find((e) => e.dataset.fk === '#side1').click();

    // ———— 走动、取舍 ————
    view.api.choose(view.idx.cells.find((c) => c.label === '乙州'));
    check(here('乙州').has('ws-here') && by('wa-mode').textContent.includes('乙州') && by('ws-xin').textContent.includes('24'), '图上点一处：折子上那一枚圈亮，图下说它改了什么，鱼尾之间是第 2 处、共 4 处：' + by('wa-mode').textContent);
    const box = by('wa-mode').find((e) => e.tagName === 'INPUT');
    box.checked = false;
    box.fire('change');
    check(!here('乙州').find((e) => e.tagName === 'INPUT').checked && ringed('off') === '乙州', '图上勾去，折子上跟着舍，那一圈换成淡墨');
    await until(() => whose('乙州') === '北朝', '落下后的那一面重算');
    check(whose('甲州') === '南朝', '舍的一处还归原主，别的照划');
    const promised = J(view.idx.cells.map((c) => [c.label, c.owner]));
    here('丙州').fire('pointerenter');
    check([...view.scene.marks.hot].map(nameAt).join() === '丙州', '指着折子上的一枚，图上那一处亮起来');
    here('丙州').fire('pointerleave');
    by('wa').fire('keydown', { key: 'Escape', target: by('wa-canvas') });
    check(!view.scene.marks && by('wa-mode').hidden && view.camera === 'home' && by('wa-ti').textContent === '天下', 'Esc 收起：圈抹去，镜头回到原先的地方');

    // ———— 落笔、落笔前后、撤回 ————
    bundle.find((e) => e.has('ag-see')).click();
    await until(() => side() === '落下后', '再圈出来');
    st.folio.acts.find((e) => e.textContent.startsWith('落笔')).click();
    await until(() => !st.draft, '落笔');
    check(!view.scene.marks && session.ui.chapter === 'adminMap' && view.camera === '甲州,乙州,丙州' && J(M.index(doc.scenario).cells.map((c) => [c.label, c.owner])) === promised, '落了笔：圈抹去，图停在原处；稿子就是方才「落下后」的那一面');
    const landed = all(st.log, (e) => e.has('ag-landed')).pop();
    button(landed, '图上看').click();
    await until(() => view.scene.marks, '落笔前后');
    check(side() === '落前' && whose('甲州') === '北朝' && ringed() === set('甲州', '丙州', '己州') && !by('wa-mode').find((e) => e.tagName === 'INPUT'), '落过的一笔：先摆落笔前的图，舍了的不圈，也不再可勾：' + ringed());
    await until(() => side() === '落后', '翻到落笔后');
    check(whose('甲州') === '南朝', '落笔后的一面');
    button(landed, '撤回').click();
    await until(() => !M.index(doc.scenario).cells.some((c) => c.label === '己州新'), '撤回');
    check(!view.scene.marks && button(landed, '图上看').hidden, '撤回了，圈跟着收，「图上看」也收了');

    // ———— 改动账上点「看」 ————
    button(landed, '落回去').click();
    await until(() => M.index(doc.scenario).cells.some((c) => c.label === '己州新'), '落回去');
    button(shell.el, '改动账').click();
    await until(() => by('ag-lg').find((e) => e.tagName === 'DETAILS'), '改动账');
    const past = by('ag-lg').find((e) => e.tagName === 'DETAILS');
    past.open = true;
    past.fire('toggle');
    all(past, (e) => e.has('ag-see')).pop().click();
    await until(() => view.scene.marks && side() === '落后', '账上那一笔圈出来');
    check(ringed() === set('甲州', '丙州', '己州') && by('wa-mode').textContent.includes('己州'), '账上的一笔照样圈得出，停在点的那一处：' + by('wa-mode').textContent);

    // ———— 旧话里落过的一笔 ————
    by('wa').fire('keydown', { key: 'Escape', target: by('wa-canvas') });
    await until(() => st.rows.every((r) => (r.res || []).every((x) => x.k !== 'landed' || x.id)), '记上账');
    st.dock.recall(JSON.parse(J(st.rows)));
    const card = all(st.log, (e) => e.has('ag-landed')).pop();
    await until(() => !card.find((e) => e.has('ag-back')).hidden, '旧短笺认着账');
    check(!view.scene.marks, '翻开旧话，图上不自己圈');
    for (const what of ['翻出来的', '撤了又落回来的']) {
      button(card, '图上看').click();
      await until(() => view.scene.marks && side() === '落后', what + '一笔在图上圈出来');
      check(whose('甲州') === '南朝' && ringed() === set('甲州', '丙州', '己州'), what + '一笔，图上照样圈得出：' + ringed());
      by('wa').fire('keydown', { key: 'Escape', target: by('wa-canvas') });
      if (what !== '翻出来的') break;
      button(card, '撤回').click();
      await until(() => shell.el.parentNode.find((e) => e.has('q-juan-veil')) || !M.index(doc.scenario).cells.some((c) => c.label === '己州新'), '撤回旧话里的一笔');
      const yes = shell.el.parentNode.find((e) => e.has('q-yapai') && e.textContent.includes('撤回'));
      if (yes) yes.click();
      await until(() => !M.index(doc.scenario).cells.some((c) => c.label === '己州新') && button(card, '图上看').hidden, '撤回旧话里的一笔');
      button(card, '落回去').click();
      await until(() => M.index(doc.scenario).cells.some((c) => c.label === '己州新') && !button(card, '图上看').hidden, '落回来');
    }

    // ———— 图正摆着，折子一上来就圈 ————
    shell.navigate({ chapter: 'adminMap', key: 'map' });
    st.dock.widen();
    await say({ kind: 'cell', id: id('丁州'), terrain: '林地' });
    check(ringed() === '丁州' && view.scene.layer === 'terrain', '图正摆着，折子一上来就圈出来；改的全是地形，换上看地形的透镜：' + ringed() + ' ' + view.scene.layer);
    check(shell.el.has('man'), '手札正铺着满案：图在底下圈，手札不收');
    all(st.log, (e) => e.has('ag-see') || e.has('ag-pl')).filter((e) => e.textContent.startsWith('丁州') || e.has('ag-see')).pop().click();
    check(!shell.el.has('man'), '自己点「看」：手札收回右手，露出图来');
    button(st.folio.acts, '放弃').click();
    await until(() => !st.draft, '放弃');
    check(!view.scene.marks && view.scene.layer === 'land', '放弃了：圈收起，透镜换回来');
    const north = M.index(doc.scenario).cells.find((c) => c.id === id('乙州')).slice;
    await say({ kind: 'circuit', id: north.id, name: '朔方道' }, { kind: 'route', id: id('丁州'), to: id('戊州'), hasPostRoad: true });
    check(ringed() === set('甲州', '乙州') && J(view.scene.marks.lines.map(([a, b, on]) => [nameAt(a), nameAt(b), on])) === J([['丁州', '戊州', true]]), '省道更名圈那一道的两处，修驿道描那一段路：' + ringed() + ' ' + J(view.scene.marks.lines));

    // ———— 手上正拿着笔在图上染 ————
    button(st.folio.acts, '放弃').click();
    await until(() => !st.draft, '放弃');
    by('wa-bi').click();
    await say({ path: 'overview', value: '南北相持。', reason: '补概述' }, { kind: 'cell', id: id('丁州'), terrain: '林地' });
    st.folio.acts.find((e) => e.textContent.startsWith('落笔')).click();
    await until(() => !st.draft, '落笔');
    check(session.ui.chapter === 'adminMap' && by('wa-bi').has('on') && !view.scene.marks && doc.scenario.overview === '南北相持。' && view.idx.cells.find((c) => c.id === id('丁州')).r.terrain === '林地', '国师的折子上来、落下，人还在图上，笔还在手上，图已是新的');
    by('wa').fire('keydown', { key: 'Escape', target: by('wa-canvas') });

    // ———— 图上一笔都没写成 ————
    const done = [{ name: 'finish', input: { status: 'completed', summary: '改好了。' } }];
    model.play([[{ name: 'requestTools', input: { names: ['editAtlas'] } }], [{ name: 'editAtlas', input: { operations: [{ kind: 'cell', id: id('丁州'), terrain: 'forest' }] } }], done, done, done]);
    st.dock.say('改地形', { send: true });
    await until(() => all(st.log, (e) => e.has('left')).length && !st.run, '没做完的短笺');
    const left = all(st.log, (e) => e.has('left')).pop().textContent;
    check(left.includes('没写成：舆图') && left.includes('本卷没有地形「forest」') && left.includes('有 1 笔没写成') && !/atlas|新问题/.test(left), '没写成的说清是舆图、为什么；收尾被拦，赖的是它：' + left);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  console.log('[smoke-workshop-newui-marks] PASS ' + passed + ' 项');
  process.exit(0);
})().catch((err) => {
  console.error((err && err.stack) || err);
  process.exit(1);
});
