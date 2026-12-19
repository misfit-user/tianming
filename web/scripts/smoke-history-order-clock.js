#!/usr/bin/env node
'use strict';
// No network, saves or private data: official history rows, a tiny synthetic order and the actual UI adapter.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert/strict');
const root = path.resolve(__dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const sc = JSON.parse(read('../scenarios/绍宋·建炎元年八月（官方）.json'));
const scenarioRows = sc.rigidHistoryEvents;
const past = scenarioRows.filter(e => e._alreadyHappened);
const reference = scenarioRows.find(e => e.id === 'rh_chendong_aftermath');
const actualNotice = {id:'ordinary-measurement-notice',triggerTurn:2,name:'州县水位实报',narrative:'有司按原尺录当日水位。'};
const next = scenarioRows.find(e => e.triggerTurn === 3);
const pending = [];
function test(name, f) { pending.push([name, f]); }
function harness() {
  const dialogs = [], notices = [], nodes = {};
  const el = () => ({children: [], appendChild(x) { this.children.push(x); }, style: {}, removeAttribute() {}});
  const c = { console, setTimeout() {}, clearTimeout() {}, GM: { sid: sc.id, turn: 2, rigidHistoryEvents: structuredClone(scenarioRows), currentIssues: [],
      chars: [{name: '甲臣', id: 'c1', alive: true, dialogues: ['预设问候']}], wenduiHistory: {}, jishiRecords: [] },
    P: { conf: {}, ai: {}, time: {year:1127, startMonth:9, daysPerTurn:30} },
    openGenericModal(title, html) {dialogs.push({title, html});}, addEB(cat, text) {notices.push({cat,text});},
    document: {createElement: el, getElementById: id => nodes[id]}, _$: id => nodes[id], escHtml: s => String(s),
    findCharByName: name => c.GM.chars.find(x => x.name === name),
    getCurrentGameDay: () => c.TM.SimTime.now(c.GM), _tmActiveScenarioRows: xs => xs.filter(x => x.sid === c.GM.sid)
  };
  c.window = c; vm.createContext(c);
  for (const file of ['tm-history-events.js', 'tm-sim-time.js', 'tm-tax-policy.js', 'tm-imperial-orders.js', 'tm-wendui.js']) {
    vm.runInContext(read(file), c, {filename:file});
  }
  // Only the UI bus is a stub here. All exported adapter methods run unchanged.
  vm.runInContext(read('ui/adapter/audience.js').replace(/^import .*$/mg,'const bus = { on() {}, emit() {} };').replace(/^export /mg,''), c);
  nodes['wd-tone'] = {value:'direct'}; nodes['wd-modal-input'] = {value:''}; nodes['wd-modal-chat'] = el();
  return { c, dialogs, notices };
}
test('official month two: old background is not news; unrelated news survives once, then real decisions', () => {
  const {c, dialogs, notices} = harness(), g = c.GM;
  g.rigidHistoryEvents.push(actualNotice);
  assert.equal(past.length,8);
  c.checkHistoryEvents(); c.checkHistoryEvents();
  assert.equal(dialogs.length,0,'zero-choice events opened a modal');
  assert.equal(notices.length,1);
  assert(notices[0].text.includes(actualNotice.name) && notices[0].text.includes(actualNotice.narrative));
  for (const row of past) assert.equal(g.triggeredHistoryEvents[row.id].turn,0);
  assert.equal(g.triggeredHistoryEvents[actualNotice.id].turn,2);
  assert(!g.triggeredHistoryEvents[reference.id]);
  assert(!g.triggeredHistoryEvents[next.id]);
  c.GM = JSON.parse(JSON.stringify(g)); c.GM.turn = 3;
  c.checkHistoryEvents(); c.checkHistoryEvents();
  assert.equal(dialogs.length,1); assert(dialogs[0].html.includes(next.name));
  assert.equal(dialogs[0].html.match(/applyEventBranch/g).length,next.branches.length);
  assert.equal(notices.length,1);
});
test('prestart normalization is scoped and idempotent, preserves decisions, and never applies old effects', () => {
  const {c, dialogs, notices} = harness(), g = c.GM;
  const prior = {turn:2, decision:{branchId:'already-chosen'}};
  g.triggeredHistoryEvents = {[past[0].id]:prior};
  delete g.rigidHistoryEvents;
  c.P.rigidHistoryEvents = [
    {...past[0],sid:g.sid}, {...past[1],sid:g.sid,deathTarget:'甲臣'},
    {...past[2],sid:g.sid,_alreadyHappened:undefined}, {...past[3],sid:'other'},
    {id:'opening',sid:g.sid,triggerTurn:0,trigger:{year:1127},branches:[{name:'可选'}]}
  ];
  c._tmSeedHistoryBackground(g,c.P); c._tmSeedHistoryBackground(g,c.P);
  assert.equal(g.triggeredHistoryEvents[past[0].id],prior);
  assert.equal(g.triggeredHistoryEvents[past[1].id].turn,0);
  assert.equal(g.triggeredHistoryEvents[past[2].id].turn,0);
  assert(!g.triggeredHistoryEvents[past[3].id] && !g.triggeredHistoryEvents.opening);
  c.checkHistoryEvents(); assert(g.chars[0].alive); assert.equal(notices.length,0);
  assert.equal(dialogs.length,1); assert(dialogs[0].html.includes('可选'));
});
test('agenda mode does not turn a notice into a pending choice', () => {
  const {c, dialogs, notices} = harness();
  c._eventAdjudicationOn = () => true;
  c.GM.rigidHistoryEvents.push(actualNotice);
  c.checkHistoryEvents(); assert.equal(c.GM.currentIssues.length,0); assert.equal(notices.length,1);
  assert(!c.GM.triggeredHistoryEvents[reference.id]);
  c.GM.turn = 3; c.checkHistoryEvents(); c.checkHistoryEvents();
  assert.equal(dialogs.length,0); assert.equal(c.GM.currentIssues.length,1); assert.equal(c.GM.currentIssues[0].choices.length,next.branches.length);
});
function orderFixture() {
  const {c} = harness(), g = c.GM;
  g.turn = 1; g.wenduiTarget = '甲臣';
  c.TM.SimTime.advanceDay(g,3);
  const order = c.TM.ImperialOrders.create(g,'甲臣','核仓廪实存，具簿复命。',{deadline:1}).task;
  assert.equal(order.dueDay,33);
  c.TM.SimTime.advanceDay(g,27);
  const m = c.TM.SimTime.prepareMonthly(g,30);
  g.turn = 2; c.TM.SimTime.commit(g,m);
  return {c,g,order};
}
test('day 30, 33 and 35 use a single deadline despite an unchanged turn; no invented reports', async () => {
  const {c,g,order} = orderFixture(), before=JSON.stringify(order);
  const check = (bucket,n) => {
    const old = c._wdCommitBuckets()[bucket][0], row=c.commitments()[bucket][0];
    assert.equal(row.left,n); assert.equal(row.unit,'日');
    assert(c._wdCommitRow(old,bucket).includes(n<0?'逾期':n===0?'今日到期':'尚余'));
    return c._wdDeriveAudienceAgenda(g.chars[0]);
  };
  assert.equal(check('active',3).seek,false);
  c.TM.SimTime.advanceDay(g,3);
  assert.equal(check('active',0).seek,true);
  c.TM.SimTime.advanceDay(g,2);
  const a=check('overdue',-2);
  assert(a.overdue && a.brief.includes('逾期') && !a.hint.includes('not_due'));
  await c._wdNpcInitiateSpeak('甲臣');
  const note=g.wenduiHistory['甲臣'].at(-1);
  assert.equal(note.role,'system'); assert.equal(note.taskId,order.id);
  assert(note.content.includes('核仓廪') && note.content.includes('逾期') && note.content.includes('未'));
  assert.equal(JSON.stringify(order),before);
  assert.equal(g.jishiRecords.length,0); assert.equal((g._imperialReports||[]).length,0);
});
test('legacy turns, retired rows and terminal statuses stay distinct', () => {
  const {c,g} = orderFixture();
  g._npcCommitments['甲臣'] = [
    {task:'旧档',assignedTurn:1,deadline:3}, {task:'旧档缺起点',deadline:3},
    {task:'已结',dueDay:15,status:'completed'}, {task:'退役',_retiredPersonnel:true,status:'cancelled',_terminalSettled:true}
  ];
  const b=c.commitments();
  assert.equal(b.active[0].left,2); assert.equal(b.active[0].unit,'回合'); assert.equal(b.active[1].left,3);
  assert.equal(b.done.length,1); assert.equal(b.overdue.length+b.failed.length,0);
});
test('local replies surface once, even with no stream or a capped transcript, and stale answers never replay', async () => {
  const {c,g} = orderFixture();
  g.wenduiHistory['甲臣']=Array.from({length:400},()=>({role:'npc',content:'旧答'}));
  const reply = await c.say('请陈其事');
  assert.equal(reply.text,'预设问候'); assert(reply.tone.includes('本地'));
  c.sendWendui=async()=>{};
  assert(!await c.say('空答不得重播'));
  c.sendWendui=async()=>{g.wenduiHistory['甲臣']=[...g.wenduiHistory['甲臣'],{role:'npc',content:'当次新答'}].slice(-400);};
  assert.equal((await c.say('再问')).text,'当次新答');
});
(async()=>{
  for (const [name, f] of pending) {
    try { await f(); console.log('PASS '+name); }
    catch(e) {console.error('FAIL '+name+' '+e.stack);process.exitCode=1;}
  }
})();
