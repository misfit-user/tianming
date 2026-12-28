#!/usr/bin/env node
'use strict';
// 国师铺整幅图（工具 layAtlas）：一份州县名单、一幅别卷的底图，一次铺成。跑真内核、真引擎，模型照本子出招。
//   该给才给：白卷、席上有图库时才有这件工具；官方卷、没有图库、只读的几问都不给。
//   名单一行一处，底图上的省道、地块照名字要；写错的一次说全，一处也不写。
//   铺好的草稿等于引擎照那一笔重放的；回执给出各道在区划里的路径，下一轮接着写得上。
//   铺得了图的时候不许手写坐标；关着危险写入的，白卷照铺，有图的不许整幅换；回滚退得回白卷。
const path = require('path');
const WEB = path.join(__dirname, '..');
require(path.join(WEB, 'tm-authoring-extensions.js'));
const AA = require(path.join(WEB, 'editor-authoring-agent.js'));
const M = require(path.join(WEB, 'workshop-atlas', 'scroll-atlas-model.js'));
const { base, cold } = require('./lib/workshop-fake-ground.js');
const { isDeepStrictEqual } = require('util');

let pass = 0;
function ok(cond, msg) {
  if (!cond) { console.error('  ✗ FAIL: ' + msg); throw new Error('FAIL: ' + msg); }
  pass++;
  console.log('  ✓ ' + msg);
}
const J = JSON.stringify;

(async function main() {
  globalThis.TM.AuthoringExtensions.registerAtlas(M);
  const ground = cold(base()), asked = [];
  const maps = { list: () => Promise.resolve(['甲卷', '乙卷']), open: (q) => { asked.push(q); return q === '没有的' ? Promise.reject(new Error('图库里没有「没有的」')) : Promise.resolve({ name: '甲卷', scenario: ground }); } };
  const blank = (more) => cold({ id: 'new', name: '新卷', factions: [{ id: 'fa', name: '甲方', territories: [] }, { id: 'fb', name: '乙方' }], playerInfo: { factionId: 'fa', factionName: '甲方' }, adminHierarchy: {}, ...more });
  // 照本子跑一轮：每回合一件工具
  const run = async (sc, calls, opts) => {
    const draft = AA.makeDraft(sc, { shared: true }), given = []; let i = 0;
    const res = await AA.runAuthoringLoop(draft, '给本卷铺一幅舆图', { noMemoryRecall: true, conventions: '', maxIterations: 9, maps, ...opts,
      caller: (conv, tools) => { given.push(tools.map((t) => t.name)); const c = calls[i++]; return Promise.resolve({ toolCalls: [c ? { id: 'k' + i, name: c[0], input: c[1] } : { id: 'k' + i, name: 'finish', input: { status: 'partial', summary: '好' } }] }); } });
    return { draft, res, given, got: res.transcript.filter((t) => t.name !== 'finish').map((t) => t.result) };
  };
  const list = [{ name: '西郡', owner: '甲方', places: ['西城（旧西都） 101.5,32.5', '甲乙=子一+子二 30万'] }, { name: '东郡', owner: 'fb', places: ['东城 104.5,32.5 500000'], take: ['岛'] }];

  console.log('— 该给才给 —');
  ok((await run(blank(), [])).given[0].includes('layAtlas'), '白卷、有图库：给 layAtlas');
  ok(!(await run(blank(), [], { maps: null })).given[0].includes('layAtlas'), '没有图库：不给');
  ok(!(await run(cold({ ...base(), mapRuntimeContract: { v: 1 } }), [])).given[0].includes('layAtlas'), '图连着自家账目的卷：不给');
  for (const [k, o] of [['拟方案', { planOnly: true }], ['审阅', { reviewOnly: true }], ['问', { qaOnly: true }], ['讲解', { explainOnly: true }]]) ok(!(await run(blank(), [], { ...o, maxIterations: 1 })).given[0].includes('layAtlas'), k + '：只读，不给');

  console.log('— 铺一幅，接着写官长 —');
  const a = await run(blank(), [['layAtlas', { base: '甲卷', circuits: list, reason: '照开局那年' }], ['applyEdit', { path: 'adminHierarchy.player.divisions.0.officialPosition', value: '郡守', reason: '试' }], ['mapOverview', { around: '西城' }]]), r = a.got[0];
  ok(r.ok && asked.at(-1) === '甲卷' && r.base === '甲卷' && r.detail === '铺图：4 处，隶 2 道，归 2 方' && r.people === a.draft.map.regions.reduce((s, c) => s + c.population, 0), '回执说得出铺了多少处、多少口、借的哪一幅：' + r.detail + '，' + r.people + ' 口');
  ok(J(r.divisions) === J(['西郡（甲方，治西城，2 处） adminHierarchy.player.divisions.0', '东郡（乙方，治东城，2 处） adminHierarchy.fb.divisions.0']) && a.draft.adminHierarchy.player.divisions[0].officialPosition === '郡守' && a.got[1].ok, '给出各道在区划里的路径，下一轮照着写得上');
  ok(a.got[2].ok && a.got[2].regions[0].name === '西城' && J(a.draft.map.regions.map((c) => c.name)) === J(['西城', '甲乙', '东城', '岛']) && J(a.draft.map.regions[0].aliases) === J(['旧西都']) && a.draft.map.regions[1].population === 300000 && a.draft.map.regions[2].population === 500000, '名单里的别名、写明的口数、照名字要的旧地都到了图上；看图立刻看得见');
  const w = a.res.atlasWrites, again = M.plan(blank(), { kind: 'atlasBatch', origin: 'agent', operations: w[0].ops }).next;
  again.adminHierarchy = JSON.parse(J(again.adminHierarchy)); again.adminHierarchy.player.divisions[0].officialPosition = '郡守';
  ok(w.length === 1 && w[0].tool === 'layAtlas' && w[0].reason === '照开局那年' && w[0].ops[0].kind === 'lay' && isDeepStrictEqual(JSON.parse(J(again)), JSON.parse(J(a.draft))), '这一笔随运行结果交回，别处照着重放还是同一幅');
  ok(!(a.res.finalValidation.violations || []).length, '终校没有话说');

  console.log('— 写错的一次说全，一处不写 —');
  const wrong = [{ name: '西郡', owner: '丙方', places: ['西城 101.5,32.5', '无名城'] }, { name: '', owner: '甲方', places: ['x 101,32'] }, { name: '东郡', owner: '乙方', places: ['东城=蓬莱'], take: ['瀛洲道'] }, { name: '空郡', owner: '乙方' }];
  const b = await run(blank(), [['layAtlas', { circuits: wrong }]]), why = b.got[0].reason;
  ok(!b.got[0].ok && b.got[0].errorCode === 'atlas-invalid' && asked.at(-1) === '' && ['第 1 道「西郡」：', '「丙方」', '「无名城」没写经纬', '第 2 道：没写名字', '第 3 道「东郡」：', '「蓬莱」', '「瀛洲道」', '第 4 道「空郡」：底下一处州县也没有', '底图是《甲卷》'].every((x) => why.includes(x)), '势力没登记、没经纬、没名字、底图上没有、底下空着的，一次说全：' + why);
  ok(!b.draft.map && J(b.draft.adminHierarchy) === '{}' && !b.res.atlasWrites.length, '有一样不对，一处也不写');
  const far = (await run(blank(), [['layAtlas', { circuits: [{ name: '郡', owner: '甲方', places: ['极西 80,32', '西城 101.5,32.5'] }] }], ['layAtlas', { base: '没有的', circuits: list }]])).got;
  ok(far[0].errorCode === 'atlas-invalid' && far[0].reason.includes('「极西」') && far[1].errorCode === 'maps-unavailable' && far[1].reason.includes('图库里没有「没有的」'), '经纬离谱、底图打不开：各说各的缘故');

  console.log('— 管得住 —');
  const c = await run(blank(), [['applyEdit', { path: 'map', value: { regions: [{ id: 'x', name: '手编' }] } }], ['applyPush', { path: 'map.regions', value: { id: 'x' } }], ['applyEdit', { path: 'map.name', value: '山河图' }]]);
  ok(c.got[0].errorCode === 'atlas-owned-field' && /用 layAtlas/.test(c.got[0].reason) && c.got[1].errorCode === 'atlas-owned-field' && c.got[2].ok && !(c.draft.map.regions || []).length, '铺得了图的时候，坐标不许手写；图名照写');
  const plain = await run(blank(), [['applyEdit', { path: 'map', value: { regions: [{ id: 'x', name: '手编' }] } }]], { maps: null });
  ok(plain.got[0].ok && plain.draft.map.regions.length === 1, '没有图库的地方不拦');
  const shut = await run(blank(), [['layAtlas', { circuits: list }], ['layAtlas', { circuits: list.slice(0, 1) }]], { allowDestructive: false });
  ok(shut.got[0].ok && !shut.got[1].ok && /危险操作/.test(shut.got[1].reason) && shut.draft.map.regions.length === 4, '关着危险写入：白卷照铺；已经有图的，不许整幅换掉');
  const boxed = await run(blank(), [['layAtlas', { circuits: list }]], { allowedCollections: ['map', 'adminHierarchy'] });
  ok(!boxed.got[0].ok && /^范围沙箱/.test(boxed.got[0].reason) && !boxed.draft.map, '限定了集合的一轮：铺图要跨集合，不做');
  const back = await run(blank(), [['layAtlas', { circuits: list }], ['rollbackCheckpoint', {}]]);
  ok(back.got[1].ok && !back.draft.map && !back.res.atlasWrites.length && J(back.draft.factions) === J(blank().factions), '回滚：退回白卷，这一笔也不再交回');
  const redo = await run(blank(), [['layAtlas', { circuits: list }], ['layAtlas', { circuits: list.slice(0, 1) }]]);
  ok(redo.got[1].ok && J(redo.got[1].dropped.names) === J(['东城', '岛']) && redo.draft.map.regions.length === 2 && redo.res.atlasWrites.length === 2, '重铺：说得出撤下了旧图上哪几处');

  console.log('\n✅ smoke-authoring-atlas-lay 通过 ' + pass + ' 项');
})().catch((e) => { console.error(e); process.exit(1); });
