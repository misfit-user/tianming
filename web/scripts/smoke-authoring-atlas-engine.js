#!/usr/bin/env node
'use strict';
// 国师改舆图走舆图引擎（剧本工坊新界面·十九）。
// 宿主页把舆图引擎（新界面「舆图」章用的那一套）登记进 AuthoringExtensions 后，国师的地图工具按地块编号经引擎写，与「舆图」章手改是同一套：
// 只认本卷登记的势力，一批全过才写，并同步区划账目、人物与驻军的驻地名；经引擎写下的路径随运行结果交回（席上据此成一件舆图改动），
// 不进给模型的回执。没登记引擎的页面（旧编辑器）不给 editAtlas，地图工具照旧。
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

  console.log('— 改归属：与「舆图」章手改同一笔，区划账目一并同步 —');
  const d1 = fresh(), ctx1 = { atlasWrites: [] };
  const r1 = AA.dispatchTool(d1, 'mapAssignOwner', { region: '顺天府', owner: '后金' }, null, ctx1);
  const p1 = M.plan(fresh(), { kind: 'cell', id: SHUNTIAN, values: { ownerId: HOUJIN } });
  ok(r1.ok && J(d1) === J(p1.next), '国师改出的草稿逐字等于引擎对同一笔算出的新稿（' + r1.detail + '）');
  ok(ctx1.atlasWrites.length === 1 && J(ctx1.atlasWrites[0].paths) === J(p1.paths) && p1.paths.some((s) => s[0] === 'adminHierarchy'), '写下的路径记在运行上，含区划账目');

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

  console.log('— 跑一轮：路径随运行结果交回，不进给模型的回执；危险写入关着时改名被拦 —');
  const seen6 = [];
  const res6 = await AA.runAuthoringLoop(fresh(), '把顺天府划给后金', { caller: scripted([
    { toolCalls: [{ id: 'e1', name: 'editAtlas', input: { operations: [{ kind: 'cell', id: SHUNTIAN, ownerId: HOUJIN }] } }] }
  ], seen6) });
  const toolText = res6.conversation.filter((m) => m.role === 'tool').map((m) => m.toolResults.map((t) => t.content).join('')).join('');
  ok(seen6[0].tools.includes('editAtlas'), '登记了引擎：国师拿得到 editAtlas');
  ok(res6.atlasWrites.length === 1 && J(res6.atlasWrites[0].paths) === J(p1.paths) && /顺天府/.test(toolText) && !toolText.includes('"paths"'), '运行结果交回这一批的路径；给模型的回执只有改了什么，不带路径');
  const d7 = fresh();
  const res7 = await AA.runAuthoringLoop(d7, '顺天府改名北京', { allowDestructive: false, caller: scripted([
    { toolCalls: [{ id: 'e2', name: 'editAtlas', input: { operations: [{ kind: 'cell', id: SHUNTIAN, name: '北京' }] } }] },
    { toolCalls: [{ id: 'e3', name: 'editAtlas', input: { operations: [{ kind: 'cell', id: SHUNTIAN, terrain: '丘陵' }] } }] }
  ]) });
  const tries = res7.transcript.filter((t) => t.name === 'editAtlas');
  ok(tries.length === 2 && !tries[0].result.ok && /危险操作/.test(tries[0].result.reason) && tries[1].result.ok, '危险写入关着：改名被拦，改地形照写');
  ok(d7.map.regions.find((r) => r.id === SHUNTIAN).name === '顺天府' && res7.atlasWrites.length === 1, '被拦的那笔没写、没记');

  console.log('\n✅ smoke-authoring-atlas-engine 通过 ' + pass + ' 项');
})().catch((e) => { console.error(e); process.exit(1); });
