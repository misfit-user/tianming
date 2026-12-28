#!/usr/bin/env node
// 新界面剧本工坊 · 图库（web/ui/adapter/workshop-maps.js）：国师借看别卷的舆图。
//   能看的是官方各卷与架上自己的各卷：没有舆图的、眼下开着的这一卷不列；卷名写几个字就认，认得出好几卷的要写全；
//   只交出舆图、势力、区划，官方那一卷的原件一个字不动、也没被冻住；接着看同一卷不必再读。
//   「照旧图起」借图的一列：官方的说得出开局那年、多少处；没说拿哪一卷的，挑开局年份最近的，不知道年份用寻常那一幅；下了架的说一声。
//   在席上真跑一轮：国师看了别卷的图，步子里写着看的是哪一卷，自己这卷一处不动。
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { installFakeDom, installFakeIdb, copyModules } = require('./lib/workshop-fake-dom.js');
const { installFakeModel, seatDock } = require('./lib/workshop-fake-model.js');

let passed = 0;
function check(cond, msg) {
  if (!cond) throw new Error('[smoke-workshop-newui-maps] FAIL ' + msg);
  passed++;
}
const J = (v) => JSON.stringify(v);
const land = (id, name, x) => ({ id, name, owner: 'f1', factionId: 'f1', terrain: '平原', points: [[x, 0], [x + 50, 0], [x + 50, 50], [x, 50]] });
const scroll = (name, places) => ({ name, factions: [{ id: 'f1', name: name + '的一方' }], characters: [{ id: 'c1', name: '某人' }], map: { width: 200, height: 100, regions: places.map((p, i) => land('p' + i, p, i * 50)) } });

(async () => {
  installFakeDom();
  installFakeIdb();
  const model = installFakeModel();
  const master = scroll('甲朝·元年——旧都风雨（官方）', ['旧都', '北关']), before = J(master);
  window.TMOfficialScenarioManifest = { entries: [{ id: 'jia', name: master.name }] };
  window.TMOfficialScenarioBuiltins = { jia: master };
  window.TM = Object.assign(window.TM || {}, { MapCircuits: {}, ScrollAtlasShape: {}, ScrollAtlasSurvey: {}, ScrollAtlasModel: require('../workshop-atlas/scroll-atlas-model.js') });
  window.TMMapRealmLayout = {};
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-ws-maps-'));
  try {
    const load = copyModules(dir, ['ui/workshop/agent/dock.js', 'ui/workshop/model/doc.js', 'ui/adapter/workshop-maps.js']);
    const { mapLibrary, nearest } = await load('ui/adapter/workshop-maps.js'), { saveProject, openOfficial, DRAFT } = await load('ui/adapter/workshop.js');
    await saveProject({ id: 'w1', scenario: scroll('乙国志', ['东原']) });
    await saveProject({ id: DRAFT + 'w1', scenario: scroll('乙国志·改到一半', ['东原']) });   // 同一卷的暂存
    await saveProject({ id: 'w2', scenario: { name: '丙国志', factions: [] } });
    await saveProject({ id: 'w3', scenario: scroll('丁国志', ['南浦']) });
    const lib = mapLibrary(() => 'w3');
    check(J(await lib.list()) === J([master.name, '乙国志']), '官方的在前，架上的在后；没有舆图的、眼下开着的不列，暂存不另列：' + J(await lib.list()));

    const got = await lib.open('甲朝');
    check(got.name === master.name && got.scenario.map === master.map && !('characters' in got.scenario), '写几个字就认得那一卷；只交出舆图、势力、区划');
    check((await lib.open('《乙国志》')).scenario.map.regions[0].name === '东原', '架上的一卷读得出图');
    const held = await lib.open('乙国志');
    check((await lib.open('乙国')).scenario === held.scenario, '接着看同一卷，不必再读');
    const told = async (q) => lib.open(q).then(() => '', (e) => e.message);
    check(/没有找到「戊」/.test(await told('戊')) && /《乙国志》/.test(await told('戊')), '没有的卷：说明能看的有哪些');
    await saveProject({ id: 'w4', scenario: scroll('乙国志续编', ['西陵']) });
    check(/好几卷/.test(await told('乙国')) && (await lib.open('乙国志')).scenario.map.regions[0].name === '东原', '几个字对得上两卷的要写全；写全了的不含糊');

    // ———— 照旧图起：借哪一卷 ————
    const rows = await lib.shelf(), mine = rows.find((r) => r.name === '乙国志');
    check(J(rows.map((r) => r.name)) === J([master.name, '乙国志续编', '乙国志']) && !rows[0].own && mine.own && mine.places === 1, '借得的与看得的是同几卷，说得出是谁的、有几处：' + J(rows));
    check((await lib.take(mine.key)).scenario.map.regions[0].name === '东原' && (await lib.take(rows[0].key)).scenario.map === master.map, '点名借哪一卷，就是那一卷的图');
    await saveProject({ id: 'w1', scenario: scroll('乙国志', ['东原', '西陵']) });
    check(await lib.take(mine.key).then(() => false, (e) => /不在架上/.test(e.message)), '改过、下了架的，说一声重挑');
    Object.assign(window.TMOfficialScenarioManifest, { entries: [['sc-late-1627', '天启'], ['sc-tang840-840', '晚唐·开成'], ['sc-jianyan1-1127-shaosong', '绍宋'], ['jia', master.name]].map(([id, name]) => ({ id, name, counts: { regions: 9 } })) });
    const shelf = await lib.shelf(), near = (y) => nearest(shelf, y).name;
    check(J(shelf.slice(0, 4).map((r) => r.year)) === J([1627, 840, 1127, null]) && J([208, 900, 1000, 1300, 1900].map(near)) === J(['晚唐·开成', '晚唐·开成', '绍宋', '绍宋', '天启']), '挑开局年份最近的一卷：' + J(shelf.map((r) => r.year)));
    check(near(NaN) === '晚唐·开成' && nearest(shelf.slice(4), 900).own && nearest([], 900) === null, '不知道哪一年的用寻常那一幅；官方的一卷也没有，用架上的');
    window.TMOfficialScenarioManifest.entries = [{ id: 'jia', name: master.name }];

    // ———— 席上真跑一轮 ————
    require('../tm-authoring-extensions.js');
    const seat = await seatDock(load, model, Object.assign(scroll('丁国志', ['南浦']), { id: 'w3' }));
    const own = J(seat.doc.scenario);
    model.play([[{ name: 'mapOverview', input: { map: '甲朝' } }, { name: 'mapOverview', input: { map: '戊' } }, { name: 'mapOverview', input: { map: '丁国志' } }], [{ name: 'submitAnswer', input: { answer: '甲朝那卷有旧都、北关两处。' } }]]);
    const turn = await seat.say('/问 甲朝那一卷的图上有哪些地方？'), fed = model.asked.join('');
    check(turn.textContent.includes('看《甲朝·元年》的舆图（2 处）') && turn.textContent.includes('看《戊》的舆图：没找着') && turn.textContent.includes('看《丁国志》的舆图：没找着'), '步子里写着看的是哪一卷；没有的卷、眼下开着的这一卷，都说没找着：' + turn.textContent.slice(0, 160));
    check(fed.includes('旧都') && fed.includes('只供参看') && J(seat.doc.scenario) === own, '那卷的地名交给了国师；自己这卷一处不动');
    const { createDoc } = await load('ui/workshop/model/doc.js');
    createDoc(await openOfficial('jia')).set(['name'], '另起一名');
    check(J(master) === before && !Object.isFrozen(master.map.regions[0]), '借看过、也拿它开过一卷：官方那一卷的原件一个字没动，也没被冻住');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  console.log('✅ smoke-workshop-newui-maps 通过 ' + passed + ' 项');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
