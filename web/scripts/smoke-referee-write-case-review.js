#!/usr/bin/env node
'use strict';

// W08：真实的吏治生案/录事、裁判循环、时间线与日拍；只替模型和 DOM 设桩。
const assert = require('node:assert/strict');
const { boot, fixture, model, anthropicRules, plain } = require('./lib-referee-stub');
const { makeBaseGM } = require('./smoke-corruption-harness');

function setup(fetch) {
  const gm = makeBaseGM({ turn: 1, evtLog: [], _campaignId: 'case-campaign', _timelineId: 'case-test' });
  const math = Object.create(Math);
  math.random = () => 0.013;
  const c = boot('https://example.invalid/v1/messages', {
    after: ['tm-player-core.js', 'tm-corruption-engine.js', 'tm-corruption-cases.js',
      'tm-sim-time.js', 'tm-timeline.js', 'tm-clock.js', 'tm-referee-writes.js', 'tm-referee-write-case-review.js', 'tm-referee-harness.js'],
    globals: {
      GM: gm, Math: math, getTSText: (turn) => '第' + turn + '回合',
      document: { addEventListener() {} }, _$: () => null,
      applyAITurnChanges() { throw new Error('复核不应调用通用写回'); },
      fetch: fetch || (() => { throw new Error('禁止请求模型网络'); })
    }
  });
  c.CorruptionEngine.ensureModel();
  gm.corruption.trueIndex = 93;
  gm.corruption.supervision.level = 25;
  Object.values(gm.corruption.subDepts).forEach((d) => { d.true = 93; });
  const row = c.CorruptionEngine.generateExposureCase();
  assert.equal(row.status, 'pending');
  assert.equal(gm.evtLog[0].type, '告状');
  assert.equal(gm.evtLog[0].ref, row.id);
  return { c, gm, row, t: c.TM.Timeline, clock: c.TM.Clock, R: c.TM.Referee,
    input: { caseId: row.id, afterDays: 2, matter: 'm1' } };
}

function direct(x) {
  const w = x.R.Writes.create(), docket = x.R.Docket.create([{ id: 'm1', title: '已在吏治案头的待决弹章', known: true }]);
  const seen = x.R.seenBook(() => true);
  const tool = w.tools.find((t) => t.name === 'case_review');
  let round = 0;
  function context() {
    const receiptId = 'w08-' + (++round);
    return { docket, round, receiptId, seen: seen.bind(receiptId, round) };
  }
  return {
    w, show: () => x.R.Writes.show(context(), 'caseReview:' + x.row.id),
    write: (input = x.input) => tool.handler(input, context())
  };
}

function validSchedule(x) {
  const d = direct(x);
  assert(d.show());
  assert.equal(d.write().changed, true);
  assert.equal(d.w.book.size(), 1);
  return x.t.listPending(x.c.GM)[0];
}

async function realLoopAndDay() {
  let script = [];
  const x = setup(async (_url, req) => {
    anthropicRules(JSON.parse(req.body));
    assert(script.length, 'unexpected model request');
    const answer = script.shift();
    return new Response(JSON.stringify(answer.json), { status: answer.status || 200, headers: { 'content-type': 'application/json' } });
  });
  const m = model();
  script = [
    m.use([['case_review', x.input]]), // 第一轮没看，真实写前闸叫回
    m.use([['case_review', x.input]]),
    m.use([['close', { id: 'm1', account: '已排复核，原案仍待决。' }]]),
    m.say('收工。')
  ];
  const w = x.R.Writes.create();
  const f = fixture(x.c, { addTools: () => w.tools, items: [{ id: 'm1', title: '已在吏治案头的待决弹章', known: true }] });
  const before = JSON.stringify(x.gm.corruption);
  const result = await f.run.go();
  assert.equal(result.stop.reason, 'done', JSON.stringify(result));
  assert.equal(script.length, 0);
  const receipts = plain(f.run.receipts()).filter((r) => r.tool === 'case_review');
  assert.deepEqual(receipts.map((r) => r.tag), ['未落', '已落'], JSON.stringify(receipts));
  assert.match(receipts[0].content, /写前先看/);
  assert.match(receipts[1].content, /未处置原案/);
  assert.equal(w.book.of('m1').length, 1);
  assert.equal(w.book.of('m1')[0].field, 'timeline_schedules');

  let historyCalls = 0;
  const history = () => x.R.Harness.compileHistory(x.gm, {}, { writes: w }, { historianCall: () => { historyCalls++; } });
  const publicHistory = await history();
  assert.match(publicHistory.result.shizhengji, /第 2 日复核，未处置原案/);
  assert(!publicHistory.result.shizhengji.includes(x.row.name), '原案细目不需要进入共享史录');
  x.gm.evtLog[0].visibility = 'hidden'; // A live public witness must still exist at the time of compilation.
  assert.equal((await history()).visibleReceipts.length, 0);
  delete x.gm.evtLog[0].visibility;
  assert.equal(historyCalls, 0, '无回执或只有一条回执时，无须另请模型编次');

  const row = x.t.listPending(x.gm, { kind: 'deadline', visibility: 'public', matterId: 'm1' })[0];
  assert.equal(row.id, 'case-review:' + x.row.id);
  assert.equal(row.payload, null);
  assert.equal(row.day, 2);
  assert.match(x.t.promptText(x.gm), /只候复核，不可改判或撤销/);
  // 对外的查询不能把专用期限的原条目交成可改引用。
  row.day = 77;
  assert.equal(x.t.listPending(x.gm)[0].day, 2);

  let ordinaryHandlerCalls = 0;
  x.t.registerHandler('deadline', () => { ordinaryHandlerCalls++; return { ok: true }; });
  x.c.GM = plain(x.gm); // 经真实序列化，还原新对象后走日拍
  x.clock.enable(x.c.GM);
  const one = await x.clock.stepDay(x.c.GM, { skipMonthly: true });
  assert.equal(one.timeline.deadlines.length, 0);
  const two = await x.clock.stepDay(x.c.GM, { skipMonthly: true });
  assert.equal(two.timeline.deadlines.length, 1);
  assert.equal(two.timeline.deadlines[0].id, row.id);
  assert.match(two.timeline.deadlines[0].reason, /未作原案处置/);
  assert(two.pauseReasons.some((r) => r.kind === 'deadline'));
  assert.equal(ordinaryHandlerCalls, 0);
  assert.equal(JSON.stringify(x.c.GM.corruption), before);
  assert(x.c.GM.evtLog.some((e) => e.type === '时序' && /期限到期/.test(e.text)));
  assert.match(x.t.promptText(x.c.GM), /期限已至/);

  // 真正把历史和回案挤出滚动窗口：新裁判案单、存读档后同号仍不可重排。
  for (let i = 0; i < 205; i++) assert(x.t.schedule(x.c.GM, { afterDays: 1, kind: 'deadline', title: '普通期限 ' + i }).ok);
  const three = await x.clock.stepDay(x.c.GM, { skipMonthly: true });
  assert.equal(three.timeline.deadlines.length, 205);
  assert.equal(ordinaryHandlerCalls, 205, '普通期限保持旧处理器行为');
  assert(!x.c.GM.timeline.history.some((h) => h.id === row.id));
  assert(!x.t.listPendingReview(x.c.GM).some((h) => h.id === row.id));
  x.c.GM = plain(x.c.GM);
  const d = direct(x);
  assert(d.show()); // 原案尚待决，挡重复的不是假装案已结。
  assert.match(d.write().reason, /不重复立限/);
  assert.equal(d.w.book.size(), 0);
}

async function fractionalClock() {
  const x = setup();
  x.c.TM.SimTime.advanceDay(x.gm, 0.7);
  x.clock.enable(x.gm);
  const entry = validSchedule(x);
  assert.equal(entry.day, 2);
  const one = await x.clock.stepDay(x.gm, { skipMonthly: true });
  assert.equal(one.timeline.deadlines.length, 0);
  const two = await x.clock.stepDay(x.gm, { skipMonthly: true });
  assert.equal(two.timeline.deadlines.length, 1, '小数日序的两拍后准时进入复核');
}

function sourcesAndEvidence() {
  const x = setup(), d = direct(x);
  const notice = x.gm.evtLog[0];
  const checkReadOnly = (input, why) => {
    const before = JSON.stringify(x.gm);
    assert.match(d.write(input).reason, why);
    assert.equal(JSON.stringify(x.gm), before);
  };
  x.gm.evtLog.length = 0;
  checkReadOnly(x.input, /未找到可核验/);
  x.gm.evtLog.push(Object.assign({}, notice, { type: '密札' }));
  checkReadOnly(x.input, /未找到可核验/);
  x.gm.evtLog[0] = Object.assign({}, notice, { visibility: 'hidden' });
  checkReadOnly(x.input, /未找到可核验/);
  x.gm.evtLog[0] = Object.assign({}, notice, { turn: notice.turn + 1 });
  checkReadOnly(x.input, /未找到可核验/);
  x.gm.evtLog[0] = notice;
  x.gm.evtLog.push(plain(notice));
  checkReadOnly(x.input, /未找到可核验/);
  x.gm.evtLog.pop();
  x.gm.corruption.activeCases.push(plain(x.row));
  checkReadOnly(x.input, /未找到可核验/);
  x.gm.corruption.activeCases.pop();
  const template = x.row.templateId;
  x.row.templateId = 'non-existent';
  checkReadOnly(x.input, /未找到可核验/);
  x.row.templateId = template;
  checkReadOnly({ ...x.input, caseId: x.row.name }, /未找到可核验/);
  checkReadOnly({ ...x.input, payload: { aiChanges: { events: ['伪造'] } } }, /不收处置/);
  checkReadOnly({ ...x.input, afterDays: 31 }, /复核日期/);
  checkReadOnly({ ...x.input, afterDays: 1.2 }, /复核日期/);
  checkReadOnly({ ...x.input, afterDays: '2' }, /复核日期/);
  const seen = d.show();
  assert(seen);
  assert(!JSON.stringify(seen).includes('signature'));
  x.gm.corruption.activeCases[0] = { ...x.row, evidence: '同号换案底，公开标题和显示文字没变' };
  checkReadOnly(x.input, /写前先看.*实账发生变化/);
  const stale = x.t.scheduleCaseReview(x.gm, x.input.caseId, seen.fact, 2, 'm1');
  assert.match(stale.reason, /案源已变/);
  assert.equal(d.write().changed, true); // 已看见新证据，下一轮可落
}

function legacyCannotHijack() {
  const x = setup();
  const id = 'case-review:' + x.row.id;
  const generic = { id, afterDays: 1, kind: 'due', payload: { handler: 'hijack', aiChanges: { text: '禁止' } } };
  for (const phase of ['before', 'after']) {
    if (phase === 'after') validSchedule(x);
    const old = JSON.stringify(x.t.listPending(x.gm));
    assert.equal(x.t.schedule(x.gm, generic).ok, false);
    assert.equal(x.t.schedule(x.gm, { ...generic, id: ' ' + id + ' ' }).ok, false);
    assert.equal(x.t.reschedule(x.gm, id, generic).ok, false);
    assert.equal(x.t.cancel(x.gm, id).ok, false);
    const r = x.t.applyInferenceDirectives(x.gm, [
      generic, { ...generic, action: 'reschedule' }, { id, action: 'update', payload: generic.payload }, { id, action: 'cancel' }
    ], { recordUnapplied: false });
    assert.equal(r.applied.length, 0);
    assert.equal(r.rejected.length, 4);
    assert.equal(JSON.stringify(x.t.listPending(x.gm)), old);
  }
  const y = setup();
  const yr = { ...generic, id: 'ordinary-old-id' };
  assert(y.t.schedule(y.gm, yr).ok);
  assert(y.t.reschedule(y.gm, yr.id, { day: 3 }).ok);
  assert(y.t.cancel(y.gm, yr.id).ok);
}

function staleAtMaturity() {
  for (const bad of [[], 1, {entries:{}}, {history:{}}, {pendingReview:{}}, {caseReviewOnce:[]}, {seq: -1}]) {
    const x=setup(), d=direct(x); x.gm.timeline=bad;
    assert(d.show());const before=JSON.stringify(x.gm.timeline);
    assert.equal(d.write().ok,false);assert.equal(d.w.book.size(),0);
    assert.equal(JSON.stringify(x.gm.timeline),before);
  }
  const faults = [
    (x) => { x.row.status = 'resolved'; },
    (x) => { x.row.visibility = 'hidden'; x.row.text = '秘密案文'; },
    (x) => { x.gm.turn = x.row.expireTurn + 1; },
    (x) => { x.gm.corruption.activeCases[0] = { ...x.row, evidence: '同号原案已变' }; },
    (x) => { x.gm.evtLog[0] = { ...x.gm.evtLog[0], text: '同号新录事' }; },
    (x) => { x.gm.evtLog.length = 0; },
    (x) => { x.gm.timeline.entries[0].payload = { handler: 'hijack', aiChanges: { key: '坏写' } }; },
    (x) => { x.gm.timeline.entries[0].title = '篡改期限标题'; },
    (x) => { x.gm.timeline.entries[0].source.volume = '冒充他案'; },
    (x) => { x.row.options = {}; x.row.options.circular = x.row.options; },
    (x) => { delete x.gm.timeline.caseReviewOnce; } // 无正式立限证据的旧档预埋条目
  ];
  faults.forEach((fault) => {
    const x = setup(), entry = validSchedule(x);
    x.t.schedule(x.gm, { id: 'ordinary-alongside', day: entry.day, kind: 'arrival', title: '另有公文送达' });
    fault(x);
    assert.equal(x.t.listPending(x.gm,{visibility:'public'}).some(e=>e.id===entry.id),false);
    assert(!x.t.promptText(x.gm).includes(entry.id));
    let attempts = 0;
    x.t.registerHandler('deadline', () => { attempts++; });
    x.t.registerHandler('hijack', () => { attempts++; });
    x.c.applyAITurnChanges = () => { attempts++; };
    const seen = x.t.advanceToDay(x.gm, entry.day);
    assert.equal(seen.arrivals.length, 1);
    assert.equal(seen.deadlines.length, 0);
    assert.deepEqual(plain(seen.executed.map((e) => e.id)), ['ordinary-alongside']);
    assert.equal(seen.invalidated.length, 1);
    assert.equal(attempts, 0);
    assert.equal(seen.invalidated[0].summary, '');
    assert.equal(x.gm.evtLog.some((e) => e.type === '时序' && e.text.includes('复核')), false);
    assert.equal(x.t.advanceToDay(x.gm, entry.day).invalidated.length, 0);
  });
}

(async () => {
  await realLoopAndDay();
  await fractionalClock();
  sourcesAndEvidence();
  legacyCannotHijack();
  staleAtMaturity();
  console.log('[smoke-referee-write-case-review] pass: 裁判循环＋正式案源互证＋日拍回案＋滚动窗口去重＋旧路径拒绝＋故障作废');
})().catch((e) => { console.error(e.stack || e); process.exitCode = 1; });
