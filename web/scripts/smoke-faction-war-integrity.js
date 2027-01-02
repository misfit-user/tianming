#!/usr/bin/env node
'use strict';
// 宣战从正式写口入账（faction_war_declare）。日志和存档一起检查，事件总线另查有无误报。
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');
function setup() {
  const c = {
    console, localStorage: {getItem() { return null; }, setItem() {}}, P: {},
    GM: { turn: 5, facs: ['明', '后金', '朝鲜', '科尔沁'].map((name, i) => ({ id: 'f' + i, name })),
      activeWars: [], treaties: [], evtLog: [] },
    SettlementPipeline: { register() {} }, _dbg() {}, notices: [],
    GameEventBus: { emit(type, data) { c.notices.push([type, data.attacker, data.defender]); } },
    addEB(kind, text) { c.GM.evtLog.push([kind, text]); }
  };
  c.window = c; c.globalThis = c;
  vm.createContext(c);
  for (const name of ['tm-utils.js', 'tm-ai-change-pathutils.js', 'tm-ai-change-army.js', 'tm-ai-change-narrative.js',
    'generated/tm-ai-change-applier.bundle.js', 'tm-feudal-warfare.js', 'tm-faction-war-events.js', 'tm-endturn-apply.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', name), 'utf8'), c, { filename: name });
  }
  c.go = row => { const r = c.applyAITurnChanges({ _landFactionWarDeclare: true, narrative: '', faction_war_declare: [row] }); return JSON.stringify(r.applied && r.applied.failed || r); };
  return c;
}
const state = c => JSON.stringify(c.GM);
const pair = c => Array.from(c.GM.activeWars, w => [w.attacker, w.defender]);
const row = (more) => Object.assign({attacker: '明', defender: '后金'}, more);
let pass = 0, fail = 0;
function test(label, fn) {
  try { fn(setup()); console.log('PASS ' + label); pass++; }
  catch (e) { fail++; console.error('FAIL ' + label + ': ' + e.message.slice(0, 470)); }
}
test('照写明的攻守写战争和开战事件；输入不变', c => {
  const r = Object.freeze(row({attacker: '后金', defender: '明', casusBelli: 'border'}));
  c.go(r);
  assert.deepEqual(pair(c), [['后金', '明']]);
  assert.deepEqual(c.notices, [['war:start', '后金', '明']]);
  assert.equal(c.GM.activeWars[0].casusBelli, 'border');
});
test('守方的盟友按守方应约', c => {
  c.TreatySystem.createTreaty('alliance', '明', '朝鲜');
  c.go(row({attacker: '后金', defender: '明'}));
  assert.deepEqual(pair(c), [['后金', '明'], ['后金', '朝鲜']]);
});
test('未写背约不能毁约', c => {
  c.TreatySystem.createTreaty('trade', '明', '后金');
  const before = state(c);
  c.go(row());
  assert.equal(state(c), before);
  assert.equal(c.notices.length, 0);
});
test('硬停战拒绝宣战，不得提前毁约或记违约', c => {
  c.TreatySystem.createTreaty('trade', '明', '后金');
  c.WarWeightSystem.addTruce('明', '后金', 9);
  const before = state(c);
  c.go(row());
  assert.equal(state(c), before);
  assert.equal(c.notices.length, 0);
});
test('写明背约后，撤停战、毁约、宣战同成，记在攻方名下', c => {
  c.TreatySystem.createTreaty('trade', '明', '后金');
  c.WarWeightSystem.addTruce('明', '后金', 9);
  c.go(row({attacker:'后金', defender:'明', breach:'后金不顾和约南下'}));
  assert.deepEqual(pair(c), [['后金', '明']]);
  assert.equal(c.GM.treaties[0].brokenBy, '后金');
  assert.equal(c.WarWeightSystem.truceUntil('明', '后金'), 0);
  assert.deepEqual(c.notices, [['war:start', '后金', '明']]);
});
test('宣战失败，先毁的约、撤的停战、连带战事和事件簿一并恢复', c => {
  c.TreatySystem.createTreaty('trade', '明', '后金');
  c.WarWeightSystem.addTruce('明', '后金', 9);
  const before = state(c);
  let sawPartial = false;
  c.CasusBelliSystem.declareWar = () => {
    sawPartial = c.GM.treaties[0].active === false && c.WarWeightSystem.truceUntil('明','后金') === 0;
    c.GM.activeWars.push({id: 'partial'});
    return { success:false, message:'未获准' };
  };
  c.go(row({breach:'撕毁和约'}));
  assert.ok(sawPartial);
  assert.equal(state(c), before);
  assert.equal(c.notices.length, 0);
});
test('半途拒收和异常均无成功通知，下一次正常写入仍可重试', c => {
  const original = c.CasusBelliSystem.declareWar, before = state(c);
  c.CasusBelliSystem.declareWar = function(...args) { original(...args); throw Error('落账中止'); };
  assert.match(c.go(row()), /落账中止/);
  assert.equal(state(c), before);
  assert.equal(c.notices.length, 0);
  c.CasusBelliSystem.declareWar = original;
  c.go(row());
  assert.deepEqual(pair(c), [['明','后金']]);
  assert.equal(c.notices.length, 1);
});
console.log('faction-war-integrity: '+pass+' passed, '+fail+' failed');
if (fail) process.exitCode=1;
