#!/usr/bin/env node
// 新界面剧本工坊 · 照旧图起（web/ui/workshop/atlas/start.js，开在真的舆图页上；引擎、图库都是真的，画幅只记交给它画的是什么）。
//   点「照旧图起」，摊开开局年份最近的一卷；底图上认得出都城的一方先摆好，别的一方一方点：图上点、寻地名都行；
//   点一处就当场分地，签上说得出各方几处、多少口；别家的治所占不了；拉远近、说口数、去掉一方的地，都退得回一步；
//   换一卷底图，点过的治所照经纬跟过去，换回来还是原来那几处，去掉了的不又冒出来；
//   没铺上之前稿子一个字没动；铺上的正是看着的那几处、各归各家，一笔写进，撤得干净；借出图的那一卷没被动过；
//   没有经纬的图借不了，说得出缘故，手上点好的还在；Esc 作罢，动过手的要连按两回；图上另有了地，这份草稿作废。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { ROWS, box, lot, base } = require('./lib/workshop-fake-ground.js');
const M = require('../workshop-atlas/scroll-atlas-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-start] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v), mute = () => {};

// 粗的一幅：同一片地，画得小一半，一行只有东西两大处（各占细图的三格），一处六十万口
const coarse = () => {
  const b = base(), names = ROWS.flatMap((r) => ['西', '东'].map((s) => r + s));
  const regions = names.map((n, k) => lot(n, [box((k % 2) * 150, Math.floor(k / 2) * 50, 150, 50)], k % 2 ? '东道' : '西道', [names[k - 2], names[k + 2], names[k % 2 ? k - 1 : k + 1]].filter(Boolean)));
  Object.assign(b.map, { id: 'coarse-map', width: 400, height: 200, projection: { ...b.map.projection, scale: 50 }, regions, roads: [], circuitRegistry: b.map.circuitRegistry.map((c) => ({ ...c, memberRegionIds: regions.filter((r) => r.circuitId === c.id).map((r) => r.id) })) });
  for (const d of b.adminHierarchy.old.divisions) d.children = regions.filter((r) => r.circuitId === d.name).map((r) => ({ id: 'd-' + r.id, name: r.name, mapRegionId: r.id, population: 600000, children: [] }));
  return b;
};

(async () => {
  installFakeDom();
  installFakeIdb();
  let view = null;
  window.TM = { MapCircuits: {}, ScrollAtlasShape: {}, ScrollAtlasSurvey: {}, ScrollAtlasModel: M, ScrollAtlasInk: {}, ScrollAtlasRelief: {}, ScrollAtlasTitles: {}, ScrollAtlasView: {
    terrainKey: () => ({ color: '', path: '' }),
    create: (_canvas, api) => (view = { api, looked: [], set(idx, scene) { this.idx = idx; this.scene = scene; return false; }, look(b) { this.at = b; this.looked.push(b); }, sight() { return this.at; }, readCamera: () => null, restoreCamera: mute,
      fit: mute, cover: mute, zoom: mute, flyTier: mute, reveal: mute, light: mute, nudge: mute, repaint: mute, dispose: mute, realmPaint: (c) => c, circuitPaint: () => '', hasShape: () => true, selection: () => ({ step: 0 }), clearPoint: mute })
  } };
  window.TMMapRealmLayout = {};
  window.TMAtlasTitleCore = {};
  // 架上能借的：细图（公元 900 年）、粗图（1600 年）、一幅没有经纬的
  const bald = base();
  delete bald.map.projection;
  const grounds = { 'sc-xi-900': Object.assign(base(), { name: '细图——九百年（官方）' }), 'sc-cu-1600': Object.assign(coarse(), { name: '粗图——千六百年（官方）' }), 'sc-tu-1200': Object.assign(bald, { name: '白描图（官方）' }) }, before = J(grounds);
  window.TMOfficialScenarioManifest = { entries: Object.entries(grounds).map(([id, sc]) => ({ id, name: sc.name, counts: { regions: sc.map.regions.length } })) };
  window.TMOfficialScenarioBuiltins = grounds;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-start-'));
  try {
    const load = copyModules(dir, ['ui/workshop/atlas/atlas.js', 'ui/workshop/views/shell.js']);
    const { createDoc } = await load('ui/workshop/model/doc.js'), { createAtlas } = await load('ui/workshop/atlas/atlas.js'), { newUiState } = await load('ui/workshop/views/shell.js');
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (fn, what) => { for (let i = 0; i < 300; i++) { if (fn()) return; await wait(10); } throw new Error('[smoke-workshop-newui-start] FAIL 等不到：' + what); };
    const each = (root, fn, out = []) => { for (const c of root.children) { if (fn(c)) out.push(c); each(c, fn, out); } return out; };
    const open = async (sc) => {
      const doc = createDoc(JSON.parse(J(sc))), slot = document.createElement('div'), notes = [];
      document.body.append(slot);
      const atlas = await createAtlas({ session: { book: 'mine' }, navigate: mute, notice: mute });
      atlas.mount(slot, 'map', { doc, ui: Object.assign(newUiState(), { chapter: 'adminMap' }), notice: (t) => notes.push(t), focus: mute, leaf: () => ({ at: 1, of: 1, prev: '', next: '', turn: mute }) });
      const by = (cls) => slot.find((e) => e.has(cls)), input = (fk) => slot.find((e) => e.dataset.fk === fk), button = (label) => each(slot, (e) => e.tagName === 'BUTTON').find((e) => e.textContent === label);
      const p = { doc, atlas, slot, notes, by, input, button, hint: () => by('wa-mode').textContent, err: () => by('wa-err').textContent,
        rows: () => each(slot, (e) => e.has('wa-zuo')).map((e) => each(e, (x) => x.tagName === 'B')[0].textContent + ' ' + each(e, (x) => x.tagName === 'SMALL')[0].textContent + ' ' + each(e, (x) => x.has('ws-sel'))[0].textContent.trim()),
        press: (key, init) => by('wa').fire('keydown', Object.assign({ key, target: by('wa-canvas') }, init)),
        tap: (name) => view.api.choose(view.idx.byName.get(name)[0]),
        pick: (fk, word) => { input(fk).click(); const slip = each(slot, (e) => e.has('ws-pick')).find((e) => e.parentNode.children.includes(input(fk))), q = slip.find((e) => e.tagName === 'INPUT'); q.value = word; q.fire('input'); q.fire('keydown', { key: 'Enter' }); },
        // 眼下图上哪几处归了谁
        land: () => Object.fromEntries(facs.map((f) => [f.name, view.idx.cells.filter((c) => c.owner === f.id).map((c) => c.label).join('')])) };
      return p;
    };

    // 甲方写着都城「丑二」（底图上有这个名），乙方写着「新都」（底图上没有），丙方没写
    const facs = [{ id: 'fa', name: '甲方', color: '#983827', capital: '丑二（行在）' }, { id: 'fb', name: '乙方', color: '#3f6f8f', capital: '新都' }, { id: 'fc', name: '丙方', color: '#5a7f4a' }];
    const blank = { id: 'start-smoke', name: '新卷', factions: facs, playerInfo: { factionId: 'fa', factionName: '甲方' }, gameSettings: { startYear: 890 }, adminHierarchy: {} };
    const p = await open(blank), was = J(p.doc.scenario);
    p.button('照旧图起').click();
    await until(() => p.rows().length, '摊开底图');
    check(p.input('qi-ground').textContent === '细图' && view.idx.cells.length === 25 && J(p.rows().slice(1)) === J(['乙方 没有地 点图上一处，或寻个地名', '丙方 没有地 还没有治所']), '摊开的是年份最近的一卷；轮到还没点的头一方：' + p.rows());
    check(p.rows()[0].endsWith(' 丑二') && view.scene.marks.pick && [...view.scene.marks.on.values()].join() === 'fa', '甲方写着的都城，底图上认得出，先摆在那儿：' + p.rows()[0]);
    const [x0, y0, x1, y1] = view.looked[0];
    check(x0 === -100 && x1 === 2400 && y0 === -900 && y1 === 1400, '镜头落到中原那一框');

    // ———— 点治所，当场分地 ————
    p.tap('丑五');
    p.tap('卯三');
    const three = p.rows(), land = p.land(), sum = Object.values(land).join('').length / 2;
    check(three[1].endsWith(' 丑五') && three[2].endsWith(' 卯三') && land.乙方.includes('丑五') && land.丙方.includes('卯三') && !land.甲方.includes('丑五'), '点一处，作那一方的治所，旁边的地归过去：' + three);
    check(facs.every((f, i) => three[i].startsWith(f.name + ' ' + land[f.name].replace('岛', '岛岛').length / 2 + ' 处 · ' + land[f.name].replace('岛', '岛岛').length * 5 + '万口 ')), '签上写着各方几处、多少口，与图上的对得上：' + three + J(land) + sum);
    check(p.hint().includes('各方都点过了') && J(p.doc.scenario) === was, '各方都点了；稿子一个字没动');
    p.input('qi:fc').click();
    p.tap('丑五');
    check(J(p.rows()) === J(three) && p.notes.pop() === '「丑五」已是「乙方」的治所', '别家的治所占不了');
    p.tap('寅三');
    check(p.rows()[2].endsWith(' 寅三') && J(p.land()) !== J(land), '点着丙方再点一处，治所搬过去');
    p.press('z', { ctrlKey: true });
    check(J(p.rows()) === J(three) && J(p.land()) === J(land), 'Ctrl Z 退一步：治所、地都回来');
    p.pick('qi-seat:fc', '寅一');
    check(p.rows()[2].endsWith(' 寅一'), '寻地名也点得了');
    p.press('z', { ctrlKey: true });

    // ———— 远近、口数、不给地 ————
    const ruler = p.input('qi-reach'), km = ruler.value, pull = (km) => { ruler.value = String(km); ruler.fire('input'); };
    pull(400); pull(300); pull(100);
    await wait(120);
    ruler.fire('change');
    await wait(120);
    const small = p.land();
    check(small.甲方.length < land.甲方.length && small.甲方.includes('丑二') && p.input('qi-reach').value === '100', '远近拉小：各方只剩治所近旁的几处：' + J(small));
    p.press('z', { ctrlKey: true });
    check(J(p.land()) === J(land) && p.input('qi-reach').value === km, '拉一回尺子算一步，退得回：' + p.input('qi-reach').value + ' / ' + km);
    const pen = p.input('qi-people'), write = (v) => { pen.value = v; pen.fire('input'); };
    write('多少');
    check(pen.has('bad') && J(p.rows()) === J(three), '念不出的口数标红，不当真');
    write('五百万');
    const told = p.rows().map((r) => Number(/ · (\d+(?:\.\d+)?)万口/.exec(r)[1])).reduce((a, b) => a + b);
    check(!pen.has('bad') && Math.abs(told - 500) < .5, '说了全图共多少口，各方照份数摊：' + p.rows());
    p.press('z', { ctrlKey: true });
    p.input('qi-off:fa').click();
    p.input('qi:fc').click();   // 点着的一方再点一下，放下
    check(p.rows()[0] === '甲方 没有地 不给它地' && !p.land().甲方 && p.hint().includes('各方都点过了'), '去掉治所：这一方没有地，也不再催着点它：' + p.rows()[0] + ' ' + p.hint());

    // ———— 换一卷底图，再换回来 ————
    p.input('qi:fb').click();
    p.tap('丑四');   // 搬到大处的边上：粗图上这一大处的正中，在细图上是另一格
    const kept = p.rows(), ground = kept.map((r) => r.split(' ').pop());
    view.at = [200, 100, 600, 300];   // 人把镜头挪到了这一片
    p.pick('qi-ground', '粗');
    await until(() => view.idx.cells.length === 8, '换成粗图');
    check(p.rows()[1].endsWith(' 丑东') && p.rows()[2].endsWith(' 卯西') && p.rows()[0] === '甲方 没有地 不给它地', '换一卷底图：治所照经纬跟过去；去掉了的不又冒出来：' + p.rows());
    check(J(view.at) === J([100, 50, 300, 150]), '看着哪一片还是哪一片：' + view.at);
    p.pick('qi-ground', '细');
    await until(() => view.idx.cells.length === 25, '换回细图');
    check(J(p.rows().map((r) => r.split(' ').pop())) === J(ground), '换回来，还是原来那几处：' + p.rows());
    p.pick('qi-ground', '白描');
    await until(() => /经纬/.test(p.slot.textContent), '说出缘故');
    check(p.slot.textContent.includes('没有经纬，不能拿来铺地') && view.idx.cells.length === 25 && J(p.rows()) === J(kept), '没有经纬的图借不了；手上点好的还在');

    // ———— 铺上、撤回 ————
    const seen = p.land(), one = { 甲方: 'fa', 乙方: 'fb', 丙方: 'fc' };
    p.button('铺上').click();
    await until(() => p.doc.editCount(), '铺上');
    const laid = M.index(p.doc.scenario), names = (f) => laid.cells.filter((c) => c.owner === one[f]).map((c) => [c.label, ...(c.r.aliases || [])].find((n) => /^([子丑寅卯][一二三四五六]|岛)$/.test(n))).sort().join('');
    const sorted = (s) => s.match(/岛|../g)?.sort().join('') || '';
    check(p.doc.editCount() === 1 && Object.keys(one).every((f) => names(f) === sorted(seen[f])), '铺上的正是看着的那几处，各归各家：' + J(Object.keys(one).map(names)) + J(seen));
    check(M.audit(p.doc.scenario).ok && laid.byName.get('新都')[0].r.aliases.includes('丑四') && p.doc.scenario.factions[2].capital === '卯三' && p.doc.scenario.factions[1].capital === '新都' && p.doc.scenario.factions[0].capital === '丑二（行在）', '乙方的治所叫它写着的「新都」，旧名作别名；丙方没写都城，记上治所；体检没有病');
    check(p.notes.pop().includes('铺好了') && !p.button('铺上') && p.by('wa-ti').textContent === '天下', '草稿收了，回到天下');
    p.doc.undo();
    p.atlas.light();
    check(J(p.doc.scenario) === was && !!p.button('照旧图起') && J(grounds) === before && !Object.isFrozen(grounds['sc-xi-900'].map.regions[0]), '撤回：又是白卷；借出图的几卷一个字没动，也没被冻住');

    // ———— 作罢；图上另有了地 ————
    p.button('照旧图起').click();
    await until(() => p.rows().length, '再摊开');
    p.tap('丑五');
    p.press('Escape');
    check(p.rows().length === 3 && p.notes.pop().includes('再按一次 Esc'), '点过治所的，按一回 Esc 不丢');
    p.press('Escape');
    check(!p.rows().length && !!p.button('照旧图起'), '再按，收起');
    p.button('照旧图起').click();
    await until(() => p.rows().length, '又摊开');
    p.input('qi-people').value = '多少';
    p.input('qi-people').fire('input');
    p.press('Escape');
    check(!p.rows().length, '念不出的口数不算动过手：Esc 一回就收');
    p.button('照旧图起').click();
    await until(() => p.rows().length, '再开一回');
    p.tap('丑五');
    p.doc.remove(['factions', 1], '去一方');
    p.atlas.light();
    check(J(p.rows().map((r) => r.split(' ')[0])) === J(['甲方', '丙方']) && !view.idx.cells.some((c) => c.owner === 'fb') && view.scene.marks.on.size === 1, '势力去了一方，它的治所、地跟着空出来：' + p.rows());
    p.doc.undo();
    p.atlas.light();
    check(p.rows().length === 3 && p.hint().includes('方没点'), '撤回来，等着再点');
    const drawn = M.plan(p.doc.scenario, { kind: 'draw', id: '', name: '长安', ownerId: 'fa', circuitName: '关中', points: [[1000, 600], [1100, 600], [1100, 700], [1000, 700]] });
    p.doc.applyPaths(drawn.next, drawn.paths, '国师落笔');
    p.atlas.light();
    check(!p.rows().length && view.idx.cells.length === 1 && !view.scene.marks, '别处落了笔、图上有了地：这份草稿作废，看的是稿子里的图');
    p.atlas.dispose();
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  console.log('[smoke-workshop-newui-start] PASS ' + passed + ' 项');
  process.exit(0);
})().catch((err) => { console.error((err && err.stack) || err); process.exit(1); });
