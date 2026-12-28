#!/usr/bin/env node
// 国师内核 · 共页的草稿（makeDraft(source, { shared: true })，剧本工坊用）。
//   同一串工具，在平常的草稿和共页的草稿上各走一遍：稿子、每一步的回话、回执上成没成改没改、回滚点，处处一样；
//   来源一个字不动，没写到的几层与来源就是同一份（不另抄，几千万字的卷才走得动）；
//   中断的一轮接得上；干活期间稿子被别人动过，照样拦下不写；
//   体检、校验在冻住的整卷上跑，结论与平常一样（哪一步就地写了稿子，当场报错）。
'use strict';
const assert = require('assert/strict'), fs = require('fs'), path = require('path');
const WEB = path.resolve(__dirname, '..');
globalThis.window = globalThis;
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
for (const f of ['tm-agent-kernel.js', 'editor-authoring-agent.js']) require(path.join(WEB, f));
const A = globalThis.TM.AuthoringAgent;
const J = (v) => JSON.stringify(v), clone = (v) => JSON.parse(J(v));
const freeze = (v) => { if (v !== null && typeof v === 'object' && !Object.isFrozen(v)) { for (const k in v) freeze(v[k]); Object.freeze(v); } return v; };

const five = { 仁: 60, 义: 60, 礼: 60, 智: 60, 信: 60 };
const person = (id, name, more) => Object.assign({ id, name, title: '主事', faction: '东国', loyalty: 50, alive: true, wuchangOverride: Object.assign({}, five) }, more);
const cell = (id, name, x) => ({ id, name, adminBinding: name, ownerKey: 'f1', points: [[x, 0], [x + 9, 0], [x + 9, 9], [x, 9]] });
const map = { width: 40, height: 20, regions: [cell('r1', '甲州', 0), cell('r2', '乙州', 10), cell('r3', '丙州', 20)] };
const SOURCE = {
  id: 'shared-smoke', name: '共页卷', worldKind: 'fictional', startYear: 1000, overview: '一卷小稿。',
  characters: [person('c1', '赵甲', { loyalty: 40 }), person('c2', '钱乙'), person('c3', '孙丙', { faction: '西国' })],
  factions: [{ id: 'f1', name: '东国', leader: '赵甲' }, { id: 'f2', name: '西国', leader: '孙丙' }],
  officeTree: [{ id: 'o1', name: '政事堂', positions: [{ id: 'p1', name: '平章', holder: '钱乙' }], subs: [] }],
  events: [{ id: 'e1', name: '大旱', description: '赵甲请赈。' }], notes: { a: { b: ['赵甲', '别的'] } }, map, mapData: clone(map)
};
const call = (name, input = {}) => ({ id: name, name, input });
// 每样写法各来几笔：写叶子、写缺着的一串、按序号、按名字、写进坐标里头、推、成批、整批作废、改名联动、抄、删、旧地图工具、回滚
const ROUNDS = [
  [call('applyEdit', { path: 'characters.0.title', value: '尚书' }), call('applyEdit', { path: 'gameSettings.rules.pace', value: 3 }), call('applyEdit', { path: 'characters[1].loyalty', value: 71 }),
    call('applyEdit', { path: 'characters.孙丙.resources.privateWealth', value: 9 }), call('applyEdit', { path: 'map.regions.1.points.2.0', value: 18 }), call('getField', { path: 'characters.0' })],
  [call('applyPush', { path: 'events', value: { id: 'e2', name: '开海' } }), call('applyPush', { path: 'openingLetters', value: { title: '家书', content: '安好' } }),
    call('bulkAdd', { collection: 'characters', items: [person('c4', '李丁'), person('c5', '周戊')] }), call('bulkUpdate', { collection: 'characters', where: { faction: '东国' }, field: 'loyalty', op: 'add', value: 5 })],
  [call('multiEdit', { edits: [{ path: 'factions.0.color', value: '#aa0000' }, { path: 'overview', value: '改过的概述。' }] }), call('multiEdit', { edits: [{ path: 'name', value: '不该落' }, { path: 'characters.查无此人.title', value: '空' }] }),
    call('applyEdit', { path: 'overview', value: '改过的概述。' })],
  [call('renameEntity', { oldName: '赵甲', newName: '赵壬' }), call('copyField', { from: 'characters.0.title', to: 'characters.1.title' }), call('removeEntity', { path: 'characters.3' }), call('removeEntity', { path: 'notes.a' })],
  [call('mapAssignOwner', { region: '丙州', owner: '西国' }), call('renameRegion', { region: '甲州', newName: '新甲州' })],
  [call('applyEdit', { path: 'characters.1.title', value: '错改' }), call('removeEntity', { path: 'factions.1' })],
  [call('listCheckpoints'), call('rollbackCheckpoint')],
  [call('getField', { path: 'factions' }), call('validateDraft'), call('listCheckpoints')],
  [call('finish', { summary: '改完了' })]
];
const opts = (more) => Object.assign({ noMemoryRecall: true, conventions: '', toolPacks: false, maxIterations: 12, maxTokens: 4000000, maxNoToolNudges: 0 }, more);
const play = (rounds) => { let n = 0; return () => Promise.resolve({ toolCalls: clone(rounds[Math.min(n++, rounds.length - 1)]) }); };
// 一轮下来看得见的一切；耗时、时刻、随手起的编号、比对用的记号每回不同，不看
const seen = (r) => JSON.parse(JSON.stringify([r.transcript, r.stopReason, r.completion, r.finalValidation, r.toolReceipts, r.checkpoints],
  (k, v) => (/^(duration|at$)|At$|Hash$/.test(k) || (typeof v === 'string' && /^(tr|run)_/.test(v)) ? undefined : v)));

let passed = 0;
const ok = (cond, msg) => { assert.ok(cond, '[smoke-authoring-shared-draft] FAIL ' + msg); passed++; };
(async () => {
  // ———— 同一串工具，两种草稿 ————
  const plainSource = clone(SOURCE), whole = J(SOURCE), source = freeze(clone(SOURCE)), base = Object.assign({}, source);
  const plain = A.makeDraft(plainSource), shared = A.makeDraft(base, { shared: true });
  ok(shared.map === source.map && shared !== base && plain.map !== plainSource.map, '共页的草稿起手就有，与来源用同一份；平常的照旧另抄');
  const a = await A.runAuthoringLoop(plain, '照单改', opts({ caller: play(ROUNDS) })), b = await A.runAuthoringLoop(shared, '照单改', opts({ caller: play(ROUNDS) }));
  const steps = a.transcript.filter((t) => t.name && t.result), bad = steps.filter((t) => t.result.ok === false).map((t) => t.name);
  ok(steps.length >= 24 && J(bad) === J(['multiEdit']), '该成的都成了，只有那一批带坏路径的整批没写：' + J(bad) + ' / ' + steps.length);
  ok(J(shared) === J(plain), '两份稿子一字不差');
  assert.deepEqual(seen(b), seen(a), '每一步的回话、回执、回滚点都一样');
  passed++;
  ok(plain.characters[1].title === '尚书' && plain.factions.length === 2 && plain.map.regions[1].points[2][0] === 18 && plain.name === '共页卷' && plain.characters[0].name === '赵壬', '回滚只退了最后那一轮，前头几轮都在');
  ok(J(base) === whole && J(source) === whole, '来源一个字没动');

  // ———— 没写到的几层是同一份 ————
  const light = A.makeDraft(base, { shared: true });
  A.applyEdit(light, 'characters.0.title', '侍郎');
  ok(light.characters[0].title === '侍郎' && light.characters !== base.characters && light.characters[1] === base.characters[1] && light.map === base.map && light.characters[0].wuchangOverride === base.characters[0].wuchangOverride,
    '改一个字只誊路上的几层，别的人、整张图都还是来源那一份');
  A.applyEdit(light, 'characters.0.wuchangOverride.仁', 99);
  ok(base.characters[0].wuchangOverride.仁 === 60 && light.characters[0].wuchangOverride.仁 === 99, '写到更里头，照样不串到来源');

  // ———— 中断的一轮接得上；稿子换过就不接 ————
  const half = A.makeDraft(base, { shared: true });
  const stopped = await A.runAuthoringLoop(half, '改两处', opts({ caller: play([[call('applyEdit', { path: 'overview', value: '先改一处。' })], [call('applyEdit', { path: 'characters.0.title', value: '再改一处' })], [call('finish', { status: 'partial', summary: '只做了一半' })]]) }));
  ok(stopped.resumeState && A.canResume(stopped.resumeState, half), '停下时留了断点，接得上');
  const over = half.overview;
  half.overview = '别人改的。';
  ok(!A.canResume(stopped.resumeState, half), '稿子其间被动过：断点作废');
  half.overview = over;
  const on = await A.runAuthoringLoop(half, '接着', opts({ resumeState: stopped.resumeState, caller: play([[call('applyEdit', { path: 'characters.2.title', value: '学士' })], [call('rollbackCheckpoint')], [call('rollbackCheckpoint')], [call('finish', { summary: '好了' })]]) }));
  ok(on.finished && half.overview === '先改一处。' && half.characters === base.characters, '接着做：头一回退的是这一轮写的，再退就是停下之前写的；退到底，与来源又是同一份');

  // ———— 回滚点留的是那一刻的样子 ————
  const hand = A.makeDraft(base, { shared: true }), points = A._createDraftCheckpoints(null, hand);
  A.applyEdit(hand, 'characters.0.title', '一改');
  points.beginRound(1); points.capture(hand, 'applyEdit', ['characters']);
  A.applyEdit(hand, 'characters.0.title', '二改');
  points.commitRound(true);
  points.beginRound(2); points.capture(hand, 'multiEdit');
  A.applyEdit(hand, 'characters.0.title', '三改'); A.applyEdit(hand, 'overview', '也改了');
  points.commitRound(true);
  // 续办时回滚点交给下一轮：另抄的只是账目，内容还是同一份
  const later = A._createDraftCheckpoints(points.exportState(), hand);
  later.rollback(hand);
  ok(hand.characters[0].title === '二改' && hand.overview === base.overview && hand.map === base.map, '退一轮：那一轮之前写过的还在，没动过的整张图不另抄');
  A.applyEdit(hand, 'characters.0.title', '四改');
  later.rollback(hand);
  ok(hand.characters[0].title === '一改' && hand.characters[1] === base.characters[1], '再退一轮：退到更早的那一刻，其间另写的不混进来');

  // ———— 干活期间稿子被别人动过 ————
  const raced = A.makeDraft(base, { shared: true });
  let n = 0;
  const guard = await A.runAuthoringLoop(raced, '改甲', opts({ caller: () => {
    n++;
    if (n === 2) raced.characters = raced.characters.map((c, i) => (i ? c : Object.assign({}, c, { title: '作者改的' })));
    return Promise.resolve({ toolCalls: [n === 1 ? call('getField', { path: 'characters.0.title' }) : n === 2 ? call('applyEdit', { path: 'characters.0.title', value: '国师改的' }) : call('finish', { status: 'partial', summary: '停' })] });
  } }));
  ok(guard.transcript.some((t) => t.name === 'applyEdit' && t.result.errorCode === 'external-modified') && raced.characters[0].title === '作者改的', '其间被动过的那一块，不盖上去');

  // ———— 真剧本：体检、校验都不就地写 ————
  const dir = path.join(WEB, '..', 'scenarios'), big = JSON.parse(fs.readFileSync(path.join(dir, fs.readdirSync(dir).find((f) => f.startsWith('天启') && f.endsWith('（官方）.json'))), 'utf8'));
  const cold = freeze(clone(big)), sheet = A.makeDraft(Object.assign({}, cold), { shared: true });
  ok(J(A.preflight(sheet)) === J(A.preflight(big)) && J(A.validateDraft(sheet)) === J(A.validateDraft(big)) && J(sheet) === J(big), '天启整卷冻住了体检、校验：结论与平常一样，稿子没动');

  console.log('[smoke-authoring-shared-draft] PASS ' + passed + ' 项');
})().catch((err) => { console.error(err.stack || err); process.exit(1); });
