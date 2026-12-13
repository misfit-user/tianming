#!/usr/bin/env node
'use strict';
// 跑真实主写回阶段与二审工具协议；只把模型替成离线的工具返回。
const assert = require('node:assert/strict');
const {fixture} = require('./lib-npc-action-fixture');
const cases = [];
function test(label, warRows, events, check, allied) { cases.push({label, warRows, events, check, allied}); }
function battle(id, attacker, defender) {
  return { id, attacker, defender, startTurn:4, casusBelli:'border', casusBelliName:'边境争端', warScore:0, truceMonths:12 };
}
const left = () => battle('重号', '甲', '乙'), right = () => battle('重号','丙','丁');
const rows = c => (c.GM.turnChanges?.variables || []).filter(v => v.path === 'activeWars');
test('主战带应盟军开战又议和，战事变化照实际场数记账', [], [
  {action:'start',attacker:'丙',defender:'丁',casusBelli:'claim'},
  {action:'end',attacker:'丙',defender:'丁'}
], c => {
  assert.equal(c.GM.activeWars.length,0);
  assert.deepEqual(Array.from(rows(c),r=>r.delta),[2,-2]);
  assert.equal(c.WarWeightSystem.truceUntil('丙','甲'),19);
  assert.equal(c.WarWeightSystem.truceUntil('丙','丁'),19);
}, true);
test('点名第二场讲和，只了结那一场', [left(),right()], [{action:'end', enemy:'丁', outcome:'peace'}], c => {
  assert.equal(c.GM.activeWars.length, 1);
  assert.equal(JSON.stringify(c.GM.activeWars[0]), JSON.stringify(left()));
  assert.equal(c.WarWeightSystem.truceUntil('丙','丁'),19);
  assert.equal(c.WarWeightSystem.truceUntil('甲','乙'),0);
  assert.equal(rows(c).length,1);
  assert.equal(rows(c)[0].delta,-1);
});
test('同一敌手牵涉两战，唯一双方指定的战报只进该战', [left(),battle('重号','丙','乙')], [
  {action:'battle', attacker:'丙', defender:'乙', region:'关外', outcome:'victory', casualties:42},
], c => {
  assert.equal(c.GM.activeWars[0].battles, undefined);
  assert.equal(c.GM.activeWars[1].battles[0].casualties,42);
  assert.equal(c.GM.activeWars[1].battles[0].turn,7);
  assert.equal(rows(c).length,1);
});
test('编号重、缺目标、多战同敌、过期战、相互矛盾均不串账或虚报成功', [left(),battle('重号','丙','乙'),{...right(),id:'止',endedTurn:6,status:'peace'}], [
  {action:'end', warId:'重号'}, {action:'battle'}, {action:'end', enemy:'乙'}, {action:'end', warId:'止'},
  {action:'battle', enemy:'甲', warId:'止'}, {action:'end', enemy:'乙', attacker:'丙', defender:'甲'}
], c => {
  assert.equal(JSON.stringify(c.GM.activeWars),JSON.stringify([left(),battle('重号','丙','乙'),{...right(),id:'止',endedTurn:6,status:'peace'}]));
  assert.equal(rows(c).length,0);
  assert.equal(c.GM._unappliedChanges.filter(e => e.kind === 'war_events').length,6);
});
test('新战带双方、编号、由头及开始回合，重复补录只开一次', [], [
  {action:'start', attacker:'丙', defender:'丁', casusBelli:'border', region:'东境'},
  {action:'start', attacker:'丁', defender:'丙', casusBelli:'border'}
], c => {
  assert.equal(c.GM.activeWars.length,1);
  const w=c.GM.activeWars[0];
  assert.ok(w.id);
  assert.deepEqual([w.attacker,w.defender,w.startTurn,w.casusBelli,w.casusBelliName,w.region],['丙','丁',7,'border','边境争端','东境']);
  assert.equal(rows(c).length,1);
  assert.equal(c.seen.length,1);
  assert.equal(c.GM._reconcilePatchLog.at(-1).patch.war_events.length,1);
});
test('旧式仅有 enemy 不臆造开战另一方；有约未背约不可借补录越过', [], [
  {action:'start',enemy:'丙'}, {action:'start',attacker:'甲',defender:'乙'}
], c => {
  assert.equal(c.GM.activeWars.length,0);
  assert.equal(rows(c).length,0);
  assert.equal(c.seen.length,0);
  assert.equal(c.GM.treaties[0].active,true);
});
test('唯一编号指向无 status 的正式战事，战报可落；旧档已结束战事不接战报', [left(),{...right(),id:'old',status:'ended'}], [
  {action:'battle',warId:'重号',outcome:'victory',region:'南郊'}, {action:'battle',warId:'old'}
], c => {
  assert.equal(c.GM.activeWars[0].battles.length,1);
  assert.equal(c.GM.activeWars[1].battles,undefined);
  assert.equal(rows(c).length,1);
});
(async function() {
  let pass=0;
  for (const {label,warRows,events,check,allied} of cases) {
    try {
      const c=fixture();
      ['tm-feudal-warfare.js', 'tm-faction-war-events.js', 'tm-endturn-apply.js', 'tm-endturn-apply-stages.js', 'tm-ai-schema.js'].forEach(c.load);
      c.GM.turn=7;
      c.GM.facs=['甲','乙','丙','丁'].map((name,i)=>({id:'f'+i,name}));
      c.GM.activeWars=warRows;
      c.GM.treaties=[{type:'trade',parties:['甲','乙'],active:true}];
      if(allied)c.TreatySystem.createTreaty('alliance','甲','丁');
      c.GM._needsReconcile = { warnings:{war:3}, narrativeSnapshot:'仅按事实补录', structuredSnapshot:{} };
      c.seen=[];
      c.GameEventBus = { emit(kind,data){if(kind==='war:start') c.seen.push(data);} };
      let called=0;
      c.callAIWithTools = async (_prompt,tools) => {
        assert.ok(tools.some(t=>t.name==='record_war_events')); called++;
        return {toolCalls:[{name:'record_war_events',input:{events}}]};
      };
      await c.TM.Endturn.AI.apply.stages._applyCore_reconcile({ results:{sc1:{shizhengji:''}}, meta:{}, record:{} });
      assert.equal(called,1);
      check(c);
      pass++; console.log('PASS '+label);
    } catch (e) { console.error('FAIL '+label+': '+e.stack.split('\n').slice(0,5).join('\n')); }
  }
  console.log('war-reconcile-targets: '+pass+' passed, '+(cases.length-pass)+' failed');
  if (pass!==cases.length) process.exitCode=1;
})();
