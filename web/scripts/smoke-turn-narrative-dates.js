#!/usr/bin/env node
'use strict';
// 同一点击窗口经过日拍/手动推演、主推演桥、Agent 和记录回收，不产生网络请求。
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', 'tm-' + name + '.js'), 'utf8');
const gs = require('../../scenarios/天启七年·九月（官方）.json').gameSettings;
const c = vm.createContext({ console, setTimeout, clearTimeout, getTimeRatio: () => 1, showLoading() {} });
c.window = c;
c._getDaysPerTurn = () => c.P.time.daysPerTurn;
function reset(settings = gs, turn = 1) {
  c.GM = { turn, eraNames: settings.eraNames, chars: [], facs: [], guoku: { money: 1, balance: 1 } };
  c.P = { time: { ...settings, year: settings.startYear }, conf: { agentModeDepthGate: false }, ai: { key: 'local-fixture' } };
  return c.GM;
}
reset();
vm.runInContext(read('ai-infra'), c, { filename: 'tm-ai-infra.js' });
for (const name of ['sim-time', 'clock', 'time-utils', 'ai-result-contract', 'endturn-ai-infer', 'endturn-record', 'endturn-validity',
  'ai-change-pathutils', 'endturn-record-specs', 'endturn-agent-read-tools', 'endturn-agent-write-tools',
  'endturn-agent-depth-tools', 'endturn-agent-intent-plan', 'endturn-agent-mode']) {
  vm.runInContext(read(name), c, { filename: name });
}
const { Clock, SimTime: S, Endturn: E } = c.TM;
const { narrativeWindow: windowOf, narrativePrompt } = c.TimeUtils;
const click = () => ({ GM: c.GM, input: {}, meta: { clockDriven: true, clockWindow: Clock.getInferenceWindow(c.GM) } });
const manual = () => ({ GM: c.GM, input: { resolutionTurn: c.GM.turn }, meta: {} });
function commit(g, p) { S.commit(g, p); g.turn++; }
function monthly(g, n = 30) { S.advanceDay(g, n); commit(g, S.prepareMonthly(g, 30)); }
function labels(ctx) { const w = windowOf(ctx); return [w.from.label, w.to.label, w.days]; }
const header = '天启七年秋九月壬子朔。';
const fact = header + '\n九月初一，诸臣理政。';
const open = '天启七年八月初一', september = '天启七年九月初一';
const g = reset();
Clock.enable(g);
assert.equal(c.getTSText(1), '天启七年秋八月壬午日');
assert.deepEqual(labels(click()), [open, open, 0]);
assert.match(narrativePrompt(click()), /若写卷首或场景纪日，只能用这一天/);
assert.doesNotMatch(narrativePrompt(click()), /本期纪日参考/);
monthly(g);
const first = click(), snapshot = JSON.stringify(g);
assert.equal(c.getTSText(2), '天启七年秋九月壬子日');
assert.deepEqual(labels(first), [open, september, 30]);
assert.equal(windowOf(first).archiveTime, open + '至' + september);
assert.equal(c.TimeUtils.turnToDate(2).month, 10, '兼容公历未改动');
assert.doesNotMatch(c._buildTimeRef(first), /十月/);
assert.match(c._buildTimeRef(), /九月初一/);
const eraRules=narrativePrompt(first);
assert.match(eraRules,/期初和截止日均可入叙/);
assert.match(eraRules,/“今日／眼下”固定是截止日/);
assert.match(eraRules,/可为卷首、分日和场景自选本期纪日/);
assert.match(eraRules,/农历初一才能称“朔”/);
assert.match(eraRules,/不猜干支/);
assert.match(eraRules,/本期纪日参考·举例，不限于此/);
assert.match(eraRules,/八月初六（丁亥日）/);
assert.match(eraRules,/九月初一（壬子日，累计30日）/);
assert.doesNotMatch(eraRules,/九月初二|十月|卷首日期由游戏给出/);
assert.ok((eraRules.split('【本期纪日参考')[1].match(/日）/g)||[]).length <= 5);
assert.match(eraRules,/往期记忆/);
assert.match(eraRules,/本期新事可以推演/);
assert.match(eraRules,/未然表达/);
assert.match(E.AI.prompt.recordSpecs(first).shilu,/自选纪日.*正确对应的干支/);
assert.match(E.AI.prompt.hourenSpec(first),/可自选本期内的纪日/);
assert.doesNotMatch(E.AI.prompt.recordSpecs(first).shilu,/某月庚辰朔/);
assert.match(E.AI.prompt.recordSpecs({}).shilu,/某月庚辰朔/);
assert.equal(JSON.stringify(g), snapshot, '生成日期不可推进或改动时钟');
assert.deepEqual(labels(click()), [open, september, 30], '失败重试不提前消费窗口');
Clock.markInferenceDone(g);
S.advanceDay(g, 17);
assert.deepEqual(labels(click()), [september, '天启七年九月十八', 17]);
assert.deepEqual(labels(first), [open, september, 30], '异步延后仍使用点击快照');
monthly(g, 13);
S.advanceDay(g, 10);
assert.deepEqual(labels(click()), [september, '天启七年十月十一', 40]);
c.GM = JSON.parse(JSON.stringify(g));
assert.deepEqual(labels(click()), [september, '天启七年十月十一', 40], '读档仍按上次推演日而非上次月结');
for (const duration of [1, 7, 10, 30, 90, 365]) {
  const world = reset({ ...gs, daysPerTurn: duration });
  const prepared = S.prepare(world), projected = labels(manual());
  S.discardPrepared(world, prepared);
  const retried = S.prepare(world);
  assert.deepEqual(labels(manual()), projected);
  assert.equal(projected[2], duration);
  assert.ok((narrativePrompt(manual()).split('【本期纪日参考')[1]?.match(/日）/g)||[]).length <= 5);
  commit(world, retried);
  assert.equal(c._buildTimeRef().split('\n')[0], '[当前] T2 = ' + projected[1]);
}
const old = reset(gs, 3);
S.prepare(old);
assert.deepEqual(labels(manual()), ['天启七年十月初一', '天启七年十一月初一', 30], '无累计日旧档');
const year = reset({ calendar: 'lunar', startYear: 840, startMonth: 12, startDay: 29, daysPerTurn: 7 });
S.prepare(year);
assert.deepEqual(labels(manual()), ['840年腊月廿九', '841年正月初六', 7]);
assert.match(narrativePrompt(manual()), /未提供干支时，只写月日/);
assert.doesNotMatch(narrativePrompt(manual()), /[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]日/);
const solar = reset({ startYear: 2000, startMonth: 2, startDay: 28, daysPerTurn: 1 });
S.prepare(solar);
assert.deepEqual(labels(manual()), ['2000年二月廿八', '2000年二月廿九', 1]);
const split = reset();
c.TM.NPC = { Meetings: { nextPlayerBoundary: () => ({ day: 8.5 }) } };
const p = S.prepare(split), before = manual();
assert.deepEqual(labels(before), [open, '天启七年八月初九', 8.5]);
delete c.TM.NPC;
commit(split, p);
S.prepare(split);
assert.deepEqual(labels(manual()), ['天启七年八月初九', september, 21.5]);
assert.equal(windowOf(before).archiveTime, '', '普通回合沿用原记录归属');

(async function exercisePipeline() {
  const a = reset();
  Clock.enable(a);
  monthly(a);
  const outer = click(), seen = [];
  // 复用 D7 的离线 Agent 读写器；不替换 Agent 的时间提示或成文工具。
  c.callAIWithTools = async messages => {
    seen.push(messages);
    return { toolCalls: [{ name: 'deepen_narrative', input: {} },
      { name: 'finalize_turn', input: { narrative: '理政。', summary: '纪事' } }], text: '' };
  };
  c.callAIMessages = async messages => {
    seen.push(messages.map(m => m.content).join('\n'));
    return JSON.stringify({ beats: ['来书'], shizhengji: '理政。', shilu: header, zhengwen: fact, houren_xishuo: '史家曰。' });
  };
  const agent = await E.AgentMode.run(outer);
  assert.equal(agent.ok, true, agent.reason);
  assert.equal(agent.aiResult.zhengwen, fact, 'Agent 自选的本期卷首、纪日原样保留');
  assert.equal(agent.aiResult.shiluText, header);
  assert.ok(seen.some(msg=>typeof msg==='string' && /可为卷首、分日和场景自选本期纪日/.test(msg)));
  assert.ok(seen.length >= 3);
  const narrativeCalls = seen.filter(s => /天命史官|局内执政/.test(s));
  assert.ok(narrativeCalls.length >= 3, '主上下文与史官均须有窗口');
  for (const request of narrativeCalls) {
    assert.match(request, /八月初一.*九月初一.*历时30天/);
    assert.doesNotMatch(request, /九月壬子日.*十月/);
  }

  const standard = reset();
  S.prepare(standard);
  seen.length = 0;
  c._endTurn_updateSystems = () => { commit(standard, S.read(standard).pending); };
  const standardAgent = await E.AgentMode.run(manual());
  delete c._endTurn_updateSystems;
  assert.equal(standardAgent.ok, true, standardAgent.reason);
  assert.equal(S.now(standard), 30);
  assert.ok(seen.some(s => /八月初一.*九月初一.*历时30天/.test(s)), 'Agent 先结算系统也必须保留准备窗口');
  assert.ok(!seen.some(s => /叙事时限.*十月初一/.test(s)));

  const b = reset();
  Clock.enable(b);
  monthly(b);
  const action = click();
  let inner;
  E.AI.prompt = { build(ctx) { inner = ctx; windowOf(ctx); } };
  E.AI.subcalls = { setupInfra() {}, async runMain(ctx, done) {
    ctx.results.sc1 = { shizhengji: '理政。' }; await done();
  } };
  E.AI.apply = { writeBack(ctx) { ctx.record.shizhengji = '理政。'; } };
  E.AI.followup = { run(ctx) {
    ctx.results.sc2 = { zhengwen: fact };
    ctx.record.zhengwen = fact;
  } };
  const out = await c._endTurn_aiInfer({}, [], [], {}, action);
  assert.equal(inner.meta.narrativeWindow.archiveTime, open + '至' + september, '主 AI 必须沿用点击冻结的日期，日期验收不依赖独立的财政桥');
  assert.deepEqual(labels(inner), [open, september, 30]);
  assert.equal(out.zhengwen, fact);
  assert.equal(inner.meta.narrativeWindow, action.meta.narrativeWindow);
  assert.equal(E.Validity.renderArgs(action)[17].archiveTime, open + '至' + september);
  assert.equal(S.now(b), 30);
  console.log('PASS turn narrative dates: clock, calendar, archive, LLM bridge, Agent, chronology');
})().catch(error => { console.error(error); process.exitCode = 1; });
