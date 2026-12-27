#!/usr/bin/env node
'use strict';
// 国师改舆图走舆图引擎（剧本工坊新界面·十九）。
// 宿主页把舆图引擎（新界面「舆图」章用的那一套）登记进 AuthoringExtensions 后，国师的地图工具按地块编号经引擎写，与「舆图」章手改是同一套：
// 只认本卷登记的势力，一批全过才写，并同步区划账目、人物与驻军的驻地名；写下的几笔引擎命令随运行结果交回（席上据此一笔一条呈上、重放、取舍），
// 不进给模型的回执。没登记引擎的页面（旧编辑器）不给 editAtlas，地图工具照旧。
// 分设、划地、并入：一批里刚立的州县、省道，后面几笔照名字指得着；编号当场定下，重放还是它；回执给出新州县在区划里的那一条，接着就能写。
// 全程在天启官方剧本上跑真内核、真引擎：国师改出来的草稿，逐字等于引擎对同一笔改动算出的新稿。
const fs = require('fs');
const path = require('path');

const WEB = path.join(__dirname, '..');
const ROOT = path.join(WEB, '..');
require(path.join(WEB, 'tm-authoring-extensions.js'));
const AA = require(path.join(WEB, 'editor-authoring-agent.js'));
const M = require(path.join(WEB, 'workshop-atlas', 'scroll-atlas-model.js'));

let pass = 0;
function ok(cond, msg) {
  if (!cond) { console.error('  ✗ FAIL: ' + msg); throw new Error('FAIL: ' + msg); }
  pass++;
  console.log('  ✓ ' + msg);
}
const J = JSON.stringify;
// 模型一轮一轮按单子出招；单子用完就收尾
function scripted(seq, seen) {
  let i = 0;
  return (conversation, tools) => {
    if (seen) seen.push({ tools: tools.map((t) => t.name) });
    return Promise.resolve(seq[i++] || { toolCalls: [{ name: 'finish', input: { summary: '改完了' } }] });
  };
}

(async function main() {
  const file = fs.readdirSync(path.join(ROOT, 'scenarios')).find((f) => f.startsWith('天启') && f.includes('官方') && f.endsWith('.json'));
  const source = JSON.parse(fs.readFileSync(path.join(ROOT, 'scenarios', file), 'utf8'));
  const fresh = () => AA.makeDraft(source);
  const X = globalThis.TM.AuthoringExtensions;
  // 天启：顺天府（北直隶，归明朝廷）、保定府与它相邻；后金是本卷登记的势力
  const SHUNTIAN = 'ming-01-p01', BAODING = 'ming-01-p02', HOUJIN = 'fac_mp9rsc3f4r9co', BEIZHILI = 'cz-province-ming-01';

  console.log('— 没登记引擎（旧编辑器）：不给 editAtlas，地图工具照旧 —');
  const seen0 = [];
  await AA.runAuthoringLoop(AA.makeDraft({ name: '空卷', factions: [] }), '改地图', { caller: scripted([], seen0) });
  ok(!seen0[0].tools.includes('editAtlas') && seen0[0].tools.includes('mapAssignOwner'), '没装引擎的页面不给 editAtlas，旧地图工具照给');
  const old = fresh();
  const oldRename = AA.dispatchTool(old, 'renameRegion', { region: '顺天府', newName: '北京' });
  ok(oldRename.ok && old.map.regions.find((r) => r.id === SHUNTIAN).name === '北京', '旧写法照旧：renameRegion 只改地块名');

  console.log('— 登记了引擎：地图总览按编号列，并给出势力、省道、地形 —');
  X.registerAtlas(M);
  const ov = AA.dispatchTool(fresh(), 'mapOverview', { owner: '后金' });
  ok(ov.ok && ov.engine && ov.total === 307 && ov.count === 22 && ov.regions.every((r) => r.owner === HOUJIN && r.id && r.circuitId), '按势力名筛出后金的 22 块，各带地块编号与省道编号');
  ok(ov.factions.some((f) => f.id === HOUJIN && f.name === '后金') && ov.circuits.some((c) => c.id === BEIZHILI && c.name === '北直隶') && ov.terrains.includes('丘陵'), '给出本卷登记的势力、省道、地形清单');
  const near = AA.dispatchTool(fresh(), 'mapOverview', { around: '顺天府' });
  ok(near.regions[0].id === SHUNTIAN && near.regions.some((r) => r.id === BAODING) && near.routes.some((r) => r.to === BAODING && r.type === 'land'), 'around 顺天府：它与四邻，连同通路');
  const bao = near.regions.find((r) => r.id === BAODING), its = fresh(), node = near.around.division.split('.').reduce((o, k) => o[k], its), was = node.population;
  ok(bao.side === '西' && bao.border > 5 && near.around.openSides.join() === '东南' && near.around.outline.length <= 24 && near.around.outline.every((p) => p[0] > 114 && p[0] < 119 && p[1] > 38 && p[1] < 42), '保定府在它的西面；它临海的一面是东南；轮廓是一圈经纬');
  AA.dispatchTool(its, 'applyEdit', { path: near.around.division + '.population', value: 1234567, reason: '试' });
  ok(node.name === '顺天府' && near.regions[0].people === was && AA.dispatchTool(its, 'mapOverview', { query: SHUNTIAN }).regions[0].people === 1234567, '给出它在区划里的路径；户口报的是区划里的数，改了就跟着变');
  const look = fresh(), all = AA.dispatchTool(look, 'mapOverview', {});   // 只看不改的几问，用同一份
  const xu = AA.dispatchTool(look, 'mapOverview', { around: '徐州' }), beside = (n) => xu.regions.find((r) => r.name === n);
  ok(beside('兖州府').unlisted === true && beside('兖州府').side && !beside('淮安府').unlisted && !xu.around.openSides.length, '看徐州：图上挨着却没登记相邻的兖州府注明 unlisted，四面陆地不说临海');
  ok(all.shown === 307 && !all.regions && all.groups.reduce((n, g) => n + g.cells.length, 0) === 307 && all.groups.some((g) => g.circuitId === BEIZHILI && g.cells.some((c) => /^ming-01-p01 顺天府 116\.\d+,39\.\d+ \d+ 平原$/.test(c))), '不加筛选：全卷三百零七块按省道成组，一块一行');
  const p1of2 = AA.dispatchTool(look, 'mapOverview', { limit: 200 }), p2of2 = AA.dispatchTool(look, 'mapOverview', { limit: 200, offset: p1of2.next });
  ok(p1of2.next === 200 && p2of2.shown === 107 && !p2of2.next && p2of2.circuits.length > 40, '翻页：接着上次给的 next 往下看');
  const boxed = AA.dispatchTool(look, 'mapOverview', { box: [114, 38, 119, 41] });
  ok(boxed.count > 3 && boxed.count < 20 && boxed.regions.some((r) => r.id === SHUNTIAN) && boxed.regions.every((r) => r.at[0] >= 114 && r.at[0] <= 119 && r.at[1] >= 38 && r.at[1] <= 41), '按经纬的方框筛');
  ok(/相近的有 .*北直隶\(cz-province-ming-01\)/.test(AA.dispatchTool(look, 'mapOverview', { circuit: '北直隶省' }).reason), '省道名写得不全对：报出相近的');
  const none = AA.dispatchTool({ name: '空卷', factions: [] }, 'mapOverview', {});
  ok(none.ok && none.engine && none.total === 0 && /还没有地块/.test(none.note), '空卷：说明还没有地块');

  console.log('— 看别卷的图：宿主给了图库才行；只看，不进本卷 —');
  const tang = { name: '另一卷', factions: [{ id: 'z', name: '某镇' }], map: { width: 100, height: 100, regions: [{ id: 'zz', name: '某州', owner: 'z', points: [[0, 0], [50, 0], [50, 50], [0, 50]] }] } };
  const shelf = { list: () => Promise.resolve(['另一卷']), open: (q) => (q === '另一' ? Promise.resolve({ name: '另一卷', scenario: tang }) : Promise.reject(new Error('没有找到「' + q + '」这一卷'))) };
  const d0 = fresh(), other = await AA.dispatchTool(d0, 'mapOverview', { map: '另一' }, null, { maps: shelf }), lost = await AA.dispatchTool(d0, 'mapOverview', { map: '丙' }, null, { maps: shelf });
  ok(other.ok && other.scroll === '另一卷' && other.regions[0].name === '某州' && other.regions[0].at.join() === '25,25' && /只供参看/.test(other.note) && J(d0) === J(fresh()), '别卷的图：地块、位置都列得出，注明只供参看');
  ok(!lost.ok && /没有找到「丙」/.test(lost.reason) && !AA.dispatchTool(d0, 'mapOverview', { map: '另一' }).ok, '没有的卷说明白；没有图库的页面看不了');
  ok((await AA.dispatchTool(d0, 'mapOverview', {}, null, { maps: shelf })).otherMaps.join() === '另一卷' && !(await AA.dispatchTool(d0, 'mapOverview', { query: '府' }, null, { maps: shelf })).otherMaps, '看全图时顺带报出还能看哪几卷');
  const seenMaps = await AA.runAuthoringLoop(fresh(), '看看别卷的图', { maps: shelf, caller: scripted([{ toolCalls: [{ id: 'm1', name: 'mapOverview', input: { map: '另一' } }] }]) });
  ok(seenMaps.transcript.some((t) => t.name === 'mapOverview' && t.result.scroll === '另一卷'), '一轮里交进来的图库，国师用得上');

  console.log('— 改归属：与「舆图」章手改同一笔，区划账目一并同步 —');
  const d1 = fresh(), ctx1 = { atlasWrites: [] };
  const r1 = AA.dispatchTool(d1, 'mapAssignOwner', { region: '顺天府', owner: '后金' }, null, ctx1);
  const p1 = M.plan(fresh(), { kind: 'cell', id: SHUNTIAN, values: { ownerId: HOUJIN } });
  ok(r1.ok && J(d1) === J(p1.next), '国师改出的草稿逐字等于引擎对同一笔算出的新稿（' + r1.detail + '）');
  ok(ctx1.atlasWrites.length === 1 && J(ctx1.atlasWrites[0].ops) === J([{ kind: 'cell', id: SHUNTIAN, values: { ownerId: HOUJIN } }]) && p1.paths.some((s) => s[0] === 'adminHierarchy'), '这一笔引擎命令记在运行上（势力名已换成编号）；区划账目随之同步');

  console.log('— 改名：人物与驻军的驻地名随之改 —');
  const d2 = fresh();
  const r2 = AA.dispatchTool(d2, 'renameRegion', { region: SHUNTIAN, newName: '北京' }, null, { atlasWrites: [] });
  const p2 = M.plan(fresh(), { kind: 'cell', id: SHUNTIAN, values: { name: '北京' } });
  ok(r2.ok && J(d2) === J(p2.next), '改名逐字等于引擎的新稿');
  ok(p2.paths.some((s) => s[0] === 'characters') && p2.paths.some((s) => s[0] === 'military'), '人物、驻军的驻地名一并改了');

  console.log('— 只认本卷登记的势力；一批有一笔不对，整批不写 —');
  const d3 = fresh();
  const r3 = AA.dispatchTool(d3, 'mapAssignOwner', { region: '顺天府', owner: '大顺' }, null, { atlasWrites: [] });
  ok(!r3.ok && /没有登记/.test(r3.reason) && /后金/.test(r3.reason) && J(d3) === J(fresh()), '没登记的势力不收，报出登记了哪些，草稿不动');
  const d4 = fresh(), ctx4 = { atlasWrites: [] };
  const r4 = AA.dispatchTool(d4, 'editAtlas', { operations: [{ kind: 'cell', id: SHUNTIAN, ownerId: HOUJIN }, { kind: 'cell', id: '不存在的州', terrain: '丘陵' }] }, null, ctx4);
  ok(!r4.ok && /^第 2 笔/.test(r4.reason) && /整批未写/.test(r4.reason) && J(d4) === J(fresh()) && !ctx4.atlasWrites.length, '第 2 笔找不到地块：整批不写、不记');

  console.log('— 成批改：地形（中文名）、驿道、省道改名，一批写定 —');
  const d5 = fresh();
  const r5 = AA.dispatchTool(d5, 'editAtlas', { operations: [
    { kind: 'cell', id: '顺天府', terrain: '丘陵' },
    { kind: 'route', id: SHUNTIAN, to: '保定府', hasPostRoad: true },
    { kind: 'circuit', id: '北直隶', name: '京畿' }
  ] }, null, { atlasWrites: [] });
  const p5 = M.plan(fresh(), { kind: 'atlasBatch', origin: 'agent', operations: [
    { kind: 'cell', id: SHUNTIAN, values: { terrain: '丘陵' } },
    { kind: 'route', id: SHUNTIAN, to: BAODING, values: { hasPostRoad: true } },
    { kind: 'circuit', id: BEIZHILI, name: '京畿' }
  ] });
  ok(r5.ok && J(d5) === J(p5.next) && r5.detail === p5.detail && r5.changes.length === 3, '三笔一批，逐字等于引擎的新稿（' + r5.detail + '）');

  console.log('— 直写归属、地名这些字段：引擎在场时不收，指去 editAtlas；地块别的字段照写 —');
  const d8 = fresh(), before8 = J(d8), owner8 = '后金';
  const raw = [
    ['applyEdit', { path: 'map.regions[0].owner', value: owner8 }], ['applyEdit', { path: 'map.regions.顺天府.data.ownerName', value: owner8 }],
    ['multiEdit', { edits: [{ path: 'map.regions.0.color', value: '#123456' }, { path: 'map.regions.0.name', value: '北京' }] }],
    ['bulkUpdate', { collection: 'map.regions', where: { id: SHUNTIAN }, field: 'terrain', op: 'set', value: '丘陵' }],
    ['removeEntity', { path: 'map.regions.0' }], ['applyPush', { path: 'map.regions', value: { id: 'x' } }]
  ].map(([n, i]) => AA.dispatchTool(d8, n, i, null, {}));
  ok(raw.every((r) => !r.ok && r.errorCode === 'atlas-owned-field' && /editAtlas/.test(r.reason)) && J(d8) === before8, '六种直写都不收，草稿不动');
  ok(AA.dispatchTool(d8, 'applyEdit', { path: 'map.regions.0.color', value: '#123456' }, null, {}).ok && d8.map.regions[0].color === '#123456', '颜色照旧直写');

  console.log('— 跑一轮：命令随运行结果交回，不进给模型的回执；危险写入关着时改名被拦 —');
  const seen6 = [];
  const res6 = await AA.runAuthoringLoop(fresh(), '把顺天府划给后金', { caller: scripted([
    { toolCalls: [{ id: 'e1', name: 'editAtlas', input: { operations: [{ kind: 'cell', id: SHUNTIAN, ownerId: HOUJIN }], reason: '开局时京师已陷' } }] }
  ], seen6) });
  const toolText = res6.conversation.filter((m) => m.role === 'tool').map((m) => m.toolResults.map((t) => t.content).join('')).join('');
  ok(seen6[0].tools.includes('editAtlas'), '登记了引擎：国师拿得到 editAtlas');
  ok(res6.atlasWrites.length === 1 && J(res6.atlasWrites[0].ops) === J(ctx1.atlasWrites[0].ops) && /顺天府/.test(toolText) && !toolText.includes('"ops"'), '运行结果交回这一批的命令；给模型的回执只有改了什么');
  ok(res6.atlasWrites[0].reason === '开局时京师已陷' && !('reason' in ctx1.atlasWrites[0]), '这一批为什么改，跟着命令一起交回；没说的不编');
  const d7 = fresh();
  const res7 = await AA.runAuthoringLoop(d7, '顺天府改名北京', { allowDestructive: false, caller: scripted([
    { toolCalls: [{ id: 'e2', name: 'editAtlas', input: { operations: [{ kind: 'cell', id: SHUNTIAN, name: '北京' }] } }] },
    { toolCalls: [{ id: 'e3', name: 'editAtlas', input: { operations: [{ kind: 'cell', id: SHUNTIAN, terrain: '丘陵' }] } }] }
  ]) });
  const tries = res7.transcript.filter((t) => t.name === 'editAtlas');
  ok(tries.length === 2 && !tries[0].result.ok && /危险操作/.test(tries[0].result.reason) && tries[1].result.ok, '危险写入关着：改名被拦，改地形照写');
  ok(d7.map.regions.find((r) => r.id === SHUNTIAN).name === '顺天府' && res7.atlasWrites.length === 1, '被拦的那笔没写、没记');

  console.log('— 写错了改对重交就能收尾；回滚了的不留在账上 —');
  const res8 = await AA.runAuthoringLoop(fresh(), '顺天府划给后金', { caller: scripted([
    { toolCalls: [{ id: 'f1', name: 'applyEdit', input: { path: 'map.regions.0.owner', value: '后金' } }] },
    { toolCalls: [{ id: 'f2', name: 'editAtlas', input: { operations: [{ kind: 'cell', id: '顺天', ownerId: '后金汗国' }] } }] },
    { toolCalls: [{ id: 'f3', name: 'editAtlas', input: { operations: [{ kind: 'cell', id: '顺天府', ownerId: '后金' }] } }] }
  ]) });
  ok(res8.finished && res8.completion.status === 'completed' && res8.atlasWrites.length === 1, '直写被拦、编号写错，第三次写成：照常收尾，不算「仍有失败写入」');
  const d9 = fresh();
  const res9 = await AA.runAuthoringLoop(d9, '改图又回滚', { caller: scripted([
    { toolCalls: [{ id: 'g1', name: 'editAtlas', input: { operations: [{ kind: 'cell', id: '顺天府', ownerId: '后金' }] } }] },
    { toolCalls: [{ id: 'g2', name: 'editAtlas', input: { operations: [{ kind: 'cell', id: '保定府', terrain: '丘陵' }] } }] },
    { toolCalls: [{ id: 'g3', name: 'rollbackCheckpoint', input: {} }] }
  ]) });
  ok(J(d9) === J(p1.next) && J(res9.atlasWrites.map((w) => w.ops)) === J([ctx1.atlasWrites[0].ops]), '回滚了第二批：草稿退回，账上只剩第一批');

  console.log('— 做地块：分设、另立省道、划地、并入，一批写定，后面几笔照名字指着刚立的 —');
  const d10 = fresh(), ctx10 = { atlasWrites: [] };
  const r10 = AA.dispatchTool(d10, 'editAtlas', { operations: [
    { kind: 'split', id: '顺天府', name: '通州', at: [116.66, 39.91], circuitName: '通蓟' },
    { kind: 'cell', id: '通州', terrain: '丘陵' },
    { kind: 'jurisdiction', id: '永平府', circuitName: '通蓟' },
    { kind: 'annex', id: '保定府', into: '真定府', side: '南面', share: 0.2 },
    { kind: 'merge', id: '广平府', into: '顺德府' }
  ] }, null, ctx10);
  const ops10 = ctx10.atlasWrites[0].ops, born = r10.created[0], seat = born.division.split('.').reduce((o, k) => o[k], d10), idx10 = M.index(d10);
  ok(r10.ok && r10.changes.length === 5 && born.name === '通州' && seat.name === '通州' && seat.population > 0 && seat.description === '' && /照 division/.test(r10.note), '五笔一批写定；回执给出通州在区划里的那一条：' + born.division);
  const tong = idx10.byId.get(born.id)[0], yong = idx10.byName.get('永平府')[0];
  ok(tong.r.terrain === '丘陵' && tong.slice.label === '通蓟' && yong.slice === tong.slice && idx10.cells.length === 307, '后面几笔认得刚立的通州、刚立的通蓟；一分一并，还是 307 处');
  ok(J(M.plan(fresh(), { kind: 'atlasBatch', origin: 'agent', operations: ops10 }).next) === J(d10) && ops10[0].newId === born.id && ops10[1].id === born.id && ops10[2].circuitId === ops10[0].newCircuitId && ops10[3].side === '南',
    '新编号记在命令里：别的稿上照着重放，还是那几个编号，一字不差');
  ok(AA.dispatchTool(d10, 'applyEdit', { path: born.division + '.description', value: '漕运尽头。' }, null, {}).ok && M.jurisdictions(d10).cells.get(born.id).node.description === '漕运尽头。', '照那条路径给通州写说明');
  const slips = [[{ kind: 'split', id: '顺天府' }], [{ kind: 'jurisdiction', id: '顺天府' }], [{ kind: 'split', id: '顺天府', name: '通州', side: '东偏北' }], [{ kind: 'annex', id: '保定府', into: '通州' }, { kind: 'split', id: '顺天府', name: '通州' }]]
    .map((operations) => AA.dispatchTool(fresh(), 'editAtlas', { operations }, null, {}).reason);
  ok(/要给新州县的名字/.test(slips[0]) && /circuitName（另立一道）/.test(slips[1]) && /写东、南、西、北/.test(slips[2]) && /^第 1 笔：没找到划给的地块「通州」/.test(slips[3]), '缺名字、缺省道、方向写错、还没立就指着它：各说各的缘故');

  const cut = [{ kind: 'split', id: '顺天府', name: '通州' }], join = [{ kind: 'merge', id: '广平府', into: '顺德府' }], hill = [{ kind: 'cell', id: '保定府', terrain: '丘陵' }];
  const act = (draft, batches, opts) => AA.runAuthoringLoop(draft, '分设通州，广平并入顺德', Object.assign({ caller: scripted(batches.map((b, i) => ({ toolCalls: [b ? { id: 'h' + i, name: 'editAtlas', input: { operations: b } } : { id: 'h' + i, name: 'rollbackCheckpoint', input: {} }] }))) }, opts));
  const d11 = fresh(), res11 = await act(d11, [hill, cut, null]), p11 = M.plan(fresh(), { kind: 'atlasBatch', origin: 'agent', operations: res11.atlasWrites[0].ops });
  ok(M.plan(p11.next, { kind: 'split', id: SHUNTIAN, name: '通州' }).paths.some((s) => s[0] === 'fiscalConfig') && res11.atlasWrites.length === 1 && J(d11) === J(p11.next), '分设连税目的产地一并添了通州；回滚了，税目也退回，只剩前一批');
  const res12 = await act(fresh(), [cut, join], { allowDestructive: false }), res13 = await act(fresh(), [cut, join], { allowedCollections: ['map', 'mapData', 'adminHierarchy'] });
  const said = (r) => r.transcript.filter((t) => t.name === 'editAtlas').map((t) => t.result.ok || t.result.reason);
  ok(said(res12)[0] === true && /危险操作/.test(said(res12)[1]), '危险写入关着：分设照做，并入被拦');
  ok(said(res13).every((x) => /^范围沙箱：分设、划地、并入要跨集合联动/.test(x)) && !res13.atlasWrites.length, '限定了集合的一轮：分设、并入都不做，说明缘故');

  console.log('\n✅ smoke-authoring-atlas-engine 通过 ' + pass + ' 项');
})().catch((e) => { console.error(e); process.exit(1); });
